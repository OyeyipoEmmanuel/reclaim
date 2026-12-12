"use client";
import { useEffect, useId, useState } from "react";
import { ChainRpc } from "@reclaim/sdk";
import { Amount, Source, Tabs } from "@reclaim/ui";
import { RPC_URL } from "@/lib/config";

const input = "h-11 w-full rounded border-2 border-black bg-white px-3 font-mono text-[15px] text-black outline-none tnum focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

/** Reads the chain's storage price ("100ugnot") once. Null until known or if unreachable. */
function useStoragePrice() {
  const [p, setP] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    new ChainRpc(RPC_URL)
      .abciQuery("params/vm:p:storage_price", "")
      .then((b) => {
        const n = parseInt(new TextDecoder().decode(b).replace(/"/g, ""), 10);
        if (n > 0) {
          setP(n);
          setLive(true);
        }
      })
      .catch(() => {});
  }, []);
  return { price: p ?? 100, live };
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="not-prose my-8 rounded border border-black">
      <p className="border-b border-black px-5 py-3 font-mono text-micro uppercase text-black">{title}</p>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function BytesCalculator() {
  const id = useId();
  const { price, live } = useStoragePrice();
  const [bytes, setBytes] = useState(2622);
  const [ppb, setPpb] = useState<number | null>(null);
  const per = ppb ?? price;
  const ugnot = Math.max(0, Math.round(bytes * per));
  return (
    <Frame title="Calculator: bytes → GNOT">
      <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-b`} className="block">
          <span className="font-mono text-[12px] text-smoke">Bytes stored</span>
          <input id={`${id}-b`} className={`${input} mt-1`} type="number" min={0} inputMode="numeric" value={bytes} onChange={(e) => setBytes(Number(e.target.value) || 0)} />
        </label>
        <label htmlFor={`${id}-p`} className="block">
          <span className="font-mono text-[12px] text-smoke">ugnot per byte {live && ppb === null ? "(read from the chain)" : ""}</span>
          <input id={`${id}-p`} className={`${input} mt-1`} type="number" min={0} inputMode="numeric" value={per} onChange={(e) => setPpb(Number(e.target.value) || 0)} />
        </label>
      </div>
      <p className="mt-6 flex flex-wrap items-baseline gap-x-3 text-black" aria-live="polite">
        <span className="font-mono text-[12px] uppercase tracking-[0.08em] text-smoke">You lock</span>
        <Amount ugnot={ugnot} decimals={6} className="text-[32px] font-medium" />
        <Source p={live && ppb === null ? "chain-query" : "estimate"}>Bytes × the chain&apos;s storage price. 1 GNOT = 1,000,000 ugnot.</Source>
      </p>
      <p className="mt-2 text-ui text-smoke">2,622 bytes is one post on the demo guestbook.</p>
    </Frame>
  );
}

type Who = "you" | "mod-unfair" | "mod-fair" | "nobody";

const outcomes: Record<Who, { label: string; refundTo: string; text: string }> = {
  you: { label: "You delete it", refundTo: "You", text: "You sign the delete, so the refund comes to you. This is how it should work." },
  "mod-unfair": { label: "A moderator deletes it", refundTo: "The moderator", text: "The moderator signs the delete, so the chain sends them your deposit. You paid; they collect." },
  "mod-fair": { label: "A moderator hides it (fair realm)", refundTo: "Still locked for you", text: "Hiding keeps the bytes, so nobody gets a refund yet. Only you can free them later, and the refund comes to you." },
  nobody: { label: "Nobody can delete it", refundTo: "Nobody, ever", text: "With no way to free the bytes, the deposit stays locked for good." },
};

export function DeleteSimulator() {
  const { price } = useStoragePrice();
  const [who, setWho] = useState<Who>("mod-unfair");
  const bytes = 2622;
  const amt = bytes * price;
  const o = outcomes[who];
  return (
    <Frame title="What happens when someone else deletes your data?">
      <Tabs label="Who frees the bytes" value={who} onChange={setWho} items={(Object.keys(outcomes) as Who[]).map((k) => ({ key: k, label: outcomes[k].label }))} />
      <div className="mt-6 grid gap-6 sm:grid-cols-[1fr_auto]" aria-live="polite">
        <p className="text-body text-black">{o.text}</p>
        <dl className="m-0 min-w-[200px] font-mono text-[13px]">
          <div className="flex justify-between gap-4 border-b border-dashed border-black pb-2">
            <dt className="text-smoke">You paid</dt>
            <dd className="m-0 text-black tnum">
              <Amount ugnot={amt} />
            </dd>
          </div>
          <div className="flex justify-between gap-4 pt-2 font-bold">
            <dt className="text-black">Refund goes to</dt>
            <dd className="m-0 text-right text-black">{o.refundTo}</dd>
          </div>
        </dl>
      </div>
    </Frame>
  );
}
