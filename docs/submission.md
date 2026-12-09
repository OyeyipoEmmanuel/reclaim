# Submission material

## One line

Reclaim shows where your gno.land storage deposits are, stops realms from handing them to someone else, and gets
them back in one click.

## DoraHacks description

**The problem.** On gno.land, every byte you write locks a deposit. When bytes are freed, the refund goes to
whoever signs the transaction that frees them, not to whoever paid. So a moderator who deletes your post collects
your deposit. A realm with no delete function locks it forever. And a call to one realm can lock deposits in others
you never called. None of this shows up in a wallet.

**What Reclaim does.**

- **Scan**: enter an address and see, per realm, what you have locked, what you can reclaim now, and refunds someone
  else collected. Every number says where it came from: read from the chain, summed from on-chain events, an
  estimate, or a dry run.
- **Reclaim**: realms that register with `r/reclaim/registry` let you free your own records everywhere in one
  transaction. Refunds go to you because you sign.
- **Guard**: a browser extension (and web page) dry-runs a call before your wallet asks you to sign and lists every
  deposit it would lock, highlighting realms you did not call.
- **Fairness index**: every realm graded A–F from its source code, its declared terms, and observed refunds. Grades
  are published on chain in `r/reclaim/index`, where authors can reply.
- **Developer kit**: `p/reclaim/owned` (only owners free their bytes; moderators hide), `p/reclaim/terms` (machine-
  readable storage terms), `reclaim lint` with SARIF for CI, and React widgets.

**Proven on a real node.** An integration test on the gno node harness shows a moderator collecting a user's refund
in an unfair realm, the user getting it back in a fair one, one-click reclaim through the registry (MsgCall and
MsgRun), and a surprise deposit in a realm the user never called.

**Built with**: Gno (packages and realms, interrealm v2), Go (indexer, API, analyzer, notifier, CLI), PostgreSQL,
tx-indexer, TypeScript (SDK, Next.js, WXT extension), Adena.

**What's not done.** Attribution for realms that do not record owners needs a replay node (design in
`docs/attribution.md`). Fixing refunds at the protocol level is a consensus change (`docs/governance.md`).

## Demo video script (about 4 minutes)

1. **Hook (0:00–0:20).** Screen: unfairbook post, then a moderator deletes it. "Alice paid to write this. The moderator
   just got her deposit back. On gno.land, refunds go to whoever deletes, not whoever paid."
2. **Proof (0:20–0:50).** Terminal: `scripts/run-integration.sh`. Point at `fee_refund` in the moderator's
   transaction, then the fairbook scenario where the moderator's delete is refused.
3. **Scan (0:50–1:40).** Web: paste an address. Walk the table: net locked per realm (exact, from events), status,
   grade. Point at the provenance labels.
4. **Reclaim (1:40–2:20).** "Reclaimable now" reads the registry on chain. Click **Reclaim all**, approve in Adena,
   refresh: records gone, refund in balance, home page "Reclaimed through Reclaim" goes up.
5. **Guard (2:20–3:00).** On a dapp page, call `drain.Greet`. Deposit Guard pops up before Adena: drain locks 2.1 GNOT,
   and unfairbook, a realm you did not call, locks 0.26 GNOT. Cancel.
6. **Builders (3:00–3:40).** Show 10 lines with `owned.New(terms.Fair())`. Run `reclaim lint` on unfairbook (F, refund
   capture) and fairbook (A). Show the SARIF in GitHub code scanning and the badge.
7. **Close (3:40–4:00).** Fairness index page. "Fair storage should be the default. Until it is, Reclaim makes it
   visible and gets your deposits back."

Record on a local chain (`scripts/dev.sh` + `docker compose up`) so numbers are reproducible; say so on screen.
