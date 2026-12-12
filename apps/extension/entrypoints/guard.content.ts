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

    const GUARDED = new WeakSet<object>();
    const SIGN = ["DoContract", "SignTx"];

    // Returns a version of the wallet whose signing calls pass through the guard:
    // the same object patched in place, or a Proxy when the object is locked.
    const guard = (adena: Adena): Adena => {
      if (!adena || typeof adena !== "object" || GUARDED.has(adena)) return adena;
      const hook = (orig: (...a: any[]) => Promise<any>) =>
        async function (this: unknown, req: { messages?: Msg[] }, ...rest: unknown[]) {
          if (settings.enabled && req?.messages?.length) {
            const go = await check(adena, req.messages);
            if (!go) return { status: "failure", code: 4001, type: "TRANSACTION_REJECTED", message: "Cancelled in Reclaim Deposit Guard", data: null };
          }
          return orig.call(this, req, ...rest);
        };
      let patched = true;
      for (const name of SIGN) {
        const orig = adena[name];
        if (typeof orig !== "function") continue;
        try {
          adena[name] = hook(orig);
        } catch { /* read-only */ }
        if (adena[name] === orig) patched = false;
      }
      if (patched) {
        GUARDED.add(adena);
        return adena;
      }
      // A frozen wallet can't be proxied directly (proxy invariants), so the
      // proxy stands in front of an empty object and forwards to the wallet.
      const hooked = new Map<string, unknown>();
      const proxy = new Proxy({} as Adena, {
        get(_t, k) {
          const v = Reflect.get(adena, k, adena);
          if (typeof k === "string" && SIGN.includes(k) && typeof v === "function") {
            if (!hooked.has(k)) hooked.set(k, hook(v.bind(adena)));
            return hooked.get(k);
          }
          return typeof v === "function" ? v.bind(adena) : v;
        },
        has: (_t, k) => k in adena,
      });
      GUARDED.add(proxy);
      GUARDED.add(adena);
      return proxy;
    };

    // Adena may inject before or after us, by assignment or by defineProperty.
    let current: Adena | undefined;
    const install = () => {
      try {
        Object.defineProperty(window, "adena", {
          configurable: true,
          enumerable: true,
          get: () => current,
          set: (v) => { current = v ? guard(v) : v; },
        });
        return true;
      } catch {
        return false;
      }
    };
    const existing = (window as any).adena;
    if (existing) current = guard(existing);
    const installed = install();

    const isAdena = (o: unknown, k: PropertyKey) => o === window && k === "adena";
    const fixDesc = (d: PropertyDescriptor): PropertyDescriptor => {
      if ("value" in d) {
        current = d.value ? guard(d.value) : d.value;
      } else if (d.get) {
        const g = d.get;
        current = guard(g.call(window));
      }
      return { configurable: true, enumerable: true, get: () => current, set: (v) => { current = v ? guard(v) : v; } };
    };
    const origDefine = Object.defineProperty;
    Object.defineProperty = function (o: any, k: PropertyKey, d: PropertyDescriptor) {
      return isAdena(o, k) ? origDefine(o, k, fixDesc(d)) : origDefine(o, k, d);
    } as typeof Object.defineProperty;
    const origDefineAll = Object.defineProperties;
    Object.defineProperties = function (o: any, ds: PropertyDescriptorMap) {
      if (o === window && ds && "adena" in ds) ds = { ...ds, adena: fixDesc(ds.adena) };
      return origDefineAll(o, ds);
    } as typeof Object.defineProperties;
    const origReflect = Reflect.defineProperty;
    Reflect.defineProperty = function (o: any, k: PropertyKey, d: PropertyDescriptor) {
      return isAdena(o, k) ? origReflect(o, k, fixDesc(d)) : origReflect(o, k, d);
    } as typeof Reflect.defineProperty;

    // Last line of defence: if something still slipped past, wrap what is there.
    const sweep = () => {
      const a = (window as any).adena;
      if (!a || GUARDED.has(a)) return;
      const g = guard(a);
      if (g !== a) {
        current = g;
        if (!install()) {
          try { (window as any).adena = g; } catch { /* locked */ }
        }
      }
    };
    let n = 0;
    const timer = setInterval(() => { sweep(); if (++n > 50) clearInterval(timer); }, 300);
    document.addEventListener("DOMContentLoaded", sweep);
    window.addEventListener("load", sweep);
    void installed;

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

const MARK = `<svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><path d="M17 5H5v22h22V15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/><rect x="20" y="3" width="9" height="9" fill="currentColor"/></svg>`;

// Same black-and-white system as the Reclaim site: tokens, Helvetica + mono,
// 4px radius, 2px borders, buttons that invert on hover, visible focus.
const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.bg{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:16px;background:rgba(11,11,11,.72);
  font:15px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif;color:#0b0b0b;-webkit-font-smoothing:antialiased}
.box{width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto;background:#fff;border:2px solid #0b0b0b;border-radius:4px;box-shadow:8px 8px 0 #4c4c4a}
.head{display:flex;align-items:center;gap:10px;padding:14px 20px;background:#0b0b0b;color:#fff}
.head b{font-size:18px;font-weight:800;letter-spacing:-.03em}
.head i{font-style:normal;font-size:15px;font-weight:400;color:#c6c6c2;padding-left:10px;border-left:1px solid #4c4c4a}
.head span{margin-left:auto;font:11px/1 ui-monospace,"SF Mono",Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.08em;color:#c6c6c2}
.body{padding:20px}
.mono{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}
.label{font:11px/1.2 ui-monospace,"SF Mono",Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.08em;color:#4c4c4a}
.warn{margin:0 0 18px;padding:12px 14px;background:#0b0b0b;color:#fff;border-radius:4px}
.warn .label{color:#c6c6c2;display:block;margin-bottom:4px}
.note{margin:0 0 16px;padding:12px 14px;border:2px dashed #8e8e8a;border-radius:4px}
.bad{margin:0 0 16px;padding:12px 14px;border:2px solid #0b0b0b;border-radius:4px;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:13px}
th{padding:0 8px 8px 0;text-align:left;border-bottom:2px solid #0b0b0b}
th:not(:first-child),td:not(:first-child){text-align:right;white-space:nowrap}
td{padding:10px 8px 10px 0;border-bottom:1px solid #c6c6c2;vertical-align:top}
td.realm{word-break:break-all}
tr.surprise td{background:#e8e8e5}
.tag{display:inline-block;margin-top:4px;padding:1px 6px;border:1px solid #0b0b0b;border-radius:2px;font:10px/1.4 ui-monospace,Menlo,Consolas,monospace;text-transform:uppercase;letter-spacing:.06em}
.total{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:16px;padding-top:12px;border-top:2px solid #0b0b0b}
.total .amt{font-size:22px;font-weight:700}
.cap{margin:10px 0 0;font-size:13px;color:#4c4c4a}
code{font:12px ui-monospace,Menlo,Consolas,monospace;background:#e8e8e5;padding:1px 4px;border-radius:2px;color:#0b0b0b}
.foot{margin:16px 0 0;font-size:12px;color:#4c4c4a}
.row{display:flex;gap:10px;justify-content:flex-end;padding:16px 20px;border-top:1px solid #c6c6c2;background:#fff}
button{font:700 14px/1 "Helvetica Neue",Helvetica,Arial,sans-serif;padding:12px 18px;border:2px solid #0b0b0b;border-radius:4px;cursor:pointer;transition:background-color .15s,color .15s}
button.go{background:#0b0b0b;color:#fff}
button.go:hover{background:#fff;color:#0b0b0b}
button.no{background:#fff;color:#0b0b0b}
button.no:hover{background:#0b0b0b;color:#fff}
button:focus-visible{outline:2px solid #0b0b0b;outline-offset:3px}
@media (prefers-reduced-motion:reduce){button{transition:none}}
`;

function show({ rep, note }: { rep?: SimulationReport; note?: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "closed" });
    let body = "";
    if (note) body = `<p class="note">${esc(note)}</p>`;
    else if (rep && !rep.ok) body = `<p class="bad">This call would fail: ${esc(rep.error ?? "")}</p>`;
    else if (rep) {
      const rows = rep.perRealm
        .map((r) => {
          const hidden = rep.surprises.includes(r.realm);
          return `<tr${hidden ? ' class="surprise"' : ""}><td class="realm mono">${esc(r.realm)}${hidden ? '<br><span class="tag">Not called by you</span>' : ""}</td><td class="mono">${r.bytes >= 0n ? "+" : ""}${esc(formatBytes(r.bytes))}</td><td class="mono">${esc(formatGnot(r.locked))}</td><td class="mono">${esc(formatGnot(r.refunded))}</td></tr>`;
        })
        .join("");
      body =
        (rep.surprises.length
          ? `<p class="warn"><span class="label">Warning</span>This also locks your GNOT in ${rep.surprises.length === 1 ? "an app" : "apps"} you did not call.</p>`
          : "") +
        (rows
          ? `<table><thead><tr><th class="label">App</th><th class="label">Storage</th><th class="label">You lock</th><th class="label">Refund</th></tr></thead><tbody>${rows}</tbody></table>`
          : `<p class="note">No storage deposit changes.</p>`) +
        `<div class="total"><span class="label">Total locked</span><span class="amt mono">${esc(formatGnot(rep.totalLocked))}</span></div>` +
        `<p class="cap">Signing with gnokey? Cap it with <code>-max-deposit ${suggestMaxDeposit(rep)}ugnot</code>.</p>`;
    }
    root.innerHTML = `<style>${CSS}</style>
      <div class="bg" role="dialog" aria-modal="true" aria-labelledby="dg-t">
        <div class="box">
          <div class="head" id="dg-t" aria-label="Reclaim Deposit Guard">${MARK}<b>reclaim</b><i>Deposit Guard</i><span>Before you sign</span></div>
          <div class="body">${body}<p class="foot">From a dry run of this transaction on the chain as it is now. Nothing has been signed. Deposit Guard is part of Reclaim, which helps you find, protect and get back your gno.land storage deposits.</p></div>
          <div class="row"><button class="no" type="button">Cancel</button><button class="go" type="button">Continue to wallet</button></div>
        </div>
      </div>`;
    const done = (v: boolean) => {
      host.remove();
      window.removeEventListener("keydown", onKey, true);
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        done(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    root.querySelector(".no")!.addEventListener("click", () => done(false));
    root.querySelector(".go")!.addEventListener("click", () => done(true));
    (document.body ?? document.documentElement).appendChild(host);
    (root.querySelector(".go") as HTMLButtonElement).focus();
  });
}
