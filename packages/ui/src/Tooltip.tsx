"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { provenanceLabel, type Provenance } from "@reclaim/sdk";

/**
 * A small ⓘ that explains a number. Opens on hover, on focus and on tap; Escape closes it.
 * Works with the keyboard: the trigger is a real button described by the tip.
 */
export function Tooltip({ children, label = "How this is calculated", className = "", align = "center" }: { children: ReactNode; label?: string; className?: string; align?: "center" | "start" | "end" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const pos = { center: "left-1/2 -translate-x-1/2", start: "left-0", end: "right-0" }[align];
  return (
    <span ref={ref} className={`relative inline-flex align-middle ${className}`} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[12px] leading-none text-muted transition-colors duration-150 hover:text-fg"
      >
        ⓘ
      </button>
      <span
        id={id}
        role="tooltip"
        hidden={!open}
        className={`absolute bottom-full z-50 mb-2 w-max max-w-[280px] rounded bg-black px-3 py-2 text-left font-mono text-[12px] font-normal normal-case leading-[1.5] tracking-normal text-white shadow-none ${pos}`}
        style={{ outline: "1px solid var(--smoke)" }}
      >
        {children}
      </span>
    </span>
  );
}

/** The provenance of a number, as a tooltip. Every on-chain number on the site carries one. */
export function Source({ p, children, align }: { p: Provenance; children?: ReactNode; align?: "center" | "start" | "end" }) {
  return (
    <Tooltip label={`Source: ${provenanceLabel[p]}`} align={align}>
      <span className="block text-ash-light">{provenanceLabel[p]}.</span>
      {children && <span className="mt-1 block">{children}</span>}
    </Tooltip>
  );
}
