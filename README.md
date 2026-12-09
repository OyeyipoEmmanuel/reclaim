# Reclaim

Fairness, safety and recovery for gno.land storage deposits.

On gno.land every byte you write locks a deposit. When bytes are freed, the refund goes to **whoever signs the
transaction that frees them**, not to whoever paid. So:

- a moderator who deletes your post collects your deposit;
- a realm with no delete function keeps your deposit locked forever;
- a call to one realm can lock deposits in other realms you never called.

Reclaim makes this visible and fixes what can be fixed without a chain change.

| Part | What it does |
|------|--------------|
| **Scan** (web, API, CLI) | Per address: deposits per realm, what you can reclaim now, refunds someone else collected. |
| **Reclaim** (`r/reclaim/registry`) | Free your own records in every registered realm in one transaction. You sign, so you get the refund. |
| **Deposit Guard** (extension, web, CLI) | Dry-runs a call before you sign and lists every deposit it would lock, flagging realms you did not call. |
| **Fairness index** (analyzer, `r/reclaim/index`) | Grades realms A–F from source, declared terms and observed refunds. Published on chain; authors can reply. |
| **Developer kit** | `p/reclaim/owned` (only owners free bytes; moderators hide), `p/reclaim/terms`, `reclaim lint` + SARIF action, React widgets. |

Every number Reclaim shows says where it came from: **read from the chain**, **from on-chain deposit events**,
**estimate**, **dry run**, or **inferred** (with a confidence).

## How deposits work

Short version in the web app's "How deposits work" page. Sourced, measured details in
[docs/mechanics.md](docs/mechanics.md), including a real-node test that proves each claim:

```
GNO_REPO=~/gno scripts/run-integration.sh
```

## Repository

```
realms/
  p/reclaim/owned       owner-tracked store: Put, Release (owner only), Hide, Evict, expiry + Sweep, events
  p/reclaim/terms       storage terms (who can delete, moderation, expiry) with history
  p/reclaim/size        byte estimates calibrated against measured storage deltas
  r/reclaim/registry    realms register reclaim handlers; users ReclaimFrom / ReclaimMany
  r/reclaim/index       on-chain fairness index snapshots and author replies
  r/reclaim/home        landing page on gnoweb
  r/reclaim/demo/*      unfairbook (refund capture), fairbook, expiringboard, drain (surprise deposits)
  testdata/*.txtar      real-node integration test
cmd/reclaim             CLI: scan, lint, estimate, simulate, leak-check, codemod
internal/chain          tm2 RPC, tx-indexer GraphQL, event decoding
internal/store          PostgreSQL schema and queries
services/indexer        follows tx-indexer, stores deposit and reclaim events
services/api            REST API (OpenAPI at /v1/openapi.json), badges
services/analyzer       static rules, grades, SARIF, publishes to r/reclaim/index
services/notifier       Telegram, Discord, email, webhook alerts
packages/sdk            TypeScript: API client, chain queries, dry runs, tx builders, Adena, React widgets
packages/ui             shared React components and styles
apps/web                Next.js site
apps/extension          Deposit Guard (Chrome MV3, WXT)
docs/                   mechanics, analyzer rules, attribution research, governance proposals, submission
```

## Run it locally

Needs Go 1.24+, Node 22+ with pnpm, Docker, and a checkout of [gnolang/gno](https://github.com/gnolang/gno)
with `gnodev`/`gno`/`gnokey` installed (`make install` in `gnovm` and `contribs/gnodev`). On Windows, run the
chain in WSL.

1. **Chain** (WSL/Linux):
   ```
   scripts/dev.sh -node-rpc-listener 0.0.0.0:26657
   ```
2. **Backend**: Postgres, tx-indexer, indexer, API. Point `RPC_URL` at the node as the containers see it. From
   Docker Desktop with the chain in WSL, use the WSL VM's IP (`hostname -I` in WSL); `host.docker.internal`
   does not reach WSL.
   ```
   RPC_URL=http://<wsl-ip>:26657 docker compose up -d --build
   RPC_URL=http://<wsl-ip>:26657 docker compose run --rm analyzer
   ```
3. **Web**:
   ```
   cp apps/web/.env.example apps/web/.env.local
   pnpm install && pnpm --filter @reclaim/sdk build && pnpm --filter @reclaim/web dev
   ```
4. **Extension**: `pnpm --filter @reclaim/extension build`, then load `apps/extension/.output/chrome-mv3` unpacked
   in `chrome://extensions`. Set the RPC per chain id in its popup.

Tests:

```
go test ./...                                   # Go
cd realms && gno test ./p/... ./r/...           # Gno unit tests
GNO_REPO=~/gno scripts/run-integration.sh       # real-node refund test
pnpm --filter @reclaim/sdk test                 # SDK
```

## Deploying the realms

Package paths must sit under a **namespace you control**. On gno.land that is either your own address
(`gno.land/r/g1youraddress/...`) or a username you registered in `gno.land/r/sys/names`. The sources use the
placeholder namespace `reclaim`. Rewrite it before deploying:

```
scripts/set-namespace.sh <your-username-or-g1-address>
```

That moves `realms/{p,r}/reclaim` to `realms/{p,r}/<ns>/reclaim` and rewrites every import, test, the registry's
own path constant, the SDK and web defaults, and the integration test. Then deploy everything in dependency order
(defaults target Onyx; packages already on chain are skipped, so it is safe to re-run):

```
scripts/deploy.sh <gnokey-key-name>
```

It prints the follow-up calls: `index.Bootstrap` (makes that key the index admin and publisher) and
`RegisterWithReclaim` on the fair demos. Call `AddPublisher` on the index for the analyzer's key if it differs.

On a local gnodev (100 ugnot per byte) the ten packages locked about 12.9 GNOT of storage deposit, plus the gas fee
you set per transaction (`GAS_FEE`, default 1 GNOT each).

## Making your realm fair

```go
import (
	"gno.land/p/nym-deleo123/reclaim/owned"
	"gno.land/p/nym-deleo123/reclaim/terms"
	"gno.land/r/nym-deleo123/reclaim/registry"
)

var posts = owned.New(terms.Fair())

func AddPost(cur realm, body string) string { return posts.Put(cur.Previous().Address(), "", body) }
func Release(cur realm, id string)          { posts.Release(cur.Previous().Address(), id) } // owner only
func Hide(cur realm, id, why string)        { assertModerator(cur); posts.Hide(cur.Previous().Address(), id, why) }

func RegisterWithReclaim(cur realm) {
	registry.Register(cross(cur), "My board", "Posts you can take back", posts.Terms(),
		func(user address, max int) (int, int64) { return posts.ReleaseN(user, max) },
		func(user address) (int, int64) { return posts.CountOwnedBy(user), posts.EstimatedBytes(user) })
}
```

`realms/r/nym-deleo123/reclaim/demo/fairbook` is a complete example. Lint in CI with `.github/actions/reclaim-lint`.

### Storage terms

| Field | Meaning |
|-------|---------|
| `OwnerCanRelease` | Owners can delete their data and get the refund. Required for "fair". |
| `AdminCanDelete` | Admins can delete user data (and would get the refund). Must be false for "fair". |
| `ModerationMode` | `none`, `hide` (bytes kept), or `evict-owner-release` (hidden, owner has `EvictionWindow` to release). |
| `Expiry` | `none`, `fixed` (`DefaultTTL`), or `owner-set`. |
| `GracePeriod` | After expiry, only the owner may release for this long. |
| `SweepAllowed` | After expiry + grace, anyone may release and keep the refund as a cleanup reward. |
| `Notes` | Plain-language extra information. |

Changing terms adds a version; existing records keep the version they were written under.

## Analyzer rules

See [docs/analyzer-rules.md](docs/analyzer-rules.md) for every rule, how grades are computed, and known limits.

## Attribution

Realms using `p/reclaim/owned` give exact "who owns what, who freed it". For other realms, per-object attribution
needs a replay node; the design is in [docs/attribution.md](docs/attribution.md). Per-realm leakage (addresses that
received more refunds than they paid) is exact from events alone and is shown today.

## Limits

- **Byte counts per record are estimates** (within about 1–2% of measured storage deltas for the demo realms).
  Deposit totals and refunds are exact, from chain events.
- **The price per byte is a chain parameter.** It was 100 ugnot on the integration node and 50 on gnodev. Reclaim
  reads deposits from events; it does not assume a price.
- **Dry runs**: plain calls (MsgCall) can be dry-run with only your public key. Scripts (MsgRun) and package uploads
  need a real signature to simulate; Deposit Guard says so instead of guessing.
- **Registry handlers run with the realm's own authority.** A registered realm decides what `Reclaim` frees. The
  registry checks the caller is a user and passes the user's address; realms built on `p/reclaim/owned` can only free
  that user's records.
- **Static analysis** is per package and heuristic. See the analyzer doc for what it can miss.
- **Refunds still go to the signer at the protocol level.** Fixing that needs a consensus change;
  see [docs/governance.md](docs/governance.md).

## What has been tested

| Area | How | Status |
|------|-----|--------|
| Gno packages and realms | `gno test` | pass |
| Refund capture, fair release, registry reclaim (MsgCall and MsgRun), surprise deposits | txtar on a real gnoland node | pass |
| Go indexer, API, analyzer, store | `go test`; end-to-end against gnodev + tx-indexer v1.5.1 + Postgres in Docker | pass |
| SDK (event decoding, terms, tx builders, dry-run report) | vitest, plus a live dry run against gnodev | pass |
| Web app | `next build`; pages checked in a browser against the live stack | pass |
| Deposit Guard | built extension script run in a browser page against gnodev, with a stand-in wallet | pass |
| Adena signing ("Reclaim all", extension wrapping the real Adena) | needs the Adena extension | **not tested** |
| Notifier delivery (Telegram, Discord, email) | needs bot tokens / API keys | **not tested** |
| Deployment on a public gno.land network | not done | **not tested** |

## License

Apache-2.0
