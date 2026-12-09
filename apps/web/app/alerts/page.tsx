import { AlertForm } from "./AlertForm";
export const metadata = { title: "Alerts · Reclaim" };
export default function Alerts() {
  return (
    <>
      <h1 style={{ marginTop: 28 }}>Alerts</h1>
      <p className="muted">Get a message when something happens to your deposits.</p>
      <AlertForm />
    </>
  );
}
