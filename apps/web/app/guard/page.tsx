import { GuardForm } from "./GuardForm";

export const metadata = { title: "Deposit Guard · Reclaim" };

export default function Guard() {
  return (
    <>
      <h1 style={{ marginTop: 28 }}>Deposit Guard</h1>
      <p className="muted" style={{ maxWidth: 700 }}>
        A realm you call can call other realms, and each one can lock part of your balance as a storage deposit. Deposit Guard dry-runs
        a call on a node first and lists every deposit it would lock, so nothing is a surprise.
      </p>
      <GuardForm />
      <h2>Other ways to use it</h2>
      <ul>
        <li><strong>Browser extension</strong>: runs the same check on dapp pages before Adena asks you to sign. Load <code>apps/extension</code> unpacked.</li>
        <li><strong>CLI</strong>: <code>reclaim simulate -- maketx call -pkgpath … -func … mykey</code> prints the same table.</li>
        <li><strong>Limit</strong>: only plain function calls can be dry-run without your signature. Scripts (MsgRun) and package uploads need a real signature to simulate, a rule gno.land enforces for safety.</li>
      </ul>
    </>
  );
}
