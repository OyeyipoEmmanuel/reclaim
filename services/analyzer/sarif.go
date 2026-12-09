package analyzer

import "encoding/json"

// RuleDocs are the human descriptions used in SARIF and the web app.
var RuleDocs = map[string]string{
	RefundCaptureRisk:  "An exported function deletes stored data without checking the caller owns it. The caller receives the storage-deposit refund for bytes someone else paid for.",
	AdminRefundCapture: "An admin/moderator-only function deletes other users' data. The admin receives the deposit refund for bytes the users paid for. Prefer hiding (p/reclaim/owned Hide/Evict).",
	DepositDrainRisk:   "User input is stored without a length limit, so a single call can lock an unbounded storage deposit from the signer.",
	StorageBloat:       "A large fixed-size value is stored on every call, locking a large deposit from the signer each time.",
	NoExit:             "Users pay deposits to write here but cannot delete their own data, so deposits stay locked forever.",
	FairByConstruction: "User data is stored with p/reclaim/owned: only owners can free their bytes.",
	IntegratedReclaim:  "The realm publishes Deposit Terms through the Reclaim registry.",
	ParseError:         "The file could not be parsed.",
}

// SARIF renders findings as SARIF 2.1.0 for GitHub code scanning.
func SARIF(results []*Result) ([]byte, error) {
	type msg struct {
		Text string `json:"text"`
	}
	type region struct {
		StartLine int `json:"startLine"`
	}
	type artifact struct {
		URI string `json:"uri"`
	}
	type phys struct {
		ArtifactLocation artifact `json:"artifactLocation"`
		Region           region   `json:"region"`
	}
	type loc struct {
		PhysicalLocation phys `json:"physicalLocation"`
	}
	type result struct {
		RuleID    string `json:"ruleId"`
		Level     string `json:"level"`
		Message   msg    `json:"message"`
		Locations []loc  `json:"locations"`
	}
	type rule struct {
		ID               string `json:"id"`
		ShortDescription msg    `json:"shortDescription"`
		HelpURI          string `json:"helpUri"`
	}
	var rules []rule
	for _, id := range []string{RefundCaptureRisk, AdminRefundCapture, DepositDrainRisk, StorageBloat, NoExit, FairByConstruction, IntegratedReclaim, ParseError} {
		rules = append(rules, rule{ID: id, ShortDescription: msg{RuleDocs[id]}, HelpURI: "https://github.com/reclaim-deposits/reclaim/blob/main/docs/analyzer-rules.md#" + id})
	}
	var out []result
	for _, r := range results {
		for _, f := range r.Findings {
			lvl := "note"
			switch f.Severity {
			case High:
				lvl = "error"
			case Med:
				lvl = "warning"
			}
			out = append(out, result{RuleID: f.Rule, Level: lvl, Message: msg{f.Message},
				Locations: []loc{{phys{artifact{f.File}, region{max(f.Line, 1)}}}}})
		}
	}
	if out == nil {
		out = []result{}
	}
	doc := map[string]any{
		"$schema": "https://json.schemastore.org/sarif-2.1.0.json",
		"version": "2.1.0",
		"runs": []any{map[string]any{
			"tool":    map[string]any{"driver": map[string]any{"name": "reclaim-lint", "informationUri": "https://github.com/reclaim-deposits/reclaim", "rules": rules}},
			"results": out,
		}},
	}
	return json.MarshalIndent(doc, "", "  ")
}
