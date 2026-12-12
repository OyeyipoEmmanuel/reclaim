"use client";
import { useEffect, useState } from "react";

/** Sticky table of contents (desktop only). The current chapter gets a black bar. */
export function Toc({ items }: { items: { id: string; title: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const obs = new IntersectionObserver(
      (es) => {
        const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    items.forEach((i) => {
      const el = document.getElementById(i.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [items]);

  return (
    <nav aria-label="On this page" className="hidden lg:block">
      <div className="sticky top-24">
        <p className="font-mono text-micro uppercase text-smoke">On this page</p>
        <ol className="mt-4 list-none space-y-1 border-l border-ash-light p-0">
          {items.map((i) => (
            <li key={i.id}>
              <a
                href={`#${i.id}`}
                aria-current={active === i.id ? "true" : undefined}
                className={`-ml-px block border-l-2 py-1.5 pl-4 text-ui transition-colors duration-150 ${active === i.id ? "border-black font-bold text-black" : "border-transparent text-smoke hover:text-black"}`}
              >
                {i.title}
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
