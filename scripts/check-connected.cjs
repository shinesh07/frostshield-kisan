// Optional network check for scripts/connected.py. Keep npm test deterministic.
const {
  chromium,
  expect,
} = require("../frontend/node_modules/@playwright/test");
const { createConnection } = require("node:net");
const { once } = require("node:events");
const origin = "http://127.0.0.1:5195";

async function checkAllFields() {
  const { districts, states, crops } = require("../content/coverage.json");
  let checked = 0;
  // The local handler caches one weather snapshot per district. All crops
  // and translations for that point should use the same hourly readings.
  for (const [district, entry] of Object.entries(districts)) {
    const point = entry.name[0] + ", " + states[entry.state][0];
    let snapshot;
    for (const crop of Object.keys(crops)) {
      for (const language of ["en-IN", "hi-IN", "te-IN"]) {
        const query = new URLSearchParams({ district, crop, language });
        const res = await fetch(origin + "/api/advisory?" + query, {
          signal: AbortSignal.timeout(16000),
        });
        expect(res.status, query.toString()).toBe(200);
        const card = await res.json();
        expect(card).toMatchObject({
          mode: "live",
          coverage: "supported",
          district,
          crop,
          language,
          forecast: { point, status: "fresh" },
        });
        expect(card.forecast.hours).toHaveLength(48);
        snapshot ??= card.forecast.hours;
        expect(card.forecast.hours).toEqual(snapshot);
        if (crop !== "potato")
          expect(card.lateBlightAdvisory.status).toBe("unavailable");
        checked++;
      }
    }
  }
  console.log(
    checked,
    "district, crop and language combinations returned 48 fresh hours.",
  );
}

async function verify() {
  // A browser can preconnect without sending a request on that socket.
  const idle = createConnection({ host: "127.0.0.1", port: 5195 });
  try {
    await once(idle, "connect");
    for (const host of ["127.0.0.1", "localhost"]) {
      const index = await fetch(`http://${host}:5195/`, {
        signal: AbortSignal.timeout(3500),
      });
      expect(index.status).toBe(200);
      expect(await index.text()).toContain("FrostShield");
    }
  } finally {
    idle.destroy();
  }
  if (process.argv.includes("--all-fields")) await checkAllFields();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const unexpected = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (
        path.startsWith("/api/") &&
        (path !== "/api/advisory" || request.method() !== "GET")
      )
        unexpected.push(path);
    });
    let latest;
    for (const language of ["en-IN", "hi-IN", "te-IN"]) {
      const loaded = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === "/api/advisory" &&
          url.searchParams.get("language") === language
        );
      });
      if (!latest) await page.goto(origin);
      else await page.locator('button[lang="' + language + '"]').click();
      const response = await loaded;
      expect(response.ok()).toBe(true);
      latest = await response.json();
      expect(latest.language).toBe(language);
      expect(latest.mode).toBe("live");
      expect(latest.forecast.status).toBe("fresh");
      expect(latest.forecast.hours).toHaveLength(48);
      await expect(page.locator(".heroText p")).toHaveText(latest.displayText);
      await expect(
        page.locator("audio, input[type=email], .bar .alerts"),
      ).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
      console.log(
        language,
        latest.forecast.hours.length,
        "hours",
        latest.forecast.fetchedAt,
      );
    }
    for (const path of ["forecast", "advisories"]) {
      const response = page.waitForResponse(
        (res) => new URL(res.url()).pathname === "/api/advisory",
      );
      await page.locator('nav a[href^="/' + path + '/"]').click();
      latest = await (await response).json();
      expect(latest.language).toBe("te-IN");
      expect(latest.mode).toBe("live");
      await expect(page.locator("h1")).toBeVisible();
      await expect(
        page.locator(".simulation, audio, .bar .alerts"),
      ).toHaveCount(0);
      if (path === "forecast") {
        await expect(page.locator(".hourRow")).toHaveCount(48);
        expect(
          await page
            .locator(".hourRow time")
            .evaluateAll((rows) => rows.map((row) => row.dateTime)),
        ).toEqual(latest.forecast.hours.map((h) => h.time));
        expect(await page.locator(".hourRow b").allTextContents()).toEqual(
          latest.forecast.hours.map((h) => h.temperatureC + "°"),
        );
      } else {
        await expect(page.locator(".advisoryCover p")).toHaveText(
          latest.displayText,
        );
      }
    }
    console.log("Hourly rows and advisory text match the connected API.");
    await page.locator(".save button").click();
    await page.locator(".save a").waitFor();
    await page.locator('nav a[href^="/guide/"]').click();
    await expect(page.locator(".chapters")).toBeVisible();
    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#text")).toHaveText(latest.displayText);
    expect(unexpected).toEqual([]);
    console.log("Offline Telugu text matches the last connected response.");
  } finally {
    await browser.close();
  }
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
