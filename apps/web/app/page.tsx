import Link from "next/link";
import { formatBytes } from "@reclaim/sdk";
import { Card, Gnot, Stat, Notice, Source } from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { AddressForm } from "./AddressForm";

// Rendered per request (data is cached 15s by fetch), so a build never bakes in "API down".
export const dynamic = "force-dynamic";

export default async function Home() {
  const stats = await load(() => api.stats());
  return (
    <>
      <section className="hero">
        <h1>Your storage deposits, back where they belong.</h1>
        <p className="muted" style={{ fontSize: 18, maxWidth: 680 }}>
          On gno.land, every byte you write locks a deposit. When those bytes are freed, the refund goes to whoever signs the
          transaction that frees them. That is not always you. Reclaim shows where your deposits are, which realms let others
          take them, and gets back what is yours.
        </p>
        <AddressForm />
      </section>

      <Card title="Across the chain" aside={stats.data && <span className="muted">as of block {stats.data.as_of_height}</span>}>
        {!stats.ok ? (
          <Notice kind="warn">{stats.error}</Notice>
        ) : (
          <div className="grid">
            <Stat label="Locked in realms" value={<Gnot ugnot={stats.data.total_locked_ugnot} p="chain-event" />} />
            <Stat label="Addresses with deposits" value={stats.data.depositors} sub={<Source p="chain-event" />} />
            <Stat label="Realms graded" value={stats.data.realms_graded} sub={<><Source p="analysis" /> {stats.data.realms_registered} offer one-click reclaim</>} />
            <Stat
              label="Reclaimed through Reclaim"
              value={<Gnot ugnot={stats.data.reclaimed_ugnot} p="chain-event" />}
              sub={`${stats.data.reclaims} ${stats.data.reclaims === 1 ? "reclaim" : "reclaims"}, ~${formatBytes(stats.data.reclaimed_est_bytes)}`}
            />
          </div>
        )}
      </Card>

      <div className="grid">
        <Card title="Scan">
          <p>See every realm holding your deposit, what is reclaimable now, and any refund someone else collected.</p>
        </Card>
        <Card title="Guard">
          <p>Before you sign, a dry run shows every deposit a transaction will lock, including in realms you did not call. <Link href="/guard">Deposit Guard</Link></p>
        </Card>
        <Card title="Build fair realms">
          <p>Owner-only release, published terms, and a lint for refund-capture bugs. <Link href="/dev">For builders</Link></p>
        </Card>
      </div>
    </>
  );
}
