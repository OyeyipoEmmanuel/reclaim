# Analyzer rules and grading

The analyzer (`services/analyzer`, also `reclaim lint`) reads a realm's Gno source with Go's parser. It does not run
the code. It looks for one question: **can someone other than the payer free bytes, and so collect the refund?**
Grades combine these findings with the realm's declared terms and, when the indexer has data, observed refunds.

## Rules

| Rule | Severity | Fires when | Why it matters |
|------|----------|------------|----------------|
| `REFUND_CAPTURE_RISK` | high | An exported function deletes package state (`delete(m, k)`; a `.Remove/.Delete/.Clear/.Reset/.Pop/.RemoveAt` call on a global; assigning `nil`; truncating a slice with `x[:n]` or `append(x[:i], x[i+1:]...)`) and nothing ties what it deletes to the caller. | Anyone can delete other users' data. The deleter signs, so the deleter gets the refund. |
| `ADMIN_REFUND_CAPTURE` | medium | Same deletion, but the function is gated on an admin/moderator check, and the data deleted is data users wrote. | Moderation that deletes moves users' deposits to the moderator. Hiding does not. |
| `NO_EXIT` | high | Exported functions write user-supplied data into package state, and no exported function lets a user delete their own entries. | The deposit is locked forever. |
| `DEPOSIT_DRAIN_RISK` | medium | A user-supplied string or slice is stored without a length check. | One call can lock an unbounded deposit from the signer. |
| `STORAGE_BLOAT` | medium | A state-writing function allocates a large value: `make(T, N)` with N ≥ 4,096 (package constants resolved), or `strings.Repeat`. | Every call locks a large deposit. |
| `FAIR_BY_CONSTRUCTION` | info | The realm stores user data with `p/reclaim/owned`. | Only owners can release, by construction. |
| `RECLAIM_REGISTERED` | info | The realm calls `registry.Register`. | One-click reclaim works, terms are on chain. |
| `PARSE_ERROR` | info | A file could not be parsed. | Lowers confidence. |

### What counts as "tied to the caller"

A deletion is treated as owner-only when the key is derived from the caller
(`cur.Previous().Address()`, `cur.Previous().PkgPath()`, `runtime.PreviousRealm().Address()`, older
`std.PrevRealm().Addr()`, or a local assigned from one of those), or when the function compares a stored owner field
with the caller before deleting (`if rec.Owner != caller { panic(...) }`).

### What counts as "data users wrote"

Pass 1 marks package-level variables written by exported functions that store a user-supplied parameter and are not
admin-gated. Pass 2 reports admin deletions only for those variables. Deleting admin-only config (an allowlist, a
moderator set) is not refund capture: the admin paid for it.

### Known limits

- Static, per-package, no cross-package data flow. A realm that deletes through a helper in another package is not seen.
- "Admin-gated" is recognised by common shapes: calls named `assert*`/`must*`/`is*`/`check*` mentioning admin,
  owner, mod, auth or operator (`AssertOwnedByPrevious`, `assertAdmin`), and comparing the caller with a global whose
  name contains admin/owner/moderator/operator/authority/dao/manager. Unusual gates may be missed, which can turn an admin finding into a high one.
- It cannot tell intent. A realm may delete others' data on purpose (expiry sweeps). The fix is to publish terms that
  say so (`SweepAllowed`), which the grade rewards.

Tested cases, including false-positive fixtures, are in `services/analyzer/analyzer_test.go`.

## Grading

Start at **70**. A realm with no user-paid state starts at **95**.

| Signal | Change |
|--------|-------:|
| Uses `p/reclaim/owned` | +20 |
| Declares fair terms (registered) | +10 |
| Declares unfair terms | −25 |
| Each `REFUND_CAPTURE_RISK` | −30 (max −60) |
| Each `ADMIN_REFUND_CAPTURE` | −20 (max −40) |
| `NO_EXIT` | −25 |
| Each `DEPOSIT_DRAIN_RISK` | −10 (max −20) |
| `STORAGE_BLOAT` | −5 |
| Observed leakage: refunds beyond own payments ÷ total paid | −(ratio × 100), max −30 |

Clamped to 0–100. **A** ≥ 90, **B** ≥ 75, **C** ≥ 60, **D** ≥ 45, **E** ≥ 30, **F** below.

**Confidence** starts at 0.5: +0.2 if the realm declares terms, +0.2 if there is event data, +0.1 if every file parsed.

### Grades of the demo realms (from `reclaim lint` and the analyzer run on a local chain)

| Realm | Grade | Why |
|-------|:-----:|-----|
| `demo/fairbook` | A | owned store, registered, fair terms |
| `demo/expiringboard` | A | owned store, registered, expiry disclosed |
| `home` | A | no user-paid state |
| `index`, `registry` | C | store realm/publisher state without the owned store; no findings |
| `demo/drain` | E | unbounded writes, no exit |
| `demo/unfairbook` | F | moderator deletes users' posts (refund capture), no owner exit |

## Publishing

`services/analyzer/cmd/analyzer` writes a JSON report, prints its sha256, and prints the `gnokey` command that
publishes the grades to `r/reclaim/index` (`Publish(runID, height, reportHash, reportURL, methodology, grades)`).
Anyone can re-run the analyzer on the same height and compare the hash.
