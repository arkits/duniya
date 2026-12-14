// Per-mesh triangle counts and a frame-rate sample for the preview harness.
//   npm run dev   then   node scripts/chowpatty-profile.mjs
import { chromium } from "playwright";
const b = await chromium.launch({
  args: ["--use-angle=metal", "--ignore-gpu-blocklist"],
});
const p = await b.newPage({ viewport: { width: 1400, height: 788 } });
await p.goto(
  (process.env.CHOW_URL ||
    "http://127.0.0.1:5173/scripts/chowpatty-preview.html") + "?people=0",
);
await p.waitForFunction(() => window.__chow?.ready, null, { timeout: 60000 });
await p.waitForTimeout(1000);
console.log(
  await p.evaluate(() => {
    const g = window.__chow.chow.group;
    const rows = [];
    let meshes = 0;
    g.traverse((o) => {
      if (!o.geometry) return;
      meshes++;
      const tri =
        (o.geometry.index
          ? o.geometry.index.count
          : o.geometry.attributes.position.count) / 3;
      const n = o.isInstancedMesh ? o.count : 1;
      rows.push([o.type, o.name || o.geometry.type, n, Math.round(tri * n)]);
    });
    rows.sort((a, b) => b[3] - a[3]);
    const t0 = performance.now();
    return JSON.stringify({ meshes, top: rows.slice(0, 18) });
  }),
);
const fps = await p.evaluate(
  () =>
    new Promise((res) => {
      let n = 0;
      const t = performance.now();
      const f = () => {
        if (++n === 60) res(60000 / (performance.now() - t));
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    }),
);
console.log("fps", fps.toFixed(1));
await b.close();
