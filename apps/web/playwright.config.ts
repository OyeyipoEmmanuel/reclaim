import { defineConfig } from "@playwright/test";

// Runs against a started web app (pnpm --filter @reclaim/web start).
// Locally it can use the installed Chrome: PW_CHANNEL=chrome pnpm --filter @reclaim/web test:e2e
export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    channel: process.env.PW_CHANNEL || undefined,
  },
  reporter: "list",
});
