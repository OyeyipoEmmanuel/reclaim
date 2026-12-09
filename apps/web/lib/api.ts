import { ReclaimApi, ApiError } from "@reclaim/sdk";
import { API_URL } from "./config";

export const api = new ReclaimApi(API_URL, (input, init) => fetch(input, { ...init, next: { revalidate: 15 } } as RequestInit));

/** Server-side fetch that never throws: pages show a plain message instead. */
export async function load<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T; error: null } | { ok: false; data: null; error: string }> {
  try {
    return { ok: true, data: await fn(), error: null };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, data: null, error: e.status === 404 ? `Not found. (Is ${API_URL} the Reclaim API?)` : e.message };
    return { ok: false, data: null, error: `The Reclaim API is not reachable (${API_URL}).` };
  }
}
