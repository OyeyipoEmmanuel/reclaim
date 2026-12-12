package chain

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

// TxIndexer queries a gnolang/tx-indexer GraphQL endpoint.
type TxIndexer struct {
	URL  string // e.g. http://localhost:8546/graphql/query
	HTTP *http.Client
}

func NewTxIndexer(u string) *TxIndexer {
	return &TxIndexer{URL: u, HTTP: &http.Client{Timeout: 60 * time.Second}}
}

// The query uses the tx-indexer "transactions(filter:)" API. Checked against a
// live tx-indexer v1.5.1 (ghcr.io/gnolang/tx-indexer) by introspection: storage
// deposits arrive as the typed StorageDepositEvent / StorageUnlockEvent union
// members. Older indexers return them as UnknownEvent with amino JSON in
// `value`; both forms are handled.
const txQuery = `query ($from: Int!, $to: Int!) {
  transactions(filter: { from_block_height: $from, to_block_height: $to }) {
    index
    hash
    success
    block_height
    gas_used
    messages {
      typeUrl
      value {
        __typename
        ... on MsgCall { caller pkg_path func }
        ... on MsgAddPackage { creator package { path } }
        ... on MsgRun { caller }
        ... on BankMsgSend { from_address }
      }
    }
    response {
      events {
        __typename
        ... on GnoEvent { type pkg_path attrs { key value } }
        ... on StorageDepositEvent { bytes_delta pkg_path fee_delta { denom amount } }
        ... on StorageUnlockEvent { bytes_delta pkg_path refund_withheld fee_refund { denom amount } }
        ... on UnknownEvent { value }
      }
    }
  }
}`

type gqlTx struct {
	Index       int    `json:"index"`
	Hash        string `json:"hash"`
	Success     bool   `json:"success"`
	BlockHeight int64  `json:"block_height"`
	GasUsed     int64  `json:"gas_used"`
	Messages    []struct {
		TypeURL string `json:"typeUrl"`
		Value   struct {
			Typename    string `json:"__typename"`
			Caller      string `json:"caller"`
			PkgPath     string `json:"pkg_path"`
			Func        string `json:"func"`
			Creator     string `json:"creator"`
			FromAddress string `json:"from_address"`
			Package     *struct {
				Path string `json:"path"`
			} `json:"package"`
		} `json:"value"`
	} `json:"messages"`
	Response struct {
		Events []struct {
			Typename string                        `json:"__typename"`
			Type     string                        `json:"type"`
			PkgPath  string                        `json:"pkg_path"`
			Attrs    []struct{ Key, Value string } `json:"attrs"`
			Value    json.RawMessage               `json:"value"`

			BytesDelta     int64           `json:"bytes_delta"`
			FeeDelta       json.RawMessage `json:"fee_delta"`
			FeeRefund      json.RawMessage `json:"fee_refund"`
			RefundWithheld bool            `json:"refund_withheld"`
		} `json:"events"`
	} `json:"response"`
}

// Range fetches transactions in [from, to] (inclusive).
func (t *TxIndexer) Range(ctx context.Context, from, to int64) ([]Tx, error) {
	body, _ := json.Marshal(map[string]any{
		"query":     txQuery,
		"variables": map[string]any{"from": from, "to": to},
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, t.URL, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := t.HTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 64<<20))
	if err != nil {
		return nil, err
	}
	var r struct {
		Data struct {
			Transactions []gqlTx `json:"transactions"`
		} `json:"data"`
		Errors []struct{ Message string } `json:"errors"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, fmt.Errorf("tx-indexer: %w", err)
	}
	if len(r.Errors) > 0 {
		return nil, fmt.Errorf("tx-indexer: %s", r.Errors[0].Message)
	}
	out := make([]Tx, 0, len(r.Data.Transactions))
	for _, g := range r.Data.Transactions {
		out = append(out, convert(g))
	}
	return out, nil
}

// LatestHeight is the newest block the tx-indexer has fully stored. Reading
// past it returns an empty range that looks like "no transactions", so the
// indexer must never checkpoint beyond this height.
func (t *TxIndexer) LatestHeight(ctx context.Context) (int64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, t.URL, bytes.NewReader([]byte(`{"query":"{ latestBlockHeight }"}`)))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := t.HTTP.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	var r struct {
		Data struct {
			LatestBlockHeight int64 `json:"latestBlockHeight"`
		} `json:"data"`
		Errors []struct{ Message string } `json:"errors"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&r); err != nil {
		return 0, fmt.Errorf("tx-indexer: %w", err)
	}
	if len(r.Errors) > 0 {
		return 0, fmt.Errorf("tx-indexer: %s", r.Errors[0].Message)
	}
	return r.Data.LatestBlockHeight, nil
}

// ParseTxIndexerJSON decodes a saved tx-indexer response (used by golden tests).
func ParseTxIndexerJSON(raw []byte) ([]Tx, error) {
	var r struct {
		Data struct {
			Transactions []gqlTx `json:"transactions"`
		} `json:"data"`
	}
	if err := json.Unmarshal(raw, &r); err != nil {
		return nil, err
	}
	out := make([]Tx, 0, len(r.Data.Transactions))
	for _, g := range r.Data.Transactions {
		out = append(out, convert(g))
	}
	return out, nil
}

func convert(g gqlTx) Tx {
	tx := Tx{Hash: g.Hash, Height: g.BlockHeight, Index: g.Index, Success: g.Success, GasUsed: g.GasUsed}
	for _, m := range g.Messages {
		v := m.Value
		tx.MsgTypes = append(tx.MsgTypes, v.Typename)
		signer := firstNonEmpty(v.Caller, v.Creator, v.FromAddress)
		if tx.Signer == "" {
			tx.Signer = signer
		}
		switch v.Typename {
		case "MsgCall":
			tx.Calls = append(tx.Calls, Call{PkgPath: v.PkgPath, Func: v.Func})
		case "MsgAddPackage":
			if v.Package != nil {
				tx.AddPkgs = append(tx.AddPkgs, AddPkg{Path: v.Package.Path, Creator: v.Creator})
			}
		}
	}
	for _, e := range g.Response.Events {
		switch e.Typename {
		case "GnoEvent":
			ev := Event{Kind: "gno", Type: e.Type, PkgPath: e.PkgPath, Attrs: map[string]string{}}
			for _, a := range e.Attrs {
				ev.Attrs[a.Key] = a.Value
			}
			tx.Events = append(tx.Events, ev)
		case "StorageDepositEvent", "StorageUnlockEvent":
			m := map[string]any{"@type": "/tm." + e.Typename, "pkg_path": e.PkgPath, "bytes_delta": e.BytesDelta}
			if e.Typename == "StorageDepositEvent" {
				m["fee_delta"] = e.FeeDelta
			} else {
				m["fee_refund"] = e.FeeRefund
				m["refund_withheld"] = e.RefundWithheld
			}
			raw, _ := json.Marshal(m)
			if ev, ok := DecodeTypedEvent(raw); ok {
				tx.Events = append(tx.Events, ev)
			}
		default:
			if len(e.Value) > 0 {
				if ev, ok := DecodeTypedEvent(e.Value); ok {
					tx.Events = append(tx.Events, ev)
				}
			}
		}
	}
	return tx
}

func firstNonEmpty(s ...string) string {
	for _, x := range s {
		if x != "" {
			return x
		}
	}
	return ""
}
