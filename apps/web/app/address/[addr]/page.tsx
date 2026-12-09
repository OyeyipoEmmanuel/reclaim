import { notFound } from "next/navigation";
import Link from "next/link";
import { formatBytes, shortAddr } from "@reclaim/sdk";
import { Card, Gnot, GradePill, Notice, Source, Stat } from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { ADDR_RE } from "@/lib/config";
import { ReclaimPanel } from "./ReclaimPanel";

const statusText: Record<string, string> = {
  reclaimable_now: "You can reclaim this now",
  reclaimable_later: "Reclaimable after expiry",
  permanent: "No way to free it",
  unknown: "Unknown: this realm publishes no terms",
  none: "Nothing locked",
};

export default async function AddressPage({ params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  if (!ADDR_RE.test(addr)) notFound();
  const scan = await load(() => api.address(addr));

  return (
    <>
      <h1 style={{ marginTop: 28 }}>
        Deposits of <code title={addr}>{shortAddr(addr)}</code>
      </h1>

      <ReclaimPanel address={addr} />

      {!scan.ok ? (
        <Notice kind="warn">History is unavailable: {scan.error} The reclaim panel above reads the chain directly and still works.</Notice>
      ) : (
        <>
          <div className="grid">
            <Stat label="Locked in realm storage" value={<Gnot ugnot={scan.data.total_locked_ugnot} p="chain-event" />} sub={`as of block ${scan.data.as_of_height}`} />
            <Stat label="Realms" value={scan.data.realms?.length ?? 0} />
            <Stat label="Package uploads (permanent)" value={scan.data.permanent?.length ?? 0} />
          </div>

          <Card title="By realm">
            {!scan.data.realms?.length ? (
              <p className="muted">No deposits found for this address.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>Realm</th><th>Net locked</th><th>Status</th><th>Grade</th></tr>
                </thead>
                <tbody>
                  {scan.data.realms.map((r) => (
                    <tr key={r.realm}>
                      <td><Link href={`/realm/${r.realm}`}><code>{r.realm}</code></Link></td>
                      <td>
                        <Gnot ugnot={r.net_locked_ugnot} p="chain-event" />
                        <div className="muted">{formatBytes(r.net_bytes)} net</div>
                        {r.reconciliation && <div className="muted">{r.reconciliation}</div>}
                      </td>
                      <td>
                        {statusText[r.status] ?? r.status}
                        {r.registered && r.owned_records > 0 && <div className="muted">{r.owned_records} {r.owned_records === 1 ? "record" : "records"}, ~{formatBytes(r.owned_est_bytes)} <Source p="estimate" /></div>}
                      </td>
                      <td><GradePill grade={r.grade} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted" style={{ fontSize: 13 }}>
              Net locked is what you paid minus refunds you received, per realm. It is exact for your own transactions; it cannot tell
              which bytes inside a realm are &quot;yours&quot; unless the realm records owners.
            </p>
          </Card>

          {!!scan.data.leaks?.length && (
            <Card title="Refunds collected by someone else">
              <table>
                <thead><tr><th>Realm</th><th>Your bytes</th><th>Refund went to</th><th>How we know</th></tr></thead>
                <tbody>
                  {scan.data.leaks.map((l, i) => (
                    <tr key={i}>
                      <td><code>{l.realm}</code></td>
                      <td>{formatBytes(l.bytes)}</td>
                      <td><Link href={`/address/${l.refunded_to}`}><code>{shortAddr(l.refunded_to)}</code></Link></td>
                      <td>{l.method} <Source p="attribution" /> {Math.round(l.confidence * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {!!scan.data.permanent?.length && (
            <Card title="Package uploads">
              <p className="muted">Deposits for package code are locked for good: packages cannot be deleted.</p>
              <table>
                <thead><tr><th>Package</th><th>Locked</th><th>Block</th></tr></thead>
                <tbody>
                  {scan.data.permanent.map((p) => (
                    <tr key={p.pkg_path + p.height}>
                      <td><code>{p.pkg_path}</code>{p.reupload && <div className="muted">Uploaded more than once</div>}</td>
                      <td><Gnot ugnot={p.locked_ugnot} p="chain-event" /></td>
                      <td>{p.height}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {!!scan.data.notes?.length && (
            <Card title="Notes">
              <ul>{scan.data.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </Card>
          )}
        </>
      )}
    </>
  );
}
