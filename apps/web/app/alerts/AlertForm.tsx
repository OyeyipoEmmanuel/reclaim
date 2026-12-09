"use client";
import { useState } from "react";
import { ReclaimApi, type AlertKind } from "@reclaim/sdk";
import { Card, Notice } from "@reclaim/ui";
import { ADDR_RE, API_URL } from "@/lib/config";

const kinds: { k: AlertKind; label: string }[] = [
  { k: "foreign_release", label: "Someone else freed my bytes and took the refund" },
  { k: "expiring", label: "My data is about to expire" },
  { k: "terms_changed", label: "A realm holding my deposit changed its terms" },
  { k: "grade_dropped", label: "A realm holding my deposit got a worse grade" },
];

export function AlertForm() {
  const [address, setAddress] = useState("");
  const [channel, setChannel] = useState<"telegram" | "discord" | "email" | "webhook">("email");
  const [target, setTarget] = useState("");
  const [sel, setSel] = useState<AlertKind[]>(kinds.map((x) => x.k));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const hint = { telegram: "Telegram chat id (message the bot first)", discord: "Discord webhook URL (https://…)", email: "Email address", webhook: "Webhook URL (https://…)" }[channel];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ADDR_RE.test(address.trim())) return setMsg({ ok: false, text: "Enter a g1… address." });
    try {
      const r = await new ReclaimApi(API_URL).subscribe({ address: address.trim(), channel, target: target.trim(), kinds: sel });
      setMsg({ ok: true, text: `Subscribed. Keep this id to unsubscribe: ${r.id}` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <Card>
      <form onSubmit={submit}>
        <label htmlFor="a">Address to watch</label>
        <input id="a" placeholder="g1…" value={address} onChange={(e) => setAddress(e.target.value)} />
        <label htmlFor="c">Send alerts by</label>
        <select id="c" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
          <option value="email">Email</option><option value="telegram">Telegram</option><option value="discord">Discord</option><option value="webhook">Webhook</option>
        </select>
        <label htmlFor="t">{hint}</label>
        <input id="t" value={target} onChange={(e) => setTarget(e.target.value)} />
        <fieldset style={{ border: 0, padding: 0, marginTop: 12 }}>
          <legend className="muted">Tell me when</legend>
          {kinds.map(({ k, label }) => (
            <label key={k} style={{ color: "inherit" }}>
              <input type="checkbox" style={{ width: "auto", marginRight: 8 }} checked={sel.includes(k)} onChange={(e) => setSel(e.target.checked ? [...sel, k] : sel.filter((x) => x !== k))} />
              {label}
            </label>
          ))}
        </fieldset>
        <p className="muted" style={{ fontSize: 13 }}>Anyone can watch any public address. We store the address and where to send alerts, nothing else.</p>
        <button>Subscribe</button>
      </form>
      {msg && <Notice kind={msg.ok ? "good" : "bad"}>{msg.text}</Notice>}
    </Card>
  );
}
