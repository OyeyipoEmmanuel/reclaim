import { describe, expect, it } from "vitest";
import { formatGnot, formatBytes, humanDuration } from "./format.js";
import { decodeTerms, describeTerms, isFair } from "./terms.js";
import { decodeDepositEvent, decodeGnoEvent, depositFromJSON, summarize } from "./events.js";
import { reclaimManyMsg, reclaimAllRun, chunkRealms, reclaimFromMsg } from "./msgs.js";
import { ChainRpc, unquoteEval, evalInts } from "./rpc.js";
import { buildReport, suggestMaxDeposit } from "./simulate.js";

// --- tiny protobuf writer for fixtures
const varint = (v: bigint) => {
  let x = BigInt.asUintN(64, v);
  const out: number[] = [];
  do {
    let b = Number(x & 0x7fn);
    x >>= 7n;
    if (x) b |= 0x80;
    out.push(b);
  } while (x);
  return out;
};
const tag = (f: number, w: number) => varint(BigInt((f << 3) | w));
const bytesField = (f: number, b: Uint8Array | number[]) => [...tag(f, 2), ...varint(BigInt(b.length)), ...b];
const str = (f: number, s: string) => bytesField(f, [...new TextEncoder().encode(s)]);
const int = (f: number, v: bigint) => [...tag(f, 0), ...varint(v)];
const coin = (amt: bigint) => [...str(1, "ugnot"), ...int(2, amt)];

describe("format", () => {
  it("formats GNOT", () => {
    expect(formatGnot(336100)).toBe("0.3361 GNOT");
    expect(formatGnot(1_234_000_000n)).toBe("1,234 GNOT");
    expect(formatGnot(-5)).toBe("-0.000005 GNOT");
  });
  it("formats bytes and durations", () => {
    expect(formatBytes(3429)).toBe("3.4 KB");
    expect(formatBytes(512)).toBe("512 bytes");
    expect(humanDuration(86400)).toBe("24 hours");
    expect(humanDuration(7 * 86400)).toBe("7 days");
  });
});

describe("terms", () => {
  const fair = {
    version: 1, owner_can_release: true, moderation_mode: "hide", eviction_window_s: 0, expiry: "none",
    default_ttl_s: 0, grace_period_s: 0, sweep_allowed: false, admin_can_delete: false, notes: "",
  };
  it("decodes and judges fairness like the chain", () => {
    const t = decodeTerms(JSON.stringify(fair));
    expect(isFair(t)).toBe(true);
    expect(isFair({ ...t, admin_can_delete: true })).toBe(false);
    expect(describeTerms(t)[0]).toMatch(/get your deposit back/);
  });
  it("describes expiry", () => {
    const t = decodeTerms({ ...fair, expiry: "fixed", default_ttl_s: 86400, grace_period_s: 86400, sweep_allowed: true });
    const d = describeTerms(t).join(" ");
    expect(d).toContain("expires after 24 hours");
    expect(d).toContain("anyone can clean it up");
  });
});

describe("events", () => {
  it("decodes a lock event", () => {
    const v = new Uint8Array([...int(1, 3429n), ...bytesField(2, coin(342900n)), ...str(3, "gno.land/r/x")]);
    expect(decodeDepositEvent("/tm.StorageDepositEvent", v)).toEqual({ kind: "lock", realm: "gno.land/r/x", bytes: 3429n, ugnot: 342900n, withheld: false });
  });
  it("decodes the string coin form a real node sends", () => {
    const v = new Uint8Array([...int(1, 5208n), ...str(2, "520800ugnot"), ...str(3, "gno.land/r/unfair")]);
    expect(decodeDepositEvent("/tm.StorageDepositEvent", v)!.ugnot).toBe(520800n);
  });
  it("decodes an unlock event with a negative delta", () => {
    const v = new Uint8Array([...int(1, -3361n), ...bytesField(2, coin(336100n)), ...str(3, "gno.land/r/x"), ...int(4, 1n)]);
    const e = decodeDepositEvent("/tm.StorageUnlockEvent", v)!;
    expect(e.bytes).toBe(-3361n);
    expect(e.kind).toBe("unlock");
    expect(e.withheld).toBe(true);
  });
  it("decodes a gno event", () => {
    const attr = [...str(1, "user"), ...str(2, "g1abc")];
    const v = new Uint8Array([...str(1, "Reclaimed"), ...bytesField(2, attr), ...str(3, "gno.land/r/nym-deleo123/reclaim/registry")]);
    expect(decodeGnoEvent("/tm.Event", v)).toEqual({ type: "Reclaimed", realm: "gno.land/r/nym-deleo123/reclaim/registry", attrs: { user: "g1abc" } });
  });
  it("reads the JSON form seen on a real node", () => {
    const e = depositFromJSON({ bytes_delta: -3361, fee_refund: { denom: "ugnot", amount: 336100 }, pkg_path: "gno.land/r/nym-deleo123/reclaim/demo/fairbook", refund_withheld: false });
    expect(e).toMatchObject({ kind: "unlock", ugnot: 336100n, bytes: -3361n });
    expect(summarize([e!])[0]!.refunded).toBe(336100n);
  });
});

describe("simulation report", () => {
  it("flags realms the user did not call", () => {
    const lock = (realm: string, amt: bigint) => ({
      type_url: "/tm.StorageDepositEvent",
      value: new Uint8Array([...int(1, amt / 100n), ...bytesField(2, coin(amt)), ...str(3, realm)]),
    });
    const r = buildReport([lock("gno.land/r/drain", 2_000_000n), lock("gno.land/r/unfair", 262_200n)], ["gno.land/r/drain"]);
    expect(r.surprises).toEqual(["gno.land/r/unfair"]);
    expect(r.totalLocked).toBe(2_262_200n);
    expect(suggestMaxDeposit(r)).toBe(2_488_420n);
  });
});

describe("messages", () => {
  const me = "g19yaek50taa2pk4fthnj33w6435yad6vz0uq4s2";
  it("builds ReclaimMany", () => {
    const m = reclaimManyMsg(me, ["gno.land/r/a", "gno.land/r/b"], 25);
    expect(m.value.func).toBe("ReclaimMany");
    expect(m.value.args).toEqual(["gno.land/r/a,gno.land/r/b", "25"]);
  });
  it("rejects bad paths and too many realms", () => {
    expect(() => reclaimFromMsg(me, "gno.land/p/x")).toThrow();
    expect(() => reclaimManyMsg(me, Array.from({ length: 21 }, (_, i) => `gno.land/r/x${i}`))).toThrow();
    expect(chunkRealms(Array.from({ length: 45 }, (_, i) => `r${i}`)).map((c) => c.length)).toEqual([20, 20, 5]);
  });
  it("builds the same MsgRun script proven in the integration test", () => {
    const body = reclaimAllRun(me, ["gno.land/r/nym-deleo123/reclaim/demo/fairbook"]).value.package.files[0]!.body;
    expect(body).toContain("func main(cur realm)");
    expect(body).toContain('registry.ReclaimFrom(cross(cur), "gno.land/r/nym-deleo123/reclaim/demo/fairbook", 50)');
  });
});

describe("eval parsing", () => {
  it("unquotes strings and reads ints", () => {
    expect(unquoteEval('("[{\\"realm\\":\\"x\\"}]" string)')).toBe('[{"realm":"x"}]');
    expect(evalInts("(3 int)\n(1200 int64)")).toEqual([3n, 1200n]);
  });
});

describe("ChainRpc.txDeposits", () => {
  it("reads the refund from a committed tx, hex hash in, waits until found", async () => {
    let calls = 0;
    const fake = (async (_url: string, init: { body: string }) => {
      const req = JSON.parse(init.body);
      expect(req.method).toBe("tx");
      expect(req.params.hash).toBe("U494ftFVmbhlrRqivM5GFkUHcWiZ3br5OV+IDVrG72A=");
      calls++;
      if (calls === 1) return { json: async () => ({ error: { message: "Internal error", data: "Could not find tx result for hash" } }) };
      return {
        json: async () => ({
          result: {
            tx_result: {
              ResponseBase: {
                Events: [
                  { "@type": "/tm.Event", type: "Reclaimed", attrs: [], pkg_path: "gno.land/r/x/registry" },
                  { "@type": "/tm.StorageUnlockEvent", bytes_delta: "-5392", fee_refund: "539200ugnot", pkg_path: "gno.land/r/x/fairbook", refund_withheld: false },
                ],
              },
            },
          },
        }),
      };
    }) as unknown as typeof fetch;
    const got = await new ChainRpc("http://x", fake).txDeposits("538f787ed15599b865ad1aa2bcce46164507716899ddbaf9395f880d5ac6ef60", 5000);
    expect(calls).toBe(2);
    expect(got).toEqual([{ kind: "unlock", realm: "gno.land/r/x/fairbook", bytes: -5392n, ugnot: 539200n, withheld: false }]);
  });
});
