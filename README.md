# Reclaim

**Your storage deposit is yours.** Reclaim shows where your gno.land storage deposits are, flags realms that hand
them to someone else, and gets them back in one transaction.

On gno.land every byte you write locks a deposit. When those bytes are freed, the refund goes to **whoever signs
the transaction that frees them**, not to whoever paid. So:

- a moderator who deletes your post collects your deposit;
- a realm with no delete function keeps your deposit locked forever;
- a call to one realm can lock deposits in other realms you never called.

None of this shows up in a wallet. Reclaim makes it visible and fixes what can be fixed without a chain change.

## The story in four steps

The integration test replays all four steps on a real gnoland node ([`reclaim_refunds.txtar`](realms/testdata/reclaim_refunds.txtar)).

1. **Alice posts on an unfair board and a moderator deletes it.** The moderator's transaction carries the refund
   for Alice's bytes. That is refund capture, and on most realms today it is the default.
2. **On a fair board the moderator can only hide.** Their attempt to delete is refused (`only the record's
   owner`). When Alice deletes her own post, the refund goes to Alice.
3. **Alice reclaims everything in one transaction.** Realms registered with the Reclaim registry let her free all
   her records at once. She signs, so she gets the refund.
4. **A call to one realm locks deposits in another.** `drain.Greet` locks 2.1073 GNOT in `drain` and 0.2604 GNOT
   in `unfairbook`, which Alice never called. Deposit Guard shows both before she signs.

## What's in the box

| | What it does |
|---|---|
| **Scan** (website, API, CLI) | Per address: deposits per realm, what you can reclaim now, refunds someone else collected. |
| **Reclaim** (`r/…/reclaim/registry`) | Free your own records in every registered realm in one transaction. |
| **Deposit Guard** (browser extension and web page) | Dry-runs a call before your wallet asks you to sign and lists every deposit it would lock, flagging realms you did not call. |
| **Fairness index** (analyzer and `r/…/reclaim/index`) | Grades realms A–F from their source, declared terms and observed refunds. Published on chain; authors can reply. |
| **Developer kit** | `p/…/reclaim/owned` (only owners free their bytes; moderators hide), `p/…/reclaim/terms`, `reclaim lint` with a GitHub Action, React widgets. |

Every number Reclaim shows says where it came from: **read from the chain**, **from on-chain deposit events**, an
**estimate**, a **dry run**, or **inferred** with a confidence.

## Numbers you can check

- **5 refund scenarios on a real gnoland node, all passing** (`scripts/run-integration.sh`). Plus 37 Gno, 18 Go
  and 14 SDK test functions, which CI runs on every push, and 4 browser tests run against the local stack.
- **A reclaim of 3,362 bytes refunded 336,200 ugnot to the signer** on the integration node (100 ugnot per byte).
  Deposits and refunds shown by Reclaim are summed from chain events; byte counts per record are estimates,
  within 1.3% of the measured storage change for a fairbook post.
- **A fair post costs 31% more storage than an unfair one**: 3,429 bytes versus 2,622, the price of an owner index.
  Measured, not estimated ([`docs/mechanics.md`](docs/mechanics.md)).
- **0 imports of `chain/banker` or `unsafe`** in the on-chain code, so nothing is held for manual review on Onyx.

## How it works

- **Deposits come from chain events.** A tx-indexer feeds the Reclaim indexer, which stores every storage lock and
  refund per address and realm in PostgreSQL. Locked amounts are exact for your own transactions.
- **"Reclaimable now" is read live from the chain.** The website asks each registered realm how many of your records
  it holds, then sends one `ReclaimMany` call (in chunks of 20 realms) for you to sign.
- **Dry runs need only your public key.** Deposit Guard simulates a call on the node before your wallet signs and
  lists every realm whose storage would grow. Realms you did not call are flagged.
- **Fair realms record owners.** `p/…/reclaim/owned` stores who wrote each record. Only that owner can free it;
  moderators can hide it. This is also what makes "someone else collected your refund" exact.
- **Grades come from source code.** The analyzer reads each realm's source for refund capture, data that can never
  be deleted and unbounded growth, adds declared terms and observed refunds, and publishes grades on chain.

## Honest limitations

- **Refunds still go to the signer at the protocol level.** Reclaim works around it; fixing it needs a consensus
  change. Proposals are in [`docs/governance.md`](docs/governance.md).
- **"Whose bytes were freed" is exact only for realms that record owners.** For other realms Reclaim shows per-realm
  leakage (addresses that received more refunds than they paid), which is exact from events. Per-object attribution
  needs a replay node; the design is in [`docs/attribution.md`](docs/attribution.md), not built.
- **Scripts and package uploads cannot be dry-run without a real signature** (gno.land requires it). Deposit Guard
  says so instead of guessing.
- **A registered realm decides what a reclaim frees.** The registry checks the caller is a user and passes their
  address; realms built on `p/…/reclaim/owned` can only free that user's records.
- **The price per byte is a chain parameter.** It was 100 ugnot on the integration node and 50 or 100 on local
  gnodev chains. Reclaim reads deposits from events and never assumes a price.
- **The analyzer is heuristic** and works per package. [`docs/analyzer-rules.md`](docs/analyzer-rules.md) lists what
  it can miss.
- **Not tested yet:** signing with the real Adena wallet (Reclaim all, and Deposit Guard wrapping Adena), alert
  delivery by Telegram, Discord or email, and the deployment on Onyx.

## Packages

Namespace: `nym-deleo123`. Change it with `scripts/set-namespace.sh`.

| Package | Path | Status |
|---|---|---|
| Owned store | `gno.land/p/nym-deleo123/reclaim/owned` | Not on Onyx yet |
| Storage terms | `gno.land/p/nym-deleo123/reclaim/terms` | Not on Onyx yet |
| Size estimates | `gno.land/p/nym-deleo123/reclaim/size` | Not on Onyx yet |
| Registry | `gno.land/r/nym-deleo123/reclaim/registry` | Not on Onyx yet |
| Fairness index | `gno.land/r/nym-deleo123/reclaim/index` | Not on Onyx yet |
| Home page | `gno.land/r/nym-deleo123/reclaim/home` | Not on Onyx yet |
| Demo realms | `gno.land/r/nym-deleo123/reclaim/demo/{unfairbook,fairbook,expiringboard,drain}` | Not on Onyx yet |

All ten deploy in order with `scripts/deploy.sh`, tested on a fresh local chain.

## Repository

```
realms/            Gno packages, realms and the real-node integration test
cmd/reclaim        CLI: scan, lint, estimate, simulate, leak-check, codemod
internal/          chain client (RPC, tx-indexer, event decoding) and PostgreSQL store
services/          indexer, REST API, analyzer, notifier
packages/sdk       TypeScript: API client, chain queries, dry runs, tx builders, Adena, React widgets
packages/ui        shared React components
apps/web           Next.js website
apps/extension     Deposit Guard (Chrome MV3)
scripts/           local chain, demo data, namespace, deploy, integration test
docs/              mechanics, builders, deployment, analyzer rules, attribution, governance
```

## Docs

- [`docs/mechanics.md`](docs/mechanics.md): how deposits and refunds work, with sources and measured numbers.
- [`docs/builders.md`](docs/builders.md): make your realm fair in ten lines, storage terms, lint in CI.
- [`docs/deployment.md`](docs/deployment.md): run the full stack locally, run the tests, deploy the realms.
- [`docs/analyzer-rules.md`](docs/analyzer-rules.md): every rule and how grades are computed.
- [`docs/attribution.md`](docs/attribution.md): who paid for which bytes, and what it would take to know for any realm.
- [`docs/governance.md`](docs/governance.md): proposals to make deposits fair by default.

## Run it locally

Linux, macOS or WSL, with `gnodev`, `gno` and `gnokey` installed ([details](docs/deployment.md)).

```sh
scripts/dev.sh -node-rpc-listener 0.0.0.0:26657      # local chain with every Reclaim realm
scripts/seed-local.sh                                # demo activity
RPC_URL=http://<wsl-ip>:26657 docker compose up -d   # indexer, API, Postgres
pnpm install && pnpm --filter @reclaim/sdk build && pnpm --filter @reclaim/web dev   # http://localhost:3000
```

## License

Apache-2.0, see [`LICENSE`](LICENSE).
