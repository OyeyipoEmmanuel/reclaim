// Plain formatting helpers. 1 GNOT = 1,000,000 ugnot.

export const UGNOT_PER_GNOT = 1_000_000n;

export function toBig(v: bigint | number | string): bigint {
  return typeof v === "bigint" ? v : BigInt(typeof v === "number" ? Math.trunc(v) : v);
}

/** "12.3456 GNOT" — trims trailing zeros, keeps up to 6 decimals. */
export function formatGnot(ugnot: bigint | number | string, decimals = 6): string {
  const u = toBig(ugnot);
  const neg = u < 0n;
  const a = neg ? -u : u;
  const whole = a / UGNOT_PER_GNOT;
  let frac = (a % UGNOT_PER_GNOT).toString().padStart(6, "0").slice(0, decimals).replace(/0+$/, "");
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${w}${frac ? "." + frac : ""} GNOT`;
}

/** "3.4 KB" (1 KB = 1,000 bytes, matching how the chain counts storage). */
export function formatBytes(n: bigint | number): string {
  const b = Number(n);
  const abs = Math.abs(b);
  if (abs < 1000) return `${b} bytes`;
  if (abs < 1_000_000) return `${(b / 1000).toFixed(1).replace(/\.0$/, "")} KB`;
  return `${(b / 1_000_000).toFixed(2).replace(/\.?0+$/, "")} MB`;
}

export function shortAddr(a: string): string {
  return a.length > 14 ? `${a.slice(0, 8)}…${a.slice(-4)}` : a;
}

export function humanDuration(seconds: number): string {
  if (seconds <= 0) return "none";
  const h = seconds / 3600;
  if (h < 1) return `${Math.round(seconds / 60)} minutes`;
  if (h < 72) return `${Math.round(h)} hours`;
  return `${Math.round(h / 24)} days`;
}

/** Where a number came from. Every number shown to a user carries one. */
export type Provenance =
  | "chain-query" // read from chain state just now (exact)
  | "chain-event" // summed from on-chain deposit events (exact, as of indexer height)
  | "estimate" // computed from a size model (approximate)
  | "simulation" // from a dry run of the transaction (exact for that state)
  | "attribution" // inferred, with a confidence score
  | "analysis"; // from reading realm source code

export const provenanceLabel: Record<Provenance, string> = {
  "chain-query": "Exact: read from the chain",
  "chain-event": "Exact: from on-chain deposit events",
  estimate: "Estimate",
  simulation: "From a dry run",
  attribution: "Inferred",
  analysis: "From source analysis",
};
