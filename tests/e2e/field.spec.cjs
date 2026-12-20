const {
  test,
  expect,
} = require("../../frontend/node_modules/@playwright/test");
const base = require("../../contracts/examples/fresh.json");
const live = "http://127.0.0.1:5183";

test("an offline reload plays all three demo recordings and never submits", async ({
  page,
  context,
}) => {
  const calls = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" || r.url().includes("/api/")) calls.push(r.url());
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.locator(".low strong")).toContainText("1°C");
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save a")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#badge")).toContainText("Sample data");
  await expect(page.locator("#network")).toHaveText("Offline");
  await expect(page.locator("#low")).toContainText("1°C");
  await expect(page.locator("input")).toHaveCount(0);
  for (const lang of ["en-IN", "hi-IN", "te-IN"]) {
    await page.locator('button[lang="' + lang + '"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const audio = page.locator("audio");
    await audio.evaluate((a) => a.play());
    await expect
      .poll(() => audio.evaluate((a) => a.currentTime))
      .toBeGreaterThan(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  }
  await page.locator("#remove").click();
  await expect(page.locator("article")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(async () => !!(await caches.match("/saved-card"))),
    )
    .toBe(false);
  expect(calls).toEqual([]);
});

test("demo warning remains sourced during weather outage", async ({ page }) => {
  await page.goto("/");
  await page.locator(".simulation select").selectOption("warning");
  await expect(page.locator("h1")).toHaveText("Official warning");
  await expect(page.locator(".chart")).toContainText("No usable weather");
  await expect(page.locator(".sources")).toContainText("Fictional test issuer");
  await expect(page.locator(".low")).toHaveText("No overnight hours available");
  await page.locator(".bar .alerts").click();
  await expect(page.locator("dialog article")).toContainText(
    "Simulated official warning",
  );
  await expect(page.locator("dialog article")).toContainText(
    "No usable weather",
  );
});

function response() {
  const now = Date.now();
  return {
    ...base,
    mode: "live",
    displayText: "Phone-only example <em>plain text</em>",
    forecast: {
      ...base.forecast,
      fetchedAt: new Date(now).toISOString(),
      hours: base.forecast.hours.map((h, i) => ({
        ...h,
        time: new Date(now + (i + 1) * 3600000).toISOString(),
      })),
    },
    audio: {
      status: "ready",
      url: "https://example.invalid/private/signed-playback",
      expiresAt: new Date(now + 6e4).toISOString(),
    },
  };
}
test("live copies expire on screen, exclude signed audio and escape text", async ({
  page,
}) => {
  const now = new Date("2026-12-19T18:30:00+05:30");
  await page.clock.install({ time: now });
  await page.route("https://mock.invalid/api/advisory*", (r) => {
    const card = response();
    card.forecast.fetchedAt = now.toISOString();
    card.forecast.hours = card.forecast.hours.map((h, i) => ({
      ...h,
      time: new Date(+now + (i + 1) * 3600000).toISOString(),
    }));
    return r.fulfill({ json: card });
  });
  await page.goto(live);
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save a")).toBeVisible();
  const html = await page.evaluate(async () =>
    (await caches.match("/saved-card")).text(),
  );
  expect(html).not.toContain("signed-playback");
  await page.locator(".save a").click();
  await expect(page.locator("#text")).toContainText("<em>plain text</em>");
  await expect(page.locator("em")).toHaveCount(0);
  await expect(page.locator("audio")).toBeHidden();
  await page.clock.fastForward(16 * 60 * 1000);
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.locator("#badge")).toContainText("expired");
});

test("connected mode rejects mismatched points, gaps and future publication times", async ({
  page,
}) => {
  let card;
  await page.route("https://mock.invalid/api/advisory*", (r) =>
    r.fulfill({ json: card }),
  );
  for (const issue of ["point", "gap", "issued", "fetched"]) {
    card = response();
    if (issue === "point") card.forecast.point = "Agra";
    if (issue === "gap") card.forecast.hours.splice(1, 1);
    if (issue === "fetched")
      card.forecast.fetchedAt = new Date(Date.now() + 60000).toISOString();
    if (issue === "issued") {
      card.officialWarning = {
        ...require("../../contracts/examples/warning.json").officialWarning,
        issuedAt: new Date(Date.now() + 60000).toISOString(),
        validFrom: new Date(Date.now() - 60000).toISOString(),
        validUntil: new Date(Date.now() + 3600000).toISOString(),
      };
    }
    await page.goto(live);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.locator(".save")).toHaveCount(0);
  }
});

test("an audio download failure leaves a readable offline watch", async ({
  page,
}) => {
  await page.route("**/*.mp3", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save")).toContainText("Text only");
  await page.locator(".save a").click();
  await expect(page.locator("#text")).toContainText("Simulation only");
  await expect(page.locator("audio")).toBeHidden();
});

test("a stale open tab cannot delete a newer warning", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save a")).toBeVisible();
  const old = await context.newPage();
  await old.goto("http://127.0.0.1:5182/saved-card");
  await expect(old.locator("h1")).toHaveText("Frost watch");
  await page.locator(".simulation select").selectOption("warning");
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save a")).toBeVisible();
  await old.locator("#remove").click();
  await page.reload();
  await page.locator(".simulation select").selectOption("warning");
  await page.locator(".save a").click();
  await expect(page.locator("h1")).toHaveText("Official warning");
});

test("night low respects the IST boundary, ties and missing hours", async ({
  page,
}) => {
  await page.goto("/");
  const values = await page.evaluate(async () => {
    const { nightLow } = await import("/src/services/night.ts");
    const now = Date.parse("2026-12-18T17:15:00+05:30");
    const rows = ["17:30", "18:00", "19:00", "05:00", "06:00", "18:00"].map(
      (s, i) => ({
        time: "2026-12-" + (i >= 3 ? "19" : "18") + "T" + s + ":00+05:30",
        temperatureC: [0, 4, 1, 1, -3, -4][i],
      }),
    );
    return [
      now,
      Date.parse(rows[2].time),
      Date.parse(rows[3].time),
      Date.parse(rows[4].time),
    ].map((at) => nightLow(rows, at)?.time || null);
  });
  expect(values).toEqual([
    "2026-12-18T19:00:00+05:30",
    "2026-12-19T05:00:00+05:30",
    null,
    "2026-12-19T18:00:00+05:30",
  ]);
});
