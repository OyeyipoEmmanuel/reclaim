"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ADDR_RE } from "@/lib/config";

export function AddressForm() {
  const r = useRouter();
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        const a = v.trim();
        if (!ADDR_RE.test(a)) return setErr("That doesn't look like a gno.land address (g1…).");
        r.push(`/address/${a}`);
      }}
    >
      <input aria-label="Your gno.land address" placeholder="g1…" value={v} onChange={(e) => { setV(e.target.value); setErr(""); }} style={{ flex: 1, minWidth: 260 }} />
      <button type="submit">Scan</button>
      {err && <p className="muted" role="alert" style={{ width: "100%", margin: 0 }}>{err}</p>}
    </form>
  );
}
