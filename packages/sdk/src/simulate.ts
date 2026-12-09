import { ResponseDeliverTx, Tx, type Any } from "@gnolang/tm2-js-client";
import { b64decode, b64encode } from "./rpc.js";
import { decodeDepositEvent, decodeGnoEvent, summarize, type DepositChange, type GnoEvent } from "./events.js";

export interface SimulationReport {
  ok: boolean;
  /** Set when the node ran the transaction and it failed (the call itself would fail). */
  error?: string;
  gasUsed: bigint;
  changes: DepositChange[];
  perRealm: ReturnType<typeof summarize>;
  events: GnoEvent[];
  /** Realms that locked deposit but are not the one(s) the user called. */
  surprises: string[];
  totalLocked: bigint;
  totalRefunded: bigint;
}

/** Turns raw simulate events into a report. Exported for tests and the extension. */
export function buildReport(events: Any[], calledRealms: string[], gasUsed = 0n, error?: string): SimulationReport {
  const changes: DepositChange[] = [];
  const gno: GnoEvent[] = [];
  for (const e of events) {
    const d = decodeDepositEvent(e.type_url, e.value);
    if (d) changes.push(d);
    const g = decodeGnoEvent(e.type_url, e.value);
    if (g) gno.push(g);
  }
  const perRealm = summarize(changes);
  const called = new Set(calledRealms);
  return {
    ok: !error,
    error,
    gasUsed,
    changes,
    perRealm,
    events: gno,
    surprises: perRealm.filter((r) => r.locked > 0n && !called.has(r.realm)).map((r) => r.realm),
    totalLocked: perRealm.reduce((a, r) => a + r.locked, 0n),
    totalRefunded: perRealm.reduce((a, r) => a + r.refunded, 0n),
  };
}

/**
 * Dry-runs a transaction on a node (`.app/simulate`) and reports every
 * deposit lock and refund it would cause. Nothing is broadcast.
 *
 * Returns ok:false with `error` when the node ran the call and it failed.
 * Throws when the dry run itself could not be done (node unreachable, bad
 * response), so callers never mistake a tooling problem for a failing call.
 * Uses fetch only (no Node Buffer), so it runs in browsers and extensions.
 */
export async function simulateTx(rpcUrl: string, tx: Tx, calledRealms: string[], fetcher: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<SimulationReport> {
  const res = await fetcher(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: ".app/simulate", data: b64encode(Tx.encode(tx).finish()) } }),
  });
  if (!res.ok) throw new Error(`node answered HTTP ${res.status}`);
  const body = (await res.json()) as { error?: { message: string; data?: string }; result?: { response: { ResponseBase: { Error: unknown; Log: string }; Value: string | null } } };
  if (body.error) throw new Error(body.error.data || body.error.message);
  const r = body.result!.response;
  if (r.ResponseBase.Error) throw new Error(r.ResponseBase.Log || "the node refused the dry run");
  if (!r.Value) throw new Error("empty dry-run response");
  const d = ResponseDeliverTx.decode(b64decode(r.Value));
  const rb = d.response_base;
  if (rb?.error?.type_url) {
    const first = (rb.log || rb.error.type_url).split("\n")[0]!.replace(/^recovered: /, "");
    return buildReport([], calledRealms, d.gas_used, first);
  }
  return buildReport(rb?.events ?? [], calledRealms, d.gas_used);
}

/** Suggested -max-deposit: what the dry run locked, plus 10% headroom. */
export function suggestMaxDeposit(report: SimulationReport): bigint {
  return (report.totalLocked * 110n + 99n) / 100n;
}

export interface CallSpec { caller: string; pkgPath: string; func: string; args: string[]; send?: string; maxDeposit?: string }

/**
 * Builds an unsigned transaction with one MsgCall per spec, ready for
 * simulateTx. Needs only the signer's PUBLIC key (Adena exposes it); no
 * private key and no signature, because `.app/simulate` skips signature
 * verification for MsgCall. MsgRun and MsgAddPackage cannot be dry-run this
 * way: gno.land requires a real signature to simulate code-carrying messages.
 */
export async function buildCallTx(calls: CallSpec[], signerPubKey: Uint8Array, gasWanted = 50_000_000n): Promise<Tx> {
  const { MsgCall, secp256k1PubKeyToAny } = await import("@gnolang/gno-js-client");
  if (new Set(calls.map((c) => c.caller)).size !== 1) throw new Error("all calls must have the same caller");
  return {
    messages: calls.map((c) => ({
      type_url: "/vm.m_call",
      value: MsgCall.encode({ caller: c.caller, send: c.send ?? "", max_deposit: c.maxDeposit ?? "", pkg_path: c.pkgPath, func: c.func, args: c.args }).finish(),
    })),
    fee: { gas_wanted: gasWanted, gas_fee: "1000000ugnot" },
    // One placeholder per signer: .app/simulate skips verification for
    // MsgCall (not for MsgRun/MsgAddPackage, which need a real signature).
    // The public key is required: the node checks it matches the caller.
    signatures: [{ pub_key: secp256k1PubKeyToAny(signerPubKey), signature: new Uint8Array(), session_addr: "" }],
    memo: "",
  };
}

/** Dry-runs a set of calls and reports deposits. */
export async function simulateCalls(rpcUrl: string, calls: CallSpec[], signerPubKey: Uint8Array): Promise<SimulationReport> {
  return simulateTx(rpcUrl, await buildCallTx(calls, signerPubKey), calls.map((c) => c.pkgPath));
}
