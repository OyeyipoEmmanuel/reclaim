"use client";
import { useEffect, useState } from "react";
import { AdenaWallet, ChainRpc, chunkRealms, formatBytes, queryReclaimable, reclaimManyMsg, shortAddr } from "@reclaim/sdk";
import { Card, Notice, Source } from "@reclaim/ui";
import { REGISTRY, RPC_URL } from "@/lib/config";

type Row = { realm: string; records: number; est_bytes: number };

export function ReclaimPanel({ address }: { address: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>([]);

  async function refresh() {
    setErr("");
    try {
      const r = await queryReclaimable(new ChainRpc(RPC_URL), address, REGISTRY);
      setRows(r.filter((x) => x.records > 0));
    } catch (e) {
      setErr(`Could not read the registry: ${e instanceof Error ? e.message : e}`);
      setRows([]);
    }
  }
  useEffect(() => { void refresh(); }, [address]); // eslint-disable-line react-hooks/exhaustive-deps

  async function reclaimAll() {
    setErr("");
    const w = AdenaWallet.detect();
    if (!w) return setErr("Adena wallet not found. Install it from adena.app, then reload this page.");
    setBusy(true);
    try {
      const me = await w.connect();
      if (me.address !== address) {
        throw new Error(`Your wallet is ${shortAddr(me.address)}, but this page is for ${shortAddr(address)}. Only the owner can reclaim.`);
      }
      const hashes: string[] = [];
      for (const batch of chunkRealms(rows!.map((r) => r.realm))) {
        const res = await w.send([reclaimManyMsg(address, batch, 50, REGISTRY)], { memo: "Reclaim" });
        hashes.push(res.hash);
      }
      setDone(hashes);
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const total = rows?.reduce((a, r) => a + r.est_bytes, 0) ?? 0;
  return (
    <Card title="Reclaimable now" aside={<Source p="chain-query" />}>
      {rows === null ? (
        <p className="muted">Reading the registry…</p>
      ) : rows.length === 0 ? (
        <p className="muted">Nothing to reclaim from registered realms right now.</p>
      ) : (
        <>
          <table>
            <thead><tr><th>Realm</th><th>Your records</th><th>Size</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.realm}><td><code>{r.realm}</code></td><td>{r.records}</td><td>~{formatBytes(r.est_bytes)} <Source p="estimate" /></td></tr>
              ))}
            </tbody>
          </table>
          <p>
            Reclaiming deletes these records and refunds their deposit to you (about {formatBytes(total)} of storage). Your wallet shows
            the exact amount before you sign. {rows.length > 20 && `This takes ${Math.ceil(rows.length / 20)} transactions.`}
          </p>
          <button onClick={reclaimAll} disabled={busy}>{busy ? "Waiting for your wallet…" : "Reclaim all"}</button>
        </>
      )}
      {err && <Notice kind="bad">{err}</Notice>}
      {done.length > 0 && <Notice kind="good">Done. Transaction{done.length > 1 ? "s" : ""}: {done.map((h) => <code key={h}> {h}</code>)}</Notice>}
    </Card>
  );
}
