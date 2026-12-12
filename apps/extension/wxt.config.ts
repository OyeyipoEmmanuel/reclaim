import { defineConfig } from "wxt";

export default defineConfig({
  manifest: {
    name: "Reclaim Deposit Guard",
    description: "Shows every storage deposit a gno.land transaction will lock before Adena asks you to sign.",
    permissions: ["storage"],
    action: { default_title: "Reclaim Deposit Guard" },
  },
});
