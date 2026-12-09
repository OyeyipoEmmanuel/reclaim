import { DEFAULT_SETTINGS, type GuardSettings } from "../../lib/shared";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function init() {
  const s: GuardSettings = { ...DEFAULT_SETTINGS, ...((await browser.storage.local.get("settings")).settings ?? {}) };
  $<HTMLInputElement>("enabled").checked = s.enabled;
  $<HTMLTextAreaElement>("rpc").value = Object.entries(s.rpc).map(([k, v]) => `${k}=${v}`).join("\n");
  $("save").addEventListener("click", async () => {
    const rpc: Record<string, string> = {};
    for (const line of $<HTMLTextAreaElement>("rpc").value.split("\n")) {
      const [k, ...v] = line.split("=");
      const url = v.join("=").trim();
      if (k?.trim() && /^https?:\/\//.test(url)) rpc[k.trim()] = url;
    }
    await browser.storage.local.set({ settings: { enabled: $<HTMLInputElement>("enabled").checked, rpc } });
    $("status").textContent = "Saved. Reload open dapp tabs.";
  });
}
void init();
