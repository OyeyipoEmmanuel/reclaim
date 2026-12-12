"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useCallback, useContext, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Container } from "./Section";

const EASE = [0.22, 1, 0.36, 1] as const;

/* ---------- Accordion: plus/minus drawn with two lines; the vertical one rotates away ---------- */

export function Accordion({ items }: { items: { q: string; a: ReactNode }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const reduce = useReducedMotion();
  const base = useId();
  return (
    <div className="border-t border-line">
      {items.map((it, i) => {
        const isOpen = open === i;
        return (
          <div key={it.q} className="border-b border-line">
            <h3>
              <button
                type="button"
                id={`${base}-h${i}`}
                aria-expanded={isOpen}
                aria-controls={`${base}-p${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-center justify-between gap-6 py-6 text-left text-h3 text-fg"
              >
                {it.q}
                <span aria-hidden className="relative h-4 w-4 shrink-0">
                  <span className="absolute left-0 top-1/2 h-[2px] w-4 -translate-y-1/2 bg-current" />
                  <span
                    className="absolute left-1/2 top-0 h-4 w-[2px] -translate-x-1/2 bg-current transition-transform duration-200 ease-out"
                    style={{ transform: `translateX(-50%) rotate(${isOpen ? 90 : 0}deg)` }}
                  />
                </span>
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={`${base}-p${i}`}
                  role="region"
                  aria-labelledby={`${base}-h${i}`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.25, ease: EASE }}
                  className="overflow-hidden"
                >
                  <div className="max-w-read pb-6 text-body">{it.a}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Tabs: text tabs with an underline that slides ---------- */

export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { key: K; label: ReactNode; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function onKey(e: KeyboardEvent, i: number) {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const j = (i + d + items.length) % items.length;
    refs.current[j]?.focus();
    onChange(items[j].key);
  }
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-x-6 gap-y-2 border-b border-line">
      {items.map((t, i) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={`relative -mb-px pb-3 pt-1 text-ui transition-colors duration-150 ${on ? "font-bold text-fg" : "text-dim hover:text-fg"}`}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 font-mono text-[12px] text-muted">{t.count}</span>}
            {on && <motion.span layoutId={`${id}-u`} className="absolute inset-x-0 bottom-0 h-[2px] bg-fg" transition={{ duration: 0.25, ease: EASE }} />}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Sticky action bar ---------- */

export function StickyActionBar({ show, children, label = "Actions" }: { show: boolean; children: ReactNode; label?: string }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="region"
          aria-label={label}
          initial={reduce ? { opacity: 0 } : { y: "100%" }}
          animate={reduce ? { opacity: 1 } : { y: 0 }}
          exit={reduce ? { opacity: 0 } : { y: "100%" }}
          transition={{ duration: 0.3, ease: EASE }}
          className="tone-dark fixed inset-x-0 bottom-0 z-40 border-t border-smoke"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <Container className="flex min-h-[72px] flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">{children}</Container>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Toast: black, bottom-left, mono ---------- */

type ToastMsg = { id: number; text: ReactNode };
const ToastCtx = createContext<(text: ReactNode) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastMsg[]>([]);
  const reduce = useReducedMotion();
  const push = useCallback((text: ReactNode) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l.slice(-2), { id, text }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 6000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-4 right-4 z-[60] flex flex-col items-start gap-2 sm:right-auto sm:max-w-[420px]">
        <AnimatePresence>
          {list.map((t) => (
            <motion.div
              key={t.id}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="pointer-events-auto rounded border border-smoke bg-black px-4 py-3 font-mono text-[13px] leading-[1.5] text-white"
            >
              {t.text}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
