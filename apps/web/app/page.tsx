import Link from "next/link";
import { Suspense } from "react";
import {
  Accordion,
  AddressInput,
  Amount,
  ButtonLink,
  CodeBlock,
  CountUp,
  Eyebrow,
  FairBadgePreview,
  Receipt,
  Reveal,
  RevealItem,
  Section,
  Skeleton,
  Source,
} from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { DEMO_ADDRESS, refundRate, reportsFor, shortRealm, termsSummary } from "@/lib/data";
import { StepDelete, StepPost, StepRefund } from "./_components/Diagrams";
import { IndexPreviewTable } from "./_components/RealmTable";
import { LoadError } from "./_components/Retry";
import { ConnectLink } from "./_components/Wallet";

// Rendered per request (fetches are cached 15s), so a build never bakes in "API down".
export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <Hero />
      <WhatItDoes />
      <UseCases />
      <Section tone="light" pad="md" label="Across the chain">
        <Suspense fallback={<StatsSkeleton />}>
          <StatsBand />
        </Suspense>
      </Section>
      <Builders />
      <Section tone="light" label="Fair Realm Index">
        <Reveal>
          <RevealItem>
            <Eyebrow>Fair Realm Index</Eyebrow>
            <h2 className="mt-3 text-h2 text-black">Which realms let you keep your deposit.</h2>
            <p className="mt-4 max-w-read text-lead text-smoke">Every realm graded A–F by reading its code and its refund history.</p>
          </RevealItem>
        </Reveal>
        <div className="mt-12">
          <Suspense fallback={<TableSkeleton rows={5} />}>
            <IndexPreview />
          </Suspense>
        </div>
        <Link href="/realms" className="link-draw mt-8 inline-block text-ui font-bold text-black">
          See all realms →
        </Link>
      </Section>
      <Faq />
    </>
  );
}

/* ---------------- Hero ---------------- */

function Hero() {
  return (
    <section className="tone-dark overflow-hidden" aria-labelledby="hero-h">
      <div className="mx-auto grid w-full max-w-page items-center gap-16 px-4 pb-20 pt-14 sm:px-6 md:pb-28 md:pt-20 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
        <div id="scan" className="scroll-mt-24">
          <h1 id="hero-h" className="text-display text-white">
            Your storage deposit is yours.
          </h1>
          <p className="mt-6 max-w-[560px] text-lead text-ash-light">
            Every name you register, listing you post, vote you cast or message you write on Gno.land locks some of your GNOT. Reclaim finds it, protects it, and gets it back to you.
          </p>
          <div className="mt-10 max-w-[600px]">
            <AddressInput tone="dark" />
            <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
              <ConnectLink />
              <p className="font-mono text-[12px] text-ash">Read-only. No wallet needed to look.</p>
            </div>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[400px] lg:mx-0 lg:justify-self-end">
          <Suspense fallback={<Skeleton h={360} />}>
            <HeroReceipt />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

async function HeroReceipt() {
  const scan = await load(() => api.address(DEMO_ADDRESS));
  const realms = scan.ok ? (scan.data.realms ?? []).filter((r) => r.net_locked_ugnot > 0) : [];
  if (!scan.ok || realms.length === 0) {
    // No chain data reachable: show the shape of a receipt with the guestbook story's numbers, clearly marked.
    return (
      <Receipt
        tilt
        title="Reclaim — deposit receipt"
        meta="Example · not live data"
        rows={[
          { label: "demo/unfairbook", value: "0.2622" },
          { label: "demo/fairbook", value: "0.3429" },
        ]}
        totals={[{ label: "Total locked", value: "0.6051 GNOT" }]}
        stamp="Yours"
      />
    );
  }
  const reps = await reportsFor(realms.filter((r) => r.status === "reclaimable_now").map((r) => r.realm));
  const reclaimable = realms
    .filter((r) => r.status === "reclaimable_now")
    .reduce((a, r) => a + r.owned_est_bytes * (refundRate(reps[r.realm]) ?? 0), 0);
  const top = [...realms].sort((a, b) => b.net_locked_ugnot - a.net_locked_ugnot).slice(0, 4);
  const g = (u: number) => (u / 1e6).toFixed(4);
  return (
    <Receipt
      tilt
      title="Reclaim — deposit receipt"
      meta={
        <>
          {DEMO_ADDRESS.slice(0, 8)}…{DEMO_ADDRESS.slice(-4)} · block {scan.data.as_of_height}
        </>
      }
      rows={top.map((r) => ({ key: r.realm, label: shortRealm(r.realm), value: g(r.net_locked_ugnot) }))}
      totals={[
        { label: "Total locked", value: `${g(scan.data.total_locked_ugnot)} GNOT` },
        { label: "Reclaimable", value: `~${g(reclaimable)} GNOT` },
      ]}
      footer={<Link href={`/address/${DEMO_ADDRESS}`} className="underline underline-offset-2">Open this demo scan →</Link>}
      stamp="Yours"
    />
  );
}

/* ---------------- Stats band ---------------- */

async function StatsBand() {
  const s = await load(() => api.stats());
  if (!s.ok) return <LoadError message={s.error} what="chain totals" />;
  const d = s.data;
  const items = [
    {
      label: "GNOT locked on-chain",
      value: <Amount ugnot={d.total_locked_ugnot} unit={false} countUp decimals={2} />,
      src: <Source p="chain-event" align="start">Sum of every storage deposit locked, minus refunds, across {d.realms_with_deposits} realms, as of block {d.as_of_height}.</Source>,
    },
    {
      label: "Realms graded",
      value: <CountUp value={d.realms_graded} />,
      src: <Source p="analysis" align="start">{d.realms_registered} of them offer one-click reclaim.</Source>,
    },
    {
      label: "GNOT reclaimed through Reclaim",
      value: <Amount ugnot={d.reclaimed_ugnot} unit={false} countUp decimals={2} />,
      src: <Source p="chain-event" align="start">{d.reclaims} {d.reclaims === 1 ? "reclaim" : "reclaims"} through the registry, refunds read from deposit events.</Source>,
    },
  ];
  return (
    <dl className="grid gap-10 sm:grid-cols-3 sm:gap-8">
      {items.map((it) => (
        <div key={it.label} className="flex flex-col-reverse border-t-2 border-black pt-5">
          <dt className="mt-3 flex items-center gap-1 text-ui text-smoke">
            {it.label} {it.src}
          </dt>
          <dd className="m-0 font-mono text-[44px] font-medium leading-none tracking-[-0.03em] text-black tnum md:text-[56px]">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatsSkeleton() {
  return (
    <div className="grid gap-10 sm:grid-cols-3 sm:gap-8" aria-busy="true" aria-label="Loading chain totals">
      {[0, 1, 2].map((i) => (
        <div key={i} className="border-t-2 border-black pt-5">
          <Skeleton h={52} w="70%" />
          <Skeleton h={16} w="55%" className="mt-4" />
        </div>
      ))}
    </div>
  );
}

/* ---------------- What Reclaim does ---------------- */

const jobs = [
  { k: "Scan", t: "Paste any address. See every app holding its deposit, how much, and whether it can come back.", href: "/#scan" },
  { k: "Guard", t: "Before you sign, see every deposit a transaction would lock, including in apps you never called.", href: "/guard" },
  { k: "Reclaim", t: "Free your own data in every app that supports it, in one transaction. The refund goes to you.", href: `/address/${DEMO_ADDRESS}` },
  { k: "Grade", t: "Every app is graded A–F on one question: can you get your deposit back?", href: "/realms" },
  { k: "Protect", t: "Builders store user data with an owner, so only that person can free it and collect the refund.", href: "/developers" },
];

function WhatItDoes() {
  return (
    <Section tone="light" label="What Reclaim does">
      <Reveal>
        <RevealItem>
          <Eyebrow>What Reclaim does</Eyebrow>
          <h2 className="mt-3 max-w-[760px] text-h2 text-black">Find your deposits. Keep them safe. Get them back.</h2>
          <p className="mt-5 max-w-read text-lead text-smoke">
            On Gno.land, storing data costs a deposit, and the refund goes to whoever deletes the data, not to whoever paid. Reclaim shows you where that puts your GNOT, and fixes it.
          </p>
        </RevealItem>
      </Reveal>
      <Reveal className="mt-12 border-t border-black">
        {jobs.map((h) => (
          <RevealItem key={h.k}>
            <Link href={h.href} className="group grid gap-2 border-b border-ash-light py-8 transition-colors duration-[120ms] hover:bg-ash-pale md:grid-cols-[1fr_1.6fr] md:gap-10 md:px-4">
              <span className="text-[36px] font-extrabold leading-none tracking-[-0.035em] text-black md:text-[48px]">{h.k}</span>
              <span className="flex items-start justify-between gap-6 text-lead text-smoke">
                {h.t}
                <span aria-hidden className="mt-1 shrink-0 font-mono text-black transition-transform duration-150 group-hover:translate-x-1">
                  →
                </span>
              </span>
            </Link>
          </RevealItem>
        ))}
      </Reveal>
    </Section>
  );
}

/* ---------------- Use cases ---------------- */

const steps = [
  { n: "01", t: "Alice writes a post on a message board. About 0.26 GNOT of hers is locked to store it.", d: StepPost },
  { n: "02", t: "A moderator deletes the post.", d: StepDelete },
  { n: "03", t: "The moderator gets her 0.26 GNOT.", d: StepRefund },
];

const cases = [
  { k: "Names and profiles", stored: "You register a username or fill in a profile.", risk: "If an admin removes it, the admin's transaction collects your deposit.", tool: "Scan" },
  { k: "Marketplace listings", stored: "You list an item for sale or place a bid.", risk: "If the market cancels or clears it, whoever signs that gets the refund.", tool: "Scan" },
  { k: "Votes and proposals", stored: "You create a DAO proposal or cast a vote.", risk: "If nothing can ever delete it, your deposit stays locked for good.", tool: "Grade" },
  { k: "Tokens and NFTs", stored: "You mint an NFT or open a token balance.", risk: "If the collection owner burns or resets it, they get the refund.", tool: "Scan" },
  { k: "Games", stored: "The game saves your moves, score or inventory.", risk: "If the owner resets the game, the owner collects every player's deposit.", tool: "Reclaim" },
  { k: "Hidden deposits", stored: "One app quietly calls another, which stores data you never asked for.", risk: "You lock GNOT in an app you didn't know you used.", tool: "Guard" },
];

function UseCases() {
  return (
    <Section tone="dark" label="Use cases">
      <Reveal>
        <RevealItem>
          <Eyebrow>Use cases</Eyebrow>
          <h2 className="mt-3 max-w-[760px] text-h2 text-white">Anything an app stores for you locks a deposit.</h2>
          <p className="mt-5 max-w-read text-lead text-ash-light">Here is how you can lose it, starting with the simplest case.</p>
        </RevealItem>
      </Reveal>

      <div className="mt-14 border-t border-smoke pt-8">
        <p className="font-mono text-micro uppercase text-ash">Example · message board · in the demo</p>
        <h3 className="mt-3 text-h3 text-white">Delete someone&apos;s post, collect their deposit.</h3>
        <Reveal as="ol" className="mt-10 grid list-none gap-12 p-0 md:grid-cols-3 md:gap-8">
          {steps.map((s) => (
            <RevealItem as="li" key={s.n}>
              <p className="font-mono text-[40px] font-medium leading-none text-white">{s.n}</p>
              <div className="mt-8">
                <s.d />
              </div>
              <p className="mt-6 text-lead text-white">{s.t}</p>
            </RevealItem>
          ))}
        </Reveal>
      </div>

      <p className="mt-16 font-mono text-micro uppercase text-ash">The same thing, in other apps</p>
      <Reveal as="ul" className="mt-4 grid list-none gap-px border border-smoke bg-smoke p-0 sm:grid-cols-2 lg:grid-cols-3">
        {cases.map((c) => (
          <RevealItem as="li" key={c.k} className="flex flex-col bg-black p-6">
            <h3 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-white">{c.k}</h3>
            <p className="mt-3 text-ui text-ash-light">{c.stored}</p>
            <p className="mt-2 text-ui text-white">{c.risk}</p>
            <p className="mt-auto pt-6 font-mono text-micro uppercase text-ash">
              Reclaim helps: <span className="text-white">{c.tool}</span>
            </p>
          </RevealItem>
        ))}
      </Reveal>

      <p className="mt-14 max-w-read text-lead text-ash-light">
        Same rule every time: the refund goes to whoever signs the delete. <span className="text-white">Reclaim makes sure that&apos;s you.</span>
      </p>
    </Section>
  );
}

/* ---------------- Builders ---------------- */

const fairCode = `import "gno.land/p/nym-deleo123/reclaim/owned"
import "gno.land/p/nym-deleo123/reclaim/terms"

var posts = owned.New(terms.Fair())

func Post(cur realm, body string) string { return posts.Put(cur.Previous().Address(), "", body) }
func Release(cur realm, id string)       { posts.Release(cur.Previous().Address(), id) }`;

function Builders() {
  return (
    <Section tone="dark" label="For builders">
      <Reveal className="grid items-end gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
        <RevealItem>
          <Eyebrow>For builders</Eyebrow>
          <h2 className="mt-3 text-h2 text-white">Make your realm fair in 5 lines.</h2>
          <p className="mt-5 max-w-[560px] text-lead text-ash-light">Store user data with an owner. Only that address can free it, so only that address gets the refund.</p>
        </RevealItem>
        <RevealItem className="lg:justify-self-end">
          <p className="font-mono text-micro uppercase text-ash">Earn the badge</p>
          <div className="mt-3">
            <FairBadgePreview grade="A" />
          </div>
        </RevealItem>
      </Reveal>
      <CodeBlock code={fairCode} title="r/yourname/board/board.gno" className="mt-12" />
      <div className="mt-10 flex flex-wrap gap-3">
        <ButtonLink href="/developers" tone="dark">
          Read the guide
        </ButtonLink>
        <ButtonLink href="/realms" tone="dark" variant="secondary">
          See graded realms
        </ButtonLink>
      </div>
    </Section>
  );
}

/* ---------------- Index preview ---------------- */

async function IndexPreview() {
  const res = await load(() => api.index(5));
  if (!res.ok) return <LoadError message={res.error} what="the index" />;
  const rows = res.data.realms.slice(0, 5);
  if (rows.length === 0) return <p className="text-smoke">No realms graded yet.</p>;
  const reps = await reportsFor(rows.map((r) => r.realm));
  return <IndexPreviewTable rows={rows.map((r) => ({ ...r, terms: termsSummary(reps[r.realm]) }))} />;
}

function TableSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="border-t border-black">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-ash-light py-4">
          <Skeleton w={32} h={32} />
          <Skeleton w="40%" h={14} />
          <Skeleton w="15%" h={14} className="ml-auto" />
        </div>
      ))}
    </div>
  );
}

/* ---------------- FAQ ---------------- */

const faq = [
  {
    q: "What is a storage deposit?",
    a: "When a transaction makes a realm store more bytes, the signer locks GNOT for those bytes. It stays locked in the realm until the bytes are freed.",
  },
  {
    q: "Why would someone else get my refund?",
    a: "When bytes are freed, the refund goes to whoever signed that transaction. The chain doesn't know who paid for those bytes. So if an admin or moderator can delete your name, listing or post, they get your deposit.",
  },
  {
    q: "Does Reclaim hold my keys or my GNOT?",
    a: "No. Scanning is read-only and needs no wallet. To reclaim, you sign one transaction in your own Adena wallet, and the refund goes straight from the realm to you.",
  },
  {
    q: "What do Reclaimable, Later, Unknown and Permanent mean?",
    a: "Reclaimable: you can free your bytes now. Later: you can, once your data expires. Unknown: the realm publishes no rules, so we can't promise anything. Permanent: nothing can free it, for example code you uploaded.",
  },
  {
    q: "Does reclaiming cost anything?",
    a: "A normal network fee for one transaction. Your wallet shows the exact fee and refund before you sign. If a refund is smaller than the fee, we'll tell you.",
  },
  {
    q: "How exact are the numbers?",
    a: "Every number has an ⓘ that says where it came from: read from the chain, summed from on-chain deposit events, or an estimate. Estimates are marked with ~.",
  },
];

function Faq() {
  return (
    <Section tone="light" label="Questions" className="border-t border-ash-light">
      <div className="grid gap-10 lg:grid-cols-[1fr_2fr] lg:gap-16">
        <div>
          <Eyebrow>Questions</Eyebrow>
          <h2 className="mt-3 text-h2 text-black">Plain answers.</h2>
        </div>
        <Accordion items={faq} />
      </div>
    </Section>
  );
}
