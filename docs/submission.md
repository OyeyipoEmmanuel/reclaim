# Submission material

Copy-paste text for the DoraHacks build page. Fill in the two mainnet lines once the deploy script prints
"Done".

## Top of Details (required by the hackathon)

```
Mainnet deployment link: https://gno.land/r/nym-deleo123/reclaim/home
Mainnet realm or package path: gno.land/r/nym-deleo123/reclaim
```

## Links

| What | Link |
|---|---|
| Website | https://reclaim-pearl.vercel.app |
| API | https://reclaim-api-rooe.onrender.com/v1/healthz |
| Code | https://github.com/OyeyipoEmmanuel/reclaim |
| Deposit Guard extension | https://github.com/OyeyipoEmmanuel/reclaim/releases/latest |
| Mainnet home page | https://gno.land/r/nym-deleo123/reclaim/home |
| Testnet (Onyx) packages | `gno.land/p/nym-deleo123/reclaim/*` and `gno.land/r/nym-deleo123/reclaim/*` |
| Demo video | *(add the link)* |

## One line

Reclaim shows where your GNOT is locked in gno.land apps, warns you before an app locks more, and gets it back for
you.

## Description

**The problem.** On gno.land, everything you store in an app (a name, a post, a vote, a listing) locks some of your
GNOT as a storage deposit. You get it back when that data is deleted, but the refund goes to **whoever deletes it**,
not to you. So:

- a moderator who deletes your post collects your deposit;
- an app with no delete button keeps your deposit forever;
- calling one app can quietly lock your GNOT in other apps you never touched.

Your wallet shows none of this.

**What Reclaim does.**

1. **Scan**: paste any address and see, app by app, how much GNOT is locked, how much you can get back now, and any
   refunds someone else collected. Every number says where it comes from (read from the chain, added up from
   on-chain events, a dry run, or an estimate).
2. **Reclaim**: apps that join the Reclaim registry let you delete your own data in all of them with one click, in
   one transaction. You sign, so the refund comes to you.
3. **Guard**: before your wallet asks you to sign, Reclaim tries the transaction for free and shows every deposit it
   would lock, and warns you about apps you didn't call. It works on any gno.land site through the Deposit Guard
   browser extension, or on the Guard page.
4. **Grades**: every app gets a fairness grade (A to F) from its code, its declared storage terms and the refunds
   seen on chain. Grades are published on chain, and app authors can reply.
5. **For developers**: a package that makes storage fair by default (`owned`: only the owner can free their data,
   moderators can only hide it), machine-readable storage terms, `reclaim lint` with SARIF for GitHub code scanning,
   and React widgets.

**Proven on a real node.** An integration test on the gno node shows a moderator collecting a user's refund in an
unfair app, the user getting it back in a fair one, one-click reclaim through the registry, the same reclaim as a
script (what the website sends), and a surprise deposit in an app the user never called.

**Built with**: Gno (packages and realms), Go (indexer, API, analyzer, notifier, CLI), PostgreSQL, tx-indexer,
TypeScript (SDK, Next.js website, WXT browser extension), Adena.

**Not done yet.** Working out who owns stored data in apps that don't record owners needs a replay node (design in
`docs/attribution.md`). Fixing refunds for every app at the protocol level is a chain change (`docs/governance.md`).
