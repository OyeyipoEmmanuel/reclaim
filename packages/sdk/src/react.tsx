"use client";
import { useEffect, useState } from "react";
import { describeTerms, isFair, type Terms } from "./terms.js";
import { formatGnot, provenanceLabel, type Provenance } from "./format.js";

// Small, dependency-free widgets realm authors can drop into their own sites.

export function Amount({ ugnot, provenance }: { ugnot: bigint | number; provenance: Provenance }) {
  return (
    <span className="reclaim-amount" title={provenanceLabel[provenance]}>
      {formatGnot(ugnot)} <small>({provenanceLabel[provenance]})</small>
    </span>
  );
}

export function TermsCard({ terms, realm }: { terms: Terms; realm?: string }) {
  const fair = isFair(terms);
  return (
    <section className="reclaim-terms" aria-label="Storage terms">
      <header>
        <strong>{fair ? "Fair storage terms" : "Unfair storage terms"}</strong>
        {realm && <code> {realm}</code>} <small>v{terms.version}</small>
      </header>
      <ul>
        {describeTerms(terms).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

/** Embeds the Deposit-Fair badge for a realm. */
export function FairBadge({ apiBase, realm }: { apiBase: string; realm: string }) {
  return <img src={`${apiBase.replace(/\/$/, "")}/v1/badge/${realm}.svg`} alt={`Reclaim grade for ${realm}`} height={20} />;
}

/** Shows how much a user can reclaim from one realm right now (chain query via the API). */
export function ReclaimableBadge({ apiBase, address, realm }: { apiBase: string; address: string; realm: string }) {
  const [state, setState] = useState<{ records: number; est_bytes: number } | null | "error">(null);
  useEffect(() => {
    let live = true;
    fetch(`${apiBase.replace(/\/$/, "")}/v1/address/${address}/reclaimable`)
      .then((r) => r.json())
      .then((j: { realms: { realm: string; records: number; est_bytes: number }[] }) => {
        if (live) setState(j.realms.find((x) => x.realm === realm) ?? { records: 0, est_bytes: 0 });
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [apiBase, address, realm]);
  if (state === null) return <span>Checking…</span>;
  if (state === "error") return <span>Could not check.</span>;
  return (
    <span className="reclaim-reclaimable">
      {state.records} records, about {formatGnot(state.est_bytes * 100)} (estimate)
    </span>
  );
}
