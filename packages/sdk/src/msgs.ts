import { DEFAULT_REGISTRY } from "./rpc.js";

// Message shapes as accepted by Adena's DoContract / SignTx.
export interface MsgCall {
  type: "/vm.m_call";
  value: { caller: string; send: string; pkg_path: string; func: string; args: string[] };
}
export interface MsgRun {
  type: "/vm.m_run";
  value: { caller: string; send: string; package: { name: string; path: string; files: { name: string; body: string }[] } };
}
export type Msg = MsgCall | MsgRun;

const PATH_RE = /^gno\.land\/r\/[a-z0-9_\/.\-]+$/;
export const MAX_REALMS_PER_TX = 20; // registry.ReclaimMany limit

export function msgCall(caller: string, pkgPath: string, func: string, args: (string | number)[] = []): MsgCall {
  return { type: "/vm.m_call", value: { caller, send: "", pkg_path: pkgPath, func, args: args.map(String) } };
}

/** One realm: call its registry handler directly. */
export function reclaimFromMsg(caller: string, realm: string, max = 50, registry = DEFAULT_REGISTRY): MsgCall {
  if (!PATH_RE.test(realm)) throw new Error(`not a realm path: ${realm}`);
  return msgCall(caller, registry, "ReclaimFrom", [realm, max]);
}

/** Up to 20 realms in one transaction, through registry.ReclaimMany. */
export function reclaimManyMsg(caller: string, realms: string[], maxPerRealm = 50, registry = DEFAULT_REGISTRY): MsgCall {
  if (realms.length === 0) throw new Error("no realms");
  if (realms.length > MAX_REALMS_PER_TX) throw new Error(`at most ${MAX_REALMS_PER_TX} realms per transaction`);
  for (const r of realms) if (!PATH_RE.test(r) || r.includes(",")) throw new Error(`not a realm path: ${r}`);
  return msgCall(caller, registry, "ReclaimMany", [realms.join(","), maxPerRealm]);
}

/**
 * A MsgRun script that reclaims from several realms, each in its own call, so
 * one realm failing is visible in the logs. Uses only registry functions.
 */
export function reclaimAllRun(caller: string, realms: string[], maxPerRealm = 50, registry = DEFAULT_REGISTRY): MsgRun {
  if (realms.length === 0) throw new Error("no realms");
  for (const r of realms) if (!PATH_RE.test(r)) throw new Error(`not a realm path: ${r}`);
  const lines = realms.map((r) => `\tn, b = registry.ReclaimFrom(cross(cur), ${JSON.stringify(r)}, ${Math.trunc(maxPerRealm)})\n\tprintln(${JSON.stringify(r)}, n, b)`);
  const body = `package main

import "${registry}"

func main(cur realm) {
\tvar n int
\tvar b int64
${lines.join("\n")}
}
`;
  return { type: "/vm.m_run", value: { caller, send: "", package: { name: "main", path: "", files: [{ name: "main.gno", body }] } } };
}

/** Batches realms into transactions of at most 20. */
export function chunkRealms(realms: string[], size = MAX_REALMS_PER_TX): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < realms.length; i += size) out.push(realms.slice(i, i + size));
  return out;
}
