// Manual check against a local gnodev: node sim-check.mjs http://localhost:26657
import { Wallet } from "@gnolang/tm2-js-client";
import { simulateCalls, suggestMaxDeposit, formatGnot } from "../dist/index.js";
// gnodev's default "test1" key. Its mnemonic is public test data from the gno repo.
const TEST1 = "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";
const w = await Wallet.fromMnemonic(TEST1);
const caller = await w.getAddress();
const pub = await w.getSigner().getPublicKey();
const r = await simulateCalls(process.argv[2] ?? "http://localhost:26657", [{ caller, pkgPath: "gno.land/r/nym-deleo123/reclaim/demo/drain", func: "Greet", args: ["alice"] }], pub);
console.log(JSON.stringify({ caller, ok: r.ok, error: r.error, gas: String(r.gasUsed), surprises: r.surprises,
  perRealm: r.perRealm.map((x) => ({ realm: x.realm, bytes: String(x.bytes), locked: formatGnot(x.locked) })),
  total: formatGnot(r.totalLocked), suggestMaxDeposit: String(suggestMaxDeposit(r)) + "ugnot" }, null, 1));
