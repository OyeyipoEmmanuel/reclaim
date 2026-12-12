"use client";
import { useId, useState } from "react";
import { ReclaimApi, type AlertKind } from "@reclaim/sdk";
import { Button, CopyButton, Notice } from "@reclaim/ui";
import { ADDR_RE, API_URL } from "@/lib/config";

const kinds: { k: AlertKind; label: string }[] = [
  { k: "foreign_release", label: "Someone else freed my bytes and took the refund" },
  { k: "expiring", label: "My data is about to expire" },
  { k: "terms_changed", label: "A realm holding my deposit changed its terms" },
  { k: "grade_dropped", label: "A realm holding my deposit got a worse grade" },
];

type Channel = "telegram" | "discord" | "email" | "webhook";
const channels: { c: Channel; label: string; hint: string }[] = [
  { c: "email", label: "Email", hint: "Email address" },
  { c: "telegram", label: "Telegram", hint: "Telegram chat id (message the bot first)" },
  { c: "discord", label: "Discord", hint: "Discord webhook URL (https://…)" },
  { c: "webhook", label: "Webhook", hint: "Webhook URL (https://…)" },
];

const field =
  "h-11 w-full rounded border-2 border-black bg-white px-3 font-mono text-[14px] text-black outline-none placeholder:text-smoke focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

export function AlertForm() {
  const id = useId();
  const [address, setAddress] = useState("");
  const [channel, setChannel] = useState<Channel>("email");
  const [target, setTarget] = useState("");
  const [sel, setSel] = useState<AlertKind[]>(kinds.map((x) => x.k));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; sid?: string } | null>(null);
  const hint = channels.find((x) => x.c === channel)!.hint;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ADDR_RE.test(address.trim())) return setMsg({ ok: false, text: "Enter a g1… address." });
    if (!target.trim()) return setMsg({ ok: false, text: `Enter your ${hint.toLowerCase()}.` });
    setBusy(true);
    try {
      const r = await new ReclaimApi(API_URL).subscribe({ address: address.trim(), channel, target: target.trim(), kinds: sel });
      setMsg({ ok: true, text: "Subscribed. Keep this id: it's the only way to unsubscribe.", sid: r.id });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-[640px] space-y-8">
      <label className="block" htmlFor={`${id}-a`}>
        <span className="font-mono text-micro uppercase text-black">Address to watch</span>
        <input id={`${id}-a`} className={`${field} mt-2`} placeholder="g1…" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} />
      </label>

      <fieldset className="border-0 p-0">
        <legend className="font-mono text-micro uppercase text-black">Send alerts by</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {channels.map((c) => (
            <label key={c.c} className="cursor-pointer">
              <input type="radio" name="channel" value={c.c} checked={channel === c.c} onChange={() => setChannel(c.c)} className="peer sr-only" />
              <span className="inline-flex h-10 items-center rounded border-2 border-black px-4 text-ui transition-colors duration-150 peer-checked:bg-black peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-black">
                {c.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block" htmlFor={`${id}-t`}>
        <span className="font-mono text-micro uppercase text-black">{hint}</span>
        <input id={`${id}-t`} className={`${field} mt-2`} value={target} onChange={(e) => setTarget(e.target.value)} spellCheck={false} />
      </label>

      <fieldset className="border-0 p-0">
        <legend className="font-mono text-micro uppercase text-black">Tell me when</legend>
        <div className="mt-3 space-y-3">
          {kinds.map(({ k, label }) => (
            <label key={k} className="flex cursor-pointer items-start gap-3 text-ui text-black">
              <input
                type="checkbox"
                className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer appearance-none rounded-none border-2 border-black bg-white bg-center bg-no-repeat checked:bg-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
                style={{ backgroundImage: sel.includes(k) ? "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2 6.5l2.5 2.5L10 3' fill='none' stroke='white' stroke-width='2'/%3E%3C/svg%3E\")" : undefined }}
                checked={sel.includes(k)}
                onChange={(e) => setSel(e.target.checked ? [...sel, k] : sel.filter((x) => x !== k))}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="font-mono text-[12px] text-smoke">Anyone can watch any public address. We store the address and where to send alerts, nothing else.</p>
      <Button type="submit" loading={busy}>
        Subscribe
      </Button>
      {msg && (
        <Notice kind={msg.ok ? "info" : "error"} title={msg.ok ? "Subscribed" : undefined}>
          {msg.text}
          {msg.sid && (
            <span className="mt-2 flex items-center gap-2 font-mono text-[13px] text-black">
              {msg.sid} <CopyButton value={msg.sid} label="Copy id" />
            </span>
          )}
        </Notice>
      )}
    </form>
  );
}
