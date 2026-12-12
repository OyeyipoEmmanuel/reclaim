"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, Notice, type Tone } from "@reclaim/ui";

/** Error state with a retry that re-runs the server fetches for this page. */
export function LoadError({ message, tone = "light", what = "this" }: { message: string; tone?: Tone; what?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Notice
      kind="error"
      title={`Couldn't load ${what}`}
      action={
        <Button tone={tone} variant="secondary" size="sm" loading={pending} onClick={() => start(() => router.refresh())}>
          Try again
        </Button>
      }
    >
      <span className="font-mono text-[13px]">{message}</span>
    </Notice>
  );
}
