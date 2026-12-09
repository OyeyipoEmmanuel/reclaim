package chain

import (
	"regexp"
	"strconv"
	"strings"
)

var evalStringRe = regexp.MustCompile(`^\((".*") string\)`)

// UnquoteEval extracts the first string result from vm/qeval output such as
// `("hello" string)`. Non-string output is returned trimmed.
func UnquoteEval(out string) string {
	out = strings.TrimSpace(out)
	if m := evalStringRe.FindStringSubmatch(out); m != nil {
		if s, err := strconv.Unquote(m[1]); err == nil {
			return s
		}
	}
	return out
}

var evalIntRe = regexp.MustCompile(`\((-?[0-9]+) (?:int|int64|uint64|int32)\)`)

// EvalInts extracts integer results from vm/qeval output such as `(3 int)\n(1200 int64)`.
func EvalInts(out string) []int64 {
	var r []int64
	for _, m := range evalIntRe.FindAllStringSubmatch(out, -1) {
		n, _ := strconv.ParseInt(m[1], 10, 64)
		r = append(r, n)
	}
	return r
}
