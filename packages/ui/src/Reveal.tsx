"use client";
import { motion, useReducedMotion, type Variants } from "motion/react";
import type { ReactNode } from "react";

export const EASE = [0.22, 1, 0.36, 1] as const;

const parent: Variants = { hidden: {}, shown: { transition: { staggerChildren: 0.06 } } };
const child: Variants = {
  hidden: { opacity: 0, y: 12 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};
const childReduced: Variants = { hidden: { opacity: 0 }, shown: { opacity: 1, transition: { duration: 0.1 } } };

/** Section reveal: children fade in and rise 12px, 60ms apart, once, when 20% is in view. */
export function Reveal({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "ul" | "ol" }) {
  const M = as === "ul" ? motion.ul : as === "ol" ? motion.ol : motion.div;
  return (
    <M className={className} variants={parent} initial="hidden" whileInView="shown" viewport={{ once: true, amount: 0.2 }}>
      {children}
    </M>
  );
}

export function RevealItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const reduce = useReducedMotion();
  const M = as === "li" ? motion.li : motion.div;
  return (
    <M className={className} variants={reduce ? childReduced : child}>
      {children}
    </M>
  );
}
