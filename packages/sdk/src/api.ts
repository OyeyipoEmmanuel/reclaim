import type { Terms } from "./terms.js";

export interface RealmPosition {
  realm: string;
  net_locked_ugnot: number;
  net_bytes: number;
  first_height: number;
  last_height: number;
  events: number;
  status: "reclaimable_now" | "reclaimable_later" | "permanent" | "unknown" | "none";
  registered: boolean;
  owned_records: number;
  owned_est_bytes: number;
  grade: string;
  provenance: string;
  reconciliation?: string;
}
export interface PermanentDeposit { pkg_path: string; height: number; code_bytes: number; locked_ugnot: number; reupload: boolean }
export interface Leak { realm: string; bytes: number; refunded_to: string; method: string; confidence: number }
export interface AddressScan {
  address: string;
  as_of_height: number;
  total_locked_ugnot: number;
  realms: RealmPosition[] | null;
  permanent: PermanentDeposit[] | null;
  timeline: { height: number; cumulative_ugnot: number }[] | null;
  leaks: Leak[] | null;
  notes: string[] | null;
}
export interface Finding { rule: string; severity: string; file: string; line: number; func: string; message: string; confidence: number }
export interface RealmReport {
  realm: string;
  registered: boolean;
  name: string;
  terms?: Terms;
  terms_version: number;
  depositors: number;
  total_locked_ugnot: number;
  median_locked_ugnot: number;
  leakage: { total_paid_ugnot: number; total_refunded_ugnot: number; refunded_beyond_own_payments_ugnot: number; net_collectors: number; provenance: string } | null;
  chain_totals?: { height: number; storage_bytes: number; deposit_ugnot: number; reconciliation: "match" | "drift"; drift_ugnot: number };
  grade: string;
  score: number;
  confidence: number;
  findings: Finding[] | null;
  reclaims: number;
}
export interface LeaderRow { realm: string; grade: string; score: number; confidence: number; registered: boolean; total_locked_ugnot: number; depositors: number }
export interface Stats {
  as_of_height: number;
  total_locked_ugnot: number;
  depositors: number;
  realms_with_deposits: number;
  realms_graded: number;
  realms_registered: number;
  reclaimed_est_bytes: number;
  reclaimed_ugnot: number;
  reclaims: number;
}
export interface Reclaimable { height: number; provenance: "chain-query"; realms: { realm: string; records: number; est_bytes: number }[] }
export type AlertKind = "foreign_release" | "expiring" | "terms_changed" | "grade_dropped";
export interface AlertRequest { address: string; channel: "telegram" | "discord" | "email" | "webhook"; target: string; kinds?: AlertKind[] }

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Client for the Reclaim API (services/api). */
export class ReclaimApi {
  constructor(private base: string, private fetcher: typeof fetch = globalThis.fetch.bind(globalThis)) {
    this.base = base.replace(/\/$/, "");
  }

  private async get<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetcher(this.base + path, init);
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, (body as { error?: string } | null)?.error ?? res.statusText);
    return body as T;
  }

  stats() { return this.get<Stats>("/v1/stats"); }
  address(addr: string) { return this.get<AddressScan>(`/v1/address/${encodeURIComponent(addr)}`); }
  reclaimable(addr: string) { return this.get<Reclaimable>(`/v1/address/${encodeURIComponent(addr)}/reclaimable`); }
  realm(path: string) { return this.get<RealmReport>(`/v1/realm/${path}`); }
  index(limit = 200) { return this.get<{ realms: LeaderRow[] }>(`/v1/index?limit=${limit}`); }
  badgeUrl(path: string) { return `${this.base}/v1/badge/${path}.svg`; }
  source(path: string) { return this.fetcher(`${this.base}/v1/source/${path}`).then((r) => r.text()); }
  subscribe(req: AlertRequest) {
    return this.get<{ id: string; note: string }>("/v1/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
  }
  unsubscribe(id: string) { return this.get<null>(`/v1/alerts/${encodeURIComponent(id)}`, { method: "DELETE" }); }
}
