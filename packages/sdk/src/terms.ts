import { humanDuration } from "./format.js";

/** Storage Terms as encoded by p/reclaim/terms Encode(). */
export interface Terms {
  version: number;
  owner_can_release: boolean;
  moderation_mode: "none" | "hide" | "evict-owner-release";
  eviction_window_s: number;
  expiry: "none" | "fixed" | "owner-set";
  default_ttl_s: number;
  grace_period_s: number;
  sweep_allowed: boolean;
  admin_can_delete: boolean;
  notes: string;
}

export function decodeTerms(v: unknown): Terms {
  const o = (typeof v === "string" ? JSON.parse(v) : v) as Record<string, unknown>;
  if (!o || typeof o !== "object") throw new Error("terms: not an object");
  const num = (k: string) => (typeof o[k] === "number" ? (o[k] as number) : 0);
  const bool = (k: string) => o[k] === true;
  const str = (k: string, d: string) => (typeof o[k] === "string" ? (o[k] as string) : d);
  return {
    version: num("version"),
    owner_can_release: bool("owner_can_release"),
    moderation_mode: str("moderation_mode", "none") as Terms["moderation_mode"],
    eviction_window_s: num("eviction_window_s"),
    expiry: str("expiry", "none") as Terms["expiry"],
    default_ttl_s: num("default_ttl_s"),
    grace_period_s: num("grace_period_s"),
    sweep_allowed: bool("sweep_allowed"),
    admin_can_delete: bool("admin_can_delete"),
    notes: str("notes", ""),
  };
}

/** Same rule as terms.IsFair() on chain. */
export function isFair(t: Terms): boolean {
  return t.owner_can_release && !t.admin_can_delete;
}

/** Plain-language lines for a terms card. */
export function describeTerms(t: Terms): string[] {
  const out: string[] = [];
  out.push(t.owner_can_release ? "You can delete your own data and get your deposit back." : "You cannot delete your own data.");
  out.push(t.admin_can_delete ? "Admins can delete your data. Whoever deletes it gets your deposit." : "Admins cannot delete your data.");
  switch (t.moderation_mode) {
    case "hide":
      out.push("Moderators can hide posts. Hidden posts keep their bytes, so the deposit stays yours.");
      break;
    case "evict-owner-release":
      out.push(`Moderators can evict posts. After eviction you have ${humanDuration(t.eviction_window_s)} to release it yourself.`);
      break;
    default:
      out.push("There is no moderation.");
  }
  if (t.expiry === "fixed") out.push(`Data expires after ${humanDuration(t.default_ttl_s)}.`);
  if (t.expiry === "owner-set") out.push("You choose when your data expires.");
  if (t.expiry !== "none") {
    out.push(`After expiry, only you can release it for ${humanDuration(t.grace_period_s)}.`);
    if (t.sweep_allowed) out.push("After that, anyone can clean it up and keep the deposit as a reward.");
  }
  if (t.notes) out.push(t.notes);
  return out;
}
