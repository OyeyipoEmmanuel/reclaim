import Link from "next/link";
import { LongForm } from "../_components/LongForm";
import { BytesCalculator, DeleteSimulator } from "./Calculators";

export const metadata = { title: "How storage deposits work" };

const GH = "https://github.com/OyeyipoEmmanuel/reclaim/blob/main/docs";

export default function Learn() {
  return (
    <LongForm
      eyebrow="Learn"
      title="How storage deposits work."
      lead="Five short ideas explain where your GNOT goes when you use a realm, and why it doesn't always come back to you."
      chapters={[
        {
          id: "writing",
          title: "Writing locks a deposit",
          body: (
            <>
              <p>When a transaction makes a realm store more bytes, whoever signs it pays a deposit for those bytes. The price per byte is a chain setting. The GNOT stays locked in the realm.</p>
              <BytesCalculator />
            </>
          ),
        },
        {
          id: "refunds",
          title: "Freeing bytes pays whoever signs",
          body: (
            <>
              <p>
                When a transaction makes a realm store fewer bytes, the realm pays back part of its deposit: its total deposit times the bytes freed, divided by its
                total storage.
              </p>
              <p>
                The refund goes to the <strong>signer of that transaction</strong>. The chain doesn&apos;t know who paid for those particular bytes.
              </p>
            </>
          ),
        },
        {
          id: "code-decides",
          title: "So the realm's code decides who gets it",
          body: (
            <>
              <p>If a moderator or admin can delete your post, profile or listing, they sign the delete and receive your refund. If nobody can delete it, your deposit is locked for good.</p>
              <p>A fair realm lets only you free your bytes, and lets moderators hide content instead of deleting it.</p>
              <DeleteSimulator />
            </>
          ),
        },
        {
          id: "other-realms",
          title: "Calls can lock deposits in other realms",
          body: (
            <p>
              A realm you call can call other realms, and every realm that grows charges you. <Link href="/guard">Deposit Guard</Link> shows all of them before you
              sign, and gnokey&apos;s <code className="font-mono text-[15px]">-max-deposit</code> flag caps the total.
            </p>
          ),
        },
        {
          id: "packages",
          title: "Package uploads are permanent",
          body: (
            <>
              <p>Code you upload can never be deleted, so its deposit never comes back.</p>
              <p className="text-ui text-smoke">
                Sources for each point, with links to the gno code, are in <a href={`${GH}/mechanics.md`}>docs/mechanics.md</a>.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
