import type { Msg } from "./msgs.js";

// Adena wallet adapter. Shapes follow Adena's injected `window.adena` API
// (AddEstablish, GetAccount, DoContract). Reclaim never sees keys.

interface AdenaResponse<T> { status: "success" | "failure"; code: number; type: string; message: string; data: T }
interface AdenaApi {
  AddEstablish(name: string): Promise<AdenaResponse<unknown>>;
  GetAccount(): Promise<AdenaResponse<{ address: string; chainId: string; coins: string; publicKey?: { "@type": string; value: string } | null }>>;
  DoContract(req: { messages: Msg[]; gasFee: number; gasWanted: number; memo?: string }): Promise<AdenaResponse<{ hash: string; height: string }>>;
  SwitchNetwork?(chainId: string): Promise<AdenaResponse<unknown>>;
  AddNetwork?(req: { chainId: string; chainName: string; rpcUrl: string }): Promise<AdenaResponse<unknown>>;
}

/** The network the site expects Adena to be on. */
export interface WalletNetwork { chainId: string; rpcUrl: string; chainName?: string }

/** Adena's own errors are terse; say what the user can do about them. */
function explain(message: string, net?: WalletNetwork): string {
  if (/timed out|timeout|network/i.test(message)) {
    const where = net ? ` Reclaim uses chain "${net.chainId}" at ${net.rpcUrl}.` : "";
    return `Adena couldn't reach its network.${where} Open Adena, pick that network, and try again.`;
  }
  return message;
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

  /**
   * Connects, then (when `net` is given) asks Adena to switch to that network,
   * adding it first if Adena doesn't know it. Adena asks the user to approve both.
   */
  async connect(appName = "Reclaim", net?: WalletNetwork): Promise<{ address: string; chainId: string; publicKey: Uint8Array | null }> {
    const est = await this.api.AddEstablish(appName);
    if (est.status !== "success" && est.type !== "ALREADY_CONNECTED") throw new Error(explain(est.message || "connection refused", net));
    if (net) await this.useNetwork(net);
    const acc = await this.api.GetAccount();
    if (acc.status !== "success") throw new Error(explain(acc.message || "could not read account", net));
    // publicKey is null until the account has signed once on this chain.
    const pk = acc.data.publicKey?.value;
    return { address: acc.data.address, chainId: acc.data.chainId, publicKey: pk ? Uint8Array.from(atob(pk), (c) => c.charCodeAt(0)) : null };
  }

  /** Best effort: wallets without these calls are left on their current network. */
  private async useNetwork(net: WalletNetwork) {
    if (!this.api.SwitchNetwork) return;
    let r = await this.api.SwitchNetwork(net.chainId);
    if (r.status === "success" || r.type === "REDUNDANT_CHANGE_REQUEST") return;
    if (r.type === "UNADDED_NETWORK" && this.api.AddNetwork) {
      const add = await this.api.AddNetwork({ chainId: net.chainId, chainName: net.chainName ?? net.chainId, rpcUrl: net.rpcUrl });
      if (add.status !== "success") throw new Error(explain(add.message || "network not added", net));
      r = await this.api.SwitchNetwork(net.chainId);
      if (r.status === "success" || r.type === "REDUNDANT_CHANGE_REQUEST") return;
    }
    throw new Error(explain(r.message || `switch Adena to ${net.chainId} and try again`, net));
  }

  /** Signs and broadcasts. The user sees and approves every message in Adena. */
  async send(messages: Msg[], opts: { gasWanted?: number; gasFee?: number; memo?: string } = {}) {
    const r = await this.api.DoContract({ messages, gasWanted: opts.gasWanted ?? 10_000_000, gasFee: opts.gasFee ?? 1_000_000, memo: opts.memo });
    if (r.status !== "success") throw new Error(r.message || "transaction failed");
    return r.data;
  }
}
