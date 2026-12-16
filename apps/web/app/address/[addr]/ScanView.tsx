"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AdenaWallet,
  ChainRpc,
  chunkRealms,
  formatBytes,
  queryReclaimable,
  reclaimManyMsg,
  shortAddr,
  type Leak,
  type PermanentDeposit,
  type RealmPosition,
} from "@reclaim/sdk";
import {
  Amount,
  Button,
  Container,
  CopyButton,
  DataTable,
  Eyebrow,
  GradeSquare,
  LogoMark,
  MonoText,
  Receipt,
  RollingText,
  Section,
  ShareBar,
  Skeleton,
  Source,
  StatusBadge,
  StickyActionBar,
  gnotText,
  replayLogo,
  useToast,
  type Column,
} from "@reclaim/ui";
import { REGISTRY, RPC_URL, WALLET_NETWORK } from "@/lib/config";
import { LoadError } from "../../_components/Retry";

export type ScanRow = RealmPosition & { rate: number | null; terms: string[] | null; means: string | null };
type LeakRow = Leak & { est_ugnot: number | null };
type Live = Record<string, { records: number; est_bytes: number }>;
type Phase = "idle" | "signing" | "confirming" | "returned";

/** Adena's default fee per transaction (see @reclaim/sdk AdenaWallet.send). */
const FEE_PER_TX = 1_000_000;

const groups = [
  { key: "now", label: "Reclaimable now", test: (r: ScanRow) => r.status === "reclaimable_now" },
  { key: "later", label: "Reclaimable later", test: (r: ScanRow) => r.status === "reclaimable_later" },
  { key: "unknown", label: "Unknown terms", test: (r: ScanRow) => r.status === "unknown" },
  { key: "perm", label: "Permanent", test: (r: ScanRow) => r.status === "permanent" },
];

export function ScanView({
  address,
  rows,
  permanent,
  leaks,
  total,
  height,
  notes,
  error,
}: {
  address: string;
  rows: ScanRow[];
  permanent: PermanentDeposit[];
  leaks: LeakRow[];
  total: number;
  height: number;
  notes: string[];
  error?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const reduce = useReducedMotion();

  const [live, setLive] = useState<Live | null>(null);
  const [liveErr, setLiveErr] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [returned, setReturned] = useState<{ realm: string; ugnot: number; exact?: boolean }[]>([]);
  const [flying, setFlying] = useState<string[]>([]);
  const [hashes, setHashes] = useState<string[]>([]);

  /** Exact, current reclaimable records, read from the registry on chain. */
  const refresh = useCallback(async () => {
    setLiveErr("");
    try {
      const r = await queryReclaimable(new ChainRpc(RPC_URL), address, REGISTRY);
      const m: Live = {};
      for (const x of r) if (x.records > 0) m[x.realm] = { records: x.records, est_bytes: x.est_bytes };
      setLive(m);
      return m;
    } catch (e) {
      // Node errors carry a Go stack trace; show a plain sentence instead.
      const msg = e instanceof Error ? e.message : String(e);
      setLiveErr(
        /package not found|InvalidPkgPath/i.test(msg)
          ? "Reclaim isn't live on this network yet, so nothing can be reclaimed here for now."
          : /fetch|network|timed? ?out/i.test(msg)
            ? "The chain node didn't answer. Try again in a moment."
            : "Couldn't read what's reclaimable from the chain right now.",
      );
      setLive({});
      return null;
    }
  }, [address]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Realms the registry says are reclaimable but the event history did not list (e.g. API down) still get a row.
  const allRows = useMemo(() => {
    if (!live) return rows;
    const known = new Set(rows.map((r) => r.realm));
    const extra: ScanRow[] = Object.entries(live)
      .filter(([realm]) => !known.has(realm))
      .map(([realm, l]) => ({
        realm,
        net_locked_ugnot: 0,
        net_bytes: l.est_bytes,
        first_height: 0,
        last_height: 0,
        events: 0,
        status: "reclaimable_now",
        registered: true,
        owned_records: l.records,
        owned_est_bytes: l.est_bytes,
        grade: "?",
        provenance: "chain-query",
        rate: null,
        terms: null,
        means: null,
      }));
    return [...rows, ...extra];
  }, [rows, live]);

  const estRefund = useCallback((r: ScanRow) => {
    const l = live?.[r.realm];
    if (!l) return 0;
    return Math.round(l.est_bytes * (r.rate ?? 0));
  }, [live]);

  const reclaimable = allRows.filter((r) => (live?.[r.realm]?.records ?? 0) > 0 && !returned.some((x) => x.realm === r.realm));
  const sum = (xs: ScanRow[], f: (r: ScanRow) => number) => xs.reduce((a, r) => a + f(r), 0);
  const nowTotal = sum(reclaimable, estRefund);
  const laterTotal = sum(allRows.filter((r) => r.status === "reclaimable_later"), (r) => r.net_locked_ugnot);
  const unknownTotal = sum(allRows.filter((r) => r.status === "unknown"), (r) => r.net_locked_ugnot);
  // A package's own deposit is already part of its realm's row; only add it when that row is counted elsewhere.
  const counted = new Set(allRows.filter((r) => r.status === "permanent" || r.status === "unknown").map((r) => r.realm));
  const permTotal =
    sum(allRows.filter((r) => r.status === "permanent"), (r) => r.net_locked_ugnot) +
    permanent.filter((p) => !counted.has(p.pkg_path)).reduce((a, p) => a + p.locked_ugnot, 0);
  const selRows = reclaimable.filter((r) => sel.has(r.realm));
  const selTotal = sum(selRows, estRefund);
  const txCount = Math.max(1, Math.ceil(selRows.length / 20));
  const maxLocked = Math.max(1, ...allRows.map((r) => r.net_locked_ugnot));

  const toggle = (realm: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(realm)) n.delete(realm);
      else n.add(realm);
      return n;
    });
  const allOn = reclaimable.length > 0 && reclaimable.every((r) => sel.has(r.realm));

  async function reclaim() {
    const w = AdenaWallet.detect();
    if (!w) {
      toast(
        <>
          Adena wallet not found. Install it from{" "}
          <a className="underline" href="https://adena.app" target="_blank" rel="noreferrer">
            adena.app
          </a>
          , then reload.
        </>,
      );
      return;
    }
    const picked = selRows.map((r) => ({ realm: r.realm, ugnot: estRefund(r) }));
    setPhase("signing");
    try {
      const me = await w.connect("Reclaim", WALLET_NETWORK);
      if (me.address !== address) {
        throw new Error(`Your wallet is ${shortAddr(me.address)}, but this page is for ${shortAddr(address)}. Only the owner can reclaim.`);
      }
      const hs: string[] = [];
      for (const batch of chunkRealms(picked.map((p) => p.realm))) {
        setPhase("signing");
        const res = await w.send([reclaimManyMsg(address, batch, 50, REGISTRY)], { memo: "Reclaim" });
        hs.push(res.hash);
        setPhase("confirming");
      }
      // What the chain actually refunded, read from the committed transactions.
      // Falls back to the estimate if the node can't be asked.
      const rpc = new ChainRpc(RPC_URL);
      const actual = new Map<string, number>();
      let exact = true;
      for (const h of hs) {
        try {
          for (const c of await rpc.txDeposits(h)) {
            if (c.kind === "unlock" && !c.withheld) actual.set(c.realm, (actual.get(c.realm) ?? 0) + Number(c.ugnot));
          }
        } catch {
          exact = false;
        }
      }
      const after = await refresh();
      const done = picked
        .filter((p) => !after?.[p.realm])
        .map((p) => (exact && actual.has(p.realm) ? { ...p, ugnot: actual.get(p.realm)!, exact: true } : { ...p, exact: false }));
      const allExact = done.every((d) => d.exact);
      setHashes(hs);
      setReturned((r) => [...r, ...done]);
      setSel(new Set());
      setFlying(done.map((d) => d.realm));
      setTimeout(() => setFlying([]), reduce ? 0 : 900);
      setPhase("returned");
      replayLogo();
      toast(`Returned ${allExact ? "" : "~"}${gnotText(done.reduce((a, d) => a + d.ugnot, 0))} GNOT${allExact ? "" : " (estimate)"}. Tx ${hs[0]?.slice(0, 10)}…`);
      router.refresh();
    } catch (e) {
      setPhase("idle");
      toast(e instanceof Error ? e.message : String(e));
    }
  }

  const returnedTotal = returned.reduce((a, r) => a + r.ugnot, 0);
  const returnedExact = returned.every((r) => r.exact);
  const empty = !error && allRows.length === 0 && permanent.length === 0 && leaks.length === 0 && live !== null;

  const columns: Column<ScanRow>[] = [
    {
      key: "sel",
      width: "44px",
      mobileLabel: "",
      mobileClassName: "max-sm:row-span-2 max-sm:self-start",
      header: (
        <Check
          label="Select every reclaimable realm"
          checked={allOn}
          disabled={reclaimable.length === 0 || phase === "signing" || phase === "confirming"}
          onChange={() => setSel(allOn ? new Set() : new Set(reclaimable.map((r) => r.realm)))}
        />
      ),
      cell: (r) => {
        const can = reclaimable.some((x) => x.realm === r.realm);
        return (
          <Check
            label={`Select ${r.realm}`}
            checked={sel.has(r.realm)}
            disabled={!can || phase === "signing" || phase === "confirming"}
            onChange={() => toggle(r.realm)}
          />
        );
      },
    },
    {
      key: "realm",
      header: "Realm",
      mobileLabel: "",
      mobileClassName: "max-sm:col-span-2",
      sort: (a, b) => b.realm.localeCompare(a.realm),
      cell: (r) => <MonoText value={r.realm} max={52} className="text-mono text-black" />,
    },
    { key: "grade", header: "Grade", width: "72px", hideOnMobile: true, sort: (a, b) => b.grade.localeCompare(a.grade), cell: (r) => <GradeSquare grade={r.grade} size="sm" /> },
    {
      key: "status",
      header: "Status",
      width: "130px",
      mobileLabel: "",
      cell: (r) => (returned.some((x) => x.realm === r.realm) ? <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-black">Returned</span> : <StatusBadge status={r.status} />),
    },
    {
      key: "bytes",
      header: "Bytes",
      align: "right",
      width: "110px",
      hideOnMobile: true,
      className: "max-lg:hidden",
      sort: (a, b) => a.net_bytes - b.net_bytes,
      cell: (r) => <span className="font-mono text-mono-sm text-smoke tnum">{r.net_bytes.toLocaleString("en-US")}</span>,
    },
    {
      key: "locked",
      header: "GNOT locked",
      mobileLabel: "",
      align: "right",
      width: "150px",
      sort: (a, b) => a.net_locked_ugnot - b.net_locked_ugnot,
      cell: (r) => (
        <div className="flex flex-col items-end gap-1.5">
          {flying.includes(r.realm) ? (
            <span className="h-[21px]" />
          ) : (
            <motion.span layoutId={`amt-${r.realm}`} className="inline-block">
              <Amount ugnot={r.net_locked_ugnot} unit={false} className="text-mono text-black" />
            </motion.span>
          )}
          <ShareBar share={r.net_locked_ugnot / maxLocked} className="w-24" />
        </div>
      ),
    },
  ];

  const busy = phase === "signing" || phase === "confirming";
  const buttonText =
    phase === "signing" ? "Signing…" : phase === "confirming" ? "Confirming…" : phase === "returned" && sel.size === 0 ? "Returned" : sel.size === 0 ? "Reclaim" : `Reclaim ~${gnotText(selTotal)} GNOT`;

  return (
    <>
      {/* ---------- Header strip ---------- */}
      <section className="tone-dark" aria-labelledby="scan-h">
        <Container className="pb-14 pt-10 md:pb-20 md:pt-14">
          <Eyebrow>Deposits of</Eyebrow>
          <div className="mt-2 flex flex-wrap items-center gap-x-2">
            <span className="font-mono text-[15px] text-white" title={address}>
              <span className="sm:hidden">{shortAddr(address)}</span>
              <span className="hidden break-all sm:inline">{address}</span>
            </span>
            <CopyButton value={address} label="Copy address" />
          </div>

          {error ? (
            <div className="mt-10 max-w-[640px]">
              <LoadError tone="dark" message={error} what="this address's history" />
              <p className="mt-4 text-ui text-ash-light">Reclaimable records below are read straight from the chain, so you can still reclaim.</p>
            </div>
          ) : (
            <>
              <h1 id="scan-h" className="mt-8 flex flex-wrap items-baseline gap-x-4 text-display text-white">
                <Amount ugnot={total} countUp unit={false} className="font-sans font-extrabold tracking-[-0.035em]" />
                <span className="text-[0.5em] font-extrabold tracking-[-0.02em]">GNOT locked</span>
                <span className="self-center text-[17px] font-normal tracking-normal">
                  <Source p="chain-event" align="start">
                    What your own transactions locked in realm storage, minus refunds they received, as of block {height}.
                  </Source>
                </span>
              </h1>
              <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-smoke pt-6 sm:flex sm:flex-wrap sm:gap-x-14">
                <Figure label="Reclaimable now" how={<Source p="estimate">Your records&apos; estimated bytes × what each realm currently pays back per byte. Your wallet shows the exact refund.</Source>}>
                  {live === null ? <Skeleton w={96} h={24} /> : <Amount ugnot={nowTotal} approx countUp className="text-[24px] text-white" />}
                </Figure>
                <Figure label="Later" how={<Source p="chain-event">Locked in realms where your data must expire before you can free it.</Source>}>
                  <Amount ugnot={laterTotal} countUp className="text-[24px] text-white" />
                </Figure>
                {unknownTotal > 0 && (
                  <Figure label="Unknown terms" how={<Source p="chain-event">Locked in realms that publish no rules about who can free your data.</Source>}>
                    <Amount ugnot={unknownTotal} countUp className="text-[24px] text-white" />
                  </Figure>
                )}
                <Figure label="Permanent" how={<Source p="chain-event">Package uploads and realms with no way to free data. These never come back.</Source>}>
                  <Amount ugnot={permTotal} countUp className="text-[24px] text-white" />
                </Figure>
              </dl>
            </>
          )}
          {liveErr && <p className="mt-6 text-[14px] text-ash-light">{liveErr}</p>}
        </Container>
      </section>

      {/* ---------- Success receipt ---------- */}
      <AnimatePresence>
        {phase === "returned" && returned.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="tone-light border-b border-ash-light"
            aria-live="polite"
          >
            <Container className="grid items-start gap-10 py-14 md:grid-cols-[1fr_400px]">
              <div>
                <Eyebrow>Returned</Eyebrow>
                <h2 className="mt-3 text-h2 text-black">Your GNOT is back.</h2>
                <p className="mt-4 max-w-read text-lead text-smoke">
                  The realms deleted your records and the chain sent their deposit to you.{" "}
                  {returnedExact ? "Amounts are read from the transaction on the chain." : "Amounts marked ~ are estimates; your wallet shows the exact amount."}
                </p>
              </div>
              <Receipt
                title="Reclaim — return receipt"
                meta={`${shortAddr(address)} · ${hashes.length} ${hashes.length === 1 ? "transaction" : "transactions"}`}
                rows={returned.map((r) => ({ key: r.realm, label: r.realm.split("/").slice(-2).join("/"), value: `${r.exact ? "" : "~"}${gnotText(r.ugnot)}` }))}
                totals={[{ label: "Returned", value: `${returnedExact ? "" : "~"}${gnotText(returnedTotal)} GNOT` }]}
                footer={hashes.map((h) => (
                  <span key={h} className="block break-all">
                    tx {h}
                  </span>
                ))}
                stamp="Yours"
              />
            </Container>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ---------- Results ---------- */}
      <Section tone="light" pad="md" label="Realms holding this address's deposits" className={reclaimable.length > 0 || phase === "returned" ? "pb-36 md:pb-40" : ""}>
        {empty ? (
          <EmptyState />
        ) : (
          <>
            <DataTable<ScanRow>
              caption="Realms holding this address's deposits"
              rows={allRows}
              rowKey={(r) => r.realm}
              columns={columns}
              groups={groups}
              initialSort={{ key: "locked", dir: "desc" }}
              mobileGrid="max-sm:grid-cols-[32px_1fr_auto]"
              expand={(r) => <RowDetail r={r} live={live?.[r.realm]} est={estRefund(r)} />}
              empty={live === null ? "Reading the chain…" : "No realm holds a deposit from this address."}
            />
            {permanent.length > 0 && <Packages list={permanent} />}
            {notes.length > 0 && (
              <ul className="mt-12 max-w-read list-none space-y-2 p-0 font-mono text-[12px] text-smoke">
                {notes.map((n) => (
                  <li key={n}>— {n}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </Section>

      {leaks.length > 0 && <Leaks leaks={leaks} />}

      {/* ---------- Sticky action bar ---------- */}
      <StickyActionBar show={reclaimable.length > 0 || phase === "returned"} label="Reclaim">
        <div className="relative min-w-0">
          <p className="text-ui text-white" aria-live="polite">
            {phase === "returned" && sel.size === 0 ? (
              <>
                Returned <Amount ugnot={returnedTotal} approx={!returnedExact} className="text-white" />
              </>
            ) : (
              <>
                Selected: <span className="font-mono tnum">{selRows.length}</span> {selRows.length === 1 ? "realm" : "realms"}
              </>
            )}
          </p>
          <p className="mt-0.5 font-mono text-[12px] text-ash">
            {selRows.length > 0
              ? `Network fee: up to ${gnotText(FEE_PER_TX * txCount)} GNOT (${txCount} ${txCount === 1 ? "transaction" : "transactions"}).${selTotal < FEE_PER_TX * txCount ? " That is more than this refund." : ""}`
              : reclaimable.length > 0
                ? "Tick the realms to reclaim from."
                : "Nothing left to reclaim right now."}
          </p>
          {/* reclaimed amounts fly here */}
          <span className="pointer-events-none absolute left-0 top-0">
            {flying.map((realm) => (
              <motion.span
                key={realm}
                layoutId={`amt-${realm}`}
                className="absolute left-24 top-0 font-mono text-mono text-white"
                animate={{ opacity: 0 }}
                transition={{ opacity: { delay: 0.55, duration: 0.2 }, layout: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } }}
              >
                +
              </motion.span>
            ))}
          </span>
        </div>
        <Button tone="dark" size="lg" className="max-sm:w-full" disabled={selRows.length === 0 || busy} loading={busy} onClick={reclaim} aria-live="polite">
          {phase === "idle" || (phase === "returned" && sel.size > 0) ? <RollingText text={buttonText} /> : buttonText}
        </Button>
      </StickyActionBar>
    </>
  );
}

/* ---------- pieces ---------- */

function Figure({ label, how, children }: { label: string; how: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-1 font-mono text-micro uppercase text-ash">
        {label} {how}
      </dt>
      <dd className="m-0 mt-1.5">{children}</dd>
    </div>
  );
}

/** A square checkbox: 2px border, the tick scales in over 120ms. */
function Check({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: () => void; label: string }) {
  return (
    <label className={`relative inline-flex h-6 w-6 items-center justify-center ${disabled ? "cursor-not-allowed opacity-30" : "cursor-pointer"}`} onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" className="peer absolute inset-0 m-0 cursor-[inherit] opacity-0" checked={checked} disabled={disabled} onChange={onChange} aria-label={label} />
      <span aria-hidden className={`flex h-[18px] w-[18px] items-center justify-center border-2 border-black transition-colors duration-[120ms] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-black ${checked ? "bg-black" : "bg-white"}`}>
        <motion.svg viewBox="0 0 12 12" width="12" height="12" initial={false} animate={{ scale: checked ? 1 : 0 }} transition={{ duration: 0.12 }}>
          <path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="white" strokeWidth="2" />
        </motion.svg>
      </span>
    </label>
  );
}

function RowDetail({ r, live, est }: { r: ScanRow; live?: { records: number; est_bytes: number }; est: number }) {
  return (
    <div className="grid gap-8 md:grid-cols-[1.4fr_1fr]">
      <div>
        <p className="font-mono text-micro uppercase text-smoke">Deposit terms</p>
        {r.terms ? (
          <ul className="mt-3 list-none space-y-1.5 p-0 text-ui text-black">
            {r.terms.map((t) => (
              <li key={t} className="flex gap-2">
                <span aria-hidden className="mt-[9px] inline-block h-1.5 w-1.5 shrink-0 bg-black" />
                {t}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-ui text-black">This realm publishes no storage terms. Nothing stops someone else freeing your bytes and taking the refund.</p>
        )}
        {r.terms && r.means && <p className="mt-4 text-ui font-bold text-black">{r.means}</p>}
      </div>
      <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-4 font-mono text-[13px]">
        <Item k="First write">{r.first_height ? `block ${r.first_height}` : "—"}</Item>
        <Item k="Last write">{r.last_height ? `block ${r.last_height}` : "—"}</Item>
        <Item k="Deposit events">{r.events || "—"}</Item>
        <Item k="Net bytes">{formatBytes(r.net_bytes)}</Item>
        {live && (
          <>
            <Item k="Your records">
              {live.records} <Source p="chain-query" />
            </Item>
            <Item k="Refund if reclaimed">
              {r.rate ? <Amount ugnot={est} approx p="estimate" how={`${formatBytes(live.est_bytes)} × ${r.rate.toFixed(0)} ugnot per byte this realm pays back now.`} /> : "Shown in your wallet"}
            </Item>
          </>
        )}
        {r.reconciliation && (
          <div className="col-span-2 text-smoke">
            <dt className="sr-only">Note</dt>
            <dd className="m-0">{r.reconciliation}</dd>
          </div>
        )}
      </dl>
      <div className="md:col-start-2">
        <Link href={`/realm/${r.realm}`} className="link-draw font-sans text-ui font-bold text-black" onClick={(e) => e.stopPropagation()}>
          View realm →
        </Link>
      </div>
    </div>
  );
}

function Item({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-[0.08em] text-smoke">{k}</dt>
      <dd className="m-0 mt-0.5 flex items-center gap-1 text-black tnum">{children}</dd>
    </div>
  );
}

function Packages({ list }: { list: PermanentDeposit[] }) {
  return (
    <div className="mt-16">
      <h2 className="text-h3 text-black">Package uploads</h2>
      <p className="mt-1 text-ui text-smoke">Code can never be deleted, so these deposits never come back. They are part of the total above.</p>
      <ul className="mt-4 list-none border-t border-black p-0">
        {list.map((p) => (
          <li key={p.pkg_path + p.height} className="flex flex-wrap items-center justify-between gap-3 border-b border-ash-light py-3">
            <span className="flex items-center gap-3">
              <StatusBadge status="permanent" />
              <MonoText value={p.pkg_path} max={48} className="text-mono text-black" />
              {p.reupload && <span className="font-mono text-[12px] text-smoke">uploaded more than once</span>}
            </span>
            {/* Every upload locks something, so 0 means the deposit hasn't been matched to it, or it isn't live yet. */}
            {p.locked_ugnot > 0 ? (
              <Amount ugnot={p.locked_ugnot} p="chain-event" className="text-mono text-black" />
            ) : (
              <span className="font-mono text-[13px] text-smoke">not counted yet</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Leaks({ leaks }: { leaks: LeakRow[] }) {
  const known = leaks.filter((l) => l.est_ugnot !== null);
  const totalEst = known.reduce((a, l) => a + (l.est_ugnot ?? 0), 0);
  const totalBytes = leaks.reduce((a, l) => a + l.bytes, 0);
  return (
    <Section tone="dark" pad="md" label="Refunds collected by someone else">
      <Eyebrow>Leaked refunds</Eyebrow>
      <h2 className="mt-3 max-w-[760px] text-h2 text-white">
        {known.length > 0 ? (
          <>Someone else collected ~{gnotText(totalEst)} GNOT you paid</>
        ) : (
          <>Someone else collected the refund for {formatBytes(totalBytes)} you paid for</>
        )}
      </h2>
      <ul className="mt-10 list-none border-t border-smoke p-0">
        {leaks.map((l, i) => (
          <li key={i} className="grid gap-2 border-b border-smoke py-4 font-mono text-[13px] sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-center sm:gap-6">
            <MonoText value={l.realm} max={40} className="text-white" />
            <span className="text-ash-light">
              {formatBytes(l.bytes)}
              {l.est_ugnot !== null && <> · ~{gnotText(l.est_ugnot)} GNOT</>}
            </span>
            <span className="text-ash-light">
              went to{" "}
              <Link href={`/address/${l.refunded_to}`} className="link-draw text-white">
                {shortAddr(l.refunded_to)}
              </Link>
            </span>
            <span className="flex items-center gap-1 text-ash">
              {l.method}, {Math.round(l.confidence * 100)}% <Source p="attribution" align="end" />
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center py-16 text-center">
      <LogoMark size={64} className="text-black" />
      <h2 className="mt-8 text-h2 text-black">Nothing locked.</h2>
      <p className="mt-3 text-lead text-smoke">Your GNOT is all yours.</p>
    </div>
  );
}
