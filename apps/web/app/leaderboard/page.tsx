import Link from "next/link";
import { Card, Gnot, GradePill, Notice } from "@reclaim/ui";
import { api, load } from "@/lib/api";

export const metadata = { title: "Fairness index · Reclaim" };

// Rendered per request (data is cached 15s by fetch), so a build never bakes in "API down".
export const dynamic = "force-dynamic";

export default async function Leaderboard() {
  const res = await load(() => api.index(500));
  return (
    <>
      <h1 style={{ marginTop: 28 }}>Fairness index</h1>
      <p className="muted">
        Each realm is graded A–F on whether users can free their own bytes and keep their own refunds. The same index is published on
        chain in <code>r/reclaim/index</code>, where realm authors can reply.
      </p>
      {!res.ok ? (
        <Notice kind="warn">{res.error}</Notice>
      ) : (
        <Card>
          <table>
            <thead><tr><th>Grade</th><th>Realm</th><th>Locked by users</th><th>Depositors</th><th>Reclaim</th></tr></thead>
            <tbody>
              {res.data.realms.map((r) => (
                <tr key={r.realm}>
                  <td><GradePill grade={r.grade} confidence={r.confidence} /></td>
                  <td><Link href={`/realm/${r.realm}`}><code>{r.realm}</code></Link></td>
                  <td><Gnot ugnot={r.total_locked_ugnot} p="chain-event" /></td>
                  <td>{r.depositors}</td>
                  <td>{r.registered ? "One-click" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
