const {
  test,
  expect,
} = require("../../frontend/node_modules/@playwright/test");
const { readFile } = require("node:fs/promises");

test("standalone pages keep the field, language and simulated scenario in browser history", async ({
  page,
}) => {
  await page.goto("/forecast?lang=hi-IN&scenario=upgrade&unknown=drop");
  await expect(page).toHaveURL(/\/forecast\/\?lang=hi-IN&scenario=upgrade$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "hi-IN");
  await expect(page.locator("nav [aria-current]")).toHaveText("पूर्वानुमान");
  await page.locator('nav a[href^="/advisories/"]').press("Enter");
  await expect(page.locator(".simulation select")).toHaveValue("upgrade");
  await expect(page.locator(".current")).toContainText("काल्पनिक परीक्षण संस्था");
  await page.reload();
  await expect(page.locator("h1")).toHaveText("खेत की सलाह");
  await page.goBack();
  await expect(page.locator(".hourRow")).toHaveCount(48);
  await page.locator('button[lang="en-IN"]').click();
  await page.getByLabel("Crop").selectOption("wheat");
  await page.getByLabel("District").selectOption("agra");
  await page.locator('nav a[href^="/guide/"]').click();
  await expect(page.locator("h1")).toHaveText("Field guide");
  await page.locator(".brand").click();
  await expect(page.locator("h1")).toHaveText("Not covered yet");
  await expect(page.getByLabel("Crop")).toHaveValue("wheat");
  await expect(page.getByLabel("District")).toHaveValue("agra");
  await page.getByText("Return to pilot").click();
  await expect(page.locator("h1")).toHaveText("Watch upgraded");
});

test("date and night filters update the range and export only visible rows in IST", async ({
  page,
}) => {
  await page.goto("/forecast/index.html");
  await expect(page.locator(".hourRow")).toHaveCount(48);
  await expect(page.locator("tbody")).toHaveCount(3);
  await expect(page.locator(".extremes b")).toHaveText(["1°C", "17°C"]);
  await page.getByRole("button", { name: "Night only" }).click();
  await expect(page.locator(".hourRow")).toHaveCount(24);
  await page.getByRole("button", { name: "19 Dec", exact: true }).click();
  await expect(page.locator(".hourRow")).toHaveCount(12);
  await expect(page.locator(".extremes b")).toHaveText(["1°C", "8°C"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: /Lowest/ }).click();
  await expect(page.locator(".hourRow:focus time")).toHaveText("1 AM");
  await page.getByRole("button", { name: /Highest/ }).click();
  await expect(page.locator(".hourRow:focus time")).toHaveText("6 PM");
  await page.getByRole("button", { name: "Back to filters" }).click();
  await expect(page.getByRole("button", { name: "All hours" })).toBeFocused();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain(
    "SIMULATION-Ludhiana-Potato-2026-12-19",
  );
  const rows = (await readFile(await file.path(), "utf8")).split("\r\n");
  expect(rows).toHaveLength(13);
  expect(rows[0]).toContain("Time IST");
  expect(rows[1]).toContain("SIMULATION,Ludhiana,Potato");
  expect(rows[1]).toContain("2026-12-19 00:00,2,70,4,20");
  expect(rows[6]).toContain("2026-12-19 05:00");
  expect(rows[7]).toContain("2026-12-19 18:00");
  await page.locator(".simulation select").selectOption("saved");
  await expect(page.locator(".weatherNote")).toContainText("Refresh failed");
  await expect(page.locator(".hourRow")).toHaveCount(44);
});

test("a weather outage preserves the separate alert and opens the right guide topic", async ({
  page,
}) => {
  await page.goto("/forecast/?scenario=warning");
  await expect(page.locator("table,.csv")).toHaveCount(0);
  await expect(page.locator(".empty")).toContainText("No usable weather");
  await page.locator(".weatherNote a").click();
  await expect(page.locator(".current")).toContainText("Fictional test issuer");
  await expect(page.locator(".current")).toContainText("1:00 AM IST");
  await expect(page.locator(".fullNotices article").last()).toContainText(
    "Unverified",
  );
  await page.locator(".verifyCard .inlineLink").click();
  await expect(page.locator("#watch p")).toBeVisible();
  await page.locator("#watch summary").press("Enter");
  await expect(page.locator("#watch p")).toBeHidden();
  await page.getByRole("checkbox").first().check();
  await page.reload();
  await expect(page.locator(".completion span")).toHaveText("1 / 4");
  await page.getByRole("button", { name: "Reset list" }).click();
  await expect(page.locator(".completion span")).toHaveText("0 / 4");
});

test("a card saved on Advisories is available when reopening any page offline", async ({
  page,
  context,
}) => {
  await page.goto("/advisories/?lang=te-IN");
  await page.locator(".save button").click();
  await expect(page.locator(".save a")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  for (const route of [
    "/advisories/",
    "/forecast/?lang=te-IN",
    "/guide/index.html",
    "/",
  ]) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("lang", "te-IN");
    await expect(page.locator("#low")).toContainText("1°C");
    await expect(page.locator("#refresh")).toHaveAttribute(
      "href",
      "/?lang=te-IN",
    );
  }
  await context.setOffline(false);
  await page.locator("#refresh").click();
  await expect(page.locator("nav [aria-current]")).toHaveText("సారాంశం");
});

test("phone navigation and notice text fit all languages without overlap", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 695 });
  for (const path of ["forecast", "advisories", "guide"]) {
    await page.goto(
      "/" +
        path +
        "/?scenario=" +
        (path === "advisories" ? "warning" : "watch"),
    );
    for (const lang of ["te-IN", "hi-IN", "en-IN"]) {
      await page.locator('button[lang="' + lang + '"]').click();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("nav a")).toHaveCount(4);
      const sizes = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        fits: Array.from(document.querySelectorAll(".noticeBody")).every(
          (el) =>
            el.getBoundingClientRect().bottom <=
            el.parentElement.getBoundingClientRect().bottom + 1,
        ),
        nav: Array.from(document.querySelectorAll("nav a")).every(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            el.getBoundingClientRect().bottom <= innerHeight,
        ),
      }));
      expect(sizes).toEqual({ width: 320, fits: true, nav: true });
    }
  }
});

test("connected guide stays usable during an API outage and rejects demo query flags", async ({
  page,
}) => {
  let requests = 0;
  await page.route("https://mock.invalid/api/**", (r) => {
    requests++;
    return r.abort();
  });
  await page.goto("http://127.0.0.1:5183/guide/?scenario=warning");
  await expect(page.locator(".chapters")).toBeVisible();
  const notices = page.locator('nav a[href^="/advisories/"]');
  await expect(notices).toHaveAttribute(
    "href",
    "/advisories/?district=ludhiana&crop=potato",
  );
  expect(requests).toBe(0);
  await notices.click();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator(".empty a")).toHaveAttribute(
    "href",
    /^https:\/\/mausam\.imd\.gov\.in\//,
  );
  await expect(page.locator(".simulation,.current")).toHaveCount(0);
  expect(requests).toBe(1);
});

test("a regional link scopes exports, notices and saved cards across live and demo pages", async ({
  page,
  context,
}) => {
  const example = require("../../contracts/examples/fresh.json");
  const calls = [];
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("https://mock.invalid/api/**", async (route) => {
    const query = Object.fromEntries(
      new URL(route.request().url()).searchParams,
    );
    calls.push(query);
    const now = Date.now();
    return route.fulfill({
      json: {
        ...example,
        ...query,
        mode: "live",
        watch: null,
        displayText: "Kurnool groundnut outlook",
        cardId: "kurnool-groundnut",
        forecast: {
          ...example.forecast,
          point: "Kurnool, Andhra Pradesh",
          fetchedAt: new Date(now).toISOString(),
          hours: Array.from({ length: 48 }, (_, i) => ({
            ...example.forecast.hours[i % example.forecast.hours.length],
            time: new Date(now + (i + 1) * 3600000).toISOString(),
          })),
        },
        audio: { status: "unavailable", url: null, expiresAt: null },
      },
    });
  });
  const base = "http://127.0.0.1:5183";
  await page.goto(
    base + "/forecast/?district=kurnool&crop=groundnut&scenario=warning",
  );
  await expect(page.locator(".hourRow")).toHaveCount(48);
  await expect(page.locator("caption")).toContainText("Kurnool · Groundnut");
  await expect(page.getByLabel("State")).toHaveValue("andhra-pradesh");
  const download = page.waitForEvent("download");
  await page.locator(".csv").click();
  const file = await download;
  expect(file.suggestedFilename()).toContain("Open-Meteo-Kurnool-Groundnut");
  expect(
    (await readFile(await file.path(), "utf8")).split("\r\n")[1],
  ).toContain("Open-Meteo,Kurnool,Groundnut,");
  await page.locator(".mode-switch a").click();
  await expect(page.locator(".simulation select")).toHaveValue("watch");
  await page.locator(".simulation select").selectOption("warning");
  await page.locator('nav a[href^="/advisories/"]').click();
  await expect(page.locator(".current")).toContainText("Fictional test issuer");
  await page.reload();
  await expect(page.locator(".simulation select")).toHaveValue("warning");
  expect(calls).toHaveLength(1);
  await page.locator(".mode-switch a").click();
  await expect(page.locator(".fullNotices article")).toHaveCount(1);
  await expect(page.locator(".fullNotices")).not.toContainText("Potato");
  await expect(page.locator(".advisoryCover p")).toHaveText(
    "Kurnool groundnut outlook",
  );
  expect(calls).toHaveLength(2);
  for (const params of calls)
    expect(params).toEqual({
      district: "kurnool",
      crop: "groundnut",
      language: "en-IN",
    });
  await page.locator(".save button").click();
  await expect(page.locator(".save a")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.locator(".mode-switch a").click();
  await expect(page.locator(".simulation select")).toBeVisible();
  await page.locator(".mode-switch a").click();
  await expect(page.locator(".save a")).toBeVisible();
  await context.setOffline(true);
  await page.goto(base + "/guide/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#place")).toHaveText("Kurnool · Groundnut");
  await expect(page.locator("#refresh")).toHaveAttribute(
    "href",
    "/?district=kurnool&crop=groundnut",
  );
});
