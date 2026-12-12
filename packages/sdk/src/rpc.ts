import { depositFromJSON, type DepositChange } from "./events.js";
// Minimal tm2 JSON-RPC client for read-only queries (no keys involved).

export function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
export function b64decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** `("text" string)` → `text`. Anything else is returned trimmed. */
export function unquoteEval(out: string): string {
  const m = /^\((".*") string\)/s.exec(out.trim());
  if (m) {
    try {
      return JSON.parse(m[1]!);
    } catch {
      /* fall through */
    }
  }
  return out.trim();
}

/** `(3 int)\n(1200 int64)` → [3n, 1200n] */
export function evalInts(out: string): bigint[] {
  return [...out.matchAll(/\((-?[0-9]+) (?:int|int64|uint64|int32)\)/g)].map((m) => BigInt(m[1]!));
}

export class ChainRpc {
  private id = 0;
  constructor(public url: string, private fetcher: typeof fetch = globalThis.fetch.bind(globalThis)) {}

  async call<T>(method: string, params: Record<string, unknown>): Promise<T> {
    const res = await this.fetcher(this.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params }),
    });
    const body = (await res.json()) as { result?: T; error?: { message: string; data?: string } };
    if (body.error) throw new Error(body.error.data || body.error.message);
    return body.result as T;
  }

  async abciQuery(path: string, data: Uint8Array | string): Promise<Uint8Array> {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const r = await this.call<{ response: { ResponseBase: { Error: unknown; Data: string | null; Log: string } } }>("abci_query", {
      path,
      data: b64encode(bytes),
    });
    const rb = r.response.ResponseBase;
    if (rb.Error) throw new Error((rb.Log || JSON.stringify(rb.Error)).trim());
    return rb.Data ? b64decode(rb.Data) : new Uint8Array();
  }

  async height(): Promise<number> {
    const s = await this.call<{ sync_info: { latest_block_height: string } }>("status", {});
    return Number(s.sync_info.latest_block_height);
  }

  /** vm/qeval "<pkg>.<expr>" — raw typed result, e.g. `("x" string)`. */
  async eval(pkg: string, expr: string): Promise<string> {
    return new TextDecoder().decode(await this.abciQuery("vm/qeval", `${pkg}.${expr}`));
  }

  /**
   * Storage deposit changes of a committed transaction, read from its result.
   * Accepts the hash as hex (what Adena returns) or base64. Waits up to
   * `timeoutMs` for the transaction to be committed.
   */
  async txDeposits(hash: string, timeoutMs = 20_000): Promise<DepositChange[]> {
    const b64 = /^[0-9a-fA-F]{64}$/.test(hash) ? b64encode(Uint8Array.from(hash.match(/../g)!.map((h) => parseInt(h, 16)))) : hash;
    const until = Date.now() + timeoutMs;
    for (;;) {
      try {
        const r = await this.call<{ tx_result: { ResponseBase: { Events?: Record<string, unknown>[] | null } } }>("tx", { hash: b64 });
        return (r.tx_result.ResponseBase.Events ?? []).map(depositFromJSON).filter((c): c is DepositChange => c !== null);
      } catch (e) {
        if (Date.now() > until || !/not find|not found/i.test(String(e))) throw e;
        await new Promise((ok) => setTimeout(ok, 1000));
      }
    }
  }

  async render(pkg: string, path = ""): Promise<string> {
    return new TextDecoder().decode(await this.abciQuery("vm/qrender", `${pkg}:${path}`));
  }

  async file(path: string): Promise<string> {
    return new TextDecoder().decode(await this.abciQuery("vm/qfile", path));
  }
}

export const DEFAULT_REGISTRY = "gno.land/r/nym-deleo123/reclaim/registry";

/** Exact, current reclaimable records per registered realm (a chain query, not an estimate of state). */
export async function queryReclaimable(rpc: ChainRpc, user: string, registry = DEFAULT_REGISTRY) {
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(user)) throw new Error("not a g1 address");
  const out = await rpc.eval(registry, `ReclaimableJSON(address("${user}"))`);
  return JSON.parse(unquoteEval(out)) as { realm: string; records: number; est_bytes: number }[];
}
