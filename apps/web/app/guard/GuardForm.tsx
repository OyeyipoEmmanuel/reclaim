"use client";
import { useEffect, useId, useState } from "react";
import { AdenaWallet, ReclaimApi, decodeTerms, formatBytes, formatGnot, isFair, simulateCalls, suggestMaxDeposit, type RealmReport, type SimulationReport } from "@reclaim/sdk";
import { Button, CodeBlock, Notice, Receipt, ScanLine, Source, useTicker, useToast } from "@reclaim/ui";
import { API_URL, RPC_URL, WALLET_NETWORK } from "@/lib/config";
import { parsePasted, type ParsedCall } from "@/lib/parseCall";

const EXAMPLE = "gnokey maketx call -pkgpath gno.land/r/nym-deleo123/reclaim/demo/drain -func Greet -args alice mykey";
const STEPS = ["asking your wallet for your public key…", "dry-running on a node…", "reading deposit events…"];

const field = "h-11 w-full rounded border-2 border-black bg-white px-3 font-mono text-[14px] text-black outline-none placeholder:text-smoke focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

export function GuardForm() {
  const id = useId();
  const toast = useToast();
  const [paste, setPaste] = useState("");
  const [calls, setCalls] = useState<ParsedCall[]>([{ pkgPath: "gno.land/r/nym-deleo123/reclaim/demo/drain", func: "Greet", args: ["alice"] }]);
  const [pasteErr, setPasteErr] = useState("");
  const [rep, setRep] = useState<SimulationReport | null>(null);
  const [reports, setReports] = useState<Record<string, RealmReport | null>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const step = useTicker(busy, STEPS, 900);

  // Each realm in the result: can the user get this deposit back? Asked of the Reclaim API.
  useEffect(() => {
    if (!rep?.ok) return;
    const api = new ReclaimApi(API_URL);
    const realms = rep.perRealm.map((r) => r.realm);
    void Promise.all(realms.map((r) => api.realm(r).catch(() => null))).then((xs) => setReports(Object.fromEntries(realms.map((r, i) => [r, xs[i]]))));
  }, [rep]);

  function readPaste(v: string) {
    setPaste(v);
    if (!v.trim()) return setPasteErr("");
    const got = parsePasted(v);
    if (got) {
      setCalls(got);
      setPasteErr("");
    } else setPasteErr("Couldn't read that. Paste a gnokey maketx call command, a gnoweb $help link, or a transaction as JSON.");
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setRep(null);
    const w = AdenaWallet.detect();
    if (!w) {
      setErr("A dry run needs your address and public key, which only your wallet can give. Install Adena (adena.app) and reload. Nothing is signed or sent.");
      return;
    }
    setBusy(true);
    try {
      const me = await w.connect("Reclaim", WALLET_NETWORK);
      if (!me.publicKey) throw new Error("Your account has never signed a transaction on this chain, so the node doesn't know its public key yet. Send any small transaction first.");
      setRep(await simulateCalls(RPC_URL, calls.map((c) => ({ caller: me.address, pkgPath: c.pkgPath.trim(), func: c.func.trim(), args: c.args.filter((a, j, all) => a !== "" || all.length === 1), send: c.send })), me.publicKey));
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m);
      toast(`Dry run failed: ${m}`);
    } finally {
      setBusy(false);
    }
  }

  const set = (i: number, patch: Partial<ParsedCall>) => setCalls((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <div className="grid items-start gap-12 lg:grid-cols-[1fr_420px] lg:gap-16">
      <form onSubmit={run} noValidate>
        <label htmlFor={`${id}-paste`} className="font-mono text-micro uppercase text-black">
          Paste a transaction or a link
        </label>
        <textarea
          id={`${id}-paste`}
          rows={4}
          value={paste}
          onChange={(e) => readPaste(e.target.value)}
          placeholder={EXAMPLE}
          spellCheck={false}
          className={`${field} mt-2 h-auto resize-y py-3 leading-[1.6]`}
          aria-describedby={`${id}-hint`}
        />
        <p id={`${id}-hint`} className="mt-2 font-mono text-[12px] text-smoke" aria-live="polite">
          {pasteErr || (paste && !pasteErr ? `Read ${calls.length} ${calls.length === 1 ? "call" : "calls"}. Check them below.` : "A gnokey maketx call command, a gnoweb $help link, or JSON.")}
        </p>

        <fieldset className="mt-8 border-0 p-0">
          <legend className="font-mono text-micro uppercase text-black">{calls.length === 1 ? "The call" : `The calls (${calls.length})`}</legend>
          {calls.map((c, i) => (
            <div key={i} className="mt-3 grid gap-3 border-t border-ash-light pt-4 sm:grid-cols-[1.6fr_1fr]">
              <label className="block">
                <span className="font-mono text-[12px] text-smoke">Realm</span>
                <input className={`${field} mt-1`} value={c.pkgPath} onChange={(e) => set(i, { pkgPath: e.target.value })} spellCheck={false} />
              </label>
              <label className="block">
                <span className="font-mono text-[12px] text-smoke">Function</span>
                <input className={`${field} mt-1`} value={c.func} onChange={(e) => set(i, { func: e.target.value })} spellCheck={false} />
              </label>
              <label className="block sm:col-span-2">
                <span className="font-mono text-[12px] text-smoke">Arguments, one per line</span>
                <textarea
                  rows={2}
                  className={`${field} mt-1 h-auto resize-y py-2`}
                  value={c.args.join("\n")}
                  onChange={(e) => set(i, { args: e.target.value.split("\n") })}
                  spellCheck={false}
                />
              </label>
            </div>
          ))}
        </fieldset>

        <div className="relative mt-8 flex flex-wrap items-center gap-4">
          <Button type="submit" loading={busy}>
            {busy ? "Running…" : "Preview deposits"}
          </Button>
          <p className="font-mono text-[12px] text-smoke" aria-live="polite">
            {busy ? step : "Nothing is signed or sent."}
          </p>
          <span className="absolute inset-x-0 -bottom-3 text-black">
            <ScanLine active={busy} />
          </span>
        </div>
        {err && (
          <div className="mt-8">
            <Notice kind="error">{err}</Notice>
          </div>
        )}
      </form>

      <div className="lg:sticky lg:top-24" aria-live="polite">
        {rep ? <Result rep={rep} reports={reports} /> : <Placeholder />}
      </div>
    </div>
  );
}

function backText(rep: RealmReport | null | undefined): string {
  if (rep === undefined) return "checking…";
  if (!rep?.terms) return "unknown";
  const t = decodeTerms(rep.terms);
  if (isFair(t)) return rep.registered ? "yes, one click" : "yes";
  return t.owner_can_release ? "yes, but others can too" : "no";
}

function Result({ rep, reports }: { rep: SimulationReport; reports: Record<string, RealmReport | null> }) {
  if (!rep.ok) return <Notice kind="error" title="This call would fail">{rep.error}</Notice>;
  return (
    <div className="space-y-6">
      {rep.surprises.length > 0 && (
        <Notice kind="warning" title="Surprise deposits">
          This call also locks your GNOT in {rep.surprises.length === 1 ? "a realm" : `${rep.surprises.length} realms`} you didn&apos;t call:{" "}
          {rep.surprises.map((s) => (
            <code key={s} className="block break-all font-mono text-[13px] text-white">
              {s}
            </code>
          ))}
        </Notice>
      )}
      <Receipt
        title="Deposit Guard — preview"
        meta={<span className="inline-flex items-center gap-1">From a dry run on a node <Source p="simulation">Exact for the chain as it is now. If state changes before you sign, the result can differ.</Source></span>}
        rows={
          rep.perRealm.length === 0
            ? [{ label: "No storage changes", value: "0" }]
            : rep.perRealm.map((r) => ({
                key: r.realm,
                label: r.realm.split("/").slice(-2).join("/"),
                value: r.locked > 0n ? `+${formatGnot(r.locked).replace(" GNOT", "")}` : r.refunded > 0n ? `−${formatGnot(r.refunded).replace(" GNOT", "")}` : "0",
                note: `${r.bytes >= 0n ? "+" : ""}${formatBytes(r.bytes)} · back: ${backText(reports[r.realm])}${rep.surprises.includes(r.realm) ? " · not called" : ""}${r.withheld ? " · refund withheld" : ""}`,
              }))
        }
        totals={[
          { label: "You lock", value: formatGnot(rep.totalLocked) },
          ...(rep.totalRefunded > 0n ? [{ label: "You get back", value: formatGnot(rep.totalRefunded) }] : []),
        ]}
      />
      {rep.totalLocked > 0n && (
        <div>
          <p className="font-mono text-micro uppercase text-smoke">Cap it when you sign with gnokey</p>
          <CodeBlock className="mt-2" code={`-max-deposit ${suggestMaxDeposit(rep).toString()}ugnot`} />
        </div>
      )}
    </div>
  );
}

function Placeholder() {
  return (
    <div className="rounded border-2 border-dashed border-ash-light p-8 font-mono text-[13px] text-smoke">
      <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-black">Deposit Guard — preview</p>
      <div className="my-4 border-t border-dashed border-ash-light" />
      <p>Your preview appears here: every realm the call would lock GNOT in, how much, and whether you can get it back.</p>
    </div>
  );
}
