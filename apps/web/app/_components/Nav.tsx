"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { Container, Logo } from "@reclaim/ui";
import { ConnectButton } from "./Wallet";

export const LINKS = [
  { href: "/#scan", label: "Scan", match: "/address" },
  { href: "/realms", label: "Realms", match: "/realm" },
  { href: "/guard", label: "Guard", match: "/guard" },
  { href: "/developers", label: "Developers", match: "/developers" },
  { href: "/learn", label: "Learn", match: "/learn" },
];

export function Nav() {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open]);

  return (
    <header className={`tone-dark sticky top-0 z-50 border-b transition-colors duration-200 ${scrolled || open ? "border-smoke" : "border-transparent"}`}>
      <Container className="flex h-16 items-center justify-between gap-6">
        <Link href="/" aria-label="Reclaim, home" className="text-white">
          <Logo />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) => {
            const on = path.startsWith(l.match);
            return (
              <Link key={l.label} href={l.href} aria-current={on ? "page" : undefined} className={`link-draw text-ui ${on ? "text-white" : "text-ash-light hover:text-white"}`} style={on ? { backgroundSize: "100% 1px" } : undefined}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden md:block">
          <ConnectButton />
        </div>
        <button
          type="button"
          className="relative -mr-2 h-11 w-11 md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden className="absolute left-1/2 top-1/2 block h-[2px] w-6 -translate-x-1/2 bg-white transition-transform duration-200" style={{ transform: `translate(-50%, ${open ? "-50%" : "-5px"}) rotate(${open ? 45 : 0}deg)` }} />
          <span aria-hidden className="absolute left-1/2 top-1/2 block h-[2px] w-6 -translate-x-1/2 bg-white transition-transform duration-200" style={{ transform: `translate(-50%, ${open ? "-50%" : "3px"}) rotate(${open ? -45 : 0}deg)` }} />
        </button>
      </Container>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="tone-dark fixed inset-x-0 bottom-0 top-16 z-50 overflow-y-auto md:hidden"
          >
            <Container className="flex flex-col gap-1 pb-10 pt-6">
              <nav aria-label="Main (mobile)" className="flex flex-col">
                {LINKS.map((l, i) => (
                  <motion.span key={l.label} initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
                    <Link href={l.href} onClick={() => setOpen(false)} className="block border-b border-smoke py-4 text-[32px] font-extrabold tracking-[-0.035em] text-white">
                      {l.label}
                    </Link>
                  </motion.span>
                ))}
              </nav>
              <div className="mt-8">
                <ConnectButton className="h-12 w-full text-ui" onDone={() => setOpen(false)} />
              </div>
            </Container>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
