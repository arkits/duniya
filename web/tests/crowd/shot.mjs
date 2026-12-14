// Screenshot a crowd harness page:  node tests/crowd/shot.mjs <url> <out.png> [w h]
// Waits for window.__ready. Used while tuning poses and the crowd AI.
import { chromium } from "playwright";
const [url, out, w = 1600, h = 700] = process.argv.slice(2);
const browser = await chromium.launch({
  args: [
    "--use-angle=metal",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) =>
  m.type() === "error"
    ? errors.push(m.text())
    : process.env.LOG && console.log(m.text()),
);
await page.goto(url);
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
await page.waitForTimeout(300);
await page.screenshot({ path: out });
if (errors.length) console.log(errors.join("\n"));
await browser.close();
