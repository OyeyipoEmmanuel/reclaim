import { notFound } from "next/navigation";
import { decodeTerms, describeTerms, formatGnot, isFair, type Finding } from "@reclaim/sdk";
import { Amount, CodeBlock, Container, CopyButton, Eyebrow, GradeSquare, Reveal, RevealItem, Section, SeverityMark, Source, SourceView } from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { API_URL, PATH_RE } from "@/lib/config";
import { meansForYou } from "@/lib/data";
import { LoadError } from "../../_components/Retry";

const ruleText: Record<string, string> = {
  REFUND_CAPTURE_RISK: "Someone other than the owner can delete user data, and would collect its refund.",
  ADMIN_REFUND_CAPTURE: "An admin can delete user data, and would collect its refund.",
  DEPOSIT_DRAIN_RISK: "Calls can write large or unbounded data, so callers may lock more than they expect.",
  STORAGE_BLOAT: "Writes grow without a limit.",
  NO_EXIT: "Users can write data but have no way to delete it.",
  FAIR_BY_CONSTRUCTION: "Uses the owned store: only owners can free their bytes.",
  RECLAIM_REGISTERED: "Registered with Reclaim: one-click reclaim works.",
  PARSE_ERROR: "The source could not be analyzed.",
};

const sevWord: Record<string, string> = { high: "High", medium: "Medium", low: "Low", info: "Note" };

export async function generateMetadata({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  return { title: path.map(decodeURIComponent).slice(-2).join("/") };
}

export default async function RealmPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const p = path.map(decodeURIComponent).join("/");
  if (!PATH_RE.test(p)) notFound();
  const rep = await load(() => api.realm(p));
  if (!rep.ok) {
    return (
      <Section tone="light" pad="md">
        <p className="font-mono text-mono text-black">{p}</p>
        <div className="mt-6 max-w-[640px]">
          <LoadError message={rep.error} what="this realm" />
        </div>
      </Section>
    );
  }
  const r = rep.data;
  const findings = r.findings ?? [];

  // Source files the findings point at, fetched once each.
  const files = [...new Set(findings.map((f) => f.file).filter(Boolean))];
  const sources: Record<string, string> = {};
  await Promise.all(
    files.map(async (f) => {
      const s = await api.source(`${p}/${f}`).catch(() => "");
      if (s && !s.startsWith("{")) sources[f] = s;
    }),
  );

  const terms = r.terms ? decodeTerms(r.terms) : null;
  const badge = `${API_URL}/v1/badge/${p}.svg`;
  const leak = r.leakage?.refunded_beyond_own_payments_ugnot ?? 0;

  return (
    <>
      {/* ---------- Header ---------- */}
      <section className="tone-dark" aria-labelledby="realm-h">
        <Container className="pb-14 pt-10 md:pb-20 md:pt-14">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-center">
            <span className="bg-black text-white">
              <GradeSquare grade={r.grade} size="lg" confidence={r.confidence} />
            </span>
            <div className="min-w-0">
              <Eyebrow>{r.name || "Realm"}</Eyebrow>
              <h1 id="realm-h" className="mt-2 flex flex-wrap items-center gap-2 break-all font-mono text-[20px] font-medium leading-snug text-white md:text-[26px]">
                {p}
                <CopyButton value={p} label="Copy path" />
              </h1>
              <p className="mt-3 max-w-read text-ui text-ash-light">
                Grade {r.grade}: score {Math.round(r.score)} of 100, {Math.round(r.confidence * 100)}% confidence, from reading the code and its refund history.{" "}
                {r.registered ? "Registered for one-click reclaim." : "Not registered with Reclaim."}
              </p>
            </div>
          </div>

          <dl className="mt-12 grid grid-cols-2 gap-x-8 gap-y-6 border-t border-smoke pt-6 md:grid-cols-4">
            <Stat label="Locked by users" how={<Source p="chain-event">Deposits users locked here, minus refunds they received.</Source>}>
              <Amount ugnot={r.total_locked_ugnot} countUp className="text-[24px] text-white" />
            </Stat>
            <Stat label="Depositors" how={<Source p="chain-event">Median {formatGnot(r.median_locked_ugnot)} each.</Source>}>
              <span className="font-mono text-[24px] text-white tnum">{r.depositors}</span>
            </Stat>
            <Stat label="Leakage" how={<Source p="chain-event">Refunds paid to addresses beyond what they put in themselves: deposits that went to someone other than who paid.</Source>}>
              <Amount ugnot={leak} countUp className="text-[24px] text-white" />
            </Stat>
            <Stat label="Reclaims" how={<Source p="chain-event">Times users took their deposit back through Reclaim.</Source>}>
              <span className="font-mono text-[24px] text-white tnum">{r.reclaims}</span>
            </Stat>
          </dl>
          {r.chain_totals && (
            <p className="mt-6 font-mono text-[12px] text-ash">
              On chain at block {r.chain_totals.height}: {formatGnot(r.chain_totals.deposit_ugnot)} held for {r.chain_totals.storage_bytes.toLocaleString("en-US")} bytes
              {r.chain_totals.reconciliation === "match" ? ", matching the event history." : `. Differs from the users' event history by ${formatGnot(r.chain_totals.drift_ugnot)}.`}
            </p>
          )}
        </Container>
      </section>

      {/* ---------- Terms ---------- */}
      <Section tone="light" pad="md" label="Deposit terms">
        <div className="grid gap-12 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <Reveal>
            <RevealItem>
              <Eyebrow>Deposit terms</Eyebrow>
              <h2 className="mt-3 text-h2 text-black">{terms ? (isFair(terms) ? "Fair to depositors." : "Not fair to depositors.") : "No terms published."}</h2>
            </RevealItem>
            <RevealItem>
              <p className="mt-6 border-l-2 border-black pl-4 text-lead font-bold text-black">{meansForYou(r)}</p>
            </RevealItem>
          </Reveal>
          <div className="rounded border border-ash-light p-6 md:p-8">
            {terms ? (
              <ul className="list-none space-y-3 p-0 text-body text-black">
                {describeTerms(terms).map((t) => (
                  <li key={t} className="flex gap-3">
                    <span aria-hidden className="mt-[10px] inline-block h-1.5 w-1.5 shrink-0 bg-black" />
                    {t}
                  </li>
                ))}
              </ul>
            ) : (
              <dl className="m-0 space-y-3 font-mono text-[13px]">
                {["Who can delete your data", "Whether your data expires", "What moderators can do", "Who gets the refund"].map((k) => (
                  <div key={k} className="flex justify-between gap-4 border-b border-dashed border-ash-light pb-3 last:border-0 last:pb-0">
                    <dt className="text-black">{k}</dt>
                    <dd className="m-0 text-smoke">Not stated</dd>
                  </div>
                ))}
              </dl>
            )}
            {terms && r.terms_version > 0 && <p className="mt-6 font-mono text-[12px] text-smoke">Terms version {r.terms_version}. Old records keep the terms they were written under.</p>}
          </div>
        </div>
      </Section>

      {/* ---------- Findings ---------- */}
      <Section tone="light" pad="md" label="Analyzer findings" className="border-t border-ash-light">
        <Eyebrow>Analyzer findings</Eyebrow>
        <h2 className="mt-3 text-h2 text-black">{findings.length === 0 ? "Nothing found." : `${findings.length} ${findings.length === 1 ? "finding" : "findings"}.`}</h2>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[12px] text-smoke">
          {(["high", "medium", "low", "info"] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-2">
              <SeverityMark severity={s} /> {sevWord[s]}
            </span>
          ))}
        </div>
        {findings.length > 0 && (
          <ol className="mt-10 list-none border-t border-black p-0">
            {findings.map((f, i) => (
              <FindingRow key={i} f={f} i={i} src={sources[f.file]} />
            ))}
          </ol>
        )}
      </Section>

      {/* ---------- Badge ---------- */}
      <Section tone="dark" pad="md" label="Badge">
        <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <Eyebrow>Badge</Eyebrow>
            <h2 className="mt-3 text-h2 text-white">Show the grade in your README.</h2>
            <div className="mt-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={badge} alt={`Reclaim grade ${r.grade}`} height={20} />
            </div>
          </div>
          <CodeBlock title="Markdown" code={`[![Reclaim](${badge})](${process.env.NEXT_PUBLIC_SITE_URL ?? "https://your-reclaim-site"}/realm/${p})`} />
        </div>
      </Section>
    </>
  );
}

function Stat({ label, how, children }: { label: string; how: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-1 font-mono text-micro uppercase text-ash">
        {label} {how}
      </dt>
      <dd className="m-0 mt-1.5">{children}</dd>
    </div>
  );
}

function FindingRow({ f, i, src }: { f: Finding; i: number; src?: string }) {
  return (
    <li id={`finding-${i + 1}`} className="grid gap-6 border-b border-ash-light py-8 lg:grid-cols-[1fr_1.2fr] lg:gap-10">
      <div>
        <div className="flex items-center gap-3">
          <SeverityMark severity={f.severity} />
          <span className="font-mono text-micro uppercase text-black">
            {sevWord[f.severity] ?? f.severity} · {f.rule}
          </span>
        </div>
        <h3 className="mt-3 text-h3 text-black">{ruleText[f.rule] ?? f.message}</h3>
        <p className="mt-2 text-ui text-smoke">{f.message}</p>
        <p className="mt-3 font-mono text-[12px] text-smoke">
          <a href={`#src-${i + 1}`} className="link-draw text-black">
            {f.file}:{f.line}
          </a>
          {f.func && ` · ${f.func}()`} · {Math.round(f.confidence * 100)}% confidence
        </p>
      </div>
      <div id={`src-${i + 1}`} className="min-w-0">
        {src ? <SourceView source={src} line={f.line} file={f.file} /> : <p className="font-mono text-[12px] text-smoke">Source not available.</p>}
      </div>
    </li>
  );
}
