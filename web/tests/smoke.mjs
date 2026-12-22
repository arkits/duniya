// The quick browser check CI runs on the production build (GAME_URL, normally
// `vite preview`). Runners have no GPU and draw a frame every couple of
// seconds, so this only loads the game, visits each district and pulls away in
// a car. Any page error, failed request or shader that does not compile fails
// it. e2e.mjs plays properly, on a machine with a GPU.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const shots = process.env.SHOTS ?? join(tmpdir(), "duniya-smoke");
mkdirSync(shots, { recursive: true });
const url = new URL(process.env.GAME_URL || "http://localhost:4173/");
url.searchParams.set("quality", "low");
url.searchParams.set("scale", "0.5");

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  const p = await browser.newPage({ viewport: { width: 800, height: 480 } });
  p.setDefaultTimeout(240000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const started = Date.now();
  const say = (text) =>
    console.log(Math.round((Date.now() - started) / 1000) + " s: " + text);
  const frame = () => p.evaluate(() => new Promise(requestAnimationFrame));
  const snap = (name) => p.screenshot({ path: join(shots, name + ".jpg") });

  const models = [];
  p.on("request", (r) => r.url().includes(".glb") && models.push(r.url()));
  await p.goto(url.href, { waitUntil: "networkidle" });
  assert.deepEqual(models, [], "nothing loads before Play");
  await p.click("#play");
  await p.waitForSelector("#load", { state: "detached" });
  say("loaded");
  await snap("start");

  await p.keyboard.press("r");
  await frame();
  await p.keyboard.press("e");
  await p.locator("#speed:not(:empty)").waitFor();
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => parseInt(document.querySelector("#speed").textContent) > 5,
  );
  await p.keyboard.up("w");
  say("driving");
  await snap("drive");

  for (const [key, district] of [
    ["2", "Girgaum Chowpatty"],
    ["4", "Apollo Bunder"],
    ["3", "Bandra–Worli Sea Link"],
    ["1", "Fort District"],
  ]) {
    await p.keyboard.press(key);
    await p.waitForFunction(
      (name) => document.querySelector("#street").textContent === name,
      district,
    );
    await frame();
    say(district);
    await snap("district-" + key);
  }
  await p.keyboard.press("Escape");
  // Set an exact minute and keep that time while the menu is open.
  await p.click('#pause [data-id="time"]');
  await p.click('#pause .presets [value="720"]');
  const clock = p.locator("#city-time");
  assert.equal(await clock.getAttribute("aria-valuetext"), "12:00");
  await frame();
  await clock.press("ArrowRight");
  await p.keyboard.press("Escape");
  await p.click('#pause [data-id="time"]');
  assert.equal(await clock.inputValue(), "721");
  // The weather is a choice of its own and leaves the clock alone.
  await p.click('#pause .weathers [value="rain"]');
  assert.equal(await p.locator("#pause .forecast").textContent(), "Showers");
  assert.equal(await clock.inputValue(), "721");
  await frame();
  await p.click('#pause .presets [value="0"]');
  assert.equal(await p.locator("#pause .forecast").textContent(), "Showers");
  await frame();
  await p.click("#pause .done");
  await p.keyboard.press("Escape");
  await frame();
  await snap("midnight");
  assert.deepEqual(errors, []);
  say("passed");
} catch (e) {
  if (errors.length) console.error("Errors on the page:", errors);
  throw e;
} finally {
  await browser.close();
}
