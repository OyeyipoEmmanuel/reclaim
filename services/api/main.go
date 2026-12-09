// Command api serves Reclaim's public read API (REST, CORS-enabled, rate-limited).
//
//	GET  /v1/stats                       chain-wide counters
//	GET  /v1/address/{addr}              scanner payload
//	GET  /v1/address/{addr}/reclaimable  live reclaimable records (from the registry, on-chain)
//	GET  /v1/realm/{path...}             realm report card
//	GET  /v1/index?limit=N               Fair Realm Index leaderboard
//	GET  /v1/badge/{path...}             "Deposit-Fair" SVG badge
//	GET  /v1/source/{path...}            on-chain source file (for findings with line links)
//	POST /v1/alerts                      subscribe to alerts
//	DELETE /v1/alerts/{id}               unsubscribe
//	GET  /v1/openapi.json                API description
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"reclaim/internal/chain"
	"reclaim/internal/store"
)

type server struct {
	db       *store.Store
	rpc      *chain.RPC
	registry string
	log      *slog.Logger
	limiter  *limiter
}

func main() {
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))
	ctx := context.Background()
	db, err := store.Open(ctx, env("DATABASE_URL", "postgres://reclaim:reclaim@localhost:5432/reclaim?sslmode=disable"))
	if err != nil {
		log.Error("db", "err", err)
		os.Exit(1)
	}
	if err := db.Migrate(ctx); err != nil {
		log.Error("migrate", "err", err)
		os.Exit(1)
	}
	s := &server{
		db:       db,
		rpc:      chain.NewRPC(env("RPC_URL", "http://127.0.0.1:26657")),
		registry: env("REGISTRY_PATH", "gno.land/r/nym-deleo123/reclaim/registry"),
		log:      log,
		limiter:  newLimiter(envInt("RATE_PER_MIN", 120)),
	}
	addr := env("ADDR", ":8080")
	log.Info("listening", "addr", addr)
	srv := &http.Server{Addr: addr, Handler: s.routes(), ReadHeaderTimeout: 10 * time.Second}
	if err := srv.ListenAndServe(); err != nil {
		log.Error("serve", "err", err)
	}
}

func (s *server) routes() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /v1/healthz", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, 200, map[string]string{"ok": "true"}) })
	m.HandleFunc("GET /v1/stats", s.stats)
	m.HandleFunc("GET /v1/address/{addr}", s.address)
	m.HandleFunc("GET /v1/address/{addr}/reclaimable", s.reclaimable)
	m.HandleFunc("GET /v1/realm/{path...}", s.realm)
	m.HandleFunc("GET /v1/index", s.index)
	m.HandleFunc("GET /v1/badge/{path...}", s.badge)
	m.HandleFunc("GET /v1/source/{path...}", s.source)
	m.HandleFunc("POST /v1/alerts", s.subscribe)
	m.HandleFunc("DELETE /v1/alerts/{id}", s.unsubscribe)
	m.HandleFunc("GET /v1/openapi.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(openAPI))
	})
	return s.middleware(m)
}

func (s *server) middleware(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if !s.limiter.allow(clientIP(r)) {
			writeErr(w, http.StatusTooManyRequests, errors.New("rate limit exceeded"))
			return
		}
		start := time.Now()
		h.ServeHTTP(w, r)
		s.log.Debug("req", "path", r.URL.Path, "dur", time.Since(start))
	})
}

var addrRe = regexp.MustCompile(`^g1[02-9ac-hj-np-z]{38}$`)
var pathRe = regexp.MustCompile(`^[a-z0-9.\-]+\.[a-z]{2,}/[a-z]/[a-zA-Z0-9_./~\-]+$`)

func (s *server) stats(w http.ResponseWriter, r *http.Request) {
	st, err := s.db.GlobalStats(r.Context())
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	cache(w, 30)
	writeJSON(w, 200, st)
}

func (s *server) address(w http.ResponseWriter, r *http.Request) {
	a := r.PathValue("addr")
	if !addrRe.MatchString(a) {
		writeErr(w, 400, errors.New("not a g1 address"))
		return
	}
	scan, err := s.db.ScanAddress(r.Context(), a)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	cache(w, 10)
	writeJSON(w, 200, scan)
}

// reclaimable asks the registry on-chain (exact, current state) rather than the DB.
func (s *server) reclaimable(w http.ResponseWriter, r *http.Request) {
	a := r.PathValue("addr")
	if !addrRe.MatchString(a) {
		writeErr(w, 400, errors.New("not a g1 address"))
		return
	}
	out, err := s.rpc.Eval(r.Context(), s.registry, `ReclaimableJSON(address("`+a+`"))`)
	if err != nil {
		writeErr(w, 502, err)
		return
	}
	h, _ := s.rpc.Height(r.Context())
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"height":` + strconv.FormatInt(h, 10) + `,"provenance":"chain-query","realms":` + chain.UnquoteEval(out) + `}`))
}

func (s *server) realm(w http.ResponseWriter, r *http.Request) {
	p := r.PathValue("path")
	if !pathRe.MatchString(p) {
		writeErr(w, 400, errors.New("not a package path"))
		return
	}
	rep, err := s.db.Realm(r.Context(), p)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	cache(w, 30)
	writeJSON(w, 200, rep)
}

func (s *server) index(w http.ResponseWriter, r *http.Request) {
	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit < 1 || limit > 1000 {
		limit = 200
	}
	rows, err := s.db.Leaderboard(r.Context(), limit)
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	if rows == nil {
		rows = []store.LeaderRow{}
	}
	cache(w, 60)
	writeJSON(w, 200, map[string]any{"realms": rows})
}

func (s *server) badge(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimSuffix(r.PathValue("path"), ".svg")
	grade := "?"
	if pathRe.MatchString(p) {
		if rep, err := s.db.Realm(r.Context(), p); err == nil {
			grade = rep.Grade
		}
	}
	w.Header().Set("Content-Type", "image/svg+xml")
	cache(w, 300)
	_, _ = w.Write([]byte(badgeSVG(grade)))
}

func (s *server) source(w http.ResponseWriter, r *http.Request) {
	p := r.PathValue("path")
	if !pathRe.MatchString(strings.TrimSuffix(p, "/")) {
		writeErr(w, 400, errors.New("not a package path"))
		return
	}
	src, err := s.rpc.File(r.Context(), p)
	if err != nil {
		writeErr(w, 404, err)
		return
	}
	cache(w, 300)
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write([]byte(src))
}

type subscription struct {
	Address string   `json:"address"`
	Channel string   `json:"channel"`
	Target  string   `json:"target"`
	Kinds   []string `json:"kinds"`
}

var validKinds = map[string]bool{"foreign_release": true, "expiring": true, "terms_changed": true, "grade_dropped": true}

func (s *server) subscribe(w http.ResponseWriter, r *http.Request) {
	var sub subscription
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&sub); err != nil {
		writeErr(w, 400, err)
		return
	}
	if !addrRe.MatchString(sub.Address) {
		writeErr(w, 400, errors.New("not a g1 address"))
		return
	}
	switch sub.Channel {
	case "telegram", "discord", "email", "webhook":
	default:
		writeErr(w, 400, errors.New("channel must be telegram, discord, email or webhook"))
		return
	}
	if sub.Target == "" || len(sub.Target) > 500 {
		writeErr(w, 400, errors.New("bad target"))
		return
	}
	if (sub.Channel == "discord" || sub.Channel == "webhook") && !strings.HasPrefix(sub.Target, "https://") {
		writeErr(w, 400, errors.New("webhook targets must be https URLs"))
		return
	}
	if len(sub.Kinds) == 0 {
		sub.Kinds = []string{"foreign_release", "expiring", "terms_changed", "grade_dropped"}
	}
	for _, k := range sub.Kinds {
		if !validKinds[k] {
			writeErr(w, 400, errors.New("unknown alert kind "+k))
			return
		}
	}
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	id := hex.EncodeToString(b)
	h, _ := s.db.Checkpoint(r.Context(), "blocks")
	if _, err := s.db.DB.Exec(r.Context(), `INSERT INTO alert_subscription (id,address,channel,target,kinds,last_height) VALUES ($1,$2,$3,$4,$5,$6)`,
		id, sub.Address, sub.Channel, sub.Target, sub.Kinds, h); err != nil {
		writeErr(w, 500, err)
		return
	}
	writeJSON(w, 201, map[string]string{"id": id, "note": "Keep this id: it is the only way to unsubscribe (DELETE /v1/alerts/{id})."})
}

func (s *server) unsubscribe(w http.ResponseWriter, r *http.Request) {
	tag, err := s.db.DB.Exec(r.Context(), `DELETE FROM alert_subscription WHERE id=$1`, r.PathValue("id"))
	if err != nil {
		writeErr(w, 500, err)
		return
	}
	if tag.RowsAffected() == 0 {
		writeErr(w, 404, errors.New("no such subscription"))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------- helpers

func badgeSVG(grade string) string {
	color := map[string]string{"A": "#1a7f37", "B": "#4c9a2a", "C": "#b08800", "D": "#d1660f", "E": "#cf3a24", "F": "#a40e26"}[grade]
	label := "Deposit-Fair " + grade
	if grade == "A" || grade == "B" {
		label = "Deposit-Fair ✓ " + grade
	}
	if color == "" {
		color, label = "#6e7781", "Deposit-Fair ?"
	}
	return `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="20" role="img" aria-label="Reclaim: ` + label + `">` +
		`<rect width="58" height="20" fill="#24292f"/><rect x="58" width="92" height="20" fill="` + color + `"/>` +
		`<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">` +
		`<text x="8" y="14">Reclaim</text><text x="66" y="14">` + label + `</text></g></svg>`
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, err error) {
	writeJSON(w, code, map[string]string{"error": err.Error()})
}

func cache(w http.ResponseWriter, sec int) {
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(sec))
}

func clientIP(r *http.Request) string {
	if f := r.Header.Get("Fly-Client-IP"); f != "" {
		return f
	}
	if f := r.Header.Get("X-Forwarded-For"); f != "" {
		return strings.TrimSpace(strings.Split(f, ",")[0])
	}
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

// limiter is a fixed-window per-IP limiter (in memory; put Redis in front for multi-instance).
type limiter struct {
	mu     sync.Mutex
	perMin int
	window int64
	counts map[string]int
}

func newLimiter(perMin int) *limiter { return &limiter{perMin: perMin, counts: map[string]int{}} }

func (l *limiter) allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now().Unix() / 60
	if now != l.window {
		l.window, l.counts = now, map[string]int{}
	}
	l.counts[ip]++
	return l.counts[ip] <= l.perMin
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func envInt(k string, def int) int {
	if n, err := strconv.Atoi(os.Getenv(k)); err == nil && n > 0 {
		return n
	}
	return def
}
