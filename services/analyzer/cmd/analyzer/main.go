// Command analyzer grades every realm on chain and produces a Fair Realm Index run:
//   - findings + grades saved to Postgres (served by the API)
//   - a canonical JSON report written to REPORT_DIR/<run>.json
//   - its sha256, and the gnokey command to publish the snapshot on-chain
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"reclaim/internal/chain"
	"reclaim/internal/store"
	"reclaim/services/analyzer"
)

type realmReport struct {
	Realm    string             `json:"realm"`
	Grade    analyzer.Grade     `json:"grade"`
	Findings []analyzer.Finding `json:"findings"`
	Terms    *bool              `json:"declared_terms_fair,omitempty"`
	Leakage  *float64           `json:"leakage_ratio,omitempty"`
}

type report struct {
	RunID       string        `json:"run_id"`
	Height      int64         `json:"height"`
	Methodology string        `json:"methodology"`
	Realms      []realmReport `json:"realms"`
}

func main() {
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	ctx := context.Background()
	rpc := chain.NewRPC(env("RPC_URL", "http://127.0.0.1:26657"))
	registry := env("REGISTRY_PATH", "gno.land/r/nym-deleo123/reclaim/registry")
	indexPath := env("INDEX_PATH", "gno.land/r/nym-deleo123/reclaim/index")
	reportDir := env("REPORT_DIR", "reports")
	reportBase := env("REPORT_BASE_URL", "")
	prefix := env("REALM_PREFIX", "gno.land/r/")
	// Pause between realms so a full run doesn't flood a shared public node.
	delay, _ := time.ParseDuration(env("REALM_DELAY", "0s"))

	var db *store.Store
	if dsn := os.Getenv("DATABASE_URL"); dsn != "" {
		var err error
		if db, err = store.Open(ctx, dsn); err != nil {
			log.Error("db", "err", err)
			os.Exit(1)
		}
	}

	height, err := rpc.Height(ctx)
	if err != nil {
		log.Error("rpc", "err", err)
		os.Exit(1)
	}
	paths, err := rpc.Paths(ctx, prefix, 10000)
	if err != nil {
		log.Error("qpaths", "err", err)
		os.Exit(1)
	}
	sort.Strings(paths)

	rep := report{
		RunID:       time.Now().UTC().Format("20060102T150405Z"),
		Height:      height,
		Methodology: "docs/analyzer-rules.md (grades = declared terms + static analysis + event-derived leakage)",
	}
	for i, p := range paths {
		if i > 0 && delay > 0 {
			time.Sleep(delay)
		}
		files, err := analyzer.FetchOnChain(ctx, rpc, p)
		if err != nil || len(files) == 0 {
			log.Warn("skip", "realm", p, "err", err)
			continue
		}
		res := analyzer.Analyze(p, files)
		in := analyzer.GradeInput{Result: res, TermsFair: analyzer.DeclaredTerms(ctx, rpc, registry, p)}
		if db != nil {
			if r, ok := db.LeakageRatio(ctx, p); ok {
				in.LeakageRatio = &r
			}
		}
		g := analyzer.ComputeGrade(in)
		rep.Realms = append(rep.Realms, realmReport{Realm: p, Grade: g, Findings: res.Findings, Terms: in.TermsFair, Leakage: in.LeakageRatio})
		log.Info("graded", "realm", p, "grade", g.Letter, "score", g.Score)
	}

	body, _ := json.MarshalIndent(rep, "", "  ")
	sum := sha256.Sum256(body)
	hash := hex.EncodeToString(sum[:])
	_ = os.MkdirAll(reportDir, 0o755)
	file := filepath.Join(reportDir, rep.RunID+".json")
	if err := os.WriteFile(file, body, 0o644); err != nil {
		log.Error("write report", "err", err)
		os.Exit(1)
	}

	if db != nil {
		for _, r := range rep.Realms {
			fs := make([]store.Finding, 0, len(r.Findings))
			for _, f := range r.Findings {
				fs = append(fs, store.Finding(f))
			}
			if err := db.SaveFindings(ctx, rep.RunID, r.Realm, fs, r.Grade.Letter, r.Grade.Score, r.Grade.Confidence, height, hash); err != nil {
				log.Warn("save", "realm", r.Realm, "err", err)
			}
		}
	}

	var grades []string
	for _, r := range rep.Realms {
		grades = append(grades, fmt.Sprintf("%s=%s:%d", r.Realm, r.Grade.Letter, int(r.Grade.Score)))
	}
	url := ""
	if reportBase != "" {
		url = strings.TrimRight(reportBase, "/") + "/" + rep.RunID + ".json"
	}
	fmt.Printf("report: %s\nsha256: %s\n\nPublish on-chain (publisher key):\n", file, hash)
	// Grades are split into chunks of 100 to stay under tx-size limits.
	for i := 0; i < len(grades); i += 100 {
		end := min(i+100, len(grades))
		fmt.Printf("gnokey maketx call -pkgpath %s -func Publish -args %q -args %d -args %s -args %q -args %q -args %q -gas-fee 1000000ugnot -gas-wanted 50000000 -broadcast -chainid $CHAIN_ID -remote $RPC $KEY\n",
			indexPath, fmt.Sprintf("%s-%d", rep.RunID, i/100), height, hash, url, "reclaim analyzer v1", strings.Join(grades[i:end], ";"))
	}
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
