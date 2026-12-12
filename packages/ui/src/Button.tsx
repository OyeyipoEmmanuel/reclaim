import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Tone } from "./Section";

type Variant = "primary" | "secondary";

// Hover inverts fill and text in 150ms. Every variant has a 2px border so nothing shifts on hover.
const styles: Record<Tone, Record<Variant, string>> = {
  dark: {
    primary: "bg-white text-black border-white hover:bg-black hover:text-white disabled:hover:bg-white disabled:hover:text-black",
    secondary: "bg-transparent text-white border-white hover:bg-white hover:text-black disabled:hover:bg-transparent disabled:hover:text-white",
  },
  light: {
    primary: "bg-black text-white border-black hover:bg-white hover:text-black disabled:hover:bg-black disabled:hover:text-white",
    secondary: "bg-transparent text-black border-black hover:bg-black hover:text-white disabled:hover:bg-transparent disabled:hover:text-black",
  },
};

const sizes = { md: "h-11 px-5 text-ui", lg: "h-14 px-7 text-[17px]", sm: "h-9 px-3 text-[14px]" };

export function buttonClass({ tone = "light", variant = "primary", size = "md", className = "" }: { tone?: Tone; variant?: Variant; size?: keyof typeof sizes; className?: string }) {
  return [
    "inline-flex items-center justify-center gap-2 rounded border-2 font-bold whitespace-nowrap select-none",
    "transition-colors duration-150 ease-out",
    "disabled:cursor-not-allowed disabled:opacity-40",
    sizes[size],
    styles[tone][variant],
    className,
  ].join(" ");
}

type Common = { tone?: Tone; variant?: Variant; size?: keyof typeof sizes; className?: string; children: ReactNode };

export function Button({
  tone,
  variant,
  size,
  className,
  loading,
  children,
  ...rest
}: Common & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} aria-busy={loading || undefined} disabled={rest.disabled || loading} className={buttonClass({ tone, variant, size, className })}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, tone, variant, size, className, children }: Common & { href: string }) {
  const cls = buttonClass({ tone, variant, size, className });
  if (/^https?:/.test(href)) {
    return (
      <a href={href} className={cls} target="_blank" rel="noreferrer">
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

/** Two squares trading places: a quiet, square "working" indicator. */
export function Spinner({ size = 12 }: { size?: number }) {
  return (
    <span aria-hidden className="relative inline-block" style={{ width: size, height: size }}>
      <span className="absolute inset-0 animate-spin border-2 border-current border-r-transparent" style={{ animationDuration: "0.8s" }} />
    </span>
  );
}
