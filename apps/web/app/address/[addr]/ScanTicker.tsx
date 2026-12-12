"use client";
import { useTicker } from "@reclaim/ui";

export function ScanTicker() {
  const step = useTicker(true);
  return (
    <p aria-live="polite" className="mt-3 font-mono text-[13px] text-ash-light">
      {step}
    </p>
  );
}
