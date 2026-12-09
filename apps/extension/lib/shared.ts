export const DEFAULT_RPC: Record<string, string> = {
  dev: "http://localhost:26657",
  tendermint_test: "http://localhost:26657",
};
export const MSG_SOURCE = "reclaim-deposit-guard";
export interface GuardSettings { enabled: boolean; rpc: Record<string, string> }
export const DEFAULT_SETTINGS: GuardSettings = { enabled: true, rpc: DEFAULT_RPC };
