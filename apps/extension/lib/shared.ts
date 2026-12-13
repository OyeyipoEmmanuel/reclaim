export const DEFAULT_RPC: Record<string, string> = {
  dev: "http://localhost:26657",
  tendermint_test: "http://localhost:26657",
  // gno.land mainnet.
  "gnoland-1": "https://rpc.gno.land:443",
  // Onyx testnet. The official node (https://rpc.onyx.testnets.gno.land) was
  // timing out when this was set; this community node answers and allows
  // browser requests. Change it in the popup if it stops working.
  "onyx-1": "https://gno-onyx-rpc.bonynode.online",
};
export const MSG_SOURCE = "reclaim-deposit-guard";
export interface GuardSettings { enabled: boolean; rpc: Record<string, string> }
export const DEFAULT_SETTINGS: GuardSettings = { enabled: true, rpc: DEFAULT_RPC };
