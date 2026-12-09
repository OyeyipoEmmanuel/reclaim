// Package analyzer statically checks Gno realm source for storage-deposit
// fairness risks. Gno source is Go syntax, so it is parsed with go/parser (the
// same parser the GnoVM front-end uses) — `cur realm` parameters and `cross(cur)`
// calls parse as ordinary identifiers.
//
// Findings are RISKS, never accusations. Every rule documents its limits in
// docs/analyzer-rules.md and has true- and false-positive fixtures in testdata/.
package analyzer

import (
	"go/ast"
	"go/parser"
	"go/token"
	"sort"
	"strings"
)

// Rule IDs.
const (
	RefundCaptureRisk  = "REFUND_CAPTURE_RISK"
	AdminRefundCapture = "ADMIN_REFUND_CAPTURE"
	DepositDrainRisk   = "DEPOSIT_DRAIN_RISK"
	StorageBloat       = "STORAGE_BLOAT"
	NoExit             = "NO_EXIT"
	FairByConstruction = "FAIR_BY_CONSTRUCTION"
	IntegratedReclaim  = "RECLAIM_REGISTERED"
	ParseError         = "PARSE_ERROR"
)

// Severity levels.
const (
	High = "high"
	Med  = "medium"
	Low  = "low"
	Info = "info"
)

// Finding is one rule hit.
type Finding struct {
	Rule       string  `json:"rule"`
	Severity   string  `json:"severity"`
	File       string  `json:"file"`
	Line       int     `json:"line"`
	Func       string  `json:"func"`
	Message    string  `json:"message"`
	Confidence float64 `json:"confidence"`
}

// Result is the analysis of one package.
type Result struct {
	PkgPath  string    `json:"pkg_path"`
	Files    int       `json:"files"`
	Findings []Finding `json:"findings"`
	// Facts used by grading.
	HasUserStorage bool `json:"has_user_storage"` // crossing funcs write package-level state
	HasOwnerExit   bool `json:"has_owner_exit"`   // some crossing func lets an owner delete their data
	UsesOwned      bool `json:"uses_owned"`
	Registered     bool `json:"registered"`
}

// Has reports whether a rule fired.
func (r *Result) Has(rule string) bool {
	for _, f := range r.Findings {
		if f.Rule == rule {
			return true
		}
	}
	return false
}

// Count counts findings of a rule.
func (r *Result) Count(rule string) int {
	n := 0
	for _, f := range r.Findings {
		if f.Rule == rule {
			n++
		}
	}
	return n
}

// File is one source file.
type File struct {
	Name string
	Src  string
}

// Analyze runs every rule over a package's non-test .gno files.
func Analyze(pkgPath string, files []File) *Result {
	res := &Result{PkgPath: pkgPath}
	fset := token.NewFileSet()
	var parsed []*ast.File
	names := map[*ast.File]string{}
	for _, f := range files {
		if !strings.HasSuffix(f.Name, ".gno") || strings.HasSuffix(f.Name, "_test.gno") || strings.HasSuffix(f.Name, "_filetest.gno") {
			continue
		}
		af, err := parser.ParseFile(fset, f.Name, f.Src, parser.ParseComments|parser.SkipObjectResolution)
		if err != nil {
			res.Findings = append(res.Findings, Finding{Rule: ParseError, Severity: Info, File: f.Name, Line: 1,
				Message: "could not parse: " + err.Error(), Confidence: 1})
			continue
		}
		parsed = append(parsed, af)
		names[af] = f.Name
		res.Files++
	}

	pkg := collectPackage(fset, parsed, names)
	res.UsesOwned = pkg.usesOwned

	var facts []funcFacts
	userWritten := map[string]bool{} // globals written by non-admin crossing functions
	for _, af := range parsed {
		for _, d := range af.Decls {
			fd, ok := d.(*ast.FuncDecl)
			if !ok || fd.Body == nil || fd.Recv != nil {
				continue
			}
			a := analyzeFunc(fset, names[af], fd, pkg)
			facts = append(facts, a)
			res.Findings = append(res.Findings, a.findings...)
			if a.crossing && a.userContent {
				res.HasUserStorage = true
			}
			if a.crossing && a.ownerExit {
				res.HasOwnerExit = true
			}
			if a.crossing && a.userContent {
				for t := range a.writeTargets {
					userWritten[t] = true
				}
			}
		}
	}
	for _, a := range facts {
		if a.pendingDel == nil {
			continue
		}
		// Deleting state only admins ever write (config, allow-lists) captures no user deposits.
		if a.pendingDel.finding.Rule == AdminRefundCapture && !userWritten[a.pendingDel.target] {
			continue
		}
		res.Findings = append(res.Findings, a.pendingDel.finding)
	}

	res.Registered = pkg.usesRegistry
	if res.UsesOwned {
		res.HasOwnerExit = true // OwnedStore always gives owners Release/ReleaseN
		res.Findings = append(res.Findings, Finding{Rule: FairByConstruction, Severity: Info, File: pkg.ownedFile, Line: pkg.ownedLine,
			Message: "Stores user data with p/reclaim/owned: only owners can free their bytes, so refunds go to whoever paid.", Confidence: 0.9})
	}
	if res.Registered {
		res.Findings = append(res.Findings, Finding{Rule: IntegratedReclaim, Severity: Info, File: pkg.registryFile, Line: pkg.registryLine,
			Message: "Registers with the Reclaim registry (Deposit Terms published on-chain).", Confidence: 0.9})
	}
	if res.HasUserStorage && !res.HasOwnerExit {
		f, l := pkg.firstWriteFile, pkg.firstWriteLine
		res.Findings = append(res.Findings, Finding{Rule: NoExit, Severity: High, File: f, Line: l,
			Message:    "Users pay deposits to write here, but no function lets a user delete their own data, so those deposits may stay locked forever.",
			Confidence: 0.6})
	}
	sort.SliceStable(res.Findings, func(i, j int) bool {
		if res.Findings[i].File != res.Findings[j].File {
			return res.Findings[i].File < res.Findings[j].File
		}
		return res.Findings[i].Line < res.Findings[j].Line
	})
	return res
}

// ---------------------------------------------------------------- package facts

type pkgFacts struct {
	globals        map[string]bool // package-level var names
	adminVars      map[string]bool // globals that look like admin/owner/moderator holders
	usesOwned      bool
	usesRegistry   bool
	ownedFile      string
	ownedLine      int
	registryFile   string
	registryLine   int
	firstWriteFile string
	firstWriteLine int
	imports        map[string]string // local name -> path
	consts         map[string]int    // package-level integer constants
}

var adminWords = []string{"admin", "owner", "moderator", "mod", "operator", "authority", "govern", "dao", "manager", "auth"}

func collectPackage(fset *token.FileSet, files []*ast.File, names map[*ast.File]string) *pkgFacts {
	p := &pkgFacts{globals: map[string]bool{}, adminVars: map[string]bool{}, imports: map[string]string{}, consts: map[string]int{}}
	for _, f := range files {
		for _, imp := range f.Imports {
			path := strings.Trim(imp.Path.Value, `"`)
			name := path[strings.LastIndex(path, "/")+1:]
			if strings.HasPrefix(name, "v") && len(name) <= 3 { // ".../avl/v0"
				rest := strings.TrimSuffix(path, "/"+name)
				name = rest[strings.LastIndex(rest, "/")+1:]
			}
			if imp.Name != nil {
				name = imp.Name.Name
			}
			p.imports[name] = path
		}
		for _, d := range f.Decls {
			gd, ok := d.(*ast.GenDecl)
			if ok && gd.Tok == token.CONST {
				for _, s := range gd.Specs {
					vs := s.(*ast.ValueSpec)
					for i, n := range vs.Names {
						if i < len(vs.Values) {
							if lit, ok := vs.Values[i].(*ast.BasicLit); ok && lit.Kind == token.INT {
								p.consts[n.Name] = litInt(lit.Value)
							}
						}
					}
				}
			}
			if !ok || gd.Tok != token.VAR {
				continue
			}
			for _, s := range gd.Specs {
				vs := s.(*ast.ValueSpec)
				for _, n := range vs.Names {
					p.globals[n.Name] = true
					low := strings.ToLower(n.Name)
					for _, w := range adminWords {
						if strings.Contains(low, w) {
							p.adminVars[n.Name] = true
						}
					}
				}
			}
		}
	}
	// Uses of p/reclaim/owned anywhere (usually in package-level var initialisers).
	for _, f := range files {
		ast.Inspect(f, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			path := p.imports[identName(sel.X)]
			if strings.Contains(path, "/reclaim/owned") && strings.HasPrefix(sel.Sel.Name, "New") && !p.usesOwned {
				p.usesOwned = true
				p.ownedFile, p.ownedLine = names[f], fset.Position(call.Pos()).Line
			}
			return true
		})
	}
	return p
}

// ---------------------------------------------------------------- per-function analysis

type funcFacts struct {
	findings     []Finding
	crossing     bool
	writes       bool
	ownerExit    bool
	adminGated   bool
	userContent  bool            // stores a user-supplied parameter without an admin gate
	writeTargets map[string]bool // globals written
	pendingDel   *pendingDeletion
}

// pendingDeletion is decided once we know which globals users write to.
type pendingDeletion struct {
	target  string
	finding Finding
}

type deletion struct {
	pos    token.Pos
	what   string
	target string
}

func analyzeFunc(fset *token.FileSet, file string, fd *ast.FuncDecl, pkg *pkgFacts) funcFacts {
	var ff funcFacts
	name := fd.Name.Name
	ff.crossing = isCrossing(fd)
	exported := ast.IsExported(name)

	callerVars := map[string]bool{} // idents holding the caller address
	params := map[string]string{}   // param name -> type expr string
	if fd.Type.Params != nil {
		for _, fl := range fd.Type.Params.List {
			t := exprString(fl.Type)
			for _, n := range fl.Names {
				params[n.Name] = t
			}
		}
	}

	var dels []deletion
	var writes []token.Pos
	ff.writeTargets = map[string]bool{}
	var lenChecked = map[string]bool{}
	ownerCmp, adminCheck := false, false
	var bigAllocs []token.Pos
	var storedParams []string

	ast.Inspect(fd.Body, func(n ast.Node) bool {
		switch x := n.(type) {
		case *ast.AssignStmt:
			// caller := cur.Previous().Address() / unsafe.PreviousRealm().Address() / OriginCaller()
			if len(x.Rhs) == 1 && isCallerExpr(x.Rhs[0]) {
				for _, l := range x.Lhs {
					if id, ok := l.(*ast.Ident); ok {
						callerVars[id.Name] = true
					}
				}
			}
			for i, l := range x.Lhs {
				root := rootIdent(l)
				if root == "" || !pkg.globals[root] {
					continue
				}
				var rhs ast.Expr
				if i < len(x.Rhs) {
					rhs = x.Rhs[i]
				}
				switch {
				case isNil(rhs):
					dels = append(dels, deletion{x.Pos(), root + " = nil", root})
				case isTruncation(rhs, root):
					dels = append(dels, deletion{x.Pos(), "truncate " + root, root})
				default:
					writes = append(writes, x.Pos())
					ff.writeTargets[root] = true
					if call, ok := rhs.(*ast.CallExpr); ok && identName(call.Fun) == "append" {
						for _, a := range call.Args[1:] {
							if p := paramIn(a, params); p != "" {
								storedParams = append(storedParams, p)
							}
						}
					}
				}
			}
		case *ast.CallExpr:
			fn := x.Fun
			if id, ok := fn.(*ast.Ident); ok && id.Name == "delete" && len(x.Args) > 0 && pkg.globals[rootIdent(x.Args[0])] {
				dels = append(dels, deletion{x.Pos(), "delete from " + rootIdent(x.Args[0]), rootIdent(x.Args[0])})
				if anyCaller(x.Args[1:], callerVars) {
					ownerCmp = true
				}
			}
			if sel, ok := fn.(*ast.SelectorExpr); ok {
				root := rootIdent(sel.X)
				m := sel.Sel.Name
				if pkg.globals[root] {
					switch m {
					case "Remove", "Delete", "Clear", "Reset", "Pop", "RemoveAt":
						dels = append(dels, deletion{x.Pos(), root + "." + m, root})
						if anyCaller(x.Args, callerVars) {
							ownerCmp = true // keyed by the caller: users delete only their own entry
						}
					case "Set", "Insert", "Append", "Push", "Put", "Add":
						writes = append(writes, x.Pos())
						ff.writeTargets[root] = true
						for _, a := range x.Args {
							if p := paramIn(a, params); p != "" {
								storedParams = append(storedParams, p)
							}
						}
					case "Has", "Contains", "IsAdmin", "IsMember", "IsModerator":
						if anyCaller(x.Args, callerVars) {
							adminCheck = true
						}
					}
				}
				// ownable-style guards: AssertOwnedByPrevious, AssertCallerIsOwner, assertAdmin...
				low := strings.ToLower(m)
				if strings.HasPrefix(low, "assert") && (strings.Contains(low, "own") || strings.Contains(low, "admin") || strings.Contains(low, "auth")) {
					adminCheck = true
				}
				if pkg.imports[root] != "" && strings.Contains(pkg.imports[root], "/reclaim/registry") && m == "Register" {
					pkg.usesRegistry = true
					pkg.registryFile, pkg.registryLine = file, fset.Position(x.Pos()).Line
				}
			}
			if id, ok := fn.(*ast.Ident); ok {
				low := strings.ToLower(id.Name)
				if (strings.HasPrefix(low, "assert") || strings.HasPrefix(low, "must") || strings.HasPrefix(low, "is") || strings.HasPrefix(low, "check") || strings.HasPrefix(low, "only")) &&
					containsAny(low, "admin", "owner", "mod", "auth", "operator") {
					adminCheck = true
				}
				if id.Name == "make" && len(x.Args) >= 2 {
					n := 0
					if lit, ok := x.Args[1].(*ast.BasicLit); ok && lit.Kind == token.INT {
						n = litInt(lit.Value)
					} else if id, ok := x.Args[1].(*ast.Ident); ok {
						n = pkg.consts[id.Name]
					}
					if n >= 4096 {
						bigAllocs = append(bigAllocs, x.Pos())
					}
				}
			}
			if sel, ok := fn.(*ast.SelectorExpr); ok && identName(sel.X) == "strings" && sel.Sel.Name == "Repeat" {
				bigAllocs = append(bigAllocs, x.Pos())
			}
			// len(param) bounds
			if id, ok := fn.(*ast.Ident); ok && id.Name == "len" && len(x.Args) == 1 {
				if a, ok := x.Args[0].(*ast.Ident); ok {
					if _, isParam := params[a.Name]; isParam {
						lenChecked[a.Name] = true
					}
				}
			}
		case *ast.BinaryExpr:
			if x.Op == token.EQL || x.Op == token.NEQ {
				lc, rc := isCallerSide(x.X, callerVars), isCallerSide(x.Y, callerVars)
				if lc || rc {
					other := x.Y
					if rc {
						other = x.X
					}
					switch o := other.(type) {
					case *ast.SelectorExpr:
						// caller == p.Author / r.Owner: record-owner check (unless it's a global admin field)
						if pkg.adminVars[rootIdent(o)] {
							adminCheck = true
						} else {
							ownerCmp = true
						}
					case *ast.Ident:
						if pkg.adminVars[o.Name] || pkg.globals[o.Name] {
							adminCheck = true
						} else {
							ownerCmp = true // compared with a local (e.g. author := post.Author)
						}
					case *ast.CallExpr:
						ownerCmp = true
					}
				}
			}
		}
		return true
	})

	if len(writes) > 0 && len(storedParams) > 0 && pkg.firstWriteFile == "" && ff.crossing {
		pkg.firstWriteFile, pkg.firstWriteLine = file, fset.Position(writes[0]).Line
	}
	ff.writes = len(writes) > 0
	ff.adminGated = adminCheck && !ownerCmp
	ff.userContent = len(storedParams) > 0 && !ff.adminGated

	if !ff.crossing || !exported {
		return ff
	}
	line := func(p token.Pos) int { return fset.Position(p).Line }

	if len(dels) > 0 {
		d := dels[0]
		switch {
		case ownerCmp:
			ff.ownerExit = true
		case adminCheck:
			ff.pendingDel = &pendingDeletion{d.target, Finding{Rule: AdminRefundCapture, Severity: Med, File: file, Line: line(d.pos), Func: name,
				Message: "An admin/moderator-only function deletes data users wrote (" + d.what + ") without checking whose it is. " +
					"Whoever signs receives the deposit refund for bytes other users paid for.",
				Confidence: 0.7}}
		default:
			ff.pendingDel = &pendingDeletion{d.target, Finding{Rule: RefundCaptureRisk, Severity: High, File: file, Line: line(d.pos), Func: name,
				Message: "This exported function deletes stored data (" + d.what + ") without checking that the caller owns it. " +
					"Anyone who calls it receives the deposit refund for bytes someone else paid for.",
				Confidence: 0.65}}
		}
	}

	// Admin-gated functions configuring the realm are not user storage.
	if ff.adminGated {
		ff.findings = nil
		return ff
	}

	seen := map[string]bool{}
	for _, p := range storedParams {
		t := params[p]
		if seen[p] || lenChecked[p] || !(t == "string" || t == "[]byte" || strings.HasPrefix(t, "[]")) {
			continue
		}
		seen[p] = true
		ff.findings = append(ff.findings, Finding{Rule: DepositDrainRisk, Severity: Med, File: file, Line: line(fd.Pos()), Func: name,
			Message:    "User-supplied `" + p + "` is stored without a length limit, so one call can lock an unbounded deposit from the signer.",
			Confidence: 0.6})
	}
	for _, p := range bigAllocs {
		if ff.writes {
			ff.findings = append(ff.findings, Finding{Rule: StorageBloat, Severity: Med, File: file, Line: line(p), Func: name,
				Message:    "Allocates a large fixed-size value in a state-writing function; every call may lock a large deposit from the signer.",
				Confidence: 0.5})
			break
		}
	}
	return ff
}

// ---------------------------------------------------------------- AST helpers

func isCrossing(fd *ast.FuncDecl) bool {
	if fd.Type.Params == nil || len(fd.Type.Params.List) == 0 {
		return false
	}
	first := fd.Type.Params.List[0]
	id, ok := first.Type.(*ast.Ident)
	return ok && id.Name == "realm"
}

// isCallerExpr matches cur.Previous().Address(), unsafe.PreviousRealm().Address(),
// runtime.PreviousRealm().Address(), std.PrevRealm().Addr(), unsafe.OriginCaller(),
// std.GetOrigCaller() and similar.
func isCallerExpr(e ast.Expr) bool {
	s := exprString(e)
	return strings.Contains(s, "Previous().Address()") ||
		strings.Contains(s, "Previous().PkgPath()") ||
		strings.Contains(s, "PreviousRealm().Address()") ||
		strings.Contains(s, "PrevRealm().Addr") ||
		strings.Contains(s, "OriginCaller()") ||
		strings.Contains(s, "GetOrigCaller()") ||
		strings.Contains(s, "GetCallerAt(")
}

func isCallerSide(e ast.Expr, callerVars map[string]bool) bool {
	if id, ok := e.(*ast.Ident); ok && callerVars[id.Name] {
		return true
	}
	if call, ok := e.(*ast.CallExpr); ok {
		if sel, ok := call.Fun.(*ast.SelectorExpr); ok && sel.Sel.Name == "String" {
			return isCallerSide(sel.X, callerVars)
		}
	}
	return isCallerExpr(e)
}

func anyCaller(args []ast.Expr, callerVars map[string]bool) bool {
	for _, a := range args {
		if isCallerSide(a, callerVars) {
			return true
		}
	}
	return false
}

func rootIdent(e ast.Expr) string {
	for {
		switch x := e.(type) {
		case *ast.Ident:
			return x.Name
		case *ast.SelectorExpr:
			e = x.X
		case *ast.IndexExpr:
			e = x.X
		case *ast.StarExpr:
			e = x.X
		case *ast.ParenExpr:
			e = x.X
		case *ast.CallExpr:
			e = x.Fun
		default:
			return ""
		}
	}
}

func identName(e ast.Expr) string {
	if id, ok := e.(*ast.Ident); ok {
		return id.Name
	}
	return ""
}

func isNil(e ast.Expr) bool {
	id, ok := e.(*ast.Ident)
	return ok && id.Name == "nil"
}

// isTruncation matches x[:n] and append(x[:i], x[i+1:]...).
func isTruncation(e ast.Expr, root string) bool {
	switch x := e.(type) {
	case *ast.SliceExpr:
		return rootIdent(x.X) == root
	case *ast.CallExpr:
		if identName(x.Fun) == "append" && len(x.Args) >= 2 && x.Ellipsis.IsValid() {
			if s, ok := x.Args[0].(*ast.SliceExpr); ok && rootIdent(s.X) == root {
				return true
			}
		}
	}
	return false
}

func paramIn(e ast.Expr, params map[string]string) string {
	found := ""
	ast.Inspect(e, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok {
			if _, isP := params[id.Name]; isP && id.Name != "cur" {
				found = id.Name
				return false
			}
		}
		// ignore len(x)/bounded slices
		if call, ok := n.(*ast.CallExpr); ok && identName(call.Fun) == "len" {
			return false
		}
		return true
	})
	return found
}

func exprString(e ast.Expr) string {
	switch x := e.(type) {
	case nil:
		return ""
	case *ast.Ident:
		return x.Name
	case *ast.SelectorExpr:
		return exprString(x.X) + "." + x.Sel.Name
	case *ast.CallExpr:
		return exprString(x.Fun) + "()"
	case *ast.StarExpr:
		return "*" + exprString(x.X)
	case *ast.ArrayType:
		return "[]" + exprString(x.Elt)
	case *ast.MapType:
		return "map[" + exprString(x.Key) + "]" + exprString(x.Value)
	case *ast.IndexExpr:
		return exprString(x.X) + "[]"
	case *ast.Ellipsis:
		return "..." + exprString(x.Elt)
	case *ast.ParenExpr:
		return exprString(x.X)
	}
	return ""
}

func containsAny(s string, subs ...string) bool {
	for _, x := range subs {
		if strings.Contains(s, x) {
			return true
		}
	}
	return false
}

func litInt(s string) int {
	s = strings.ReplaceAll(s, "_", "")
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			return 0
		}
		n = n*10 + int(c-'0')
	}
	return n
}
