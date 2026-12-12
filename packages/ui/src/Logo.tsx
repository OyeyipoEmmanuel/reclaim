"use client";
import { motion, useAnimationControls, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

const REPLAY = "reclaim:logo-replay";
const spring = { type: "spring", stiffness: 500, damping: 30 } as const;

/** Replays the logo's "block comes back" motion, e.g. after a successful reclaim. */
export function replayLogo() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REPLAY));
}

/**
 * The mark: a container open at its top-right corner, and the block that returns to it.
 * Uses currentColor, so it works on black and on white.
 */
export function LogoMark({ size = 28, animate = true, className, title, replay = 0 }: { size?: number; animate?: boolean; className?: string; title?: string; replay?: number }) {
  const controls = useAnimationControls();
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!animate) return;
    const play = () => {
      if (reduce) {
        controls.set({ x: 0, y: 0, opacity: 1 });
        return;
      }
      controls.set({ x: 5, y: -5, opacity: 0 });
      void controls.start({ x: 0, y: 0, opacity: 1, transition: { ...spring, opacity: { duration: 0.12 } } });
    };
    play();
    window.addEventListener(REPLAY, play);
    return () => window.removeEventListener(REPLAY, play);
  }, [animate, reduce, controls, replay]);

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      data-logo-mark
    >
      <path d="M17 5H5v22h22V15" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" />
      <motion.g animate={controls} initial={animate && !reduce ? { x: 5, y: -5, opacity: 0 } : false}>
        <rect x="20" y="3" width="9" height="9" fill="currentColor" />
      </motion.g>
    </svg>
  );
}

/** Mark + "reclaim" wordmark. Hovering replays the mark. */
export function Logo({ size = 26, className = "" }: { size?: number; className?: string }) {
  const [n, setN] = useState(0);
  return (
    <span className={`inline-flex items-center gap-2 ${className}`} onMouseEnter={() => setN((x) => x + 1)}>
      <LogoMark size={size} replay={n} />
      <span
        className="font-sans font-extrabold leading-none"
        style={{ fontSize: Math.round(size * 0.86), letterSpacing: "-0.04em", transform: "translateY(-1px)" }}
      >
        reclaim
      </span>
    </span>
  );
}
