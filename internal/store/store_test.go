package store

import (
	"os"
	"testing"

	"reclaim/internal/chain"
)

func TestRecordRealmFromLiveTxs(t *testing.T) {
	raw, err := os.ReadFile("../../testdata/txindexer_live_v151.json")
	if err != nil {
		t.Fatal(err)
	}
	txs, err := chain.ParseTxIndexerJSON(raw)
	if err != nil {
		t.Fatal(err)
	}
	// tx 0 is RegisterWithReclaim (no owned events); txs 1,2 are AddPost.
	for _, tx := range txs[1:] {
		if got := RecordRealm(&tx); got != "gno.land/r/nym-deleo123/reclaim/demo/fairbook" {
			t.Fatalf("RecordRealm = %q", got)
		}
	}
}

func TestRecordRealmThroughRegistry(t *testing.T) {
	tx := chain.Tx{
		Calls: []chain.Call{{PkgPath: "gno.land/r/nym-deleo123/reclaim/registry", Func: "ReclaimFrom"}},
		Events: []chain.Event{
			{Kind: "StorageUnlockEvent", PkgPath: "gno.land/r/nym-deleo123/reclaim/demo/fairbook", Attrs: map[string]string{"bytes_delta": "-3361", "fee_refund": "336100ugnot"}},
			{Kind: "StorageDepositEvent", PkgPath: "gno.land/r/nym-deleo123/reclaim/registry", Attrs: map[string]string{"bytes_delta": "35", "fee_delta": "3500ugnot"}},
		},
	}
	if got := RecordRealm(&tx); got != "gno.land/r/nym-deleo123/reclaim/demo/fairbook" {
		t.Fatalf("RecordRealm = %q", got)
	}
}
