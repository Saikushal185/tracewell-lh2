import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
const child = spawn(process.execPath, ["dist/server.js"], {
  env: {
    ...process.env,
    MODE: "demo",
    PORT: "4318",
    DEMO_PATH: "memory://",
    HOST: "127.0.0.1",
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(child.stdout, "data", { signal: AbortSignal.timeout(25000) });
  browser = await chromium.launch({
    channel: process.env.CI ? undefined : "chrome",
  });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.goto("http://127.0.0.1:4318");
  await page.waitForSelector(".open");
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [844, 390],
    [768, 1024],
    [781, 560],
    [1024, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
  }
  await page.fill("#search", "Orbit");
  assert.equal(await page.locator(".open").count(), 1);
  await page.locator(".open").press("Enter");
  await page.waitForSelector("dialog[open]");
  assert.match(await page.innerText("#detail"), /reconciliation/);
  await page.keyboard.press("Escape");
  await page.fill("#search", "");
  await page.selectOption("#fit", "Fit");
  assert.equal(await page.locator(".open").count(), 3);
  await page.fill("#search", "missing");
  assert.ok(await page.isVisible(".empty"));
  await page.click("#run");
  await page.waitForSelector("#alert:not([hidden])");
  assert.match(await page.innerText("#alert"), /8 skipped/);
  await page.click("#historyNav");
  await page.waitForSelector("#history tbody");
  assert.match(await page.innerText("#history"), /Manual/);
  assert.equal(
    (await page.request.get("http://127.0.0.1:4318/missing")).status(),
    404,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Responsive layout, keyboard navigation, evidence, filters, rerun, history and 404 passed",
  );
} finally {
  await browser?.close();
  child.kill();
}
