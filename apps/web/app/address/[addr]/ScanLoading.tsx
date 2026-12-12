import { Container, Skeleton } from "@reclaim/ui";
import { ScanTicker } from "./ScanTicker";

/** Shown while the scan loads: the header strip's shape, a sweep line and the real scan steps. */
export function ScanLoading() {
  return (
    <>
      <section className="tone-dark">
        <Container className="pb-14 pt-10 md:pb-20 md:pt-14">
          <Skeleton w={110} h={12} />
          <Skeleton w="min(520px, 90%)" h={18} className="mt-3" />
          <Skeleton w="min(420px, 80%)" h={64} className="mt-8" />
          <div className="relative mt-10 h-px w-full overflow-hidden bg-smoke">
            <span className="sweep absolute inset-y-0 left-0 w-2/5 bg-white" />
          </div>
          <ScanTicker />
        </Container>
      </section>
      <section className="tone-light py-12 md:py-20">
        <Container>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-ash-light py-4">
              <Skeleton w={18} h={18} />
              <Skeleton w="38%" h={14} />
              <Skeleton w={90} h={22} className="ml-auto" />
            </div>
          ))}
        </Container>
      </section>
    </>
  );
}
