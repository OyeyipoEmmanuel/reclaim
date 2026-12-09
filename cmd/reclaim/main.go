// Command reclaim is the Reclaim CLI.
//
//	reclaim scan <g1addr>                       where is my GNOT locked?
//	reclaim lint [-format text|json|sarif] [-fail-on high|medium|none] <dir|pkgpath>...
//	reclaim estimate [-price 100] <dir>          deploy deposit + storage diet advice
//	reclaim simulate -- <gnokey maketx args>     preview deposits before signing
//	reclaim leak-check <g1addr>                  find #6248 re-upload leaks
//	reclaim codemod <dir>                        suggest an OwnedStore migration
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"text/tabwriter"
	"time"

	"reclaim/internal/chain"
	"reclaim/services/analyzer"
)

const usage = `reclaim — fairness, safety and recovery for Gno.land storage deposits

Commands:
  scan <g1addr>              Show deposits you have locked, per realm
  lint <dir|pkgpath>...      Check realm source for refund-capture risks
  estimate <dir>             Estimate deploy deposit and suggest a storage diet
  simulate -- <gnokey args>  Preview the deposit a transaction will lock
  leak-check <g1addr>        Detect re-upload leaks (gno issue #6248)
  codemod <dir>              Suggest how to move user data to p/reclaim/owned

Env: RECLAIM_API (default https://api.reclaim.example), RPC_URL (default http://127.0.0.1:26657)
`

func main() {
	if len(os.Args) < 2 {
		fmt.Print(usage)
		os.Exit(2)
	}
	ctx := context.Background()
	var err error
	args := os.Args[2:]
	switch os.Args[1] {
	case "scan":
		err = cmdScan(ctx, args)
	case "lint":
		err = cmdLint(ctx, args)
	case "estimate":
		err = cmdEstimate(args)
	case "simulate":
		err = cmdSimulate(args)
	case "leak-check":
		err = cmdLeakCheck(ctx, args)
	case "codemod":
		err = cmdCodemod(args)
	case "help", "-h", "--help":
		fmt.Print(usage)
	default:
		err = fmt.Errorf("unknown command %q\n\n%s", os.Args[1], usage)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func api() string { return strings.TrimRight(env("RECLAIM_API", "http://localhost:8080"), "/") }

func getJSON(ctx context.Context, url string, out any) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 {
		return fmt.Errorf("%s: %s", res.Status, strings.TrimSpace(string(b)))
	}
	return json.Unmarshal(b, out)
}

func gnot(ugnot int64) string {
	return strconv.FormatFloat(float64(ugnot)/1e6, 'f', -1, 64) + " GNOT"
}

// ---------------------------------------------------------------- scan

func cmdScan(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("usage: reclaim scan <g1addr>")
	}
	var s struct {
		AsOfHeight  int64 `json:"as_of_height"`
		TotalLocked int64 `json:"total_locked_ugnot"`
		Realms      []struct {
			Realm     string `json:"realm"`
			NetLocked int64  `json:"net_locked_ugnot"`
			NetBytes  int64  `json:"net_bytes"`
			Status    string `json:"status"`
			Grade     string `json:"grade"`
		} `json:"realms"`
		Notes []string `json:"notes"`
	}
	if err := getJSON(ctx, api()+"/v1/address/"+args[0], &s); err != nil {
		return err
	}
	fmt.Printf("%s has %s locked in storage deposits (event-derived, as of block %d)\n\n", args[0], gnot(s.TotalLocked), s.AsOfHeight)
	tw := tabwriter.NewWriter(os.Stdout, 2, 4, 2, ' ', 0)
	fmt.Fprintln(tw, "REALM\tLOCKED\tBYTES\tSTATUS\tGRADE")
	for _, r := range s.Realms {
		if r.NetLocked <= 0 {
			continue
		}
		fmt.Fprintf(tw, "%s\t%s\t%d\t%s\t%s\n", r.Realm, gnot(r.NetLocked), r.NetBytes, strings.ReplaceAll(r.Status, "_", " "), r.Grade)
	}
	tw.Flush()
	for _, n := range s.Notes {
		fmt.Println("\nnote:", n)
	}
	return nil
}

// ---------------------------------------------------------------- lint

func cmdLint(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("lint", flag.ExitOnError)
	format := fs.String("format", "text", "text | json | sarif")
	failOn := fs.String("fail-on", "high", "exit non-zero on findings at or above: high | medium | none")
	_ = fs.Parse(args)
	if fs.NArg() == 0 {
		return fmt.Errorf("usage: reclaim lint [flags] <dir|pkgpath>...")
	}
	var results []*analyzer.Result
	for _, target := range fs.Args() {
		if st, statErr := os.Stat(target); statErr == nil && st.IsDir() {
			pkgs, err := loadTree(target)
			if err != nil {
				return fmt.Errorf("%s: %w", target, err)
			}
			for _, dir := range sortedKeys(pkgs) {
				results = append(results, analyzer.Analyze(dir, pkgs[dir]))
			}
			continue
		}
		files, err := analyzer.FetchOnChain(ctx, chain.NewRPC(env("RPC_URL", "http://127.0.0.1:26657")), target)
		if err != nil {
			return fmt.Errorf("%s: %w", target, err)
		}
		results = append(results, analyzer.Analyze(target, files))
	}
	switch *format {
	case "sarif":
		b, err := analyzer.SARIF(results)
		if err != nil {
			return err
		}
		os.Stdout.Write(append(b, '\n'))
	case "json":
		b, _ := json.MarshalIndent(results, "", "  ")
		os.Stdout.Write(append(b, '\n'))
	default:
		for _, r := range results {
			g := analyzer.ComputeGrade(analyzer.GradeInput{Result: r})
			fmt.Printf("%s  grade %s (%.0f/100, static analysis only)\n", r.PkgPath, g.Letter, g.Score)
			for _, f := range r.Findings {
				fmt.Printf("  %s:%d  %-7s %s  %s\n", f.File, f.Line, f.Severity, f.Rule, f.Message)
			}
			if len(r.Findings) == 0 {
				fmt.Println("  no findings")
			}
		}
	}
	threshold := map[string]int{"high": 3, "medium": 2, "none": 99}[*failOn]
	rank := map[string]int{analyzer.High: 3, analyzer.Med: 2, analyzer.Low: 1}
	for _, r := range results {
		for _, f := range r.Findings {
			if rank[f.Severity] >= threshold {
				os.Exit(1)
			}
		}
	}
	return nil
}

// loadTree loads every package directory under root; each dir with .gno files is one package.
func loadTree(root string) (map[string][]analyzer.File, error) {
	pkgs := map[string][]analyzer.File{}
	err := filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return err
		}
		if d.Name() == "testdata" || d.Name() == "node_modules" {
			return filepath.SkipDir
		}
		fs, err := analyzer.LoadDir(p)
		if err != nil {
			return err
		}
		if len(fs) > 0 {
			pkgs[p] = fs
		}
		return nil
	})
	return pkgs, err
}

func sortedKeys(m map[string][]analyzer.File) []string {
	ks := make([]string, 0, len(m))
	for k := range m {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	return ks
}

// ---------------------------------------------------------------- estimate

func cmdEstimate(args []string) error {
	fs := flag.NewFlagSet("estimate", flag.ExitOnError)
	price := fs.Int64("price", 100, "storage price in ugnot per byte (vm:p:storage_price)")
	_ = fs.Parse(args)
	if fs.NArg() != 1 {
		return fmt.Errorf("usage: reclaim estimate [-price N] <dir>")
	}
	dir := fs.Arg(0)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var code int64
	var files []analyzer.File
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		n := e.Name()
		if strings.HasSuffix(n, "_test.gno") || strings.HasSuffix(n, "_filetest.gno") {
			continue // test files are not stored on chain
		}
		if strings.HasSuffix(n, ".gno") || n == "gnomod.toml" || strings.HasSuffix(n, ".md") {
			b, err := os.ReadFile(filepath.Join(dir, n))
			if err != nil {
				return err
			}
			code += int64(len(b))
			if strings.HasSuffix(n, ".gno") {
				files = append(files, analyzer.File{Name: n, Src: string(b)})
			}
		}
	}
	// The chain also stores the package's type/AST metadata, which is typically
	// 2-4x the source size. We report a range and label it as an estimate.
	lo, hi := code*2, code*4
	fmt.Printf("Package: %s\n", dir)
	fmt.Printf("  source bytes:            %d\n", code)
	fmt.Printf("  est. deploy deposit:     %s – %s (estimated; permanent, never refundable)\n", gnot(lo**price), gnot(hi**price))
	fmt.Printf("  re-uploading the same path locks a new deposit and releases nothing (gno #6248): version paths instead (…/v1, …/v2).\n\n")
	fmt.Println("Per-operation deposits: run `reclaim simulate -- <gnokey maketx call ...>` against gnodev for exact numbers.")
	advice := analyzer.Diet(files)
	if len(advice) > 0 {
		fmt.Println("\nStorage diet:")
		for _, a := range advice {
			fmt.Printf("  %s:%d  [%s] %s (%s)\n", a.File, a.Line, a.Pattern, a.Advice, a.Savings)
		}
	}
	return nil
}

// ---------------------------------------------------------------- simulate

var (
	lockRe   = regexp.MustCompile(`"bytes_delta":\s*"?(-?\d+)"?[^}]*?"fee_delta":\s*(?:\{[^}]*"amount":\s*"?(\d+)"?[^}]*\}|"(\d+)ugnot")[^}]*?"pkg_path":\s*"([^"]+)"`)
	unlockRe = regexp.MustCompile(`"bytes_delta":\s*"?(-?\d+)"?[^}]*?"fee_refund":\s*(?:\{[^}]*"amount":\s*"?(\d+)"?[^}]*\}|"(\d+)ugnot")[^}]*?"pkg_path":\s*"([^"]+)"`)
	gasRe    = regexp.MustCompile(`GAS USED:\s*(\d+)`)
)

// cmdSimulate runs gnokey with -simulate only and summarises deposit events.
func cmdSimulate(args []string) error {
	if len(args) > 0 && args[0] == "--" {
		args = args[1:]
	}
	if len(args) < 2 || args[0] != "maketx" {
		return fmt.Errorf("usage: reclaim simulate -- maketx call -pkgpath ... -func ... <key>")
	}
	full := append([]string{}, args[:2]...)
	full = append(full, "-simulate", "only")
	full = append(full, args[2:]...)
	cmd := exec.Command(env("GNOKEY", "gnokey"), full...)
	cmd.Stdin = os.Stdin
	var out bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &out
	runErr := cmd.Run()
	s := out.String()
	type row struct {
		realm string
		bytes int64
		ugnot int64
	}
	var rows []row
	for _, m := range lockRe.FindAllStringSubmatch(s, -1) {
		b, _ := strconv.ParseInt(m[1], 10, 64)
		amt := m[2] + m[3]
		u, _ := strconv.ParseInt(amt, 10, 64)
		rows = append(rows, row{m[4], b, u})
	}
	for _, m := range unlockRe.FindAllStringSubmatch(s, -1) {
		b, _ := strconv.ParseInt(m[1], 10, 64)
		u, _ := strconv.ParseInt(m[2]+m[3], 10, 64)
		rows = append(rows, row{m[4], b, -u})
	}
	if runErr != nil && len(rows) == 0 {
		return fmt.Errorf("simulation failed: %v\n%s", runErr, s)
	}
	called := ""
	for i, a := range args {
		if a == "-pkgpath" && i+1 < len(args) {
			called = args[i+1]
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].ugnot > rows[j].ugnot })
	var total int64
	fmt.Println("Deposit preview (simulated; state can change before your tx executes):")
	for _, r := range rows {
		note := ""
		if called != "" && r.realm != called {
			note = "  ⚠ surprise: you did not call this realm directly"
		}
		verb := "locks"
		if r.ugnot < 0 {
			verb = "refunds"
		}
		fmt.Printf("  %-50s %s %s (%+d bytes)%s\n", r.realm, verb, gnot(abs(r.ugnot)), r.bytes, note)
		total += r.ugnot
	}
	if g := gasRe.FindStringSubmatch(s); g != nil {
		fmt.Printf("  gas used: %s\n", g[1])
	}
	fmt.Printf("Net: %s %s\n", map[bool]string{true: "locks", false: "refunds"}[total >= 0], gnot(abs(total)))
	if total > 0 {
		safe := total + total/10 + 1000
		fmt.Printf("Suggested: -max-deposit %dugnot (simulated amount + 10%% slack)\n", safe)
	}
	return nil
}

func abs(x int64) int64 {
	if x < 0 {
		return -x
	}
	return x
}

// ---------------------------------------------------------------- leak-check

func cmdLeakCheck(ctx context.Context, args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("usage: reclaim leak-check <g1addr>")
	}
	var s struct {
		Permanent []struct {
			PkgPath   string `json:"pkg_path"`
			Height    int64  `json:"height"`
			CodeBytes int64  `json:"code_bytes"`
			Locked    int64  `json:"locked_ugnot"`
			Reupload  bool   `json:"reupload"`
		} `json:"permanent"`
	}
	if err := getJSON(ctx, api()+"/v1/address/"+args[0], &s); err != nil {
		return err
	}
	byPath := map[string][]int64{}
	var total, leaked int64
	for _, p := range s.Permanent {
		total += p.Locked
		byPath[p.PkgPath] = append(byPath[p.PkgPath], p.Locked)
	}
	fmt.Printf("Permanent (source code) deposits for %s: %s across %d deployments\n", args[0], gnot(total), len(s.Permanent))
	paths := make([]string, 0, len(byPath))
	for p := range byPath {
		paths = append(paths, p)
	}
	sort.Strings(paths)
	for _, p := range paths {
		d := byPath[p]
		if len(d) < 2 {
			continue
		}
		var extra int64
		for _, x := range d[1:] {
			extra += x
		}
		leaked += extra
		fmt.Printf("  ⚠ %s deployed %d times: %s locked by re-uploads that released nothing\n", p, len(d), gnot(extra))
	}
	if leaked == 0 {
		fmt.Println("  no re-upload leaks found")
	} else {
		fmt.Printf("\nTotal re-upload leak: %s. Use versioned paths (…/v1, …/v2) instead of re-uploading.\n", gnot(leaked))
	}
	return nil
}

// ---------------------------------------------------------------- codemod

var setRe = regexp.MustCompile(`(\w+)\.Set\(([^,]*(?:caller|Previous\(\)\.Address\(\)|addr)[^,]*),\s*(.+)\)`)
var removeRe = regexp.MustCompile(`(\w+)\.Remove\(([^)]*)\)`)

// cmdCodemod prints a guided migration. Rewriting realm logic automatically is
// unsafe, so it shows each site with the OwnedStore replacement to paste.
func cmdCodemod(args []string) error {
	if len(args) != 1 {
		return fmt.Errorf("usage: reclaim codemod <dir>")
	}
	files, err := analyzer.LoadDir(args[0])
	if err != nil {
		return err
	}
	res := analyzer.Analyze(args[0], files)
	fmt.Println("Migration to p/reclaim/owned")
	fmt.Println("1. Add the import and replace the tree:")
	fmt.Println(`     import ("gno.land/p/nym-deleo123/reclaim/owned"; "gno.land/p/nym-deleo123/reclaim/terms")`)
	fmt.Println(`     var store = owned.New(terms.Fair())          // or owned.NewKV / owned.NewBoard`)
	n := 0
	for _, f := range files {
		for i, line := range strings.Split(f.Src, "\n") {
			if m := setRe.FindStringSubmatch(line); m != nil {
				n++
				fmt.Printf("\n%s:%d\n  - %s\n  + store.Put(cur.Previous().Address(), %s, %s)   // caller owns and pays\n", f.Name, i+1, strings.TrimSpace(line), strings.TrimSpace(m[2]), strings.TrimSpace(m[3]))
			}
			if m := removeRe.FindStringSubmatch(line); m != nil {
				n++
				fmt.Printf("\n%s:%d\n  - %s\n  + store.Release(cur.Previous().Address(), %s)   // owner only: owner gets the refund\n", f.Name, i+1, strings.TrimSpace(line), strings.TrimSpace(m[2]))
			}
		}
	}
	for _, f := range res.Findings {
		if f.Rule == analyzer.AdminRefundCapture || f.Rule == analyzer.RefundCaptureRisk {
			fmt.Printf("\n%s:%d (%s)\n  Replace the delete with store.Hide(moderator, id, reason) — moderators hide, owners release.\n", f.File, f.Line, f.Func)
		}
	}
	fmt.Println("\n2. Add a user exit and register with Reclaim:")
	fmt.Println(`     func Reclaim(cur realm, max int) (int, int64) { return store.ReleaseN(cur.Previous().Address(), max) }`)
	fmt.Println(`     func RegisterWithReclaim(cur realm) { registry.Register(cross(cur), "Name", "What it does", store.Terms(),`)
	fmt.Println(`         func(u address, max int) (int, int64) { return store.ReleaseN(u, max) },`)
	fmt.Println(`         func(u address) (int, int64) { return store.CountOwnedBy(u), store.EstimatedBytes(u) }) }`)
	if n == 0 {
		fmt.Println("\n(no avl Set/Remove sites with a caller-derived key were found; apply step 1 to your user-data trees by hand)")
	}
	return nil
}
