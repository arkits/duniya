// Screenshots of the Chowpatty preview harness, plus a console-error check.
//   npm run dev   then   node scripts/chowpatty-shot.mjs [outDir]
// CHOW_URL overrides the base URL. Each view is name -> extra query string.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const base =
  process.env.CHOW_URL ||
  "http://127.0.0.1:5173/scripts/chowpatty-preview.html";
const out = process.argv[2] || "/tmp/chowpatty";
mkdirSync(out, { recursive: true });
const views = {
  spawn: "",
  stalls: "cam=-18.6,1.7,139,-0.35,-0.02",
  wheel: "cam=-30,3,70,0.25,0.12",
  surf: "cam=-50,2.2,160,0.9,-0.12",
  aerial: "cam=-75,40,250,-0.75,-0.45",
  gap: "cam=-6,1.7,168,1.5708,-0.05",
  day: "night=0",
  ...(process.env.CHOW_VIEWS ? JSON.parse(process.env.CHOW_VIEWS) : {}),
};
const browser = await chromium.launch({
  args: [
    "--use-angle=metal",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
let failed = false;
try {
  for (const [name, qs] of Object.entries(views)) {
    if (
      process.env.CHOW_ONLY &&
      !process.env.CHOW_ONLY.split(",").includes(name)
    )
      continue;
    const page = await browser.newPage({
      viewport: { width: 1400, height: 788 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(base + "?t=4&" + qs);
    await page.waitForFunction(() => window.__chow?.ready, null, {
      timeout: 60000,
    });
    await page.waitForTimeout(1500);
    const stats = await page.evaluate(() => {
      const r = window.__chow.renderer.info;
      return {
        calls: r.render.calls,
        tris: r.render.triangles,
        geos: r.memory.geometries,
        tex: r.memory.textures,
      };
    });
    await page.screenshot({ path: `${out}/${name}.jpg`, quality: 88 });
    console.log(
      name,
      JSON.stringify(stats),
      errors.length ? "ERRORS: " + errors.join(" | ") : "",
    );
    if (errors.length) failed = true;
    await page.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
