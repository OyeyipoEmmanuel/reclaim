import { expect, test } from "@playwright/test";

const ALICE = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";

test("home explains the problem and scans an address", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your storage deposit is yours.");
  await page.getByLabel("Your gno.land address").fill("not-an-address");
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page.getByText("doesn't look like a gno.land address")).toBeVisible();
  await page.getByLabel("Your gno.land address").fill(ALICE);
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/address/${ALICE}$`));
  await expect(page.getByText("Deposits of", { exact: true })).toBeVisible();
});

test("every chain number on the home page says where it came from", async ({ page }) => {
  await page.goto("/");
  const band = page.getByRole("region", { name: "Across the chain" });
  const stats = band.locator("dl > div");
  await expect(stats.first()).toBeVisible();
  const n = await stats.count();
  test.skip((await band.getByText("Couldn't load").count()) > 0, "API not running");
  for (let i = 0; i < n; i++) {
    await expect(stats.nth(i).getByRole("button", { name: /^Source:/ })).toBeVisible();
  }
});

test("scan page: status by word, selection drives the reclaim button", async ({ page }) => {
  await page.goto(`/address/${ALICE}`);
  const bar = page.getByRole("region", { name: "Reclaim" });
  test.skip((await page.getByText("Couldn't load").count()) > 0, "API not running");
  await expect(bar.getByRole("button", { name: "Reclaim" })).toBeDisabled();
  const first = page.getByRole("checkbox", { name: /^Select gno\.land/ }).and(page.locator(":not([disabled])")).first();
  await first.check();
  await expect(bar.getByRole("button", { name: /Reclaim ~/ })).toBeEnabled();
  await expect(bar.getByText(/Network fee/)).toBeVisible();
});

test("pages render", async ({ page }) => {
  for (const [path, text] of [
    ["/learn", "How storage deposits work."],
    ["/developers", "Build realms that treat deposits fairly."],
    ["/guard", "Know what you lock before you sign."],
    ["/alerts", "Hear about it when it happens."],
    ["/realms", "Which realms let you keep your deposit."],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(text);
  }
});

test("old URLs redirect", async ({ page }) => {
  await page.goto("/leaderboard");
  await expect(page).toHaveURL(/\/realms$/);
  await page.goto("/dev");
  await expect(page).toHaveURL(/\/developers$/);
});

test("bad addresses and paths are not found", async ({ page }) => {
  expect((await page.goto("/address/nope"))?.status()).toBe(404);
  expect((await page.goto("/realm/evil.com/r/x"))?.status()).toBe(404);
});
