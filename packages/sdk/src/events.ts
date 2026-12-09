// Decodes the storage-deposit events a node returns from `.app/simulate`
// (protobuf Any values). Type URLs and field order come from
// gnovm/stdlibs/chain/emit_event.go (amino package "tm"):
//   StorageDepositEvent{BytesDelta int64 =1, FeeDelta Coin =2, PkgPath string =3}
//   StorageUnlockEvent{BytesDelta int64 =1, FeeRefund Coin =2, PkgPath string =3, RefundWithheld bool =4}
//   Event{Type string =1, Attributes []EventAttribute =2, PkgPath string =3}
//   Coin is encoded as a string, e.g. "336100ugnot" (see coin() below)

export interface DepositChange {
  kind: "lock" | "unlock";
  realm: string;
  bytes: bigint; // positive for lock, negative for unlock
  ugnot: bigint; // amount locked or refunded
  withheld: boolean; // unlock only: refund kept because of a token lock
}
export interface GnoEvent { type: string; realm: string; attrs: Record<string, string> }

class Reader {
  pos = 0;
  constructor(public b: Uint8Array) {}
  done() { return this.pos >= this.b.length; }
  varint(): bigint {
    let r = 0n, shift = 0n;
    for (;;) {
      if (this.pos >= this.b.length) throw new Error("proto: truncated varint");
      const x = this.b[this.pos++]!;
      r |= BigInt(x & 0x7f) << shift;
      if (x < 0x80) return r;
      shift += 7n;
    }
  }
  bytes(): Uint8Array {
    const n = Number(this.varint());
    const out = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  skip(wire: number) {
    if (wire === 0) this.varint();
    else if (wire === 2) this.bytes();
    else if (wire === 1) this.pos += 8;
    else if (wire === 5) this.pos += 4;
    else throw new Error(`proto: unsupported wire type ${wire}`);
  }
  *fields(): Generator<[number, number]> {
    while (!this.done()) {
      const tag = Number(this.varint());
      yield [tag >> 3, tag & 7];
    }
  }
}

const int64 = (v: bigint) => BigInt.asIntN(64, v);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

// tm2 std.Coin marshals to amino as a string ("4214600ugnot"). Older or
// other encoders may use the {Denom, Amount} message, so both are accepted.
function coin(b: Uint8Array): { denom: string; amount: bigint } {
  const m = /^(-?[0-9]+)([a-z][a-z0-9/:._-]*)$/.exec(text(b));
  if (m) return { denom: m[2]!, amount: BigInt(m[1]!) };
  const r = new Reader(b);
  let denom = "", amount = 0n;
  for (const [f, w] of r.fields()) {
    if (f === 1 && w === 2) denom = text(r.bytes());
    else if (f === 2 && w === 0) amount = int64(r.varint());
    else r.skip(w);
  }
  return { denom, amount };
}

export function decodeDepositEvent(typeUrl: string, value: Uint8Array): DepositChange | null {
  const lock = typeUrl === "/tm.StorageDepositEvent";
  if (!lock && typeUrl !== "/tm.StorageUnlockEvent") return null;
  const r = new Reader(value);
  const ev: DepositChange = { kind: lock ? "lock" : "unlock", realm: "", bytes: 0n, ugnot: 0n, withheld: false };
  for (const [f, w] of r.fields()) {
    if (f === 1 && w === 0) ev.bytes = int64(r.varint());
    else if (f === 2 && w === 2) ev.ugnot = coin(r.bytes()).amount;
    else if (f === 3 && w === 2) ev.realm = text(r.bytes());
    else if (f === 4 && w === 0) ev.withheld = r.varint() !== 0n;
    else r.skip(w);
  }
  return ev;
}

export function decodeGnoEvent(typeUrl: string, value: Uint8Array): GnoEvent | null {
  if (typeUrl !== "/tm.Event") return null;
  const r = new Reader(value);
  const ev: GnoEvent = { type: "", realm: "", attrs: {} };
  for (const [f, w] of r.fields()) {
    if (f === 1 && w === 2) ev.type = text(r.bytes());
    else if (f === 3 && w === 2) ev.realm = text(r.bytes());
    else if (f === 2 && w === 2) {
      const a = new Reader(r.bytes());
      let k = "", v = "";
      for (const [af, aw] of a.fields()) {
        if (af === 1 && aw === 2) k = text(a.bytes());
        else if (af === 2 && aw === 2) v = text(a.bytes());
        else a.skip(aw);
      }
      ev.attrs[k] = v;
    } else r.skip(w);
  }
  return ev;
}

/** Same shapes, from the JSON form used by tx-indexer / gnokey output. */
export function depositFromJSON(o: Record<string, unknown>): DepositChange | null {
  const c = (o.fee_delta ?? o.fee_refund) as { amount: string | number } | string | undefined;
  if (c === undefined || typeof o.pkg_path !== "string") return null;
  const amt = typeof c === "string" ? BigInt(c.replace(/[^0-9]/g, "") || "0") : BigInt(c.amount);
  return {
    kind: "fee_delta" in o ? "lock" : "unlock",
    realm: o.pkg_path,
    bytes: BigInt(o.bytes_delta as number),
    ugnot: amt,
    withheld: o.refund_withheld === true,
  };
}

/** Collapses events into one line per realm. */
export function summarize(changes: DepositChange[]) {
  const m = new Map<string, { realm: string; bytes: bigint; locked: bigint; refunded: bigint; withheld: boolean }>();
  for (const c of changes) {
    const e = m.get(c.realm) ?? { realm: c.realm, bytes: 0n, locked: 0n, refunded: 0n, withheld: false };
    e.bytes += c.bytes;
    if (c.kind === "lock") e.locked += c.ugnot;
    else e.refunded += c.ugnot;
    e.withheld ||= c.withheld;
    m.set(c.realm, e);
  }
  return [...m.values()];
}
