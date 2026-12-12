"use client";
import { useState } from "react";

/** Cut the middle out of a long string: "gno.land/r/…/demo/fairbook". Keeps both ends readable. */
export function middle(s: string, max: number) {
  if (s.length <= max) return s;
  const keep = max - 1;
  const head = Math.ceil(keep * 0.45);
  return `${s.slice(0, head)}…${s.slice(s.length - (keep - head))}`;
}

/** Mono text for anything on chain: middle-truncated, full value in a tooltip, optional copy button. */
export function MonoText({ value, max, copy = false, className = "" }: { value: string; max?: number; copy?: boolean; className?: string }) {
  const shown = max ? middle(value, max) : value;
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 font-mono ${className}`}>
      <span title={shown !== value ? value : undefined} className="min-w-0 break-all">
        {shown}
      </span>
      {copy && <CopyButton value={value} />}
    </span>
  );
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          /* clipboard blocked: nothing to do */
        }
      }}
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded px-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:bg-raise hover:text-fg"
      aria-label={done ? "Copied" : `${label} ${value}`}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
        {done ? (
          <path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : (
          <>
            <rect x="3.5" y="3.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="M1.5 8.5v-7h7" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </>
        )}
      </svg>
      <span aria-live="polite">{done ? "Copied" : ""}</span>
    </button>
  );
}
