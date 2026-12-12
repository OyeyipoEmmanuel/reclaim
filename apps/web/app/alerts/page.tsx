import { Eyebrow, Section } from "@reclaim/ui";
import { AlertForm } from "./AlertForm";

export const metadata = { title: "Alerts" };

export default function Alerts() {
  return (
    <>
      <Section tone="dark" pad="md" label="Alerts">
        <Eyebrow>Alerts</Eyebrow>
        <h1 className="mt-3 max-w-[760px] text-display text-white">Hear about it when it happens.</h1>
        <p className="mt-6 max-w-read text-lead text-ash-light">Get a message when someone takes your refund, your data is about to expire, or a realm changes its rules.</p>
      </Section>
      <Section tone="light" pad="md" label="Subscribe">
        <AlertForm />
      </Section>
    </>
  );
}
