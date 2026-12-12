"use client";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import type { Tone } from "./Section";

const ADDR_RE = /^g1[02-9ac-hj-np-z]{38}$/;
const STEPS = ["reading events…", "matching realms…", "checking terms…"];

/** Cycles real scan steps while `active`, for the status ticker. */
export function useTicker(active: boolean, steps = STEPS, ms = 650) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active) return setI(0);
    const t = setInterval(() => setI((x) => (x + 1) % steps.length), ms);
    return () => clearInterval(t);
  }, [active, steps, ms]);
  return steps[i];
}

/** The 1px line that sweeps under an input while something is working. */
export function ScanLine({ active }: { active: boolean }) {
  return (
    <span aria-hidden className="absolute inset-x-0 -bottom-px h-px overflow-hidden">
      {active && <span className="sweep absolute inset-y-0 left-0 w-2/5 bg-current" />}
    </span>
  );
}

/**
 * The main action: paste a g1… address, press Scan. Shows a sweep line and a ticker while the scan page loads.
 */
export function AddressInput({ tone = "dark", autoFocus = false, size = "lg" }: { tone?: Tone; autoFocus?: boolean; size?: "lg" | "md" }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const step = useTicker(pending);
  const id = useId();

  const dark = tone === "dark";
  const h = size === "lg" ? "h-14 sm:h-16" : "h-12";
  return (
    <form
      noValidate
      className="w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const a = v.trim();
        if (!ADDR_RE.test(a)) return setErr("That doesn't look like a gno.land address. It starts with g1 and is 40 characters long.");
        start(() => router.push(`/address/${a}`));
      }}
    >
      <div className={`relative flex rounded border-2 ${dark ? "border-white bg-coal text-white" : "border-black bg-white text-black"}`}>
        <label htmlFor={id} className="sr-only">
          Your gno.land address
        </label>
        <input
          id={id}
          autoFocus={autoFocus}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          inputMode="text"
          placeholder="Paste a g1… address"
          value={v}
          aria-invalid={!!err}
          aria-describedby={err ? `${id}-err` : undefined}
          onChange={(e) => {
            setV(e.target.value);
            setErr("");
          }}
          className={`${h} min-w-0 flex-1 bg-transparent px-4 font-mono text-[15px] outline-none sm:px-5 sm:text-[16px] ${dark ? "placeholder:text-ash" : "placeholder:text-smoke"}`}
        />
        <button
          type="submit"
          disabled={pending}
          className={`${h} shrink-0 border-l-2 px-5 text-ui font-bold transition-colors duration-150 sm:px-8 ${
            dark ? "border-white bg-white text-black hover:bg-black hover:text-white" : "border-black bg-black text-white hover:bg-white hover:text-black"
          }`}
        >
          Scan
        </button>
        <ScanLine active={pending} />
      </div>
      <p aria-live="polite" className={`mt-2 min-h-[1.5em] font-mono text-[13px] ${dark ? "text-ash-light" : "text-smoke"}`}>
        {pending ? step : ""}
      </p>
      {err && (
        <p id={`${id}-err`} role="alert" className={`font-mono text-[13px] ${dark ? "text-white" : "text-black"}`}>
          {err}
        </p>
      )}
    </form>
  );
}
