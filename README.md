<p align="center">
  <img src="apps/web/public/favicon.svg" width="64" alt="Reclaim logo" />
</p>

<h1 align="center">Reclaim</h1>

<p align="center"><b>Your storage deposit is yours.</b><br />
Find the GNOT you have locked in gno.land apps, see it coming before you sign, and get it back.</p>

<p align="center">
  <a href="https://usereclaim.vercel.app"><b>Website</b></a> ·
  <a href="https://github.com/OyeyipoEmmanuel/reclaim/releases/latest"><b>Browser extension</b></a> ·
  <a href="https://gno.land/r/nym-deleo123/reclaim/home"><b>On gno.land</b></a>
</p>

---

## What is this?

On [gno.land](https://gno.land), apps run on the blockchain. Every time an app stores something for you (a name you
register, a post you write, a vote, a listing), it **locks some of your GNOT** to pay for the space. This is called
a **storage deposit**. You're meant to get it back when that data is deleted.

The catch: the refund goes to **whoever deletes the data**, not to the person who paid for it.

> **Example.** Alice writes a post on a message board. About 0.26 GNOT of hers is locked to store it. A moderator
> deletes the post, and the moderator gets Alice's 0.26 GNOT. Alice gets nothing, and her wallet never tells her.

It gets worse:

- An app with **no delete button** keeps your deposit locked forever.
- Calling one app can quietly **lock your GNOT in other apps** you never touched.

**Reclaim makes all of this visible, and gets your GNOT back where it can.**

## What Reclaim does

| | |
|---|---|
| 🔍 **Scan** | Paste any address and see, app by app, how much GNOT is locked, how much you can get back right now, and any refunds someone else collected. |
| ↩️ **Reclaim** | Apps that join the Reclaim registry let you delete your own data in all of them with **one click**. You sign, so the refund comes to you. |
| 🛡️ **Guard** | Before your wallet asks you to sign, Reclaim tries the transaction for free and shows every deposit it would lock, and warns you about apps you didn't call. Works on any gno.land site with the **Deposit Guard** browser extension, or on the website's Guard page. |
| 🅰️ **Grades** | Every app gets a fairness grade from A to F, from its code, its stated storage rules and the refunds seen on the chain. Grades are published on the chain, and app authors can reply. |
| 🧰 **For developers** | One line makes an app's storage fair by default, plus a linter for GitHub and ready-made React widgets. |

Every number Reclaim shows says where it comes from: **read from the chain**, **added up from on-chain events**, a
**free trial run**, or an **estimate**.

## Try it

**On the website** (nothing to install):

1. Open **https://usereclaim.vercel.app**.
2. Paste a gno.land address (`g1…`) and press **Scan**, or connect your Adena wallet.
3. If anything is reclaimable, tick it and press **Reclaim**. Approve in Adena.
4. To check a transaction before signing it, use the **Guard** page.

**Deposit Guard extension** (Chrome, Edge, Brave):

1. Download the zip from the [latest release](https://github.com/OyeyipoEmmanuel/reclaim/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the folder.
3. Use any gno.land site as normal. When it asks Adena to sign, the Deposit Guard box appears first.

## How it works

```
gno.land chain ──► tx-indexer ──► Reclaim indexer ──► PostgreSQL ──► Reclaim API ──► website
      ▲                                                                   ▲
      │                                                     analyzer (grades apps)
      └── your wallet signs Reclaim and Guard actions directly on the chain
```

- **Locked amounts come from the chain's own records.** Every time GNOT is locked or refunded, the chain records it.
  Reclaim collects those records for every address and app.
- **"Reclaimable now" is read live from the chain**, by asking each registered app how much of your data it holds.
  One click sends a single transaction that frees all of it; you sign it, so the refund is yours.
- **Guard needs only your public key.** It runs your transaction as a free trial on the chain before you sign and
  lists every app whose storage would grow.
- **Fair apps remember who owns each record.** Only the owner can delete it; moderators can hide it but not take the
  refund.

## Proof you can check

- **Tested on a real gno.land node:** 5 scenarios, all passing ([`reclaim_refunds.txtar`](realms/testdata/reclaim_refunds.txtar)):
  1. On an unfair board, a moderator deletes Alice's post and **receives her refund**.
  2. On a fair board, the moderator **can't** delete it, only hide it. Alice deletes it and gets her own refund.
  3. Alice reclaims through the registry and gets the refund: 3,362 bytes freed, 336,200 ugnot back.
  4. A call to `drain` **also locks GNOT in `unfairbook`**, an app Alice never called.
  5. "Reclaim all" sent as a script, exactly as the website does it.
- **Hidden deposits, measured:** on a local chain, Guard's trial run of `drain.Greet` showed 2.0455 GNOT locked in
  `drain` plus **0.3579 GNOT in `unfairbook`**. After signing, the chain's own records showed the same 2.4034 GNOT.
- **Real wallet:** a fairbook post reclaimed with Adena on a local chain got its full 0.5392 GNOT deposit back.
- **Fairness has a small cost:** a fair post uses 31% more storage than an unfair one (3,429 bytes vs 2,622),
  because it records the owner. Measured, not estimated ([`docs/mechanics.md`](docs/mechanics.md)).
- **Automated tests on every push:** 37 Gno, 19 Go and 15 TypeScript tests, plus 6 browser tests against a local
  setup.

## On the chain

Namespace `nym-deleo123`.

| Package | What it is | Path |
|---|---|---|
| Owned store | Storage where only the owner can delete | `gno.land/p/nym-deleo123/reclaim/owned` |
| Storage terms | An app's storage rules, readable on chain | `gno.land/p/nym-deleo123/reclaim/terms` |
| Size estimates | How many bytes a record uses | `gno.land/p/nym-deleo123/reclaim/size` |
| Registry | One-click reclaim across apps | `gno.land/r/nym-deleo123/reclaim/registry` |
| Fairness index | Grades, published on chain | `gno.land/r/nym-deleo123/reclaim/index` |
| Home page | Overview on gno.land | `gno.land/r/nym-deleo123/reclaim/home` |
| Demo apps | `fairbook` (fair), `unfairbook` (unfair), `expiringboard`, `drain` | `gno.land/r/nym-deleo123/reclaim/demo/…` |

All ten packages are live on **gno.land mainnet** (`gnoland-1`) and on the **Onyx testnet** (`onyx-1`), at the same paths:
[mainnet home page](https://gno.land/r/nym-deleo123/reclaim/home) ·
[testnet home page](https://onyx.testnets.gno.land/r/nym-deleo123/reclaim/home).

## For developers

Make your app fair with `owned`: only the owner of a record can free it, so the refund goes to whoever paid.

```go
import (
	"gno.land/p/nym-deleo123/reclaim/owned"
	"gno.land/p/nym-deleo123/reclaim/terms"
)

var posts = owned.New(terms.Fair())

func AddPost(cur realm, body string) string { return posts.Put(cur.Previous().Address(), "", body) }
func Release(cur realm, id string)          { posts.Release(cur.Previous().Address(), id) } // owner only
```

Then register it so your users can reclaim from the Reclaim website. Full guide: [`docs/builders.md`](docs/builders.md).

Check any app for unfair storage:

```sh
go run ./cmd/reclaim lint -format sarif path/to/your/realm   # SARIF works with GitHub code scanning
```

## What it can't do (yet)

- **The chain still pays refunds to whoever deletes.** Reclaim works around it; fixing it for every app needs a
  change to gno.land itself. Proposals: [`docs/governance.md`](docs/governance.md).
- **"Who paid for which bytes" is exact only in apps that record owners.** For other apps, Reclaim shows which
  addresses received more refunds than they paid. Exact tracking for every app needs a replay node (design in
  [`docs/attribution.md`](docs/attribution.md), not built).
- **Guard can't trial-run scripts or code uploads**, because gno.land requires a real signature for those. It says
  so instead of guessing.
- **Grades come from automatic code analysis** and can miss things. [`docs/analyzer-rules.md`](docs/analyzer-rules.md)
  lists every rule.
- **Not tested yet:** alert delivery by Telegram, Discord or email.

## Run it yourself

- **Locally:** chain, demo data, backend and website in four commands. See [`docs/deployment.md`](docs/deployment.md).
- **Deploy the on-chain code:** `scripts/deploy.sh <your-gnokey-key>`. It publishes everything to mainnet in the right
  order, registers your username and finishes the setup. See [`docs/deployment.md`](docs/deployment.md).

## What's in this repository

```
realms/            on-chain code (Gno) and the real-node test
cmd/reclaim        command-line tool: scan, lint, estimate, simulate
internal/          chain client and database code
services/          indexer, API, analyzer, notifier
packages/sdk       TypeScript library: API client, trial runs, wallet, React widgets
packages/ui        shared website components
apps/web           the website (Next.js)
apps/extension     Deposit Guard browser extension
scripts/           local chain, demo data, deploy, tests
docs/              how it works, guides and design notes
```

## Glossary

- **GNOT**: gno.land's coin. **ugnot**: one millionth of a GNOT.
- **Realm**: an app on gno.land, with its own stored data. **Package**: reusable code, without stored data.
- **Storage deposit**: GNOT locked while an app stores your data.
- **Adena**: a gno.land wallet, as a browser extension.

## Credits

Reclaim is built on these open-source projects. Thank you to their authors.

| Project | Used for | License |
|---|---|---|
| [gno.land](https://github.com/gnolang/gno) | The chain, the Gno language, `gnokey`, `gnodev`, and the `avl`, `uassert` and `testutils` packages | GNO Network General Public License |
| [tx-indexer](https://github.com/gnolang/tx-indexer) | Reading the chain's transaction history | Apache-2.0 |
| [gno-js-client](https://github.com/gnolang/gno-js-client) and [tm2-js-client](https://github.com/gnolang/tm2-js-client) | Talking to gno.land from TypeScript | Apache-2.0 |
| [Adena](https://adena.app) | Wallet used to sign Reclaim and Guard actions | — (not bundled; users install it) |
| [pgx](https://github.com/jackc/pgx) and [PostgreSQL](https://www.postgresql.org) | Database | MIT / PostgreSQL License |
| [React](https://react.dev) | Website and extension UI | MIT |
| [WXT](https://wxt.dev) | Building the browser extension | MIT |
| [Tailwind CSS](https://tailwindcss.com) | Styling | MIT |
| [Motion](https://motion.dev) | Animations | MIT |
| [Turborepo](https://turbo.build), [TypeScript](https://www.typescriptlang.org), [Vitest](https://vitest.dev), [Playwright](https://playwright.dev) | Build and tests | MIT / Apache-2.0 |

## License

Apache-2.0. See [`LICENSE`](LICENSE).
