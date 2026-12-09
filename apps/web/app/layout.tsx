import type { Metadata } from "next";
import Link from "next/link";
import "@reclaim/ui/styles.css";

export const metadata: Metadata = {
  title: "Reclaim: get your gno.land storage deposits back",
  description: "See where your storage deposits are locked, which realms treat them fairly, and reclaim what is yours.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="wrap">
          <nav className="nav" aria-label="Main">
            <Link href="/" className="brand">Reclaim</Link>
            <Link href="/leaderboard">Fairness index</Link>
            <Link href="/guard">Deposit Guard</Link>
            <Link href="/learn">How deposits work</Link>
            <Link href="/dev">For builders</Link>
            <Link href="/alerts">Alerts</Link>
          </nav>
          <main>{children}</main>
          <footer>
            Every number on this site says where it came from: read from the chain, summed from on-chain events, an estimate, or a dry run.
            Reclaim never holds your keys or your tokens.
          </footer>
        </div>
      </body>
    </html>
  );
}
