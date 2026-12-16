// Package store is Reclaim's Postgres access layer.
package store

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"reclaim/internal/chain"
)

//go:embed schema.sql
var schema string

type Store struct{ DB *pgxpool.Pool }

func Open(ctx context.Context, dsn string) (*Store, error) {
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, err
	}
	if err := db.Ping(ctx); err != nil {
		return nil, err
	}
	return &Store{DB: db}, nil
}

// Migrate applies the schema (idempotent).
func (s *Store) Migrate(ctx context.Context) error {
	_, err := s.DB.Exec(ctx, schema)
	return err
}

func (s *Store) Checkpoint(ctx context.Context, id string) (int64, error) {
	var h int64
	err := s.DB.QueryRow(ctx, `SELECT height FROM checkpoint WHERE id=$1`, id).Scan(&h)
	if err == pgx.ErrNoRows {
		return 0, nil
	}
	return h, err
}

// SaveBatch writes all txs of a height range and advances the checkpoint, atomically.
// Re-running the same range is idempotent (ON CONFLICT DO NOTHING / upserts).
func (s *Store) SaveBatch(ctx context.Context, txs []chain.Tx, checkpointID string, to int64) error {
	return pgx.BeginFunc(ctx, s.DB, func(q pgx.Tx) error {
		for i := range txs {
			if err := saveTx(ctx, q, &txs[i]); err != nil {
				return fmt.Errorf("tx %s: %w", txs[i].Hash, err)
			}
		}
		if err := creditEnabled(ctx, q); err != nil {
			return fmt.Errorf("credit enabled packages: %w", err)
		}
		_, err := q.Exec(ctx, `INSERT INTO checkpoint (id, height, updated_at) VALUES ($1,$2,now())
			ON CONFLICT (id) DO UPDATE SET height=EXCLUDED.height, updated_at=now()`, checkpointID, to)
		return err
	})
}

// creditEnabled assigns deposits from MsgEnablePackage to whoever uploaded the
// package. On networks that park new packages, the upload locks nothing: the
// deposit is taken from the creator later, in the approver's transaction, which
// carries no signer here. It covers every event still without a payer, so rows
// stored before this existed are fixed by the next batch.
func creditEnabled(ctx context.Context, q pgx.Tx) error {
	// The package's own deposit: the latest upload of that path before it was enabled.
	if _, err := q.Exec(ctx, `
		WITH en AS (
			SELECT e.tx_hash, e.ev_idx, e.bytes_delta, e.fee_delta, d.tx_hash AS upload_tx, d.pkg_path, d.creator
			FROM deposit_event e
			JOIN tx t ON t.hash = e.tx_hash AND 'MsgEnablePackage' = ANY(t.msg_types)
			CROSS JOIN LATERAL (
				SELECT p.tx_hash, p.pkg_path, p.creator FROM package_deploy p
				WHERE p.pkg_path = e.realm AND p.height <= e.height ORDER BY p.height DESC LIMIT 1) d
			WHERE e.signer = '' AND e.fee_delta > 0
		), pd AS (
			UPDATE package_deploy p SET code_bytes = en.bytes_delta, fee_delta = en.fee_delta
			FROM en WHERE p.tx_hash = en.upload_tx AND p.pkg_path = en.pkg_path
		)
		UPDATE deposit_event e SET signer = en.creator
		FROM en WHERE e.tx_hash = en.tx_hash AND e.ev_idx = en.ev_idx`); err != nil {
		return err
	}
	// Storage its init() changed in other realms, when the tx enabled just that package.
	_, err := q.Exec(ctx, `
		UPDATE deposit_event e SET signer = s.signer
		FROM deposit_event s, tx t
		WHERE e.signer = '' AND s.tx_hash = e.tx_hash AND s.signer <> ''
		  AND t.hash = e.tx_hash AND t.msg_types = ARRAY['MsgEnablePackage']`)
	return err
}

func saveTx(ctx context.Context, q pgx.Tx, t *chain.Tx) error {
	if _, err := q.Exec(ctx, `INSERT INTO tx (hash,height,idx,signer,success,gas_used,msg_types)
		VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (hash) DO NOTHING`,
		t.Hash, t.Height, t.Index, t.Signer, t.Success, t.GasUsed, t.MsgTypes); err != nil {
		return err
	}
	if !t.Success {
		return nil
	}
	deps := t.DepositEvents()
	for i, d := range deps {
		var refundTo any
		if d.Withheld {
			refundTo = "storage_fee_collector"
		}
		if _, err := q.Exec(ctx, `INSERT INTO deposit_event (tx_hash,ev_idx,height,signer,realm,bytes_delta,fee_delta,refund_to)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
			t.Hash, i, t.Height, t.Signer, d.Realm, d.BytesDelta, d.FeeDelta, refundTo); err != nil {
			return err
		}
	}
	for _, p := range t.AddPkgs {
		var b, f int64
		for _, d := range deps {
			if d.Realm == p.Path {
				b, f = d.BytesDelta, d.FeeDelta
			}
		}
		if _, err := q.Exec(ctx, `INSERT INTO package_deploy (tx_hash,pkg_path,creator,height,code_bytes,fee_delta)
			VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, t.Hash, p.Path, p.Creator, t.Height, b, f); err != nil {
			return err
		}
	}
	for i, e := range t.Events {
		if e.Kind != "gno" {
			continue
		}
		if strings.HasPrefix(e.PkgPath, "gno.land/p/") {
			// Emitted by p/reclaim/owned: name the realm that holds the store.
			e.PkgPath = RecordRealm(t)
			if e.PkgPath == "" {
				continue
			}
		}
		if err := saveReclaimEvent(ctx, q, t, i, e); err != nil {
			return err
		}
	}
	return nil
}

// RecordRealm finds which realm an owned-store event belongs to. Events from a
// p/ package carry that package's path, not the realm using it, and Gno has
// no runtime call that names the current realm from inside a package. So:
//  1. the one realm (other than the registry) whose storage changed in this tx;
//  2. else the realm the user called, if its storage changed;
//  3. else the realm the user called.
//
// A single tx that writes owned stores in two realms at once (only possible
// through a custom MsgRun or a realm calling another) can be misattributed by
// rule 2/3; the registry path (ReclaimFrom/ReclaimMany) is handled by rule 1.
func RecordRealm(t *chain.Tx) string {
	changed := map[string]bool{}
	var order []string
	for _, d := range t.DepositEvents() {
		if strings.HasSuffix(d.Realm, "/reclaim/registry") || changed[d.Realm] {
			continue
		}
		changed[d.Realm] = true
		order = append(order, d.Realm)
	}
	if len(order) == 1 {
		return order[0]
	}
	for _, c := range t.Calls {
		if changed[c.PkgPath] {
			return c.PkgPath
		}
	}
	for _, c := range t.Calls {
		if strings.HasPrefix(c.PkgPath, "gno.land/r/") && !strings.HasSuffix(c.PkgPath, "/reclaim/registry") {
			return c.PkgPath
		}
	}
	return ""
}

// saveReclaimEvent handles p/reclaim/owned and r/reclaim/registry events (Path A attribution).
func saveReclaimEvent(ctx context.Context, q pgx.Tx, t *chain.Tx, idx int, e chain.Event) error {
	a := e.Attrs
	switch e.Type {
	case "ReclaimRecordPut":
		ver, _ := strconv.Atoi(a["terms_version"])
		_, err := q.Exec(ctx, `INSERT INTO owned_record (realm,record_id,owner,est_bytes,terms_ver,created_tx,created_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (realm,record_id) DO NOTHING`,
			e.PkgPath, a["id"], a["owner"], atoi(a["est_bytes"]), ver, t.Hash, t.Height)
		return err
	case "ReclaimRecordUpdated":
		_, err := q.Exec(ctx, `UPDATE owned_record SET est_bytes=$3 WHERE realm=$1 AND record_id=$2`,
			e.PkgPath, a["id"], atoi(a["est_bytes"]))
		return err
	case "ReclaimRecordReleased", "ReclaimRecordSwept":
		status := "released"
		if e.Type == "ReclaimRecordSwept" {
			status = "swept"
		}
		_, err := q.Exec(ctx, `UPDATE owned_record SET status=$3, released_tx=$4, released_by=$5 WHERE realm=$1 AND record_id=$2`,
			e.PkgPath, a["id"], status, t.Hash, a["by"])
		return err
	case "ReclaimRecordHidden":
		_, err := q.Exec(ctx, `UPDATE owned_record SET hidden=true, status='hidden' WHERE realm=$1 AND record_id=$2 AND status='live'`,
			e.PkgPath, a["id"])
		return err
	case "ReclaimRecordUnhidden":
		_, err := q.Exec(ctx, `UPDATE owned_record SET hidden=false, status='live' WHERE realm=$1 AND record_id=$2 AND status='hidden'`,
			e.PkgPath, a["id"])
		return err
	case "ReclaimRecordEvicted":
		_, err := q.Exec(ctx, `UPDATE owned_record SET hidden=true, evicted=true, status='evicted' WHERE realm=$1 AND record_id=$2`,
			e.PkgPath, a["id"])
		return err
	case "ReclaimRecordExpirySet":
		_, err := q.Exec(ctx, `UPDATE owned_record SET expires_at=$3 WHERE realm=$1 AND record_id=$2`,
			e.PkgPath, a["id"], atoi(a["expires_at"]))
		return err
	case "ReclaimRealmRegistered", "ReclaimRealmTermsUpdated":
		termsJSON := a["terms"]
		if !json.Valid([]byte(termsJSON)) {
			termsJSON = "{}"
		}
		var ver struct {
			Version int `json:"version"`
		}
		_ = json.Unmarshal([]byte(termsJSON), &ver)
		_, err := q.Exec(ctx, `INSERT INTO registered_realm (realm,name,terms_json,terms_ver,registered_h,updated_h)
			VALUES ($1,COALESCE(NULLIF($2,''),$1),$3,$4,$5,$5)
			ON CONFLICT (realm) DO UPDATE SET terms_json=EXCLUDED.terms_json, terms_ver=EXCLUDED.terms_ver, updated_h=EXCLUDED.updated_h,
			  name=CASE WHEN $2<>'' THEN $2 ELSE registered_realm.name END`,
			a["realm"], a["name"], termsJSON, ver.Version, t.Height)
		return err
	case "Reclaimed":
		_, err := q.Exec(ctx, `INSERT INTO reclaim_action (tx_hash,ev_idx,height,usr,realm,records,est_bytes)
			VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
			t.Hash, idx, t.Height, a["user"], a["realm"], atoi(a["records"]), atoi(a["est_bytes"]))
		return err
	}
	return nil
}

func (s *Store) SaveRealmTotals(ctx context.Context, realm string, height int64, rs chain.RealmStorage) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO realm_totals (realm,height,storage_bytes,deposit) VALUES ($1,$2,$3,$4)
		ON CONFLICT DO NOTHING`, realm, height, rs.Bytes, rs.Deposit)
	return err
}

// SaveParam records a param value if it changed since the last sample.
func (s *Store) SaveParam(ctx context.Context, key string, height int64, value string) error {
	var last string
	err := s.DB.QueryRow(ctx, `SELECT value FROM param_history WHERE key=$1 ORDER BY height DESC LIMIT 1`, key).Scan(&last)
	if err == nil && last == value {
		return nil
	}
	if err != nil && err != pgx.ErrNoRows {
		return err
	}
	_, err = s.DB.Exec(ctx, `INSERT INTO param_history (key,height,value) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, key, height, value)
	return err
}

func (s *Store) RefreshViews(ctx context.Context) error {
	for _, v := range []string{"address_realm_balance", "realm_leakage"} {
		if _, err := s.DB.Exec(ctx, `REFRESH MATERIALIZED VIEW CONCURRENTLY `+v); err != nil {
			return err
		}
	}
	return nil
}

// TouchedRealms returns realms with deposit events since height.
func (s *Store) TouchedRealms(ctx context.Context, since int64) ([]string, error) {
	rows, err := s.DB.Query(ctx, `SELECT DISTINCT realm FROM deposit_event WHERE height > $1`, since)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func atoi(s string) int64 { n, _ := strconv.ParseInt(s, 10, 64); return n }
