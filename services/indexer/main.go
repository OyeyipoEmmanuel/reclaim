// Command indexer builds Reclaim's deposit ledger from chain events.
//
//	RPC_URL=http://127.0.0.1:26657 TXINDEXER_URL=http://127.0.0.1:8546/graphql/query \
//	DATABASE_URL=postgres://reclaim:reclaim@localhost:5432/reclaim?sslmode=disable \
//	go run ./services/indexer
//
// It backfills from START_HEIGHT (default 1) and then follows the chain. Every
// batch is written in one DB transaction together with its checkpoint, so a
// restart resumes exactly where it stopped (idempotent).
package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"reclaim/internal/chain"
	"reclaim/internal/store"
)

const checkpointID = "blocks"

// Params sampled by height (storage price, restricted denoms, default deposit).
var paramKeys = []string{"vm:p:storage_price", "vm:p:default_deposit", "bank:p:restricted_denoms"}

func main() {
	log := slog.New(slog.NewTextHandler(os.Stdout, nil))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	rpc := chain.NewRPC(env("RPC_URL", "http://127.0.0.1:26657"))
	txi := chain.NewTxIndexer(env("TXINDEXER_URL", "http://127.0.0.1:8546/graphql/query"))
	db, err := store.Open(ctx, env("DATABASE_URL", "postgres://reclaim:reclaim@localhost:5432/reclaim?sslmode=disable"))
	if err != nil {
		log.Error("db", "err", err)
		os.Exit(1)
	}
	if err := db.Migrate(ctx); err != nil {
		log.Error("migrate", "err", err)
		os.Exit(1)
	}
	ix := &Indexer{rpc: rpc, txi: txi, db: db, log: log,
		batch: envInt("BATCH_BLOCKS", 200), start: int64(envInt("START_HEIGHT", 1))}
	ix.Run(ctx)
}

type Indexer struct {
	rpc   *chain.RPC
	txi   *chain.TxIndexer
	db    *store.Store
	log   *slog.Logger
	batch int
	start int64

	lastReconcile time.Time
	reconciledTo  int64
	unsampled     []string // realms whose vm/qstorage total is still to be read
}

func (ix *Indexer) Run(ctx context.Context) {
	for ctx.Err() == nil {
		caughtUp, err := ix.step(ctx)
		if err != nil {
			ix.log.Warn("step failed, retrying", "err", err)
			sleep(ctx, 5*time.Second)
			continue
		}
		if time.Since(ix.lastReconcile) > time.Minute {
			ix.reconcile(ctx)
		}
		if caughtUp {
			sleep(ctx, 3*time.Second)
		}
	}
}

// step indexes one batch. Returns true when caught up with the head.
func (ix *Indexer) step(ctx context.Context) (bool, error) {
	done, err := ix.db.Checkpoint(ctx, checkpointID)
	if err != nil {
		return false, err
	}
	if done < ix.start-1 {
		done = ix.start - 1
	}
	head, err := ix.rpc.Height(ctx)
	if err != nil {
		return false, err
	}
	// The tx-indexer trails the node. Only read blocks it has stored, or a
	// lagging block reads as empty and is checkpointed past for good.
	stored, err := ix.txi.LatestHeight(ctx)
	if err != nil {
		return false, err
	}
	if stored < head {
		head = stored
	}
	if done >= head {
		return true, nil
	}
	from := done + 1
	to := from + int64(ix.batch) - 1
	if to > head {
		to = head
	}
	txs, err := ix.txi.Range(ctx, from, to)
	if err != nil {
		return false, err
	}
	if err := ix.db.SaveBatch(ctx, txs, checkpointID, to); err != nil {
		return false, err
	}
	ix.log.Info("indexed", "from", from, "to", to, "txs", len(txs), "head", head)
	return to >= head, nil
}

// sampleBudget caps how long one reconcile reads realm totals. After a restart
// every realm is due, and a slow node must not hold up indexing meanwhile.
const sampleBudget = 20 * time.Second

// reconcile refreshes the materialized views, then samples params and
// vm/qstorage for realms touched since the last run.
func (ix *Indexer) reconcile(ctx context.Context) {
	ix.lastReconcile = time.Now()
	h, err := ix.db.Checkpoint(ctx, checkpointID)
	if err != nil {
		return
	}
	if err := ix.db.RefreshViews(ctx); err != nil {
		ix.log.Warn("refresh views", "err", err)
	}
	for _, k := range paramKeys {
		if v, err := ix.rpc.Param(ctx, k); err == nil {
			_ = ix.db.SaveParam(ctx, k, h, v)
		}
	}
	realms, err := ix.db.TouchedRealms(ctx, ix.reconciledTo)
	if err == nil {
		ix.unsampled = append(ix.unsampled, realms...)
		ix.reconciledTo = h
	}
	for until := time.Now().Add(sampleBudget); len(ix.unsampled) > 0 && time.Now().Before(until) && ctx.Err() == nil; {
		r := ix.unsampled[0]
		ix.unsampled = ix.unsampled[1:]
		rs, err := ix.rpc.Storage(ctx, r)
		if err != nil {
			ix.log.Debug("qstorage", "realm", r, "err", err)
			continue
		}
		_ = ix.db.SaveRealmTotals(ctx, r, h, rs)
	}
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

func sleep(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}
