package analyzer

import (
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
)

// Advice is a storage-diet suggestion with an estimated effect.
type Advice struct {
	File    string `json:"file"`
	Line    int    `json:"line"`
	Pattern string `json:"pattern"`
	Advice  string `json:"advice"`
	Savings string `json:"savings"`
}

// Diet suggests cheaper storage layouts. Heuristic and advisory only.
func Diet(files []File) []Advice {
	var out []Advice
	fset := token.NewFileSet()
	for _, f := range files {
		if !strings.HasSuffix(f.Name, ".gno") || strings.HasSuffix(f.Name, "_test.gno") {
			continue
		}
		af, err := parser.ParseFile(fset, f.Name, f.Src, parser.SkipObjectResolution)
		if err != nil {
			continue
		}
		globals := map[string]string{} // name -> type/initializer description
		for _, d := range af.Decls {
			if gd, ok := d.(*ast.GenDecl); ok && gd.Tok == token.VAR {
				for _, s := range gd.Specs {
					vs := s.(*ast.ValueSpec)
					for _, n := range vs.Names {
						globals[n.Name] = exprString(vs.Type)
					}
				}
			}
		}
		ast.Inspect(af, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.AssignStmt:
				// logs = append(logs, ...) on a package-level slice with no truncation nearby
				for i, l := range x.Lhs {
					id, ok := l.(*ast.Ident)
					if !ok {
						continue
					}
					if _, g := globals[id.Name]; !g || i >= len(x.Rhs) {
						continue
					}
					if call, ok := x.Rhs[i].(*ast.CallExpr); ok && identName(call.Fun) == "append" && rootIdent(call.Args[0]) == id.Name {
						if !strings.Contains(f.Src, id.Name+" = "+id.Name+"[") && !strings.Contains(f.Src, id.Name+"[1:]") {
							out = append(out, Advice{File: f.Name, Line: fset.Position(x.Pos()).Line, Pattern: "unbounded-log",
								Advice:  "`" + id.Name + "` grows forever. Keep a bounded ring (e.g. last 100 entries) or store entries in p/reclaim/owned so authors can release them.",
								Savings: "caps storage at the ring size; old entries stop costing deposits"})
						}
					}
					// full-copy revisions: history = append(history, *doc) / snapshot copies
					if call, ok := x.Rhs[i].(*ast.CallExpr); ok && identName(call.Fun) == "append" && len(call.Args) > 1 {
						if _, star := call.Args[1].(*ast.StarExpr); star {
							out = append(out, Advice{File: f.Name, Line: fset.Position(x.Pos()).Line, Pattern: "full-copy-revision",
								Advice:  "Appends a full copy of a value. Store a diff or a pointer to the existing object instead of copying it.",
								Savings: "≈ size of the copied value per write"})
						}
					}
				}
			case *ast.CallExpr:
				if sel, ok := x.Fun.(*ast.SelectorExpr); ok && sel.Sel.Name == "Set" && len(x.Args) == 2 {
					if cl, ok := x.Args[1].(*ast.CompositeLit); ok && len(cl.Elts) >= 6 {
						out = append(out, Advice{File: f.Name, Line: fset.Position(x.Pos()).Line, Pattern: "wide-record",
							Advice:  "Stores a wide struct per key. Move rarely-read fields to a separate tree, or derive them (e.g. timestamps from block height).",
							Savings: "≈ 10–40 bytes per removed field per record"})
					}
				}
			}
			return true
		})
	}
	return out
}
