const {
  test,
  expect,
} = require("../../frontend/node_modules/@playwright/test");
const base = require("../../contracts/examples/fresh.json");
test("phone layout, scenarios and fallback states", async ({ page }) => {
  const calls = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/")) calls.push(req.url());
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Frost watch");
  await page.getByText("48h").click();
  await expect(page.locator("input[type=range]")).toHaveAttribute("max", "47");
  await page.getByRole("slider").press("ArrowRight");
  await expect(page.locator(".timestamp")).toContainText("3°C");
  for (const choice of [
    "warning",
    "upgrade",
    "normal",
    "saved",
    "unavailable",
  ]) {
    await page.locator(".simulation select").selectOption(choice);
    await expect(page.locator("audio")).toHaveCount(0);
  }
  await expect(page.locator(".chart")).toContainText("No usable weather");
  await page.getByLabel("Crop").selectOption("wheat");
  await expect(page.locator(".alerts").first()).toBeDisabled();
  await expect(page.locator("h1")).toHaveText("Not covered yet");
  await expect(page.locator(".chart")).toHaveCount(0);
  await page.getByText("Return to pilot").click();
  await page.getByLabel("District").selectOption("agra");
  await expect(page.locator(".sources")).toHaveCount(0);
  expect(calls).toEqual([]);
});
test("audio plays and stops across all languages and preview never sends", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await page.goto("/");
  for (const language of ["English", "हिन्दी", "తెలుగు"]) {
    await page.getByRole("button", { name: language, exact: true }).click();
    const a = page.locator("audio");
    await page.locator(".listen").click();
    await expect
      .poll(() => a.evaluate((el) => el.currentTime))
      .toBeGreaterThan(0);
    await a.evaluate((el) => (window.oldAudio = el));
    await page.locator("summary").click();
    await expect(page.locator("details p")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(375);
    await page.locator(".bar .alerts").click();
    await expect(page.locator("dialog")).toBeVisible();
    await expect(page.locator("dialog input")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.locator(".simulation select").selectOption("saved");
    expect(await page.evaluate(() => window.oldAudio.paused)).toBe(true);
    await page.locator(".simulation select").selectOption("watch");
  }
});
test("audio outage keeps transcript", async ({ page }) => {
  await page.route("**/*.mp3", (r) => r.abort());
  await page.goto("/");
  await page.locator(".listen").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.locator("summary").click();
  await expect(page.locator("details p")).toContainText("TEST");
});
const url = "http://127.0.0.1:5183";
function card() {
  const t = Date.now();
  return {
    ...base,
    mode: "live",
    displayText: "Contract response",
    forecast: {
      ...base.forecast,
      fetchedAt: new Date(t).toISOString(),
      hours: base.forecast.hours.map((x, i) => ({
        ...x,
        time: new Date(t + (i + 1) * 3600000).toISOString(),
      })),
    },
    audio: { status: "unavailable", url: null, expiresAt: null },
  };
}
test("connected mode validates responses and only sends on opt-in", async ({
  page,
}) => {
  let calls = 0;
  await page.route("https://mock.invalid/api/**", async (r) => {
    const path = new URL(r.request().url()).pathname;
    if (path.endsWith("subscribe")) {
      calls++;
      expect(r.request().postDataJSON()).toEqual({
        email: "test@example.invalid",
        crop: "potato",
        district: "ludhiana",
        language: "en-IN",
      });
      return r.fulfill({
        status: 202,
        json: { status: "confirmation_requested", requestId: "req-1" },
      });
    }
    return r.fulfill({ json: card() });
  });
  await page.goto(url);
  await expect(page.locator(".heroText p")).toHaveText("Contract response");
  expect(calls).toBe(0);
  await page.locator(".bar .alerts").click();
  await page.locator("input[type=email]").fill("test@example.invalid");
  await page.getByText("Request alerts").click();
  await expect(page.locator("dialog")).toContainText("Check your inbox");
  expect(calls).toBe(1);
});
test("refuse test cards, expired and wrong-language data on the live path", async ({
  page,
}) => {
  let record = base;
  await page.route("https://mock.invalid/api/**", (r) =>
    r.fulfill({ json: record }),
  );
  await page.goto(url);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  record = { ...card(), language: "te-IN" };
  await Promise.all([
    page.waitForResponse((r) =>
      r.url().startsWith("https://mock.invalid/api/advisory"),
    ),
    page.getByRole("button", { name: "Try again" }).click(),
  ]);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  record = card();
  record.forecast.fetchedAt = "2020-01-01T00:00:00Z";
  await Promise.all([
    page.waitForResponse((r) =>
      r.url().startsWith("https://mock.invalid/api/advisory"),
    ),
    page.getByRole("button", { name: "Try again" }).click(),
  ]);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  record = card();
  await Promise.all([
    page.waitForResponse((r) =>
      r.url().startsWith("https://mock.invalid/api/advisory"),
    ),
    page.getByRole("button", { name: "Try again" }).click(),
  ]);
  await expect(page.locator(".heroText p")).toHaveText("Contract response");
});
