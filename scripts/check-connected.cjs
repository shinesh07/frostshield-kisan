// Optional network check for scripts/connected.py. Keep npm test deterministic.
const {
  chromium,
  expect,
} = require("../frontend/node_modules/@playwright/test");
const { createConnection } = require("node:net");
const { once } = require("node:events");
const origin = "http://127.0.0.1:5195";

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
    await page.locator(".save button").click();
    await page.locator(".save a").waitFor();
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
