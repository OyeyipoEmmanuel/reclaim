"use client";
import { motion, useReducedMotion } from "motion/react";

/** A grade as a bold mono letter in a square. A and B are filled; C, D and F outlined; no grade is dashed. */
export function GradeSquare({ grade, size = "md", confidence }: { grade: string; size?: "sm" | "md" | "lg"; confidence?: number }) {
  const g = /^[A-F]$/.test(grade) ? grade : "?";
  const dim = { sm: "h-6 w-6 text-[13px]", md: "h-8 w-8 text-[16px]", lg: "h-24 w-24 text-[56px]" }[size];
  const look = g === "?" ? "border-dashed border-line text-muted" : g <= "B" ? "border-fg bg-fg text-bg" : "border-fg text-fg";
  const t = confidence !== undefined ? `Grade ${g}, confidence ${Math.round(confidence * 100)}%` : g === "?" ? "Not graded" : `Grade ${g}`;
  return (
    <span role="img" aria-label={t} title={t} className={`inline-flex shrink-0 items-center justify-center border-2 font-mono font-bold leading-none ${dim} ${look}`}>
      {g}
    </span>
  );
}

export type Status = "reclaimable_now" | "reclaimable_later" | "permanent" | "unknown" | "none";

export const statusLabel: Record<Status, string> = {
  reclaimable_now: "Reclaimable",
  reclaimable_later: "Later",
  unknown: "Unknown",
  permanent: "Permanent",
  none: "Empty",
};

/** Status by shape and word: solid = reclaimable, outlined = later, dashed = unknown, hatched = permanent. */
export function StatusBadge({ status }: { status: Status | string }) {
  const s = (status in statusLabel ? status : "unknown") as Status;
  const base = "inline-flex h-6 items-center whitespace-nowrap rounded border px-2 font-mono text-[11px] font-medium uppercase tracking-[0.08em]";
  if (s === "permanent") {
    return (
      <span className={`${base} hatch border-fg text-fg`}>
        <span className="bg-bg px-1">{statusLabel[s]}</span>
      </span>
    );
  }
  const look = {
    reclaimable_now: "border-fg bg-fg text-bg",
    reclaimable_later: "border-fg text-fg",
    unknown: "border-dashed border-fg text-fg",
    none: "border-line text-muted",
    permanent: "",
  }[s];
  return <span className={`${base} ${look}`}>{statusLabel[s]}</span>;
}

/** Finding severity as a shape: high = solid square, medium = outlined, low = dashed, info = hollow circle. */
export function SeverityMark({ severity }: { severity: string }) {
  const look: Record<string, string> = {
    high: "bg-fg border-fg",
    medium: "border-fg",
    low: "border-dashed border-fg",
    info: "border-fg rounded-full",
  };
  return <span aria-hidden className={`inline-block h-3 w-3 shrink-0 border-2 ${look[severity] ?? look.info}`} />;
}

/** A 2px bar that grows to `share` (0–1) when it scrolls into view. */
export function ShareBar({ share, delay = 0, className = "" }: { share: number; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  const s = Math.max(0, Math.min(1, share || 0));
  return (
    <span className={`block h-[2px] w-full bg-raise ${className}`} role="img" aria-label={`${Math.round(s * 100)}% of the total`}>
      <motion.span
        className="block h-full origin-left bg-fg"
        initial={{ scaleX: reduce ? s : 0 }}
        whileInView={{ scaleX: s }}
        viewport={{ once: true }}
        transition={{ duration: reduce ? 0 : 0.7, ease: [0.22, 1, 0.36, 1], delay }}
      />
    </span>
  );
}

/** Flat grey placeholder with a slow shimmer. */
export function Skeleton({ w = "100%", h = 16, className = "" }: { w?: number | string; h?: number | string; className?: string }) {
  return <span aria-hidden className={`skeleton block ${className}`} style={{ width: w, height: h }} />;
}
