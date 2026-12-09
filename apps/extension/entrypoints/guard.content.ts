// Page-world script: wraps window.adena.DoContract so every MsgCall is dry-run
// first. The user sees what it would lock and chooses to continue or cancel.
// Nothing is signed or sent by this script; it only reads.
import { simulateCalls, formatGnot, formatBytes, suggestMaxDeposit, type SimulationReport, type CallSpec } from "@reclaim/sdk";
import { DEFAULT_SETTINGS, MSG_SOURCE, type GuardSettings } from "../lib/shared";

type Msg = { type: string; value: Record<string, unknown> };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Adena = Record<string, (...a: any[]) => Promise<any>>;

export default defineContentScript({
  matches: ["<all_urls>"],
  world: "MAIN",
  runAt: "document_start",
  main() {
    let settings: GuardSettings = DEFAULT_SETTINGS;
    window.addEventListener("message", (e) => {
      if (e.source === window && e.data?.source === MSG_SOURCE && e.data.type === "settings") settings = e.data.settings;
    });
    window.postMessage({ source: MSG_SOURCE, type: "hello" }, "*");

    const wrap = (adena: Adena) => {
      if ((adena as any).__reclaimGuard) return;
      (adena as any).__reclaimGuard = true;
      for (const name of ["DoContract", "SignTx"]) {
        const orig = adena[name];
        if (typeof orig !== "function") continue;
        adena[name] = async function (this: unknown, req: { messages?: Msg[] }, ...rest: unknown[]) {
          if (settings.enabled && req?.messages?.length) {
            const go = await check(adena, req.messages);
            if (!go) return { status: "failure", code: 4001, type: "TRANSACTION_REJECTED", message: "Cancelled in Reclaim Deposit Guard", data: null };
          }
          return orig.call(this, req, ...rest);
        };
      }
    };

    // Adena may inject before or after us.
    let current: Adena | undefined = (window as any).adena;
    if (current) wrap(current);
    try {
      Object.defineProperty(window, "adena", {
        configurable: true,
        get: () => current,
        set: (v) => { current = v; if (v) wrap(v); },
      });
    } catch { /* property locked by the wallet: wrap what exists */ }

    async function check(adena: Adena, messages: Msg[]): Promise<boolean> {
      const calls: CallSpec[] = [];
      for (const m of messages) {
        if (m.type !== "/vm.m_call") return show({ note: "This transaction contains a script or package upload. Those cannot be dry-run without your signature, so Deposit Guard cannot preview it." });
        const v = m.value as { caller: string; pkg_path: string; func: string; args?: string[] | null; send?: string; max_deposit?: string };
        calls.push({ caller: v.caller, pkgPath: v.pkg_path, func: v.func, args: v.args ?? [], send: v.send, maxDeposit: v.max_deposit });
      }
      try {
        if (typeof adena.GetAccount !== "function") return show({ note: "This wallet does not expose GetAccount, so Deposit Guard cannot dry-run." });
        const acc = await adena.GetAccount();
        const chainId: string = acc?.data?.chainId ?? "";
        const rpc = settings.rpc[chainId];
        if (!rpc) return show({ note: `No RPC set for chain "${chainId}". Add one in the Deposit Guard popup.` });
        const pk: string | undefined = acc?.data?.publicKey?.value;
        if (!pk) return show({ note: "Your account has not signed on this chain yet, so it cannot be dry-run. This is normal for a first transaction." });
        const pub = Uint8Array.from(atob(pk), (c) => c.charCodeAt(0));
        return show({ rep: await simulateCalls(rpc, calls, pub) });
      } catch (e) {
        return show({ note: `Dry run failed: ${e instanceof Error ? e.message : e}` });
      }
    }
  },
});

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function show({ rep, note }: { rep?: SimulationReport; note?: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    let body = "";
    if (note) body = `<p>${esc(note)}</p>`;
    else if (rep && !rep.ok) body = `<p class="bad">This call would fail: ${esc(rep.error ?? "")}</p>`;
    else if (rep) {
      const rows = rep.perRealm
        .map((r) => `<tr${rep.surprises.includes(r.realm) ? ' class="warn"' : ""}><td>${esc(r.realm)}</td><td>${r.bytes >= 0n ? "+" : ""}${esc(formatBytes(r.bytes))}</td><td>${esc(formatGnot(r.locked))}</td><td>${esc(formatGnot(r.refunded))}</td></tr>`)
        .join("");
      body = (rep.surprises.length ? `<p class="warn-t">Also locks your deposit in realms you did not call: ${rep.surprises.map(esc).join(", ")}</p>` : "") +
        (rows ? `<table><tr><th>Realm</th><th>Storage</th><th>You lock</th><th>You get back</th></tr>${rows}</table>` : "<p>No storage deposit changes.</p>") +
        `<p>Total locked: <b>${esc(formatGnot(rep.totalLocked))}</b>. With gnokey, cap it with <code>-max-deposit ${suggestMaxDeposit(rep)}ugnot</code>.</p>`;
    }
    root.innerHTML = `<style>
      .bg{position:fixed;inset:0;background:#0008;z-index:2147483647;display:grid;place-items:center;font:14px/1.5 system-ui,sans-serif}
      .box{background:#fff;color:#1d1d1b;max-width:620px;width:92vw;border-radius:12px;padding:18px 20px;box-shadow:0 10px 40px #0006}
      h2{margin:0 0 8px;font-size:17px} table{width:100%;border-collapse:collapse;font-size:13px} td,th{text-align:left;padding:5px;border-bottom:1px solid #eee;word-break:break-all}
      .warn td{background:#fff4d6} .warn-t{background:#fff4d6;padding:8px;border-radius:6px} .bad{color:#a40e26}
      .row{display:flex;gap:8px;justify-content:flex-end;margin-top:12px} button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid #ccc;background:#fff;cursor:pointer}
      button.go{background:#1f6f5c;color:#fff;border:0} small{color:#6b6a66}</style>
      <div class="bg" role="dialog" aria-modal="true" aria-label="Deposit Guard"><div class="box">
      <h2>Deposit Guard</h2>${body}<small>From a dry run of this transaction on the chain as it is now. Nothing has been signed.</small>
      <div class="row"><button class="no">Cancel</button><button class="go">Continue to wallet</button></div></div></div>`;
    const done = (v: boolean) => { host.remove(); resolve(v); };
    root.querySelector(".no")!.addEventListener("click", () => done(false));
    root.querySelector(".go")!.addEventListener("click", () => done(true));
    (document.body ?? document.documentElement).appendChild(host);
    (root.querySelector(".go") as HTMLButtonElement).focus();
  });
}
