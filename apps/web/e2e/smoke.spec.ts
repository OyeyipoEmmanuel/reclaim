import { expect, test } from "@playwright/test";

test("home explains the problem and scans an address", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("storage deposits");
  await page.getByLabel("Your gno.land address").fill("not-an-address");
  await page.getByRole("button", { name: "Scan" }).click();
  await expect(page.getByText("doesn't look like a gno.land address")).toBeVisible();
  await page.getByLabel("Your gno.land address").fill("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5");
  await page.getByRole("button", { name: "Scan" }).click();
  await expect(page).toHaveURL(/\/address\/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5$/);
  await expect(page.getByRole("heading", { name: "Reclaimable now" })).toBeVisible();
});

test("every number on the home page carries a source label", async ({ page }) => {
  await page.goto("/");
  const stats = page.locator(".stat");
  const n = await stats.count();
  test.skip(n === 0, "API not running");
  for (let i = 0; i < n; i++) {
    await expect(stats.nth(i).locator(".prov").first()).toBeVisible();
  }
});

test("static pages render", async ({ page }) => {
  for (const [path, text] of [
    ["/learn", "How storage deposits work"],
    ["/dev", "Build realms that treat deposits fairly"],
    ["/guard", "Deposit Guard"],
    ["/alerts", "Alerts"],
    ["/leaderboard", "Fairness index"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(text);
  }
});

test("bad addresses and paths are not found", async ({ page }) => {
  expect((await page.goto("/address/nope"))?.status()).toBe(404);
  expect((await page.goto("/realm/evil.com/r/x"))?.status()).toBe(404);
});
