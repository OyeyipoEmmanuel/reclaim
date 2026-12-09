import type { Msg } from "./msgs.js";

// Adena wallet adapter. Shapes follow Adena's injected `window.adena` API
// (AddEstablish, GetAccount, DoContract). Reclaim never sees keys.

interface AdenaResponse<T> { status: "success" | "failure"; code: number; type: string; message: string; data: T }
interface AdenaApi {
  AddEstablish(name: string): Promise<AdenaResponse<unknown>>;
  GetAccount(): Promise<AdenaResponse<{ address: string; chainId: string; coins: string; publicKey?: { "@type": string; value: string } | null }>>;
  DoContract(req: { messages: Msg[]; gasFee: number; gasWanted: number; memo?: string }): Promise<AdenaResponse<{ hash: string; height: string }>>;
}

export function getAdena(): AdenaApi | null {
  const w = globalThis as unknown as { adena?: AdenaApi };
  return w.adena ?? null;
}

export class AdenaWallet {
  constructor(private api: AdenaApi) {}

  static detect(): AdenaWallet | null {
    const a = getAdena();
    return a ? new AdenaWallet(a) : null;
  }

  async connect(appName = "Reclaim"): Promise<{ address: string; chainId: string; publicKey: Uint8Array | null }> {
    const est = await this.api.AddEstablish(appName);
    if (est.status !== "success" && est.type !== "ALREADY_CONNECTED") throw new Error(est.message || "connection refused");
    const acc = await this.api.GetAccount();
    if (acc.status !== "success") throw new Error(acc.message || "could not read account");
    // publicKey is null until the account has signed once on this chain.
    const pk = acc.data.publicKey?.value;
    return { address: acc.data.address, chainId: acc.data.chainId, publicKey: pk ? Uint8Array.from(atob(pk), (c) => c.charCodeAt(0)) : null };
  }

  /** Signs and broadcasts. The user sees and approves every message in Adena. */
  async send(messages: Msg[], opts: { gasWanted?: number; gasFee?: number; memo?: string } = {}) {
    const r = await this.api.DoContract({ messages, gasWanted: opts.gasWanted ?? 10_000_000, gasFee: opts.gasFee ?? 1_000_000, memo: opts.memo });
    if (r.status !== "success") throw new Error(r.message || "transaction failed");
    return r.data;
  }
}
