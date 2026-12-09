// Package chain talks to a Gno.land node (Tendermint2 JSON-RPC) and to a
// tx-indexer (GraphQL), and decodes storage-deposit and Reclaim events.
package chain

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// RPC is a minimal Tendermint2 JSON-RPC client.
type RPC struct {
	URL  string // e.g. https://rpc.gno.land:443 or http://127.0.0.1:26657
	HTTP *http.Client
}

func NewRPC(u string) *RPC {
	return &RPC{URL: strings.TrimRight(u, "/"), HTTP: &http.Client{Timeout: 20 * time.Second}}
}

type rpcResp struct {
	Result json.RawMessage `json:"result"`
	Error  *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Data    string `json:"data"`
	} `json:"error"`
}

func (c *RPC) call(ctx context.Context, method string, params map[string]string, out any) error {
	q := url.Values{}
	for k, v := range params {
		q.Set(k, v)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.URL+"/"+method+"?"+q.Encode(), nil)
	if err != nil {
		return err
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return err
	}
	var r rpcResp
	if err := json.Unmarshal(body, &r); err != nil {
		return fmt.Errorf("rpc %s: %w", method, err)
	}
	if r.Error != nil {
		return fmt.Errorf("rpc %s: %s %s", method, r.Error.Message, r.Error.Data)
	}
	return json.Unmarshal(r.Result, out)
}

// Height returns the latest block height.
func (c *RPC) Height(ctx context.Context) (int64, error) {
	var st struct {
		SyncInfo struct {
			LatestBlockHeight string `json:"latest_block_height"`
		} `json:"sync_info"`
	}
	if err := c.call(ctx, "status", nil, &st); err != nil {
		return 0, err
	}
	return strconv.ParseInt(st.SyncInfo.LatestBlockHeight, 10, 64)
}

// ABCIQuery runs an ABCI query (e.g. "vm/qeval") and returns the raw response data.
func (c *RPC) ABCIQuery(ctx context.Context, path string, data []byte) ([]byte, error) {
	var r struct {
		Response struct {
			ResponseBase struct {
				Error json.RawMessage `json:"Error"`
				Data  string          `json:"Data"`
				Log   string          `json:"Log"`
			} `json:"ResponseBase"`
			Height string `json:"Height"`
		} `json:"response"`
	}
	params := map[string]string{
		"path": `"` + path + `"`,
		"data": "0x" + fmt.Sprintf("%x", data),
	}
	if err := c.call(ctx, "abci_query", params, &r); err != nil {
		return nil, err
	}
	rb := r.Response.ResponseBase
	if len(rb.Error) > 0 && string(rb.Error) != "null" {
		msg := rb.Log
		if msg == "" {
			msg = string(rb.Error)
		}
		return nil, errors.New(strings.TrimSpace(msg))
	}
	return base64.StdEncoding.DecodeString(rb.Data)
}

// Eval runs vm/qeval "<pkg>.<expr>" and returns the raw result string
// (e.g. `("hello" string)`).
func (c *RPC) Eval(ctx context.Context, pkg, expr string) (string, error) {
	b, err := c.ABCIQuery(ctx, "vm/qeval", []byte(pkg+"."+expr))
	return string(b), err
}

// Render runs vm/qrender "<pkg>:<path>".
func (c *RPC) Render(ctx context.Context, pkg, path string) (string, error) {
	b, err := c.ABCIQuery(ctx, "vm/qrender", []byte(pkg+":"+path))
	return string(b), err
}

// File returns a file's source (or a directory listing) via vm/qfile.
func (c *RPC) File(ctx context.Context, path string) (string, error) {
	b, err := c.ABCIQuery(ctx, "vm/qfile", []byte(path))
	return string(b), err
}

// Paths lists package paths with a prefix via vm/qpaths.
func (c *RPC) Paths(ctx context.Context, prefix string, limit int) ([]string, error) {
	// The limit goes on the query path, not in the data (gno.land/pkg/sdk/vm
	// handler.go pathsLimit). Default 1,000, max 10,000.
	path := "vm/qpaths"
	if limit > 0 {
		path += "?limit=" + strconv.Itoa(limit)
	}
	b, err := c.ABCIQuery(ctx, path, []byte(prefix))
	if err != nil {
		return nil, err
	}
	var out []string
	for _, l := range strings.Split(string(b), "\n") {
		if l = strings.TrimSpace(l); l != "" {
			out = append(out, l)
		}
	}
	return out, nil
}

// RealmStorage is a realm's chain-side totals.
type RealmStorage struct {
	Bytes   int64
	Deposit int64 // ugnot
}

// Storage queries vm/qstorage. The response format is parsed defensively: it
// accepts JSON ({"storage":N,"deposit":M}) and text ("storage: N, deposit: M").
func (c *RPC) Storage(ctx context.Context, pkg string) (RealmStorage, error) {
	b, err := c.ABCIQuery(ctx, "vm/qstorage", []byte(pkg))
	if err != nil {
		return RealmStorage{}, err
	}
	return ParseStorage(string(b))
}

// ParseStorage parses a vm/qstorage response.
func ParseStorage(s string) (RealmStorage, error) {
	var j map[string]any
	if json.Unmarshal([]byte(s), &j) == nil {
		var rs RealmStorage
		for k, v := range j {
			n := anyInt(v)
			switch strings.ToLower(k) {
			case "storage", "bytes", "storage_bytes":
				rs.Bytes = n
			case "deposit":
				rs.Deposit = n
			}
		}
		return rs, nil
	}
	var rs RealmStorage
	found := false
	for _, part := range strings.FieldsFunc(s, func(r rune) bool { return r == ',' || r == '\n' }) {
		kv := strings.SplitN(part, ":", 2)
		if len(kv) != 2 {
			continue
		}
		k := strings.ToLower(strings.TrimSpace(kv[0]))
		v := strings.TrimSuffix(strings.TrimSpace(kv[1]), "ugnot")
		n, err := strconv.ParseInt(strings.TrimSpace(v), 10, 64)
		if err != nil {
			continue
		}
		switch k {
		case "storage", "bytes":
			rs.Bytes, found = n, true
		case "deposit":
			rs.Deposit, found = n, true
		}
	}
	if !found {
		return rs, fmt.Errorf("unrecognised qstorage response: %q", s)
	}
	return rs, nil
}

// Param reads a chain param via "params/<key>" (e.g. "vm:p:storage_price").
func (c *RPC) Param(ctx context.Context, key string) (string, error) {
	b, err := c.ABCIQuery(ctx, "params/"+key, nil)
	return strings.Trim(string(b), `"`), err
}

// Balance returns an address's ugnot balance.
func (c *RPC) Balance(ctx context.Context, addr string) (int64, error) {
	b, err := c.ABCIQuery(ctx, "bank/balances/"+addr, nil)
	if err != nil {
		return 0, err
	}
	s := strings.Trim(string(b), `"`)
	for _, coin := range strings.Split(s, ",") {
		if strings.HasSuffix(coin, "ugnot") {
			return strconv.ParseInt(strings.TrimSuffix(coin, "ugnot"), 10, 64)
		}
	}
	return 0, nil
}

func anyInt(v any) int64 {
	switch x := v.(type) {
	case float64:
		return int64(x)
	case string:
		n, _ := strconv.ParseInt(strings.TrimSuffix(x, "ugnot"), 10, 64)
		return n
	case json.Number:
		n, _ := x.Int64()
		return n
	}
	return 0
}
