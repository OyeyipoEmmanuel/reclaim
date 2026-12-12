import type { ReactNode } from "react";
import { CopyButton } from "./MonoText";

/* ---------- Receipt: printed-receipt card, mono, dashed divider ---------- */

export type ReceiptRow = { label: ReactNode; value: ReactNode; key?: string; note?: ReactNode };

export function Receipt({
  title,
  meta,
  rows,
  totals,
  stamp,
  tilt = false,
  footer,
  className = "",
}: {
  title: string;
  meta?: ReactNode;
  rows: ReceiptRow[];
  totals?: ReceiptRow[];
  stamp?: string;
  tilt?: boolean;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`tone-light relative rounded bg-white p-6 font-mono text-[13px] leading-[1.6] text-black sm:p-7 ${className}`}
      style={{ boxShadow: "8px 8px 0 var(--smoke)", transform: tilt ? "rotate(-2deg)" : undefined }}
    >
      <p className="text-[12px] font-medium uppercase tracking-[0.08em]">{title}</p>
      {meta && <div className="mt-1 text-[12px] text-smoke">{meta}</div>}
      <div className="my-4 border-t border-dashed border-black" />
      <dl className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={r.key ?? i} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4">
            <dt className="min-w-0 truncate text-smoke">{r.label}</dt>
            <dd className="m-0 text-right tnum">{r.value}</dd>
            {r.note && <dd className="col-span-2 m-0 text-[11px] uppercase tracking-[0.06em] text-smoke">{r.note}</dd>}
          </div>
        ))}
      </dl>
      {totals && totals.length > 0 && (
        <>
          <div className="my-4 border-t border-dashed border-black" />
          <dl className="space-y-1.5">
            {totals.map((r, i) => (
              <div key={r.key ?? i} className="flex items-baseline justify-between gap-4 font-bold uppercase">
                <dt className="tracking-[0.04em]">{r.label}</dt>
                <dd className="m-0 text-right tnum">{r.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {footer && <div className="mt-4 text-[12px] text-smoke">{footer}</div>}
      {stamp && (
        <span
          aria-hidden
          className="absolute bottom-6 right-6 rotate-[-8deg] rounded border-2 border-black px-2 py-0.5 text-[14px] font-bold uppercase tracking-[0.14em]"
        >
          {stamp}
        </span>
      )}
    </div>
  );
}

/* ---------- CodeBlock ---------- */

/** Mono code on --coal, optional title and copy button. */
export function CodeBlock({ code, title, copy = true, className = "" }: { code: string; title?: string; copy?: boolean; className?: string }) {
  return (
    <div className={`tone-dark overflow-hidden rounded bg-coal ${className}`}>
      {(title || copy) && (
        <div className="flex items-center justify-between border-b border-smoke px-4 py-2">
          <span className="font-mono text-micro uppercase text-ash">{title}</span>
          {copy && <CopyButton value={code} label="Copy code" />}
        </div>
      )}
      <pre className="m-0 overflow-x-auto p-4 font-mono text-[13px] leading-[1.7] text-ash-light">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Source view on white: line numbers, one line highlighted with --ash-pale and a black left border. */
export function SourceView({ source, line, start, end, file }: { source: string; line: number; start?: number; end?: number; file: string }) {
  const lines = source.split("\n");
  const from = Math.max(1, start ?? line - 5);
  const to = Math.min(lines.length, end ?? line + 5);
  return (
    <figure className="m-0 overflow-hidden rounded border border-line">
      <figcaption className="border-b border-line bg-white px-4 py-2 font-mono text-[12px] text-smoke">
        {file}:{line}
      </figcaption>
      <pre className="m-0 overflow-x-auto bg-white py-2 font-mono text-[13px] leading-[1.7]">
        <code className="inline-block min-w-full">
          {lines.slice(from - 1, to).map((l, i) => {
            const n = from + i;
            const hit = n === line;
            return (
              <span key={n} className={`flex border-l-2 pr-4 ${hit ? "border-black bg-ash-pale" : "border-transparent"}`} aria-current={hit ? "true" : undefined}>
                <span className="w-12 shrink-0 select-none pr-4 text-right text-ash" aria-hidden>
                  {n}
                </span>
                <span className="whitespace-pre text-black">{l || " "}</span>
              </span>
            );
          })}
        </code>
      </pre>
    </figure>
  );
}

/* ---------- Notices ---------- */

/** A plain message block. "warning" is a black block with a WARNING label, on any tone. */
export function Notice({ kind = "info", title, children, action }: { kind?: "info" | "warning" | "error"; title?: ReactNode; children: ReactNode; action?: ReactNode }) {
  if (kind === "warning") {
    return (
      <div role="alert" className="tone-dark rounded border-2 border-white bg-black p-5 text-white outline outline-1 outline-black">
        <p className="font-mono text-micro uppercase text-white">Warning</p>
        {title && <p className="mt-2 text-h3 text-white">{title}</p>}
        <div className="mt-2 text-ash-light">{children}</div>
        {action && <div className="mt-4">{action}</div>}
      </div>
    );
  }
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded border p-5 ${kind === "error" ? "border-2 border-fg" : "border-line"}`}>
      {kind === "error" && <p className="font-mono text-micro uppercase text-fg">Error</p>}
      {title && <p className="mt-1 text-h3 text-fg">{title}</p>}
      <div className="mt-1 text-dim">{children}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** The "Deposit-Fair" README badge, drawn in the house style. */
export function FairBadgePreview({ grade = "A" }: { grade?: string }) {
  return (
    <span className="inline-flex overflow-hidden rounded border-2 border-white font-mono text-[12px] font-medium uppercase tracking-[0.08em]">
      <span className="bg-black px-2.5 py-1 text-white">Deposit-Fair</span>
      <span className="bg-white px-2.5 py-1 font-bold text-black">{grade}</span>
    </span>
  );
}
