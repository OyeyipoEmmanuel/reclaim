package analyzer

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"

	"reclaim/internal/chain"
)

// FetchOnChain downloads a package's source files via vm/qfile.
func FetchOnChain(ctx context.Context, rpc *chain.RPC, pkgPath string) ([]File, error) {
	listing, err := rpc.File(ctx, pkgPath)
	if err != nil {
		return nil, err
	}
	var files []File
	for _, name := range strings.Split(listing, "\n") {
		name = strings.TrimSpace(name)
		if !strings.HasSuffix(name, ".gno") {
			continue
		}
		src, err := rpc.File(ctx, pkgPath+"/"+name)
		if err != nil {
			return nil, err
		}
		files = append(files, File{Name: name, Src: src})
	}
	return files, nil
}

// LoadDir reads a local package directory.
func LoadDir(dir string) ([]File, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var files []File
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".gno") {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err != nil {
			return nil, err
		}
		files = append(files, File{Name: filepath.Join(dir, e.Name()), Src: string(b)})
	}
	return files, nil
}

// DeclaredTerms reads a realm's Deposit Terms from the Reclaim registry, if registered.
// Returns nil when the realm is not registered.
func DeclaredTerms(ctx context.Context, rpc *chain.RPC, registryPath, realm string) *bool {
	out, err := rpc.Eval(ctx, registryPath, `TermsJSON("`+realm+`")`)
	if err != nil {
		return nil
	}
	js := chain.UnquoteEval(out)
	var t struct {
		OwnerCanRelease bool `json:"owner_can_release"`
		AdminCanDelete  bool `json:"admin_can_delete"`
	}
	if json.Unmarshal([]byte(js), &t) != nil {
		return nil
	}
	fair := t.OwnerCanRelease && !t.AdminCanDelete
	return &fair
}
