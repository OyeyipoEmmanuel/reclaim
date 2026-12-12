import { notFound } from "next/navigation";
import { Suspense } from "react";
import { describeTerms, decodeTerms, shortAddr } from "@reclaim/sdk";
import { api, load } from "@/lib/api";
import { ADDR_RE } from "@/lib/config";
import { meansForYou, refundRate, reportsFor } from "@/lib/data";
import { ScanLoading } from "./ScanLoading";
import { ScanView, type ScanRow } from "./ScanView";

export async function generateMetadata({ params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  return { title: `Deposits of ${shortAddr(addr)}` };
}

export default async function AddressPage({ params }: { params: Promise<{ addr: string }> }) {
  const { addr } = await params;
  // Checked before anything streams, so a bad address is a real 404.
  if (!ADDR_RE.test(addr)) notFound();
  return (
    <Suspense fallback={<ScanLoading />}>
      <Scan addr={addr} />
    </Suspense>
  );
}

async function Scan({ addr }: { addr: string }) {
  const scan = await load(() => api.address(addr));

  if (!scan.ok) {
    return <ScanView address={addr} error={scan.error} rows={[]} permanent={[]} leaks={[]} total={0} height={0} notes={[]} />;
  }

  const d = scan.data;
  const realms = (d.realms ?? []).filter((r) => r.status !== "none" && r.net_locked_ugnot > 0);
  const leaks = d.leaks ?? [];
  const reps = await reportsFor([...realms.map((r) => r.realm), ...leaks.map((l) => l.realm)]);

  const rows: ScanRow[] = realms.map((r) => {
    const rep = reps[r.realm];
    return {
      ...r,
      rate: refundRate(rep),
      terms: rep?.terms ? describeTerms(decodeTerms(rep.terms)) : null,
      means: rep ? meansForYou(rep) : null,
    };
  });

  return (
    <ScanView
      address={addr}
      rows={rows}
      permanent={d.permanent ?? []}
      leaks={leaks.map((l) => {
        const rate = refundRate(reps[l.realm]);
        return { ...l, est_ugnot: rate ? Math.round(l.bytes * rate) : null };
      })}
      total={d.total_locked_ugnot}
      height={d.as_of_height}
      notes={d.notes ?? []}
    />
  );
}
