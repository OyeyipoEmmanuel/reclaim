import Link from "next/link";
import { CodeBlock, FairBadgePreview } from "@reclaim/ui";
import { REGISTRY } from "@/lib/config";
import { LongForm } from "../_components/LongForm";

export const metadata = { title: "Developers" };

const GH = "https://github.com/OyeyipoEmmanuel/reclaim";

const store = `import (
  "gno.land/p/nym-deleo123/reclaim/owned"
  "gno.land/p/nym-deleo123/reclaim/terms"
)

var posts = owned.New(terms.Fair())

func AddPost(cur realm, body string) string {
  return posts.Put(cur.Previous().Address(), "", body)
}

// Only the owner can free their bytes, so only the owner gets the refund.
func Release(cur realm, id string) {
  posts.Release(cur.Previous().Address(), id)
}`;

const register = `func RegisterWithReclaim(cur realm) {
  registry.Register(cross(cur), "My board", "Posts you can take back",
    posts.Terms(),
    func(user address, max int) (int, int64) { return posts.ReleaseN(user, max) },
    func(user address) (int, int64) { return posts.CountOwnedBy(user), posts.EstimatedBytes(user) },
  )
}`;

const lint = `reclaim lint ./r/myrealm                            # plain text
reclaim lint -format sarif ./r/... > reclaim.sarif  # for code scanning
reclaim estimate ./r/myrealm                        # bytes per call, and how to shrink them`;

const ci = `- uses: OyeyipoEmmanuel/reclaim/.github/actions/reclaim-lint@main
  with:
    paths: ./r/...`;

export default function Developers() {
  return (
    <LongForm
      eyebrow="Developers"
      title="Build realms that treat deposits fairly."
      lead="Four steps: store data with an owner, publish your terms, register for one-click reclaim, and lint before you deploy."
      chapters={[
        {
          id: "owned",
          title: "Store user data with an owner",
          body: (
            <>
              <p>
                <code className="font-mono text-[15px]">p/reclaim/owned</code> records who wrote each item. Only that address can release it. Moderators can hide;
                hidden data keeps its bytes, so the deposit stays with the owner.
              </p>
              <CodeBlock title="board.gno" code={store} />
            </>
          ),
        },
        {
          id: "terms",
          title: "Publish your terms",
          body: (
            <p>
              <code className="font-mono text-[15px]">p/reclaim/terms</code> describes, in a form wallets and this site can read, who can delete data, whether it
              expires, and what moderators can do. Changing terms keeps a history: old records stay under the terms they were written with.
            </p>
          ),
        },
        {
          id: "register",
          title: "Register for one-click reclaim",
          body: (
            <>
              <p>
                Users can then reclaim from your realm, and from every other registered realm, in one transaction through{" "}
                <code className="break-all font-mono text-[15px]">{REGISTRY}</code>.
              </p>
              <CodeBlock title="board.gno" code={register} />
            </>
          ),
        },
        {
          id: "lint",
          title: "Lint before you deploy",
          body: (
            <>
              <p>The linter finds refund capture by moderators or admins, unbounded writes, and data users can&apos;t delete. The same checks grade realms in the <Link href="/realms">Fair Realm Index</Link>.</p>
              <CodeBlock title="Terminal" code={lint} />
              <p>In GitHub Actions:</p>
              <CodeBlock title=".github/workflows/lint.yml" code={ci} />
            </>
          ),
        },
        {
          id: "badge",
          title: "Show it",
          body: (
            <>
              <p>Every realm page has a badge for your README.</p>
              <div className="not-prose rounded bg-black p-6">
                <FairBadgePreview grade="A" />
              </div>
              <p>
                In a React app, the widgets in <code className="font-mono text-[15px]">@reclaim/sdk/react</code> (TermsCard, FairBadge, ReclaimableBadge) show the
                same data. The full guide is in <a href={`${GH}/blob/main/docs/builders.md`}>docs/builders.md</a>.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
