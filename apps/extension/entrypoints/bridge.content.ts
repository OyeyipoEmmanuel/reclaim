// Isolated-world script: hands the user's settings to the page-world guard.
import { DEFAULT_SETTINGS, MSG_SOURCE, type GuardSettings } from "../lib/shared";

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_start",
  async main() {
    const send = (s: GuardSettings) => window.postMessage({ source: MSG_SOURCE, type: "settings", settings: s }, "*");
    const load = async () => ({ ...DEFAULT_SETTINGS, ...((await browser.storage.local.get("settings")).settings ?? {}) }) as GuardSettings;
    send(await load());
    // The page asks again once it's ready (it may load after us).
    window.addEventListener("message", async (e) => {
      if (e.source === window && e.data?.source === MSG_SOURCE && e.data.type === "hello") send(await load());
    });
  },
});
