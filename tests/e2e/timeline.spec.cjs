const {
  test,
  expect,
} = require("../../frontend/node_modules/@playwright/test");

test("hour selection updates light, weather and time without changing the warning", async ({
  page,
}) => {
  const landscapes = [];
  page.on("request", (req) => {
    if (req.url().includes("/landscape/")) landscapes.push(req.url());
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/");
  const slider = page.getByRole("slider");
  const photo = page.locator(".landscape img:last-child");
  await expect(photo).toHaveAttribute("src", "/landscape/night.webp");
  await expect(page.locator(".low")).toContainText("Overnight low");
  expect(landscapes).toHaveLength(1);
  await slider.press("Home");
  await expect(page.locator(".low strong")).toHaveText("4°C");
  await slider.press("End");
  await expect(photo).toHaveAttribute("src", "/landscape/day.webp");
  await expect(page.locator(".low strong")).toHaveText("10°C");
  await expect(page.locator(".metrics")).toContainText("66%");
  await slider.press("ArrowLeft");
  await slider.press("ArrowLeft");
  await expect(photo).toHaveAttribute("src", "/landscape/dawn.webp");
  await expect(page.locator(".low strong")).toHaveText("6°C");
  await expect(page.locator("h1")).toHaveText("Frost watch");
  await page.getByRole("button", { name: "Show overnight low" }).click();
  await expect(slider).toHaveValue("3");
  await expect(photo).toHaveAttribute("src", "/landscape/night.webp");
  await expect(page.locator(".low strong")).toHaveText("1°C");
});

test("time-lapse pauses on manual input, stops at the last hour and restarts", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/");
  await page.clock.pauseAt(
    new Date((await page.evaluate(() => Date.now())) + 1500),
  );
  const slider = page.getByRole("slider");
  const play = page.getByRole("button", { name: "Play hourly forecast" });
  await play.click();
  await page.clock.fastForward(1200);
  await expect(slider).toHaveValue("4");
  await slider.press("ArrowRight");
  await page.clock.fastForward(3000);
  await expect(slider).toHaveValue("5");
  await expect(play).toBeVisible();
  await slider.press("End");
  await slider.press("ArrowLeft");
  await play.click();
  await page.clock.fastForward(1200);
  await expect(slider).toHaveValue("11");
  await expect(play).toBeVisible();
  await play.click();
  await expect(slider).toHaveValue("0");
  await page.getByRole("button", { name: "Pause hourly forecast" }).click();
  await page.clock.fastForward(3000);
  await expect(slider).toHaveValue("0");
  await page.locator(".simulation select").selectOption("warning");
  await expect(page.locator(".timeline")).toHaveCount(0);
});

test("mobile uses small scenes, respects reduced motion and fits the translations", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  for (const lang of ["hi-IN", "te-IN", "en-IN"]) {
    await page.locator('button[lang="' + lang + '"]').click();
    await page.getByRole("slider").press("End");
    await expect(page.locator(".landscape img:last-child")).toHaveAttribute(
      "src",
      "/landscape/day-sm.webp",
    );
    await expect(page.locator(".landscape img:last-child")).toHaveCSS(
      "animation-name",
      "none",
    );
    expect(
      await page
        .locator(".reading")
        .evaluate((el) => el.getAnimations().length),
    ).toBe(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await expect(page.locator(".low strong")).toHaveText("10°C");
  }
});
test("offline card still has text and voice if artwork is unavailable", async ({
  page,
  context,
}) => {
  await page.route("**/landscape/*", (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Save for offline" }).click();
  await expect(page.locator(".save a")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#scene")).toBeHidden();
  await expect(page.locator("#text")).toContainText("Simulation only");
  const audio = page.locator("audio");
  await audio.evaluate((a) => a.play());
  await expect
    .poll(() => audio.evaluate((a) => a.currentTime))
    .toBeGreaterThan(0);
});
