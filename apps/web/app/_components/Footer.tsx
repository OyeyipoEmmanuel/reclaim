import Link from "next/link";
import { Container, Logo } from "@reclaim/ui";

const cols = [
  {
    title: "Product",
    links: [
      { href: "/#scan", label: "Scan an address" },
      { href: "/realms", label: "Fair Realm Index" },
      { href: "/guard", label: "Deposit Guard" },
      { href: "/alerts", label: "Alerts" },
    ],
  },
  {
    title: "Build",
    links: [
      { href: "/developers", label: "Developers" },
      { href: "/learn", label: "How deposits work" },
      { href: "https://github.com/OyeyipoEmmanuel/reclaim", label: "Source on GitHub" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="tone-dark border-t border-smoke py-16 md:py-20">
      <Container className="grid gap-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-[360px] text-ui text-ash-light">See where your storage deposits are locked, stop others taking them, and get them back.</p>
          <p className="mt-8 font-mono text-[13px] text-ash">Built for Gno.land. Not affiliated with Gno.land.</p>
          <p className="mt-1 font-mono text-[13px] text-ash">Reclaim never holds your keys or your tokens.</p>
        </div>
        {cols.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className="font-mono text-micro uppercase text-ash">{c.title}</p>
            <ul className="mt-4 space-y-2.5">
              {c.links.map((l) => (
                <li key={l.href}>
                  {l.href.startsWith("http") ? (
                    <a href={l.href} className="link-draw text-ui text-ash-light hover:text-white" target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href} className="link-draw text-ui text-ash-light hover:text-white">
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </Container>
    </footer>
  );
}
