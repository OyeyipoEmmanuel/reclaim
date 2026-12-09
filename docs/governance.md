# Proposals for gno.land

Reclaim works today with no chain changes. These proposals would make storage deposits fair by default rather than
by opt-in. Each is written so it can become a GitHub issue or a GovDAO proposal. They are ordered by effort.

## 1. Show deposit changes before signing (wallets, no chain change)

**Problem.** A call can lock deposits in realms the user did not call. Wallets show gas, not deposits.

**Proposal.** Wallets dry-run MsgCall transactions (`.app/simulate`, which needs only the caller's public key for
MsgCall) and list deposit locks per realm, flagging realms the user did not call. Offer `max_deposit` set to the
dry-run total plus a margin.

**Evidence.** Deposit Guard does this (extension and web). `drain.Greet` locks 0.26 GNOT in `unfairbook` without the
user calling it (`docs/mechanics.md`).

## 2. A standard for storage terms (convention, no chain change)

**Problem.** Users cannot know, before writing, who can delete their data and so who gets their deposit back.

**Proposal.** Adopt `p/reclaim/terms` (or an equivalent) as a convention: realms that store user data expose
`Terms()` and say whether owners can release, what moderators can do, and whether data expires. gnoweb can render it.

## 3. Optional object-change hooks in the store (small VM change)

**Problem.** Per-object attribution of who paid for which bytes needs data the chain does not emit
(`docs/attribution.md`).

**Proposal.** An interface on the store with a no-op default, called on object create/update/delete with size and
tx context. Validators keep the no-op; indexers and explorers can use an instrumented replay node.

## 4. Pay refunds to the original payer (consensus change)

**Problem.** Refunds go to whoever signs the transaction that frees bytes. That rewards deleting other people's data.

**Options**, in increasing cost:

- **a. Per-realm, per-payer ledger.** Track deposit paid per (realm, address). On release, refund to the signer only up
  to what the signer has paid into that realm; the remainder stays in the realm's deposit pool. Cheap, and removes the
  profit from deleting others' data, though it does not return the deposit to the payer.
- **b. Per-object payer.** Record the payer in object metadata; refund the payer on free. Exact, but adds bytes to every
  object (which itself costs deposit) and changes the object format.
- **c. Refund escrow.** Freed deposits go to an escrow claimable by addresses with matching unrefunded payments. More
  machinery, no format change.

**Recommendation.** Start with (a). It is a local change to deposit settlement, needs no new object fields, and
removes the incentive. Measure the extra state per realm before proposing.

## 5. Package re-uploads lock deposits forever

Package code can never be deleted, so its deposit never returns. Re-uploading at a new path (common while iterating)
locks a new deposit each time (gnolang/gno#6248). Proposal: allow the creator of an unused package (no dependents,
no realm state) to remove it within a grace period, with the refund going to the creator.
