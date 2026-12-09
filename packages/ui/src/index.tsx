import type { ReactNode } from "react";
import { formatGnot, provenanceLabel, type Provenance } from "@reclaim/sdk";

export function GradePill({ grade, confidence }: { grade: string; confidence?: number }) {
  const g = /^[A-F]$/.test(grade) ? grade : "?";
  return (
    <span className={`grade grade-${g}`} title={confidence !== undefined ? `Confidence ${Math.round(confidence * 100)}%` : undefined}>
      {g}
    </span>
  );
}

export function Source({ p }: { p: Provenance }) {
  return <span className={`prov prov-${p}`}>{provenanceLabel[p]}</span>;
}

/** A number that always says where it came from. */
export function Gnot({ ugnot, p }: { ugnot: number | bigint; p: Provenance }) {
  return (
    <span className="num">
      {formatGnot(ugnot)} <Source p={p} />
    </span>
  );
}

export function Card({ title, children, aside }: { title?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="card">
      {(title || aside) && (
        <header className="card-h">
          {title && <h2>{title}</h2>}
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "bad" | "good"; children: ReactNode }) {
  return <div className={`notice notice-${kind}`}>{children}</div>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-l">{label}</div>
      <div className="stat-v">{value}</div>
      {sub && <div className="stat-s">{sub}</div>}
    </div>
  );
}
