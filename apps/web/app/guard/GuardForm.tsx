"use client";
import { useState } from "react";
import { AdenaWallet, formatBytes, formatGnot, simulateCalls, suggestMaxDeposit, type SimulationReport } from "@reclaim/sdk";
import { Card, Notice, Source } from "@reclaim/ui";
import { RPC_URL } from "@/lib/config";

export function GuardForm() {
  const [pkg, setPkg] = useState("gno.land/r/nym-deleo123/reclaim/demo/drain");
  const [fn, setFn] = useState("Greet");
  const [args, setArgs] = useState("alice");
  const [rep, setRep] = useState<SimulationReport | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setRep(null);
    const w = AdenaWallet.detect();
    if (!w) return setErr("A dry run needs your address and public key. Install Adena (adena.app) and reload.");
    setBusy(true);
    try {
      const me = await w.connect();
      if (!me.publicKey) throw new Error("Your account has never signed a transaction on this chain, so the node does not know its public key yet. Send any small transaction first.");
      const a = args.split("\n").map((s) => s.trim()).filter((s, i, all) => s !== "" || all.length === 1);
      setRep(await simulateCalls(RPC_URL, [{ caller: me.address, pkgPath: pkg.trim(), func: fn.trim(), args: a }], me.publicKey));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card title="Dry-run a call">
        <form onSubmit={run}>
          <label htmlFor="pkg">Realm</label>
          <input id="pkg" value={pkg} onChange={(e) => setPkg(e.target.value)} />
          <label htmlFor="fn">Function</label>
          <input id="fn" value={fn} onChange={(e) => setFn(e.target.value)} />
          <label htmlFor="args">Arguments (one per line)</label>
          <textarea id="args" rows={3} value={args} onChange={(e) => setArgs(e.target.value)} />
          <p className="muted" style={{ fontSize: 13 }}>Nothing is signed or sent. Your wallet only shares your address and public key.</p>
          <button disabled={busy}>{busy ? "Running…" : "Dry run"}</button>
        </form>
        {err && <Notice kind="bad">{err}</Notice>}
      </Card>
      {rep && <Report rep={rep} />}
    </>
  );
}

function Report({ rep }: { rep: SimulationReport }) {
  if (!rep.ok) return <Notice kind="bad">The call would fail: {rep.error}</Notice>;
  return (
    <Card title="What this transaction would do" aside={<Source p="simulation" />}>
      {rep.surprises.length > 0 && (
        <Notice kind="warn">
          This call also locks your deposit in {rep.surprises.length === 1 ? "a realm" : "realms"} you did not call: {rep.surprises.map((s) => <code key={s}> {s}</code>)}.
        </Notice>
      )}
      {rep.perRealm.length === 0 ? (
        <p>No storage deposit changes.</p>
      ) : (
        <table>
          <thead><tr><th>Realm</th><th>Storage</th><th>You lock</th><th>You get back</th></tr></thead>
          <tbody>
            {rep.perRealm.map((r) => (
              <tr key={r.realm}>
                <td><code>{r.realm}</code></td>
                <td>{r.bytes >= 0n ? "+" : ""}{formatBytes(r.bytes)}</td>
                <td>{formatGnot(r.locked)}</td>
                <td>{formatGnot(r.refunded)}{r.withheld && <div className="muted">Withheld: your tokens are locked</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>
        Total locked: <strong>{formatGnot(rep.totalLocked)}</strong>. To cap it when you sign with gnokey, add{" "}
        <code>-max-deposit {suggestMaxDeposit(rep).toString()}ugnot</code>.
      </p>
      <p className="muted" style={{ fontSize: 13 }}>A dry run reflects the chain right now. If state changes before you sign, the result can differ.</p>
    </Card>
  );
}
