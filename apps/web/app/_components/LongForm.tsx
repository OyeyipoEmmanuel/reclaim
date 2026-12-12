import type { ReactNode } from "react";
import { Container, Eyebrow } from "@reclaim/ui";
import { Toc } from "./Toc";

export type Chapter = { id: string; title: string; body: ReactNode };

/** Long-form page: black title band, then a 680px reading column with a sticky table of contents on desktop. */
export function LongForm({ eyebrow, title, lead, chapters }: { eyebrow: string; title: string; lead: string; chapters: Chapter[] }) {
  return (
    <>
      <section className="tone-dark">
        <Container className="pb-14 pt-12 md:pb-20 md:pt-20">
          <Eyebrow>{eyebrow}</Eyebrow>
          <h1 className="mt-3 max-w-[800px] text-display text-white">{title}</h1>
          <p className="mt-6 max-w-read text-lead text-ash-light">{lead}</p>
        </Container>
      </section>
      <section className="tone-light">
        <Container className="grid gap-12 py-14 md:py-20 lg:grid-cols-[220px_minmax(0,680px)] lg:justify-between lg:gap-16">
          <Toc items={chapters.map((c) => ({ id: c.id, title: c.title }))} />
          <article className="prose min-w-0 max-w-read">
            {chapters.map((c, i) => (
              <section key={c.id} id={c.id} className={`scroll-mt-24 ${i > 0 ? "mt-16 border-t border-ash-light pt-12" : ""}`} aria-labelledby={`${c.id}-h`}>
                <p className="font-mono text-micro uppercase text-smoke">{String(i + 1).padStart(2, "0")}</p>
                <h2 id={`${c.id}-h`} className="mt-2 text-h2 text-black">
                  {c.title}
                </h2>
                <div className="mt-6 space-y-5 text-body text-black">{c.body}</div>
              </section>
            ))}
          </article>
        </Container>
      </section>
    </>
  );
}
