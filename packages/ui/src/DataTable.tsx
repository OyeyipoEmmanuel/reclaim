"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Fragment, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T, i: number) => ReactNode;
  /** Makes the column sortable. */
  sort?: (a: T, b: T) => number;
  align?: "left" | "right";
  /** Width hint, e.g. "40%" or "120px". */
  width?: string;
  /** Label shown before the value when rows stack on phones. Empty string hides the label. */
  mobileLabel?: string;
  /** Hide on phones (the value is shown elsewhere in the stacked row). */
  hideOnMobile?: boolean;
  /** Placement in the stacked phone layout, e.g. "max-sm:col-span-2". */
  mobileClassName?: string;
  className?: string;
};

export type Group<T> = { key: string; label: ReactNode; test: (row: T) => boolean };

/**
 * A plain table: hairline rows, sortable headers, rows that expand on click or Enter,
 * arrow keys to move between rows, and stacked rows under 640px.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  expand,
  groups,
  initialSort,
  caption,
  empty,
  animateRows = true,
  rowClassName,
  mobileGrid = "max-sm:grid-cols-[1fr_auto]",
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  expand?: (row: T) => ReactNode;
  groups?: Group<T>[];
  initialSort?: { key: string; dir: "asc" | "desc" };
  caption?: string;
  empty?: ReactNode;
  animateRows?: boolean;
  rowClassName?: (row: T) => string;
  /** Grid template for stacked rows on phones. */
  mobileGrid?: string;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const uid = useId();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const body = useRef<HTMLTableSectionElement>(null);
  const reduce = useReducedMotion();

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const out = [...rows].sort(col.sort);
    return sort!.dir === "desc" ? out.reverse() : out;
  }, [rows, columns, sort]);

  const sections = groups
    ? groups.map((g) => ({ g, rows: sorted.filter(g.test) })).filter((s) => s.rows.length > 0)
    : [{ g: null as Group<T> | null, rows: sorted }];

  const toggle = (k: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  function onKey(e: KeyboardEvent<HTMLTableRowElement>, k: string) {
    if (e.target !== e.currentTarget) return;
    if ((e.key === "Enter" || e.key === " ") && expand) {
      e.preventDefault();
      toggle(k);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const all = Array.from(body.current?.querySelectorAll<HTMLTableRowElement>("tr[data-row]") ?? []);
      const i = all.indexOf(e.currentTarget);
      all[e.key === "ArrowDown" ? Math.min(all.length - 1, i + 1) : Math.max(0, i - 1)]?.focus();
    }
  }

  const align = (c: Column<T>) => (c.align === "right" ? "text-right sm:text-right" : "text-left");
  let n = 0;

  return (
    <table className="dt w-full border-collapse text-left">
      {caption && <caption className="sr-only">{caption}</caption>}
      <thead className="max-sm:hidden">
        <tr className="border-b border-fg">
          {columns.map((c) => {
            const active = sort?.key === c.key;
            return (
              <th
                key={c.key}
                scope="col"
                style={{ width: c.width }}
                aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : c.sort ? "none" : undefined}
                className={`px-3 pb-3 pt-0 font-mono text-micro font-medium uppercase text-muted first:pl-0 last:pr-0 ${align(c)} ${c.className ?? ""}`}
              >
                {c.sort ? (
                  <button
                    type="button"
                    onClick={() => setSort(active ? { key: c.key, dir: sort!.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "desc" })}
                    className={`inline-flex items-center gap-1 uppercase tracking-[0.08em] hover:text-fg ${active ? "text-fg" : ""}`}
                  >
                    {c.header}
                    <span aria-hidden className="inline-block w-2 text-[10px]">
                      {active ? (sort!.dir === "asc" ? "↑" : "↓") : ""}
                    </span>
                  </button>
                ) : (
                  c.header
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody ref={body}>
        {sorted.length === 0 && empty && (
          <tr>
            <td colSpan={columns.length} className="py-10 text-center text-dim">
              {empty}
            </td>
          </tr>
        )}
        {sections.map(({ g, rows: rs }) => (
          <Fragment key={g?.key ?? "all"}>
            {g && (
              <tr className="max-sm:block">
                <th colSpan={columns.length} scope="colgroup" className="max-sm:block px-0 pb-2 pt-8 text-left font-mono text-micro font-medium uppercase text-fg">
                  {g.label} <span className="text-muted">· {rs.length}</span>
                </th>
              </tr>
            )}
            {rs.map((r) => {
              const k = rowKey(r);
              const isOpen = open.has(k);
              const delay = Math.min(n++, 12) * 0.04;
              return (
                <Fragment key={k}>
                  <motion.tr
                    data-row
                    tabIndex={0}
                    onClick={expand ? () => toggle(k) : undefined}
                    onKeyDown={(e) => onKey(e, k)}
                    initial={animateRows && !reduce ? { opacity: 0, x: -8 } : false}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1], delay }}
                    className={`group border-b border-line outline-offset-[-2px] transition-colors duration-[120ms] hover:bg-raise max-sm:grid ${mobileGrid} max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:py-3 ${expand ? "cursor-pointer" : ""} ${isOpen ? "bg-raise" : ""} ${rowClassName?.(r) ?? ""}`}
                  >
                    {columns.map((c, ci) => (
                      <td
                        key={c.key}
                        data-label={c.mobileLabel ?? (typeof c.header === "string" ? c.header : "")}
                        className={`px-3 py-3.5 align-middle first:pl-0 last:pr-0 max-sm:p-0 ${align(c)} ${c.hideOnMobile ? "max-sm:hidden" : ""} ${c.mobileClassName ?? ""} ${c.className ?? ""}`}
                      >
                        {ci === 0 && expand && (
                          <button
                            type="button"
                            tabIndex={-1}
                            className="sr-only"
                            aria-expanded={isOpen}
                            aria-controls={`${uid}-${k}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(k);
                            }}
                          >
                            Details
                          </button>
                        )}
                        {c.cell(r, ci)}
                      </td>
                    ))}
                  </motion.tr>
                  {expand && (
                    <tr className="max-sm:block">
                      <td id={`${uid}-${k}`} colSpan={columns.length} className="max-sm:block p-0">
                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: reduce ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                              className="overflow-hidden border-b border-line"
                            >
                              <div className="py-5 sm:pl-10">{expand(r)}</div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
