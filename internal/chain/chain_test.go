package chain

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

func TestDecodeTypedEvent(t *testing.T) {
	cases := []struct {
		raw        string
		kind       string
		bytes, fee int64
	}{
		{`{"@type":"/tm.StorageDepositEvent","bytes_delta":"1234","fee_delta":{"denom":"ugnot","amount":"123400"},"pkg_path":"gno.land/r/x"}`, "StorageDepositEvent", 1234, 123400},
		{`{"@type":"/tm.StorageDepositEvent","bytes_delta":1234,"fee_delta":"123400ugnot","pkg_path":"gno.land/r/x"}`, "StorageDepositEvent", 1234, 123400},
		{`{"@type":"/tm.StorageUnlockEvent","bytes_delta":"-1000","fee_refund":"100000ugnot","pkg_path":"gno.land/r/x","refund_withheld":false}`, "StorageUnlockEvent", -1000, -100000},
		{`"{\"bytes_delta\":5,\"fee_refund\":\"500ugnot\",\"pkg_path\":\"gno.land/r/x\"}"`, "StorageUnlockEvent", -5, -500},
	}
	for _, c := range cases {
		e, ok := DecodeTypedEvent([]byte(c.raw))
		if !ok || e.Kind != c.kind || e.PkgPath != "gno.land/r/x" {
			t.Fatalf("decode %s: ok=%v kind=%s path=%s", c.raw, ok, e.Kind, e.PkgPath)
		}
		tx := Tx{Events: []Event{e}}
		d := tx.DepositEvents()
		if len(d) != 1 || d[0].BytesDelta != c.bytes || d[0].FeeDelta != c.fee {
			t.Fatalf("deposit %s: %+v", c.raw, d)
		}
	}
}

func TestParseStorage(t *testing.T) {
	for in, want := range map[string]RealmStorage{
		`{"storage":"5000","deposit":"500000"}`: {5000, 500000},
		`storage: 5000, deposit: 500000ugnot`:   {5000, 500000},
	} {
		got, err := ParseStorage(in)
		if err != nil || got != want {
			t.Fatalf("%s: %+v %v", in, got, err)
		}
	}
}

func TestGoldenFixture(t *testing.T) {
	raw, err := os.ReadFile("../../testdata/txindexer_refunds.json")
	if err != nil {
		t.Skip("fixture missing")
	}
	txs, err := ParseTxIndexerJSON(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(txs) != 3 {
		t.Fatalf("want 3 txs, got %d", len(txs))
	}
	// tx0: alice locks; tx1: moderator deletes alice's post and is refunded.
	if d := txs[0].DepositEvents(); len(d) != 1 || d[0].FeeDelta <= 0 || txs[0].Signer != "g1alice" {
		t.Fatalf("tx0: %+v signer=%s", d, txs[0].Signer)
	}
	if d := txs[1].DepositEvents(); len(d) != 1 || d[0].FeeDelta >= 0 || txs[1].Signer != "g1mod" {
		t.Fatalf("tx1: %+v signer=%s", d, txs[1].Signer)
	}
	if len(txs[2].GnoEvents("ReclaimRecordReleased")) != 1 {
		t.Fatal("tx2 should carry a ReclaimRecordReleased event")
	}
}

// A real response from tx-indexer v1.5.1 against a local node: one
// registration and two posts on fairbook. Deposits arrive as typed events.
func TestLiveTxIndexerFixture(t *testing.T) {
	raw, err := os.ReadFile("../../testdata/txindexer_live_v151.json")
	if err != nil {
		t.Fatal(err)
	}
	txs, err := ParseTxIndexerJSON(raw)
	if err != nil {
		t.Fatal(err)
	}
	if len(txs) != 3 {
		t.Fatalf("want 3 txs, got %d", len(txs))
	}
	var locks int
	for _, tx := range txs {
		if tx.Signer != "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" {
			t.Errorf("signer = %q", tx.Signer)
		}
		for _, d := range tx.DepositEvents() {
			if d.FeeDelta <= 0 || d.BytesDelta <= 0 {
				t.Errorf("bad lock %+v", d)
			}
			locks++
		}
	}
	if locks != 4 { // registration locks in registry + fairbook; each post locks in fairbook
		t.Fatalf("want 4 deposit locks, got %d", locks)
	}
}

func TestLatestHeight(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"data":{"latestBlockHeight":22}}`))
	}))
	defer srv.Close()
	h, err := NewTxIndexer(srv.URL).LatestHeight(context.Background())
	if err != nil || h != 22 {
		t.Fatalf("got %d, %v; want 22", h, err)
	}
}
