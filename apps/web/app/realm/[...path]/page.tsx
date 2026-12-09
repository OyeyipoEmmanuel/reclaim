import { notFound } from "next/navigation";
import { decodeTerms, formatGnot } from "@reclaim/sdk";
import { TermsCard } from "@reclaim/sdk/react";
import { Card, Gnot, GradePill, Notice, Source, Stat } from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { API_URL, PATH_RE } from "@/lib/config";

const ruleText: Record<string, string> = {
  REFUND_CAPTURE_RISK: "Someone other than the owner can delete user data, and would collect its refund.",
  ADMIN_REFUND_CAPTURE: "An admin can delete user data, and would collect its refund.",
  DEPOSIT_DRAIN_RISK: "Calls can write large or unbounded data, so callers may lock more than they expect.",
  STORAGE_BLOAT: "Writes grow without a limit.",
  NO_EXIT: "Users can write data but have no way to delete it.",
  FAIR_BY_CONSTRUCTION: "Uses the owned store: only owners can free their bytes.",
  RECLAIM_REGISTERED: "Registered with the Reclaim registry: one-click reclaim works.",
  PARSE_ERROR: "The source could not be analyzed.",
};

export default async function RealmPage({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const p = path.map(decodeURIComponent).join("/");
  if (!PATH_RE.test(p)) notFound();
  const rep = await load(() => api.realm(p));
  if (!rep.ok) return <Notice kind="warn">{rep.error}</Notice>;
  const r = rep.data;
  const badge = `${API_URL}/v1/badge/${p}.svg`;

  return (
    <>
      <div className="row" style={{ marginTop: 28 }}>
        <GradePill grade={r.grade} confidence={r.confidence} />
        <h1 style={{ margin: 0 }}><code>{p}</code></h1>
      </div>
      <p className="muted">
        Grade {r.grade} (score {Math.round(r.score)}, confidence {Math.round(r.confidence * 100)}%). Grades come from reading the source
        and from on-chain refund history. {r.registered ? "Registered for one-click reclaim." : "Not registered with Reclaim."}
      </p>

      <div className="grid">
        <Stat label="Locked by users" value={<Gnot ugnot={r.total_locked_ugnot} p="chain-event" />} />
        <Stat label="Depositors" value={r.depositors} sub={`median ${formatGnot(r.median_locked_ugnot)}`} />
        <Stat label="Reclaims" value={r.reclaims} />
        {r.chain_totals && (
          <Stat
            label="Realm deposit on chain"
            value={<Gnot ugnot={r.chain_totals.deposit_ugnot} p="chain-query" />}
            sub={r.chain_totals.reconciliation === "match" ? "Matches the event history" : `Differs from event history by ${formatGnot(r.chain_totals.drift_ugnot)}`}
          />
        )}
      </div>

      {r.terms ? <TermsCard terms={decodeTerms(r.terms)} realm={p} /> : <Notice kind="warn">This realm publishes no storage terms.</Notice>}

      {r.leakage && r.leakage.refunded_beyond_own_payments_ugnot > 0 && (
        <Notice kind="bad">
          {r.leakage.net_collectors} address(es) received {formatGnot(r.leakage.refunded_beyond_own_payments_ugnot)} more in refunds
          from this realm than they ever paid into it. <Source p="chain-event" />
        </Notice>
      )}

      <Card title="Findings">
        {!r.findings?.length ? (
          <p className="muted">No findings.</p>
        ) : (
          <table>
            <thead><tr><th>Rule</th><th>Where</th><th>What it means</th></tr></thead>
            <tbody>
              {r.findings.map((f, i) => (
                <tr key={i}>
                  <td><code>{f.rule}</code><div className="muted">{f.severity}</div></td>
                  <td><code>{f.file}:{f.line}</code>{f.func && <div className="muted">{f.func}()</div>}</td>
                  <td>{ruleText[f.rule] ?? f.message}<div className="muted">{f.message}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Badge">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={badge} alt={`Reclaim grade ${r.grade}`} height={20} />
        <pre>{`[![Reclaim](${badge})](https://reclaim.example/realm/${p})`}</pre>
        <p className="muted">Replace the link host with wherever you host this site.</p>
      </Card>
    </>
  );
}
