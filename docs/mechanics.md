# Storage deposit mechanics (verified against gnolang/gno master, 2026-12-05)

This file records what the chain actually does, with source locations, so every Reclaim number can point back to it.
Items marked **[source]** were read verbatim from the repository. Items marked **[summary]** come from a reading of the
code that has not yet been confirmed by a live run. Items marked **[to measure]** are proven by the scripts in
`realms/**/*.txtar` and `scripts/measure-*.sh` once run against a local `gnodev` chain.

## Settlement

`gno.land/pkg/sdk/vm/keeper.go` — `func (vm *VMKeeper) processStorageDeposit(ctx sdk.Context, caller crypto.Address, deposit std.Coins, gnostore gno.Store, params Params) error` **[summary]**

For every realm whose stored bytes changed in the transaction (`realmDiffs[path]`, plus params bytes recorded as
`vm:<realm>:<key>`):

| Case | Rule |
|---|---|
| Bytes added (`diff > 0`) | `required = diff × StoragePrice`. The deposit is taken from the tx's `-max-deposit` (or `DefaultDeposit` if unset). If the allowance is smaller than `required`, the tx fails. Coins move from the **caller (signer)** to the realm's storage-deposit address (`chain.DeriveStorageDepositAddr(pkgPath)`). |
| Bytes freed (`diff < 0`) | `released = -diff`. If the realm frees everything, the whole realm deposit is unlocked; otherwise `refund = rlm.Deposit × released ÷ rlm.Storage` (integer, truncating). |
| Refund recipient | The **caller (signer)**. If `ugnot` is in bank `RestrictedDenoms`, the refund goes to `StorageFeeCollector` instead and the event says `refund_withheld: true`. |

The chain keeps only realm-wide `Deposit` and `Storage`. It has no record of which signer paid for which bytes.
That is the root of refund capture (PRD §2.1 P1).

## Events **[source]** — `gnovm/stdlibs/chain/emit_event.go`

```go
type StorageDepositEvent struct {
    BytesDelta int64    `json:"bytes_delta"`
    FeeDelta   std.Coin `json:"fee_delta"`
    PkgPath    string   `json:"pkg_path"`
}
type StorageUnlockEvent struct {
    BytesDelta     int64    `json:"bytes_delta"`   // negative
    FeeRefund      std.Coin `json:"fee_refund"`
    PkgPath        string   `json:"pkg_path"`
    RefundWithheld bool     `json:"refund_withheld"`
}
```

User events from `chain.Emit(typ, k1, v1, ...)` arrive as `Event{type, attrs:[{key,value}], pkg_path}`. Limits: 64 pairs, 4096 bytes per attribute.

Note for the indexer: locks and refunds are **two different event types**. The PRD's single `fee_delta` column is
derived as `+FeeDelta.amount` for a lock and `-FeeRefund.amount` for an unlock.

## Params **[source]** — `gno.land/pkg/sdk/vm/params.go`

| Key | Default |
|---|---|
| `vm:p:storage_price` | `100ugnot` per byte (1 GNOT ≈ 10 KB) |
| `vm:p:default_deposit` | `100000000ugnot` (100 GNOT = 1 MB) |
| `vm:p:storage_fee_collector` | `AddressFromPreimage("storage_fee_collector")` |
| `bank:p:restricted_denoms` | read via `vm.bank.RestrictedDenoms(ctx)` |

## Queries **[source]** — `gno.land/pkg/sdk/vm/handler.go`

`vm/qrender` (`<pkg>:<path>`), `vm/qeval` (`<pkg>.<expr>`), `vm/qfile`, `vm/qfuncs`, `vm/qpaths`,
`vm/qstorage` (`<pkg>`), `vm/qdoc`, `vm/qpkg_json`, `vm/qobject_json`, `vm/qinertpaths`. Output capped at 1 MiB.
The exact text format of `qstorage` is parsed defensively by `services/indexer/chain` (it accepts both
`storage: N, deposit: M` text and JSON).

## Language **[source]** — `docs/resources/gno-interrealm-v2.md`, `gnovm/stdlibs/chain/runtime/unsafe/unsafe.gno`

- Crossing functions: `func F(cur realm, ...)`; called from another realm as `pkg.F(cross(cur), ...)`.
- Caller identity: `cur.Previous().Address()`; `cur.Previous().IsUser()` for direct user calls / `MsgRun`.
- `realm` values cannot be stored. Store `Address()` / `PkgPath()` instead.
- A closure carries the authority of the realm that created it (borrow rule #3). Reclaim's registry relies on this
  for reclaim handlers. **[to measure]** in `realms/r/nym-deleo123/reclaim/registry/registry_test.gno` and `scripts/measure-refunds.sh`.
- `unsafe.PreviousRealm()` exists but Reclaim never imports `chain/runtime/unsafe` or `chain/banker`, to stay
  outside Onyx's manual-review queue.

## Paths **[source]**

`gno.land/p/nt/avl/v0`, `gno.land/p/nt/seqid/v0`, `gno.land/p/nt/ufmt/v0`, `gno.land/p/nt/mux/v0`,
`gno.land/p/nt/markdown/sanitize/v0`, `gno.land/p/nt/uassert/v0`, `gno.land/p/nt/urequire/v0`.
`gnomod.toml`: `module = "..."`, `gno = "0.9"`.

Test helpers (`gnovm/tests/stdlibs/testing`): `testing.SetRealm(testing.NewUserRealm(addr))`,
`testing.SetOriginCaller`, `testing.SkipHeights(n)` (+5 s per height), `testing.NewCodeRealm(path)`.
Filetests support `// Storage:` (per-realm byte diff) and `// Events:` golden blocks.

## Namespaces **[source]**

`checkNamespacePermission` asks `gno.land/r/sys/names.IsAuthorizedAddressForNamespace(creator, ns)`. A deployer
can always use its own `g1…` address as namespace, or a registered username. Reclaim's sources use the namespace
`reclaim`; run `scripts/set-namespace.sh <your-namespace>` before deploying.

## Measured on a real node **[measured]**

`realms/testdata/reclaim_refunds.txtar` runs on the gno integration harness (a real gnoland node, not gnodev).
Each line below is an assertion in that file or a number printed by it. Run: `scripts/run-integration.sh`.

| # | Scenario | Result |
|---|----------|--------|
| 1 | Alice posts on `demo/unfairbook`, a moderator deletes it | The **moderator's** tx carries the `fee_refund`: refund capture. |
| 2 | Alice posts on `demo/fairbook`, a moderator hides it | No refund event. The moderator's `Release` is refused (`only the record's owner`). Alice's `Release` refunds Alice. |
| 3 | Reclaim through `registry.ReclaimFrom` (MsgCall) | `fee_refund` to the signer, `Reclaimed` event. Refund 3,362 bytes → 336,200 ugnot. |
| 4 | `demo/drain.Greet` | Locks a deposit in `demo/unfairbook`, a realm the user never called. |
| 5 | "Reclaim all" as a MsgRun script (what the web app's fallback sends) | The run realm counts as the user (`IsUserRun`); the `Reclaimed` event and refund name Alice's own address. |

### Sizes (bytes of realm storage per write)

| What | Bytes | Note |
|------|------:|------|
| One avl.Tree node holding a `bool` | 1,041 | node overhead dominates small values |
| unfairbook post (plain struct in avl) | 2,622 | |
| fairbook post, first design | 8,003 | per-owner subtrees + `time.Time` |
| fairbook post, shipped design | 3,429 | flat owner index, int64 unix times |
| `owned.estimate()` for that post | 3,474 | +1.3% vs actual (calibrated in `p/reclaim/size`) |

The shipped store costs about 31% more than the unfair one per post. That is the price of an owner index.

### Dry runs (`.app/simulate`), measured against gnodev

- A MsgCall can be dry-run with **no signature**, only a signature slot holding the caller's **public key**
  (the node checks it matches the caller). The node skips signature verification in simulate mode.
- MsgRun and MsgAddPackage **cannot** be dry-run that way: `gno.land/pkg/gnoland/app.go` `txCarriesCode`
  requires a real signature to simulate code-carrying messages.
- `drain.Greet` dry run: drain +42,146 bytes / 2.1073 GNOT; unfairbook +5,208 bytes / 0.2604 GNOT (surprise).
- On the wire a `std.Coin` inside these events is amino-encoded as a **string** (`"520800ugnot"`), not as a message.
- The price per byte on that gnodev was 50 ugnot; the integration node charged 100. **Never hardcode it**: read the
  `vm` storage price param.

### tx-indexer (checked against ghcr.io/gnolang/tx-indexer v1.5.1)

- Deposits are typed union members `StorageDepositEvent { bytes_delta fee_delta { denom amount } pkg_path }` and
  `StorageUnlockEvent { … fee_refund refund_withheld }`. A saved live response is `testdata/txindexer_live_v151.json`.
- Events emitted by a `p/` package (e.g. `p/reclaim/owned`) carry the **package's** path, not the realm using it.
  The indexer resolves the realm from the same tx (`store.RecordRealm`).
- `vm/qpaths` takes its limit on the query **path** (`vm/qpaths?limit=N`), not in the data.

### Known tooling issues on this gno revision (4c8ca19)

- `gnodev` given package directories as arguments fails every call into them with "unexpected node with location
  <pkg>:0:0". Running `gnodev local` from the workspace root (`realms/`, which has `gnowork.toml`) works.
  `scripts/dev.sh` does that.
- `gnoland start -lazy` panics on a bundled genesis tx (signer/pubkey mismatch). Use gnodev or the integration harness.
