// Screenshots of scripts/gateway-preview.html for each view.
// Needs the vite dev server: npm run dev  then  node scripts/gateway-shot.mjs [outDir]
import { chromium } from "playwright";
const base = process.env.GATEWAY_URL || "http://127.0.0.1:5173/scripts/gateway-preview.html";
const out = process.argv[2] || "/tmp";
const views = (process.env.VIEWS || "spawn,aerial,arch,jetty,taj,sea,side").split(",");
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const p = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  for (const v of views) {
    await p.goto(base + "?view=" + v);
    await p.waitForFunction(() => window.__frames > 20, null, { timeout: 60000 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/gateway-${v}.jpg`, quality: 85 });
    console.log(v, await p.locator("#info").textContent());
  }
} finally {
  await browser.close();
}
if (errors.length) {
  console.error(errors);
  process.exit(1);
}
