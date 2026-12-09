import { Card } from "@reclaim/ui";
import { REGISTRY } from "@/lib/config";

export const metadata = { title: "For builders · Reclaim" };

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

export default function Dev() {
  return (
    <>
      <h1 style={{ marginTop: 28 }}>Build realms that treat deposits fairly</h1>
      <Card title="1. Store user data with an owner">
        <p><code>p/reclaim/owned</code> records who wrote each item. Only that address can release it. Moderators can hide; hidden data keeps its bytes so the deposit stays with the owner.</p>
        <pre>{store}</pre>
      </Card>
      <Card title="2. Publish your terms">
        <p><code>p/reclaim/terms</code> describes, in a form wallets and this site can read, who can delete data, whether it expires, and what moderators can do. Changing terms keeps a history; old records stay under the terms they were written with.</p>
      </Card>
      <Card title="3. Register for one-click reclaim">
        <p>Users can then reclaim from your realm, and every other registered realm, in one transaction through <code>{REGISTRY}</code>.</p>
        <pre>{register}</pre>
      </Card>
      <Card title="4. Lint before you deploy">
        <pre>{`reclaim lint ./r/myrealm              # text
reclaim lint -format sarif ./r/... > reclaim.sarif   # for code scanning
reclaim estimate ./r/myrealm          # bytes per call, and how to shrink them`}</pre>
        <p>Rules: refund capture by moderators or admins, unbounded writes, no exit for users, and more. The same checks grade realms in the fairness index.</p>
      </Card>
      <Card title="5. Show it">
        <p>Add the badge from your realm&apos;s page to your README, or use the React widgets in <code>@reclaim/sdk/react</code> (<code>TermsCard</code>, <code>FairBadge</code>, <code>ReclaimableBadge</code>).</p>
      </Card>
    </>
  );
}
