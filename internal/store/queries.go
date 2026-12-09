package store

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5"
)

// Provenance labels say how a number was derived. Every API number carries one.
const (
	FromEvents     = "event-derived" // exact for "what this signer's txs locked/released"
	FromOwned      = "owned-events"  // exact per record (p/reclaim/owned)
	FromReplay     = "replay"        // object-level attribution (Path B)
	FromEstimate   = "estimated"     // byte-size estimates
	FromChainQuery = "chain-query"   // vm/qstorage
)

type RealmPosition struct {
	Realm        string  `json:"realm"`
	NetLocked    int64   `json:"net_locked_ugnot"`
	NetBytes     int64   `json:"net_bytes"`
	FirstHeight  int64   `json:"first_height"`
	LastHeight   int64   `json:"last_height"`
	Events       int64   `json:"events"`
	Status       string  `json:"status"` // reclaimable_now | reclaimable_later | permanent | unknown | none
	Registered   bool    `json:"registered"`
	OwnedRecords int64   `json:"owned_records"`
	OwnedBytes   int64   `json:"owned_est_bytes"`
	Grade        string  `json:"grade"`
	Provenance   string  `json:"provenance"`
	Reconciled   *string `json:"reconciliation,omitempty"`
}

type PermanentDeposit struct {
	PkgPath   string `json:"pkg_path"`
	Height    int64  `json:"height"`
	CodeBytes int64  `json:"code_bytes"`
	Locked    int64  `json:"locked_ugnot"`
	Reupload  bool   `json:"reupload"` // same path deployed more than once by this creator (#6248)
}

type TimelinePoint struct {
	Height     int64 `json:"height"`
	Cumulative int64 `json:"cumulative_ugnot"`
}

type Leak struct {
	Realm      string  `json:"realm"`
	PaidBytes  int64   `json:"bytes"`
	RefundedTo string  `json:"refunded_to"`
	Method     string  `json:"method"`
	Confidence float64 `json:"confidence"`
}

type AddressScan struct {
	Address     string             `json:"address"`
	AsOfHeight  int64              `json:"as_of_height"`
	TotalLocked int64              `json:"total_locked_ugnot"`
	Realms      []RealmPosition    `json:"realms"`
	Permanent   []PermanentDeposit `json:"permanent"`
	Timeline    []TimelinePoint    `json:"timeline"`
	Leaks       []Leak             `json:"leaks"`
	Notes       []string           `json:"notes"`
}

// ScanAddress builds the scanner payload for one address.
func (s *Store) ScanAddress(ctx context.Context, addr string) (*AddressScan, error) {
	out := &AddressScan{Address: addr, Realms: []RealmPosition{}, Permanent: []PermanentDeposit{}, Timeline: []TimelinePoint{}, Leaks: []Leak{}}
	out.AsOfHeight, _ = s.Checkpoint(ctx, "blocks")

	rows, err := s.DB.Query(ctx, `
		SELECT b.realm, b.net_locked, b.net_bytes, b.first_height, b.last_height, b.events,
		       (r.realm IS NOT NULL) AS registered,
		       COALESCE(o.n, 0), COALESCE(o.bytes, 0),
		       COALESCE(g.grade, '?'),
		       EXISTS (SELECT 1 FROM package_deploy p WHERE p.pkg_path=b.realm AND p.creator=b.signer) AS is_code
		FROM address_realm_balance b
		LEFT JOIN registered_realm r ON r.realm = b.realm
		LEFT JOIN LATERAL (SELECT count(*) n, sum(est_bytes) bytes FROM owned_record
		                   WHERE realm=b.realm AND owner=b.signer AND status IN ('live','hidden','evicted')) o ON true
		LEFT JOIN LATERAL (SELECT grade FROM grade_snapshot WHERE realm=b.realm ORDER BY created_at DESC LIMIT 1) g ON true
		WHERE b.signer = $1
		ORDER BY b.net_locked DESC`, addr)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var p RealmPosition
		var isCode bool
		if err := rows.Scan(&p.Realm, &p.NetLocked, &p.NetBytes, &p.FirstHeight, &p.LastHeight, &p.Events,
			&p.Registered, &p.OwnedRecords, &p.OwnedBytes, &p.Grade, &isCode); err != nil {
			return nil, err
		}
		p.Provenance = FromEvents
		switch {
		case p.NetLocked <= 0:
			p.Status = "none"
		case isCode && p.OwnedRecords == 0:
			p.Status = "permanent"
		case p.Registered && p.OwnedRecords > 0:
			p.Status = "reclaimable_now"
		default:
			p.Status = "unknown"
		}
		out.TotalLocked += max64(p.NetLocked, 0)
		out.Realms = append(out.Realms, p)
	}
	rows.Close()

	prow, err := s.DB.Query(ctx, `
		SELECT pkg_path, height, code_bytes, fee_delta,
		       count(*) OVER (PARTITION BY pkg_path) > 1
		FROM package_deploy WHERE creator=$1 ORDER BY height`, addr)
	if err != nil {
		return nil, err
	}
	out.Permanent, err = pgx.CollectRows(prow, func(r pgx.CollectableRow) (PermanentDeposit, error) {
		var d PermanentDeposit
		err := r.Scan(&d.PkgPath, &d.Height, &d.CodeBytes, &d.Locked, &d.Reupload)
		return d, err
	})
	if err != nil {
		return nil, err
	}

	trow, err := s.DB.Query(ctx, `
		SELECT height, sum(sum(fee_delta)) OVER (ORDER BY height)
		FROM deposit_event WHERE signer=$1 GROUP BY height ORDER BY height`, addr)
	if err != nil {
		return nil, err
	}
	out.Timeline, err = pgx.CollectRows(trow, func(r pgx.CollectableRow) (TimelinePoint, error) {
		var t TimelinePoint
		err := r.Scan(&t.Height, &t.Cumulative)
		return t, err
	})
	if err != nil {
		return nil, err
	}

	lrow, err := s.DB.Query(ctx, `
		SELECT realm, sum(size)::bigint, freer, min(method), min(confidence)::float8 FROM (
			-- Path A, exact: owned records released by someone else (sweeps)
			SELECT realm, est_bytes AS size, released_by AS freer, 'owned-record events' AS method, 1.0::float8 AS confidence
			FROM owned_record WHERE owner=$1 AND released_by IS NOT NULL AND released_by <> owner
			UNION ALL
			-- Path B, inferred: replay attribution (docs/attribution.md)
			SELECT realm, size, freer, method, confidence::float8
			FROM attribution WHERE creator=$1 AND freer IS NOT NULL AND freer <> creator
		) x
		GROUP BY realm, freer ORDER BY 2 DESC LIMIT 100`, addr)
	if err != nil {
		return nil, err
	}
	out.Leaks, err = pgx.CollectRows(lrow, func(r pgx.CollectableRow) (Leak, error) {
		var l Leak
		err := r.Scan(&l.Realm, &l.PaidBytes, &l.RefundedTo, &l.Method, &l.Confidence)
		return l, err
	})
	if err != nil {
		return nil, err
	}
	if out.Leaks == nil {
		out.Leaks = []Leak{}
	}
	out.Notes = []string{
		"Locked amounts are event-derived: the sum of storage deposits your own transactions locked minus refunds they received, per realm.",
		"Event data cannot tell whose bytes a release freed. Leaked refunds come from owned-record events (exact) or replay attribution, and are only shown where available.",
	}
	return out, nil
}

type RealmReport struct {
	Realm         string          `json:"realm"`
	Registered    bool            `json:"registered"`
	Name          string          `json:"name"`
	Terms         json.RawMessage `json:"terms,omitempty"`
	TermsVersions int             `json:"terms_version"`
	Depositors    int64           `json:"depositors"`
	TotalLocked   int64           `json:"total_locked_ugnot"`
	MedianLocked  int64           `json:"median_locked_ugnot"`
	Leakage       *LeakageRow     `json:"leakage"`
	Chain         *ChainTotals    `json:"chain_totals,omitempty"`
	Grade         string          `json:"grade"`
	Score         float64         `json:"score"`
	Confidence    float64         `json:"confidence"`
	Findings      []Finding       `json:"findings"`
	Reclaims      int64           `json:"reclaims"`
}

type LeakageRow struct {
	TotalPaid      int64  `json:"total_paid_ugnot"`
	TotalRefunded  int64  `json:"total_refunded_ugnot"`
	RefundedBeyond int64  `json:"refunded_beyond_own_payments_ugnot"`
	NetCollectors  int64  `json:"net_collectors"`
	Provenance     string `json:"provenance"`
}

type ChainTotals struct {
	Height  int64  `json:"height"`
	Bytes   int64  `json:"storage_bytes"`
	Deposit int64  `json:"deposit_ugnot"`
	Status  string `json:"reconciliation"` // match | drift
	Drift   int64  `json:"drift_ugnot"`
}

type Finding struct {
	Rule       string  `json:"rule"`
	Severity   string  `json:"severity"`
	File       string  `json:"file"`
	Line       int     `json:"line"`
	Func       string  `json:"func"`
	Message    string  `json:"message"`
	Confidence float64 `json:"confidence"`
}

func (s *Store) Realm(ctx context.Context, realm string) (*RealmReport, error) {
	r := &RealmReport{Realm: realm, Grade: "?", Findings: []Finding{}}
	err := s.DB.QueryRow(ctx, `SELECT name, terms_json, terms_ver FROM registered_realm WHERE realm=$1`, realm).
		Scan(&r.Name, &r.Terms, &r.TermsVersions)
	if err == nil {
		r.Registered = true
	} else if err != pgx.ErrNoRows {
		return nil, err
	}
	_ = s.DB.QueryRow(ctx, `SELECT count(*) FILTER (WHERE net_locked>0), COALESCE(sum(GREATEST(net_locked,0)),0),
		COALESCE(percentile_disc(0.5) WITHIN GROUP (ORDER BY net_locked) FILTER (WHERE net_locked>0),0)
		FROM address_realm_balance WHERE realm=$1`, realm).Scan(&r.Depositors, &r.TotalLocked, &r.MedianLocked)

	var l LeakageRow
	if err := s.DB.QueryRow(ctx, `SELECT total_paid,total_refunded,refunded_beyond_own_payments,net_collectors
		FROM realm_leakage WHERE realm=$1`, realm).Scan(&l.TotalPaid, &l.TotalRefunded, &l.RefundedBeyond, &l.NetCollectors); err == nil {
		l.Provenance = FromEvents
		r.Leakage = &l
	}
	var ct ChainTotals
	if err := s.DB.QueryRow(ctx, `SELECT height,storage_bytes,deposit FROM realm_totals WHERE realm=$1 ORDER BY height DESC LIMIT 1`, realm).
		Scan(&ct.Height, &ct.Bytes, &ct.Deposit); err == nil {
		var sumEvents int64
		_ = s.DB.QueryRow(ctx, `SELECT COALESCE(sum(fee_delta),0) FROM deposit_event WHERE realm=$1 AND height<=$2 AND refund_to IS NULL`, realm, ct.Height).Scan(&sumEvents)
		ct.Drift = ct.Deposit - sumEvents
		ct.Status = "match"
		if ct.Drift != 0 {
			ct.Status = "drift"
		}
		r.Chain = &ct
	}
	_ = s.DB.QueryRow(ctx, `SELECT grade, score, confidence FROM grade_snapshot WHERE realm=$1 ORDER BY created_at DESC LIMIT 1`, realm).
		Scan(&r.Grade, &r.Score, &r.Confidence)
	frows, err := s.DB.Query(ctx, `SELECT rule,severity,file,line,COALESCE(func_name,''),message,confidence FROM analyzer_finding
		WHERE realm=$1 AND run_id=(SELECT run_id FROM analyzer_finding WHERE realm=$1 ORDER BY run_id DESC LIMIT 1)
		ORDER BY severity, file, line`, realm)
	if err == nil {
		r.Findings, _ = pgx.CollectRows(frows, func(row pgx.CollectableRow) (Finding, error) {
			var f Finding
			err := row.Scan(&f.Rule, &f.Severity, &f.File, &f.Line, &f.Func, &f.Message, &f.Confidence)
			return f, err
		})
		if r.Findings == nil {
			r.Findings = []Finding{}
		}
	}
	_ = s.DB.QueryRow(ctx, `SELECT count(*) FROM reclaim_action WHERE realm=$1 AND records>0`, realm).Scan(&r.Reclaims)
	return r, nil
}

type LeaderRow struct {
	Realm      string  `json:"realm"`
	Grade      string  `json:"grade"`
	Score      float64 `json:"score"`
	Confidence float64 `json:"confidence"`
	Registered bool    `json:"registered"`
	Locked     int64   `json:"total_locked_ugnot"`
	Depositors int64   `json:"depositors"`
}

func (s *Store) Leaderboard(ctx context.Context, limit int) ([]LeaderRow, error) {
	rows, err := s.DB.Query(ctx, `
		WITH latest AS (SELECT DISTINCT ON (realm) realm, grade, score, confidence FROM grade_snapshot ORDER BY realm, created_at DESC)
		SELECT l.realm, l.grade, l.score, l.confidence, (r.realm IS NOT NULL),
		       COALESCE((SELECT sum(GREATEST(net_locked,0)) FROM address_realm_balance b WHERE b.realm=l.realm),0),
		       COALESCE((SELECT count(*) FROM address_realm_balance b WHERE b.realm=l.realm AND net_locked>0),0)
		FROM latest l LEFT JOIN registered_realm r ON r.realm=l.realm
		ORDER BY l.score DESC, l.realm LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (LeaderRow, error) {
		var x LeaderRow
		err := r.Scan(&x.Realm, &x.Grade, &x.Score, &x.Confidence, &x.Registered, &x.Locked, &x.Depositors)
		return x, err
	})
}

type Stats struct {
	AsOfHeight     int64 `json:"as_of_height"`
	TotalLocked    int64 `json:"total_locked_ugnot"`
	Depositors     int64 `json:"depositors"`
	Realms         int64 `json:"realms_with_deposits"`
	RealmsGraded   int64 `json:"realms_graded"`
	Registered     int64 `json:"realms_registered"`
	ReclaimedBytes int64 `json:"reclaimed_est_bytes"`
	ReclaimedUgnot int64 `json:"reclaimed_ugnot"`
	Reclaims       int64 `json:"reclaims"`
}

// GlobalStats excludes team wallets (excluded_address) from usage metrics.
func (s *Store) GlobalStats(ctx context.Context) (*Stats, error) {
	st := &Stats{}
	st.AsOfHeight, _ = s.Checkpoint(ctx, "blocks")
	err := s.DB.QueryRow(ctx, `SELECT
		COALESCE((SELECT sum(fee_delta) FROM deposit_event WHERE refund_to IS NULL),0),
		(SELECT count(DISTINCT signer) FROM address_realm_balance WHERE net_locked>0 AND signer NOT IN (SELECT address FROM excluded_address)),
		(SELECT count(DISTINCT realm) FROM address_realm_balance WHERE net_locked>0),
		(SELECT count(DISTINCT realm) FROM grade_snapshot),
		(SELECT count(*) FROM registered_realm),
		COALESCE((SELECT sum(est_bytes) FROM reclaim_action WHERE usr NOT IN (SELECT address FROM excluded_address)),0),
		COALESCE((SELECT -sum(d.fee_delta) FROM deposit_event d JOIN reclaim_action a ON a.tx_hash=d.tx_hash AND a.realm=d.realm
		          WHERE d.fee_delta<0 AND a.usr NOT IN (SELECT address FROM excluded_address)),0),
		(SELECT count(*) FROM reclaim_action WHERE records>0 AND usr NOT IN (SELECT address FROM excluded_address))`).
		Scan(&st.TotalLocked, &st.Depositors, &st.Realms, &st.RealmsGraded, &st.Registered, &st.ReclaimedBytes, &st.ReclaimedUgnot, &st.Reclaims)
	return st, err
}

// SaveFindings stores an analyzer run for one realm.
func (s *Store) SaveFindings(ctx context.Context, runID, realm string, fs []Finding, grade string, score, conf float64, height int64, reportHash string) error {
	return pgx.BeginFunc(ctx, s.DB, func(q pgx.Tx) error {
		for _, f := range fs {
			if _, err := q.Exec(ctx, `INSERT INTO analyzer_finding (realm,run_id,rule,severity,file,line,func_name,message,confidence)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
				realm, runID, f.Rule, f.Severity, f.File, f.Line, f.Func, f.Message, f.Confidence); err != nil {
				return err
			}
		}
		_, err := q.Exec(ctx, `INSERT INTO grade_snapshot (run_id,realm,height,grade,score,confidence,report_hash)
			VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (run_id,realm) DO UPDATE SET grade=EXCLUDED.grade, score=EXCLUDED.score`,
			runID, realm, height, grade, score, conf, reportHash)
		return err
	})
}

// LeakageRatio returns refunded-beyond-own-payments / total paid for a realm (0 if unknown).
func (s *Store) LeakageRatio(ctx context.Context, realm string) (float64, bool) {
	var paid, beyond int64
	if err := s.DB.QueryRow(ctx, `SELECT total_paid, refunded_beyond_own_payments FROM realm_leakage WHERE realm=$1`, realm).
		Scan(&paid, &beyond); err != nil || paid == 0 {
		return 0, false
	}
	return float64(beyond) / float64(paid), true
}

func max64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
