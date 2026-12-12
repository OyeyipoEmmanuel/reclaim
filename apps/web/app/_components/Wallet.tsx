"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AdenaWallet, shortAddr } from "@reclaim/sdk";
import { buttonClass, useToast, type Tone } from "@reclaim/ui";
import { WALLET_NETWORK } from "@/lib/config";

type Ctx = { address: string | null; connecting: boolean; connect: () => Promise<string | null> };
const WalletCtx = createContext<Ctx>({ address: null, connecting: false, connect: async () => null });

/** Remembers the connected Adena address for this tab. Reclaim never sees keys. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const toast = useToast();

  useEffect(() => {
    setAddress(sessionStorage.getItem("reclaim:addr"));
  }, []);

  const connect = useCallback(async () => {
    const w = AdenaWallet.detect();
    if (!w) {
      toast(
        <>
          Adena wallet not found. Install it from{" "}
          <a href="https://adena.app" target="_blank" rel="noreferrer" className="underline">
            adena.app
          </a>
          , then reload.
        </>,
      );
      return null;
    }
    setConnecting(true);
    try {
      const me = await w.connect("Reclaim", WALLET_NETWORK);
      setAddress(me.address);
      sessionStorage.setItem("reclaim:addr", me.address);
      return me.address;
    } catch (e) {
      toast(`Wallet: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      setConnecting(false);
    }
  }, [toast]);

  return <WalletCtx.Provider value={{ address, connecting, connect }}>{children}</WalletCtx.Provider>;
}

export const useWallet = () => useContext(WalletCtx);

/** "Connect wallet" → connects Adena, then opens that address's scan. */
export function ConnectButton({ tone = "dark", className = "", onDone }: { tone?: Tone; className?: string; onDone?: () => void }) {
  const { address, connecting, connect } = useWallet();
  const router = useRouter();
  return (
    <button
      type="button"
      className={buttonClass({ tone, variant: "primary", size: "sm", className })}
      aria-busy={connecting || undefined}
      onClick={async () => {
        const a = address ?? (await connect());
        if (a) {
          onDone?.();
          router.push(`/address/${a}`);
        }
      }}
    >
      {connecting ? "Connecting…" : address ? <span className="font-mono font-normal">{shortAddr(address)}</span> : "Connect wallet"}
    </button>
  );
}

/** The quiet "or connect wallet" link under the hero input. */
export function ConnectLink() {
  const { connect, connecting } = useWallet();
  const router = useRouter();
  return (
    <button
      type="button"
      className="link-draw text-ui text-white"
      onClick={async () => {
        const a = await connect();
        if (a) router.push(`/address/${a}`);
      }}
    >
      {connecting ? "Connecting…" : "or connect wallet"}
    </button>
  );
}
