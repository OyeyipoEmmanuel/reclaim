package analyzer

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func loadDir(t *testing.T, dir string) []File {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var fs []File
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".gno") {
			b, err := os.ReadFile(filepath.Join(dir, e.Name()))
			if err != nil {
				t.Fatal(err)
			}
			fs = append(fs, File{Name: e.Name(), Src: string(b)})
		}
	}
	return fs
}

func src(name, code string) []File { return []File{{Name: name, Src: code}} }

func TestDemoRealms(t *testing.T) {
	root := "../../realms/r/nym-deleo123/reclaim/demo"
	cases := []struct {
		dir     string
		want    []string
		wantNot []string
		allowed string // acceptable grade letters
	}{
		{"unfairbook", []string{AdminRefundCapture, NoExit}, []string{FairByConstruction}, "DEF"},
		{"fairbook", []string{FairByConstruction, IntegratedReclaim}, []string{RefundCaptureRisk, AdminRefundCapture, NoExit}, "A"},
		{"expiringboard", []string{FairByConstruction}, []string{RefundCaptureRisk, NoExit}, "A"},
		{"drain", []string{StorageBloat, NoExit}, []string{FairByConstruction}, "DEF"},
	}
	for _, c := range cases {
		res := Analyze("gno.land/r/nym-deleo123/reclaim/demo/"+c.dir, loadDir(t, filepath.Join(root, c.dir)))
		for _, w := range c.want {
			if !res.Has(w) {
				t.Errorf("%s: missing %s; got %+v", c.dir, w, res.Findings)
			}
		}
		for _, w := range c.wantNot {
			if res.Has(w) {
				t.Errorf("%s: unexpected %s; got %+v", c.dir, w, res.Findings)
			}
		}
		g := ComputeGrade(GradeInput{Result: res})
		if !strings.Contains(c.allowed, g.Letter) {
			t.Errorf("%s: grade %s (%.0f) not in %s: %v", c.dir, g.Letter, g.Score, c.allowed, g.Reasons)
		}
	}
}

// True positive: anyone can delete anyone's entry.
func TestRefundCaptureTP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
var notes = avl.NewTree()
func Add(cur realm, s string) { if len(s) > 100 { panic("") }; notes.Set(s, s) }
func Remove(cur realm, key string) { notes.Remove(key) }
`))
	if !res.Has(RefundCaptureRisk) {
		t.Fatalf("want %s: %+v", RefundCaptureRisk, res.Findings)
	}
}

// False positive guard: owner-checked delete is fine and counts as an exit.
func TestOwnerCheckedDeleteFP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
type Note struct { Author address; Text string }
var notes = avl.NewTree()
func Add(cur realm, id, s string) {
	if len(s) > 100 || len(id) > 20 { panic("") }
	notes.Set(id, &Note{Author: cur.Previous().Address(), Text: s})
}
func Remove(cur realm, id string) {
	caller := cur.Previous().Address()
	v, _ := notes.Get(id)
	n := v.(*Note)
	if n.Author != caller { panic("not yours") }
	notes.Remove(id)
}
`))
	if res.Has(RefundCaptureRisk) || res.Has(AdminRefundCapture) || res.Has(NoExit) {
		t.Fatalf("unexpected: %+v", res.Findings)
	}
	if !res.HasOwnerExit {
		t.Fatal("owner exit not detected")
	}
}

func TestAdminCaptureTP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
var admin address
var items = avl.NewTree()
func Add(cur realm, id string) {
	if len(id) > 64 { panic("") }
	items.Set(id, cur.Previous().Address())
}
func Wipe(cur realm, id string) {
	if cur.Previous().Address() != admin { panic("admin only") }
	items.Remove(id)
}
`))
	if !res.Has(AdminRefundCapture) {
		t.Fatalf("want %s: %+v", AdminRefundCapture, res.Findings)
	}
}

func TestDrainTP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
var logs []string
func Log(cur realm, msg string) { logs = append(logs, msg) }
`))
	if !res.Has(DepositDrainRisk) || !res.Has(NoExit) {
		t.Fatalf("want drain+noexit: %+v", res.Findings)
	}
}

func TestDrainBoundedFP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
var logs []string
func Log(cur realm, msg string) {
	if len(msg) > 280 { panic("too long") }
	logs = append(logs, msg)
}
`))
	if res.Has(DepositDrainRisk) {
		t.Fatalf("unexpected drain: %+v", res.Findings)
	}
}

// Admin-only config (only admins write it) is not user data: no capture.
func TestAdminConfigFP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
var admins = avl.NewTree()
func AddAdmin(cur realm, a address) { mustAdmin(cur); admins.Set(a.String(), true) }
func RemoveAdmin(cur realm, a address) { mustAdmin(cur); admins.Remove(a.String()) }
func mustAdmin(cur realm) { if !admins.Has(cur.Previous().Address().String()) { panic("") } }
`))
	if res.Has(AdminRefundCapture) || res.Has(RefundCaptureRisk) {
		t.Fatalf("unexpected: %+v", res.Findings)
	}
}

// Deleting an entry keyed by the caller is an owner exit.
func TestCallerKeyedDeleteFP(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
var profiles = avl.NewTree()
func Set(cur realm, bio string) { if len(bio) > 200 { panic("") }; profiles.Set(cur.Previous().Address().String(), bio) }
func Clear(cur realm) { profiles.Remove(cur.Previous().Address().String()) }
`))
	if res.Has(RefundCaptureRisk) || res.Has(NoExit) {
		t.Fatalf("unexpected: %+v", res.Findings)
	}
}

func TestNonCrossingIgnored(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
import "gno.land/p/nt/avl/v0"
var t = avl.NewTree()
func helper(k string) { t.Remove(k) }
func Render(path string) string { return "" }
`))
	if len(res.Findings) != 0 {
		t.Fatalf("want no findings: %+v", res.Findings)
	}
	if g := ComputeGrade(GradeInput{Result: res}); g.Letter != "A" {
		t.Fatalf("stateless realm should grade A, got %s", g.Letter)
	}
}

func TestParseErrorReported(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
func Broken(cur realm {`))
	if !res.Has(ParseError) {
		t.Fatal("want parse error")
	}
}

func TestSARIF(t *testing.T) {
	res := Analyze("x", src("a.gno", `package x
var logs []string
func Log(cur realm, msg string) { logs = append(logs, msg) }
`))
	b, err := SARIF([]*Result{res})
	if err != nil || !strings.Contains(string(b), `"ruleId": "DEPOSIT_DRAIN_RISK"`) {
		t.Fatalf("sarif: %v\n%s", err, b)
	}
}

func TestLeakageLowersGrade(t *testing.T) {
	res := Analyze("x", src("a.gno", "package x\n"))
	clean := ComputeGrade(GradeInput{Result: res})
	r := 0.5
	leaky := ComputeGrade(GradeInput{Result: res, LeakageRatio: &r})
	if leaky.Score >= clean.Score {
		t.Fatal("leakage should lower the score")
	}
}
