import { Eyebrow, Section } from "@reclaim/ui";
import { GuardForm } from "./GuardForm";

export const metadata = { title: "Deposit Guard" };

export default function Guard() {
  return (
    <>
      <Section tone="dark" pad="md" label="Deposit Guard">
        <Eyebrow>Deposit Guard</Eyebrow>
        <h1 className="mt-3 max-w-[760px] text-display text-white">Know what you lock before you sign.</h1>
        <p className="mt-6 max-w-read text-lead text-ash-light">
          A realm you call can call other realms, and each one can lock some of your GNOT. Paste a transaction and see every deposit it would lock, and whether
          you can get it back.
        </p>
      </Section>
      <Section tone="light" pad="md" label="Preview a transaction">
        <GuardForm />
      </Section>
      <Section tone="light" pad="md" label="Other ways to use it" className="border-t border-ash-light">
        <Eyebrow>Other ways to use it</Eyebrow>
        <dl className="mt-8 grid gap-10 md:grid-cols-3">
          <div>
            <dt className="text-h3 text-black">Browser extension</dt>
            <dd className="m-0 mt-2 text-ui text-smoke">Runs the same check on dapp pages before Adena asks you to sign.</dd>
          </div>
          <div>
            <dt className="text-h3 text-black">Command line</dt>
            <dd className="m-0 mt-2 text-ui text-smoke">
              <code className="font-mono text-[13px] text-black">reclaim simulate -- maketx call …</code> prints the same table.
            </dd>
          </div>
          <div>
            <dt className="text-h3 text-black">The limit</dt>
            <dd className="m-0 mt-2 text-ui text-smoke">Only plain function calls can be dry-run without a signature. Scripts and package uploads need a real signature to simulate.</dd>
          </div>
        </dl>
      </Section>
    </>
  );
}
