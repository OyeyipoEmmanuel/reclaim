import { Card } from "@reclaim/ui";

export const metadata = { title: "How storage deposits work · Reclaim" };

export default function Learn() {
  return (
    <>
      <h1 style={{ marginTop: 28 }}>How storage deposits work</h1>
      <Card title="1. Writing locks a deposit">
        <p>When a transaction makes a realm store more bytes, the signer pays a deposit for those bytes. The price per byte is a chain parameter. The deposit stays locked in the realm.</p>
      </Card>
      <Card title="2. Freeing bytes pays a refund to whoever signs">
        <p>
          When a transaction makes a realm store fewer bytes, the realm pays back part of its deposit: its total deposit times the bytes
          freed, divided by its total storage. The refund goes to the <strong>signer of that transaction</strong>. The chain does not know
          who paid for those particular bytes.
        </p>
      </Card>
      <Card title="3. So the realm's code decides who can take your deposit">
        <p>
          If a moderator or admin can delete your post, they sign the delete and receive your refund. If nobody can delete it, your
          deposit is locked for good. A fair realm lets <em>only you</em> free your bytes, and lets moderators hide content instead.
        </p>
      </Card>
      <Card title="4. Calls can lock deposits in other realms">
        <p>A realm you call can call other realms. Every realm that grows charges you. A dry run (Deposit Guard) shows all of them before you sign, and <code>-max-deposit</code> caps the total.</p>
      </Card>
      <Card title="5. Package uploads are permanent">
        <p>Code you upload can never be deleted, so its deposit never comes back.</p>
      </Card>
      <p className="muted">Sources for each point, with links to the gno code, are in <code>docs/mechanics.md</code>.</p>
    </>
  );
}
