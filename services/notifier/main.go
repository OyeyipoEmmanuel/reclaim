// Command notifier sends opt-in alerts (Telegram, Discord, email, webhook):
//
//	foreign_release  someone else freed bytes in a realm where you hold deposits
//	expiring         your owned records expire within 24 hours
//	terms_changed    a realm you use changed its Deposit Terms
//	grade_dropped    a realm you use dropped a Fair Realm Index grade
//
// Env: DATABASE_URL, TELEGRAM_BOT_TOKEN, RESEND_API_KEY, EMAIL_FROM, WEB_URL.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"reclaim/internal/store"
)

type sub struct {
	ID, Address, Channel, Target string
	Kinds                        []string
	LastHeight                   int64
}

type alert struct {
	Kind  string `json:"kind"`
	Realm string `json:"realm"`
	Text  string `json:"text"`
}

func main() {
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))
	ctx := context.Background()
	db, err := store.Open(ctx, env("DATABASE_URL", "postgres://reclaim:reclaim@localhost:5432/reclaim?sslmode=disable"))
	if err != nil {
		log.Error("db", "err", err)
		os.Exit(1)
	}
	n := &notifier{db: db, log: log, http: &http.Client{Timeout: 15 * time.Second}, web: env("WEB_URL", "http://localhost:3000")}
	for {
		if err := n.tick(ctx); err != nil {
			log.Warn("tick", "err", err)
		}
		time.Sleep(time.Minute)
	}
}

type notifier struct {
	db   *store.Store
	log  *slog.Logger
	http *http.Client
	web  string
}

func (n *notifier) tick(ctx context.Context) error {
	head, err := n.db.Checkpoint(ctx, "blocks")
	if err != nil {
		return err
	}
	rows, err := n.db.DB.Query(ctx, `SELECT id,address,channel,target,kinds,last_height FROM alert_subscription WHERE last_height < $1`, head)
	if err != nil {
		return err
	}
	var subs []sub
	for rows.Next() {
		var s sub
		if err := rows.Scan(&s.ID, &s.Address, &s.Channel, &s.Target, &s.Kinds, &s.LastHeight); err != nil {
			rows.Close()
			return err
		}
		subs = append(subs, s)
	}
	rows.Close()
	for _, s := range subs {
		alerts, err := n.collect(ctx, s, head)
		if err != nil {
			n.log.Warn("collect", "sub", s.ID, "err", err)
			continue
		}
		delivered := true
		for _, a := range alerts {
			if err := n.deliver(ctx, s, a); err != nil {
				n.log.Warn("deliver", "sub", s.ID, "channel", s.Channel, "err", err)
				delivered = false
				break
			}
		}
		if delivered {
			_, _ = n.db.DB.Exec(ctx, `UPDATE alert_subscription SET last_height=$2 WHERE id=$1`, s.ID, head)
		}
	}
	return nil
}

func has(kinds []string, k string) bool {
	for _, x := range kinds {
		if x == k {
			return true
		}
	}
	return false
}

func (n *notifier) collect(ctx context.Context, s sub, head int64) ([]alert, error) {
	var out []alert
	q := func(kind, sql string, args ...any) error {
		rows, err := n.db.DB.Query(ctx, sql, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var realm, text string
			if err := rows.Scan(&realm, &text); err != nil {
				return err
			}
			out = append(out, alert{Kind: kind, Realm: realm, Text: text})
		}
		return rows.Err()
	}
	if has(s.Kinds, "foreign_release") {
		// Event-derived: an unlock signed by someone else in a realm where you hold a positive net position.
		if err := q("foreign_release", `
			SELECT d.realm, d.signer || ' freed ' || (-d.bytes_delta) || ' bytes and received ' || (-d.fee_delta) || ' ugnot'
			FROM deposit_event d JOIN address_realm_balance b ON b.realm=d.realm AND b.signer=$1 AND b.net_locked>0
			WHERE d.fee_delta<0 AND d.signer<>$1 AND d.height>$2 AND d.height<=$3 LIMIT 20`, s.Address, s.LastHeight, head); err != nil {
			return nil, err
		}
	}
	if has(s.Kinds, "expiring") {
		if err := q("expiring", `
			SELECT realm, 'Record ' || record_id || ' expires at ' || to_char(to_timestamp(expires_at) AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI') || ' UTC. Release it before the grace period ends to get your deposit back.'
			FROM owned_record WHERE owner=$1 AND status IN ('live','hidden') AND expires_at IS NOT NULL
			  AND expires_at BETWEEN extract(epoch from now()) AND extract(epoch from now()) + 86400 LIMIT 20`, s.Address); err != nil {
			return nil, err
		}
	}
	if has(s.Kinds, "terms_changed") {
		if err := q("terms_changed", `
			SELECT r.realm, 'Deposit Terms changed to version ' || r.terms_ver || '. Your existing records keep the terms they were written under.'
			FROM registered_realm r JOIN address_realm_balance b ON b.realm=r.realm AND b.signer=$1 AND b.net_locked>0
			WHERE r.updated_h>$2 AND r.updated_h<=$3 AND r.updated_h<>r.registered_h`, s.Address, s.LastHeight, head); err != nil {
			return nil, err
		}
	}
	if has(s.Kinds, "grade_dropped") {
		if err := q("grade_dropped", `
			WITH ranked AS (SELECT realm, grade, height, row_number() OVER (PARTITION BY realm ORDER BY created_at DESC) rn FROM grade_snapshot)
			SELECT a.realm, 'Grade dropped from ' || b.grade || ' to ' || a.grade
			FROM ranked a JOIN ranked b ON a.realm=b.realm AND a.rn=1 AND b.rn=2
			JOIN address_realm_balance x ON x.realm=a.realm AND x.signer=$1 AND x.net_locked>0
			WHERE a.grade > b.grade AND a.height>$2`, s.Address, s.LastHeight); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (n *notifier) deliver(ctx context.Context, s sub, a alert) error {
	link := n.web + "/realm/" + a.Realm
	text := fmt.Sprintf("Reclaim alert (%s)\n%s\n%s\n%s", strings.ReplaceAll(a.Kind, "_", " "), a.Realm, a.Text, link)
	switch s.Channel {
	case "telegram":
		tok := os.Getenv("TELEGRAM_BOT_TOKEN")
		if tok == "" {
			return fmt.Errorf("TELEGRAM_BOT_TOKEN not set")
		}
		return n.post(ctx, "https://api.telegram.org/bot"+tok+"/sendMessage", map[string]any{"chat_id": s.Target, "text": text}, nil)
	case "discord":
		return n.post(ctx, s.Target, map[string]any{"content": text}, nil)
	case "webhook":
		return n.post(ctx, s.Target, map[string]any{"address": s.Address, "alert": a, "link": link}, nil)
	case "email":
		key := os.Getenv("RESEND_API_KEY")
		if key == "" {
			return fmt.Errorf("RESEND_API_KEY not set")
		}
		return n.post(ctx, "https://api.resend.com/emails", map[string]any{
			"from":    env("EMAIL_FROM", "Reclaim <alerts@example.com>"),
			"to":      []string{s.Target},
			"subject": "Reclaim: " + strings.ReplaceAll(a.Kind, "_", " ") + " in " + a.Realm,
			"text":    text + "\n\nUnsubscribe: " + n.web + "/alerts?unsubscribe=" + url.QueryEscape(s.ID),
		}, map[string]string{"Authorization": "Bearer " + key})
	}
	return fmt.Errorf("unknown channel %s", s.Channel)
}

func (n *notifier) post(ctx context.Context, u string, body any, headers map[string]string) error {
	b, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, bytes.NewReader(b))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := n.http.Do(req)
	if err != nil {
		return err
	}
	res.Body.Close()
	if res.StatusCode >= 300 {
		return fmt.Errorf("%s: HTTP %d", u, res.StatusCode)
	}
	return nil
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
