package chain

import (
	"encoding/json"
	"strconv"
	"strings"
)

// Tx is a transaction with the fields Reclaim needs, as decoded from tx-indexer.
type Tx struct {
	Hash     string
	Height   int64
	Index    int
	Signer   string
	Success  bool
	GasUsed  int64
	MsgTypes []string
	Calls    []Call   // MsgCall targets (for "surprise deposit" detection)
	AddPkgs  []AddPkg // MsgAddPackage
	Events   []Event  // all events, in order
}

type Call struct {
	PkgPath string
	Func    string
}

type AddPkg struct {
	Path    string
	Creator string
}

// Event is a generic event: either a GnoEvent (chain.Emit) or a typed chain event.
type Event struct {
	Kind    string // "gno" for chain.Emit events, otherwise the type name (e.g. "StorageDepositEvent")
	Type    string // for gno events: the emitted type
	PkgPath string
	Attrs   map[string]string
	Raw     json.RawMessage
}

// DepositEvent is one storage-deposit settlement for one realm in one tx.
// FeeDelta is signed: >0 locked from the signer, <0 refunded.
type DepositEvent struct {
	Realm      string
	BytesDelta int64
	FeeDelta   int64 // ugnot
	Withheld   bool  // refund retained (restricted-denom period)
}

// DepositEvents extracts storage-deposit settlements from a tx's events.
func (t *Tx) DepositEvents() []DepositEvent {
	var out []DepositEvent
	for _, e := range t.Events {
		switch e.Kind {
		case "StorageDepositEvent":
			out = append(out, DepositEvent{
				Realm:      e.PkgPath,
				BytesDelta: atoi(e.Attrs["bytes_delta"]),
				FeeDelta:   coinAmount(e.Attrs["fee_delta"]),
			})
		case "StorageUnlockEvent":
			b := atoi(e.Attrs["bytes_delta"])
			if b > 0 {
				b = -b
			}
			out = append(out, DepositEvent{
				Realm:      e.PkgPath,
				BytesDelta: b,
				FeeDelta:   -coinAmount(e.Attrs["fee_refund"]),
				Withheld:   e.Attrs["refund_withheld"] == "true",
			})
		}
	}
	return out
}

// GnoEvents returns chain.Emit events of the given type.
func (t *Tx) GnoEvents(typ string) []Event {
	var out []Event
	for _, e := range t.Events {
		if e.Kind == "gno" && e.Type == typ {
			out = append(out, e)
		}
	}
	return out
}

// DecodeTypedEvent turns a raw amino-JSON event (UnknownEvent value) into an Event.
// Accepts {"@type":"/tm.StorageDepositEvent", ...} and {"type":"/...","value":{...}}.
func DecodeTypedEvent(raw []byte) (Event, bool) {
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		// tx-indexer sometimes returns the value as a JSON string containing JSON
		var s string
		if json.Unmarshal(raw, &s) == nil {
			return DecodeTypedEvent([]byte(s))
		}
		return Event{}, false
	}
	typ, _ := m["@type"].(string)
	if typ == "" {
		if t, ok := m["type"].(string); ok && strings.HasPrefix(t, "/") {
			typ = t
			if v, ok := m["value"].(map[string]any); ok {
				m = v
			}
		}
	}
	// Some encoders don't include a type; infer from fields.
	if typ == "" {
		switch {
		case m["fee_refund"] != nil:
			typ = "StorageUnlockEvent"
		case m["fee_delta"] != nil:
			typ = "StorageDepositEvent"
		default:
			return Event{}, false
		}
	}
	if i := strings.LastIndex(typ, "."); i >= 0 {
		typ = typ[i+1:]
	}
	e := Event{Kind: typ, Attrs: map[string]string{}, Raw: raw}
	for k, v := range m {
		switch k {
		case "@type":
		case "pkg_path":
			e.PkgPath, _ = v.(string)
		default:
			e.Attrs[k] = flatten(v)
		}
	}
	return e, true
}

// flatten renders values as strings; coins become "<amount><denom>".
func flatten(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case float64:
		return strconv.FormatInt(int64(x), 10)
	case bool:
		return strconv.FormatBool(x)
	case map[string]any:
		if d, ok := x["denom"].(string); ok {
			return flatten(x["amount"]) + d
		}
	}
	b, _ := json.Marshal(v)
	return string(b)
}

func atoi(s string) int64 {
	n, _ := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
	return n
}

// coinAmount parses "12300ugnot" (or "12300") into 12300. Non-ugnot coins return 0.
func coinAmount(s string) int64 {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0
	}
	i := 0
	for i < len(s) && (s[i] >= '0' && s[i] <= '9' || s[i] == '-') {
		i++
	}
	denom := s[i:]
	if denom != "" && denom != "ugnot" {
		return 0
	}
	n, _ := strconv.ParseInt(s[:i], 10, 64)
	return n
}
