// Run against the dev server. Freeze the pose and orbit through a small angle.
// Only sample the interior of the hair, excluding moving silhouette edges.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args:
    process.platform === "win32"
      ? ["--use-angle=d3d11"]
      : ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 800 } });
  const base = process.env.GAME_URL || "http://localhost:5173/";
  for (const [view, rect] of [
    ["profile", [345, 147, 228, 86]],
    ["crown", [273, 202, 216, 181]],
  ]) {
    await page.goto(
      new URL("/labs/lab-kabir.html?clean&anim=idle&t=1.5&view=" + view, base)
        .href,
    );
    await page.waitForFunction(() => window.__kabir?.ready);
    const { flashes, mean, total } = await page.evaluate(
      async ([x, y, w, h]) => {
        const canvas = document.querySelector("canvas");
        const crop = document.createElement("canvas");
        crop.width = w;
        crop.height = h;
        const ctx = crop.getContext("2d", { willReadFrequently: true });
        let previous,
          flashes = 0,
          change = 0,
          total = 0;
        for (let frame = 0; frame < 16; frame++) {
          window.__kabir.rotate(0.004);
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          ctx.drawImage(canvas, -x, -y);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          if (previous) {
            // The green channel tracks the brightness of the dark brown fibres.
            for (let i = 1; i < pixels.length; i += 4) {
              const delta = Math.abs(pixels[i] - previous[i]);
              if (delta > 45) flashes++;
              change += delta;
              total++;
            }
          }
          previous = pixels;
        }
        return { flashes, mean: change / total, total };
      },
      rect,
    );
    console.log(view, { flashes, mean, total });
    assert.ok(mean > 0.1, view + " render was static or empty");
    assert.ok(flashes / total < 0.0003, view + " hair flickers during orbit");
  }
} finally {
  await browser.close();
}
