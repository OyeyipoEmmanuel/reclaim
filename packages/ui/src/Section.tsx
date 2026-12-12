import type { ReactNode } from "react";

export type Tone = "dark" | "light";

/** Page-width column: 1120px max, 16px side padding on phones, 24px above. */
export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-page px-4 sm:px-6 ${className}`}>{children}</div>;
}

/** A full-width band in one tone. Black bands and white bands alternate down a page. */
export function Section({
  tone = "light",
  children,
  id,
  className = "",
  pad = "lg",
  label,
}: {
  tone?: Tone;
  children: ReactNode;
  id?: string;
  className?: string;
  pad?: "lg" | "md" | "sm" | "none";
  label?: string;
}) {
  const p = { lg: "py-16 md:py-28", md: "py-12 md:py-20", sm: "py-8 md:py-12", none: "" }[pad];
  return (
    <section id={id} aria-label={label} className={`tone-${tone} ${p} ${className}`}>
      <Container>{children}</Container>
    </section>
  );
}

/** Uppercase mono micro label. */
export function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`font-mono text-micro uppercase text-muted ${className}`}>{children}</p>;
}
