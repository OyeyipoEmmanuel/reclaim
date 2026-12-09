package analyzer

import "math"

// GradeInput combines everything the Fair Realm Index knows about a realm.
type GradeInput struct {
	Result       *Result
	TermsFair    *bool    // declared terms (registered realms); nil = not registered
	LeakageRatio *float64 // refunded-beyond-own-payments / total paid (event-derived); nil = no data
}

// Grade is the outcome.
type Grade struct {
	Letter     string   `json:"grade"`
	Score      float64  `json:"score"`
	Confidence float64  `json:"confidence"`
	Reasons    []string `json:"reasons"`
}

// Score weights. Documented in docs/analyzer-rules.md#grading.
const (
	base               = 70.0
	bonusOwned         = 20.0
	bonusFairTerms     = 10.0
	penaltyUnfairTerms = 25.0
	penaltyCapture     = 30.0
	penaltyAdmin       = 20.0
	penaltyNoExit      = 25.0
	penaltyDrain       = 10.0
	penaltyBloat       = 5.0
	maxLeakPenalty     = 30.0
)

// ComputeGrade turns findings, declared terms and observed leakage into A–F.
func ComputeGrade(in GradeInput) Grade {
	r := in.Result
	g := Grade{Score: base}
	add := func(d float64, why string) {
		g.Score += d
		g.Reasons = append(g.Reasons, why)
	}
	if !r.HasUserStorage && !r.UsesOwned {
		g.Score = 95
		g.Reasons = append(g.Reasons, "no user-paid state written by exported functions")
	}
	if r.UsesOwned {
		add(bonusOwned, "stores user data with p/reclaim/owned")
	}
	if in.TermsFair != nil {
		if *in.TermsFair {
			add(bonusFairTerms, "declares fair Deposit Terms")
		} else {
			add(-penaltyUnfairTerms, "declares unfair Deposit Terms")
		}
	}
	if n := r.Count(RefundCaptureRisk); n > 0 {
		add(-math.Min(float64(n)*penaltyCapture, 2*penaltyCapture), "anyone can delete others' data and collect the refund")
	}
	if n := r.Count(AdminRefundCapture); n > 0 {
		add(-math.Min(float64(n)*penaltyAdmin, 2*penaltyAdmin), "admins can delete users' data and collect the refund")
	}
	if r.Has(NoExit) {
		add(-penaltyNoExit, "users cannot delete their own data")
	}
	if n := r.Count(DepositDrainRisk); n > 0 {
		add(-math.Min(float64(n)*penaltyDrain, 2*penaltyDrain), "unbounded user input is stored")
	}
	if r.Has(StorageBloat) {
		add(-penaltyBloat, "large fixed allocations stored per call")
	}
	if in.LeakageRatio != nil && *in.LeakageRatio > 0 {
		add(-math.Min(*in.LeakageRatio*100, maxLeakPenalty), "observed refunds collected by non-payers")
	}
	g.Score = math.Max(0, math.Min(100, g.Score))
	switch {
	case g.Score >= 90:
		g.Letter = "A"
	case g.Score >= 75:
		g.Letter = "B"
	case g.Score >= 60:
		g.Letter = "C"
	case g.Score >= 45:
		g.Letter = "D"
	case g.Score >= 30:
		g.Letter = "E"
	default:
		g.Letter = "F"
	}
	g.Confidence = 0.5
	if in.TermsFair != nil {
		g.Confidence += 0.2
	}
	if in.LeakageRatio != nil {
		g.Confidence += 0.2
	}
	if !r.Has(ParseError) && r.Files > 0 {
		g.Confidence += 0.1
	}
	g.Confidence = math.Min(1, g.Confidence)
	return g
}
