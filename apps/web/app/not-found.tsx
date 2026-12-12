import { ButtonLink, LogoMark, Section } from "@reclaim/ui";

export default function NotFound() {
  return (
    <Section tone="light" label="Not found">
      <div className="flex flex-col items-start">
        <LogoMark size={56} className="text-black" />
        <p className="mt-10 font-mono text-micro uppercase text-smoke">404</p>
        <h1 className="mt-2 text-display text-black">Nothing here.</h1>
        <p className="mt-4 max-w-read text-lead text-smoke">That page or address doesn&apos;t exist. Check it for typos, or start a new scan.</p>
        <ButtonLink href="/" className="mt-10">
          Back to the start
        </ButtonLink>
      </div>
    </Section>
  );
}
