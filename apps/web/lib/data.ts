import type { RealmReport } from "@reclaim/sdk";
import { describeTerms, decodeTerms, isFair } from "@reclaim/sdk";
import { api } from "./api";

/** Realm reports for several realms at once. Missing or failing ones are simply absent. */
export async function reportsFor(realms: string[]): Promise<Record<string, RealmReport>> {
  const uniq = [...new Set(realms)].slice(0, 40);
  const got = await Promise.all(uniq.map((r) => api.realm(r).catch(() => null)));
  const out: Record<string, RealmReport> = {};
  got.forEach((r, i) => {
    if (r) out[uniq[i]] = r;
  });
  return out;
}

/**
 * ugnot per byte this realm pays back right now. A refund is the realm's deposit × freed bytes / its storage,
 * so this ratio, read from chain state, turns an estimated byte count into an estimated refund.
 */
export function refundRate(rep?: RealmReport | null): number | null {
  const t = rep?.chain_totals;
  if (!t || t.storage_bytes <= 0) return null;
  return t.deposit_ugnot / t.storage_bytes;
}

/** "demo/fairbook" from "gno.land/r/nym-deleo123/reclaim/demo/fairbook": the part people recognise. */
export function shortRealm(path: string, segments = 2) {
  const parts = path.split("/");
  return parts.slice(-segments).join("/");
}

/** One plain sentence about a realm's terms, for tables. */
export function termsSummary(rep?: RealmReport | null): string {
  if (!rep) return "—";
  if (!rep.terms) return "Publishes no terms";
  const t = decodeTerms(rep.terms);
  if (isFair(t)) return t.expiry === "none" ? "Only you can delete your data" : "Only you can delete; data expires";
  return describeTerms(t)[0];
}

/** What a realm's terms mean for a depositor, in one line. */
export function meansForYou(rep: RealmReport): string {
  if (!rep.terms) return "This realm says nothing about who can delete your data. Assume someone else could take your refund.";
  const t = decodeTerms(rep.terms);
  if (isFair(t)) return "Your deposit stays yours here: nobody else can free your bytes and take the refund.";
  if (t.admin_can_delete) return "An admin can delete your data, and would receive your deposit when they do.";
  return "You cannot free your own bytes here, so your deposit may stay locked.";
}

export const DEMO_ADDRESS = process.env.NEXT_PUBLIC_DEMO_ADDRESS ?? "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
