/** Page transitions: a 200ms crossfade. Pure CSS, so pages are visible before any script runs. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-fade">{children}</div>;
}
