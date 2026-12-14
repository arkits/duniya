// Screenshots of the sea link preview. Needs `npx vite` running.
// node scripts/sealink-shots.mjs [outDir] [views...]
import { chromium } from "playwright";
const base = process.env.GAME_URL || "http://127.0.0.1:5173";
const out = process.argv[2] || "/tmp";
const views = process.argv.slice(3);
const list = views.length ? views : ["drive", "tower", "start", "aerial", "side", "under", "plaza", "bandra", "cables"];
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-unsafe-swiftshader"] });
const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
for (const v of list) {
  const [cam, x] = v.split(":");
  await p.goto(`${base}/scripts/sealink-preview.html?cam=${cam}${x ? "&x=" + x : ""}`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  const stats = await p.evaluate(() => window.__stats);
  await p.screenshot({ path: `${out}/sealink-${cam}${x ? x : ""}.jpg`, quality: 85 });
  console.log(v, JSON.stringify(stats));
}
if (errors.length) console.log("ERRORS", errors);
await browser.close();
