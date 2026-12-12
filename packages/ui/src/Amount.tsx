"use client";
import { AnimatePresence, animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { formatGnot, type Provenance } from "@reclaim/sdk";
import { Source } from "./Tooltip";

const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** "1,234.5678" for a ugnot amount, with exactly `frac` decimals. */
function fixed(ugnot: number, frac: number) {
  const v = (ugnot / 1e6).toFixed(frac);
  const [w, f] = v.split(".");
  return f ? `${group(w)}.${f}` : group(w);
}

/** The final text, trimmed like formatGnot but capped at `decimals`. */
export function gnotText(ugnot: number | bigint | string, decimals = 4) {
  return formatGnot(ugnot, decimals).replace(/ GNOT$/, "");
}

const intFormat = (n: number) => Math.round(n).toLocaleString("en-US");

/** A number that counts up once when it scrolls into view. Tabular figures. Without `format` it shows a whole number. */
export function CountUp({ value, format = intFormat, duration = 0.7, className = "" }: { value: number; format?: (n: number) => string; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const reduce = useReducedMotion();
  const [n, setN] = useState<number | null>(null);
  const from = useRef(0);

  useEffect(() => {
    if (!seen) return;
    if (reduce) {
      setN(value);
      return;
    }
    const c = animate(from.current, value, { duration, ease: "easeOut", onUpdate: (v) => setN(v) });
    from.current = value;
    return () => c.stop();
  }, [seen, value, reduce, duration]);

  // Server render and first paint show the final value, so the number is right without JS.
  return (
    <span ref={ref} className={`tnum ${className}`}>
      {format(n === null ? value : n)}
    </span>
  );
}

/**
 * A GNOT amount. Mono, tabular figures, optional count-up, and the ⓘ that says where it came from.
 * `approx` prefixes "~" for estimates.
 */
export function Amount({
  ugnot,
  p,
  how,
  decimals = 4,
  countUp = false,
  unit = true,
  approx = false,
  className = "",
  unitClassName = "",
}: {
  ugnot: number | bigint | string;
  p?: Provenance;
  how?: ReactNode;
  decimals?: number;
  countUp?: boolean;
  unit?: boolean;
  approx?: boolean;
  className?: string;
  unitClassName?: string;
}) {
  const final = gnotText(ugnot, decimals);
  const frac = final.includes(".") ? final.split(".")[1].length : 0;
  const num = Number(ugnot);
  return (
    <span className={`inline-flex items-baseline gap-[0.3em] whitespace-nowrap font-mono tnum ${className}`}>
      <span>
        {approx && "~"}
        {countUp ? <CountUp value={num} format={(n) => (Math.abs(n - num) < 0.5 ? final : fixed(n, frac))} /> : final}
      </span>
      {unit && <span className={`text-[0.62em] font-normal tracking-normal text-dim ${unitClassName}`}>GNOT</span>}
      {p && (
        <span className="self-center text-[17px] leading-none">
          <Source p={p}>{how}</Source>
        </span>
      )}
    </span>
  );
}

/** Digits roll vertically when the value changes (for live totals such as the reclaim button). */
export function RollingText({ text, className = "" }: { text: string; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={`inline-flex overflow-hidden tnum ${className}`} aria-label={text}>
      {text.split("").map((ch, i) => (
        <span key={i} className="relative inline-block" aria-hidden>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={ch}
              className="inline-block"
              initial={reduce ? { opacity: 0 } : { y: "-100%" }}
              animate={reduce ? { opacity: 1 } : { y: "0%" }}
              exit={reduce ? { opacity: 0 } : { y: "100%" }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {ch === " " ? " " : ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}
