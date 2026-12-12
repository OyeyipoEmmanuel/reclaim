import { Eyebrow, Section } from "@reclaim/ui";
import { api, load } from "@/lib/api";
import { LoadError } from "../_components/Retry";
import { RealmIndex } from "../_components/RealmTable";

export const metadata = { title: "Fair Realm Index" };

// Rendered per request (fetches are cached 15s), so a build never bakes in "API down".
export const dynamic = "force-dynamic";

export default async function Realms() {
  const res = await load(() => api.index(500));
  return (
    <>
      <Section tone="dark" pad="md" label="Fair Realm Index">
        <Eyebrow>Fair Realm Index</Eyebrow>
        <h1 className="mt-3 max-w-[760px] text-display text-white">Which realms let you keep your deposit.</h1>
        <p className="mt-6 max-w-read text-lead text-ash-light">
          Each realm is graded A–F on one question: can you free your own bytes and keep your own refund? Grades come from reading the realm&apos;s code and its
          refund history on chain.
        </p>
      </Section>
      <Section tone="light" pad="md" label="Realms">
        {res.ok ? <RealmIndex rows={res.data.realms} /> : <LoadError message={res.error} what="the index" />}
      </Section>
    </>
  );
}
