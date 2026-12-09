# Who paid for these bytes? Attribution, Path A and Path B

The chain records deposits per **realm**, not per object. A refund event says "realm R freed N bytes and refunded
X to the signer". It does not say whose bytes they were. To tell a user "someone else collected your refund", Reclaim
needs to know who paid for the specific bytes that were freed.

## Path A: realms that record owners (shipped)

Realms built on `p/reclaim/owned` emit `ReclaimRecordPut` (owner, id, estimated bytes) and
`ReclaimRecordReleased` / `ReclaimRecordSwept` (by whom). The indexer stores these in `owned_record`.

- **Exact** for who owns what and who released it.
- Byte counts are **estimates** (`p/reclaim/size`, calibrated to within about 1–2% of measured deltas).
- Realm resolution: events from a `p/` package carry the package path, so the indexer assigns them to the realm
  whose storage changed in the same transaction (`store.RecordRealm`; rules and the one ambiguous case are in the
  code comment).
- Leaks shown to users: records they own that someone else released (sweeps after expiry + grace).

Path A only covers realms that adopt the owned store. That is the point of the developer kit: fair realms are also
the ones whose numbers can be exact.

## Path B: any realm, by replaying the chain (research, not shipped)

For realms that do not record owners, attribution needs object-level storage data the chain does not emit.

### Idea

Run a separate, non-validating node that replays blocks with an instrumented store. The Gno VM persists realm state as
objects with stable object ids. On every commit the store knows, per object:

- created in tx T by signer S, with size B;
- deleted (or shrunk) in tx T' by signer S'.

Writing `(object_id, realm, created_tx, creator, size, freed_tx, freer)` rows into the `attribution` table (already in
`internal/store/schema.sql`) gives exact per-object attribution with `method = 'replay'`.

### Hard parts

1. **Hooks.** The defaultStore's object set/delete paths would need a callback. That is a fork of gnovm, kept small
   (an interface with a no-op default) so it can be proposed upstream.
2. **Ownership is not creation.** An object created by S may later hold data written by others (an avl node shared by
   many entries). Size changes must be attributed to the tx that changed the size, not the creator. Rule: each byte
   delta is attributed to the signer of the tx that caused it; frees consume the oldest unfreed bytes of that object
   first (FIFO). Confidence drops below 1.0 when an object had several writers.
3. **Rebalancing.** avl rotations move entries between nodes. A FIFO-by-object model mis-attributes those moves.
   Either track entries (needs avl-aware hooks) or accept lower confidence for avl-backed realms.
4. **Cost.** Full replay from genesis. A few hours for today's chain sizes; must keep up with the head after that.

### Cheaper fallback: probabilistic attribution

Without a replay node: for each refund in realm R, split it across the realm's net depositors in proportion to their
unrefunded bytes at that height (`method = 'probabilistic'`, confidence = their share). Useful for realm-level
statistics ("this realm's moderators collected 40% of refunds"), not for telling one user "this was yours".

### What is shipped instead

- Per-realm **leakage** from events alone, which needs no attribution: for every address, refunds received minus
  deposits paid in that realm. Addresses with a positive balance collected refunds for bytes others paid for.
  Exact, published as `realm_leakage` and shown on realm pages.
- Per-address **net locked** per realm (what you paid minus what you got back). Exact for your own transactions.

### Next steps

1. Prototype the store hook behind an interface in a gnovm fork and measure replay speed.
2. Validate on demo realms against Path A ground truth (fairbook records give exact answers to compare with).
3. Propose the hook upstream (see `docs/governance.md`, item 3).
