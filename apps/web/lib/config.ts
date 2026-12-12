export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "http://localhost:26657";
export const REGISTRY = process.env.NEXT_PUBLIC_REGISTRY ?? "gno.land/r/nym-deleo123/reclaim/registry";
export const CHAIN_ID = process.env.NEXT_PUBLIC_CHAIN_ID ?? "dev";
export const ADDR_RE = /^g1[02-9ac-hj-np-z]{38}$/;
export const PATH_RE = /^gno\.land\/[rp]\/[a-zA-Z0-9_./~\-]+$/;
export const WALLET_NETWORK = { chainId: CHAIN_ID, rpcUrl: RPC_URL, chainName: CHAIN_ID === "dev" ? "Reclaim local" : CHAIN_ID };
