"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { LeaderRow } from "@reclaim/sdk";
import { Amount, DataTable, GradeSquare, MonoText, Tabs, type Column } from "@reclaim/ui";

type Row = LeaderRow & { terms?: string };

const realmCell = (r: Row) => (
  <Link href={`/realm/${r.realm}`} className="link-draw font-mono text-mono text-fg" onClick={(e) => e.stopPropagation()}>
    <MonoText value={r.realm} max={48} />
  </Link>
);

const gradeOrder = (g: string) => ("ABCDEF".indexOf(g) + 1 || 9);

/** Landing preview: grade, path, locked, terms. */
export function IndexPreviewTable({ rows }: { rows: Row[] }) {
  return (
    <DataTable<Row>
      caption="Top five realms by grade"
      rows={rows}
      rowKey={(r) => r.realm}
      mobileGrid="max-sm:grid-cols-[44px_1fr_auto]"
      columns={[
        { key: "g", header: "Grade", width: "80px", mobileLabel: "", mobileClassName: "max-sm:row-span-2 max-sm:self-start", cell: (r) => <GradeSquare grade={r.grade} confidence={r.confidence} /> },
        { key: "realm", header: "Realm", mobileLabel: "", mobileClassName: "max-sm:col-span-2", cell: realmCell },
        { key: "locked", header: "Locked", align: "right", cell: (r) => <Amount ugnot={r.total_locked_ugnot} className="text-mono" /> },
        { key: "terms", header: "Terms", hideOnMobile: true, cell: (r) => <span className="text-ui text-dim">{r.terms ?? "—"}</span> },
      ]}
    />
  );
}

type Filter = "all" | "A" | "B" | "C" | "D" | "E" | "F" | "registered";

/** The full index: grade tabs, a mono search, sortable columns. */
export function RealmIndex({ rows }: { rows: Row[] }) {
  const [f, setF] = useState<Filter>("all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length, registered: rows.filter((r) => r.registered).length };
    for (const r of rows) c[r.grade] = (c[r.grade] ?? 0) + 1;
    return c;
  }, [rows]);

  // E only appears as a tab when some realm actually has that grade.
  const grades = ["A", "B", "C", "D", "E", "F"].filter((g) => g !== "E" || counts.E);
  const tabs = [
    { key: "all" as Filter, label: "All", count: counts.all },
    ...grades.map((g) => ({ key: g as Filter, label: g, count: counts[g] ?? 0 })),
    { key: "registered" as Filter, label: "Registered", count: counts.registered },
  ];

  const shown = rows.filter((r) => (f === "all" ? true : f === "registered" ? r.registered : r.grade === f) && r.realm.toLowerCase().includes(q.trim().toLowerCase()));

  const columns: Column<Row>[] = [
    { key: "g", header: "Grade", width: "88px", mobileLabel: "", mobileClassName: "max-sm:row-span-2 max-sm:self-start", sort: (a, b) => gradeOrder(b.grade) - gradeOrder(a.grade) || a.score - b.score, cell: (r) => <GradeSquare grade={r.grade} confidence={r.confidence} /> },
    { key: "realm", header: "Realm", mobileLabel: "", mobileClassName: "max-sm:col-span-2", sort: (a, b) => b.realm.localeCompare(a.realm), cell: realmCell },
    { key: "locked", header: "Locked", align: "right", sort: (a, b) => a.total_locked_ugnot - b.total_locked_ugnot, cell: (r) => <Amount ugnot={r.total_locked_ugnot} className="text-mono" /> },
    { key: "dep", header: "Depositors", align: "right", sort: (a, b) => a.depositors - b.depositors, cell: (r) => <span className="font-mono text-mono tnum">{r.depositors}</span> },
    {
      key: "reg",
      header: "Reclaim",
      hideOnMobile: true,
      sort: (a, b) => Number(a.registered) - Number(b.registered),
      cell: (r) => <span className="text-ui text-dim">{r.registered ? "One-click" : "—"}</span>,
    },
  ];

  return (
    <div>
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <Tabs label="Filter by grade" items={tabs} value={f} onChange={setF} />
        <label className="relative block md:w-[320px]">
          <span className="sr-only">Search realms</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search gno.land/r/…"
            spellCheck={false}
            className="h-11 w-full rounded border-2 border-black bg-white px-3 font-mono text-[14px] text-black outline-none placeholder:text-smoke focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          />
        </label>
      </div>
      <div className="mt-8">
        <DataTable<Row>
          key={f + q}
          caption="Realms graded by how they treat storage deposits"
          rows={shown}
          rowKey={(r) => r.realm}
          columns={columns}
          mobileGrid="max-sm:grid-cols-[44px_1fr_auto]"
          initialSort={{ key: "g", dir: "desc" }}
          empty={q ? `No realm matches “${q}”.` : "No realms in this group yet."}
        />
      </div>
    </div>
  );
}
