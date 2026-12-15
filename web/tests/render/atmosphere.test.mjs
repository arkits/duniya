import test from "node:test";
import assert from "node:assert/strict";
import {
  SUN_DIR,
  SUN_OFFSET,
  skyRadiance,
  skyEnvironmentData,
} from "../../src/render/atmosphere.ts";

test("sun is a unit daylight direction over the sea (west)", () => {
  assert.ok(Math.abs(Math.hypot(...SUN_DIR) - 1) < 1e-9);
  const elevation = (Math.asin(SUN_DIR[1]) * 180) / Math.PI;
  assert.ok(elevation > 30 && elevation < 60, `elevation ${elevation}`);
  assert.ok(SUN_DIR[0] < 0, "sun should sit on the sea (west) side");
  // shadow camera far is 170: the light must stay inside it
  assert.ok(Math.hypot(SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z) < 120);
});

test("sky is continuous across the horizon and bluer at zenith", () => {
  const above = skyRadiance([1, 0.0005, 0]);
  const below = skyRadiance([1, -0.0005, 0]);
  above.forEach((c, i) => assert.ok(Math.abs(c - below[i]) < 0.02));
  const zen = skyRadiance([0, 1, 0]);
  assert.ok(zen[2] > zen[0] * 2, "zenith should be clearly blue");
  const hor = skyRadiance([0, 0.01, 1]);
  assert.ok(hor[0] / hor[2] > zen[0] / zen[2], "horizon is paler than zenith");
});

test("sky has no harsh orange glow", () => {
  for (let i = 0; i < 400; i++) {
    const a = (i / 400) * 2 * Math.PI,
      y = ((i * 37) % 100) / 100;
    const c = Math.sqrt(1 - y * y);
    const [r, g, b] = skyRadiance([Math.cos(a) * c, y, Math.sin(a) * c]);
    assert.ok(r <= b * 1.25, `warm cast at ${a},${y}: ${r},${g},${b}`);
  }
});

test("environment map is finite, bright enough below the horizon", () => {
  const w = 32,
    h = 16,
    data = skyEnvironmentData(w, h);
  assert.equal(data.length, w * h * 4);
  for (let k = 0; k < data.length; k++) assert.ok(Number.isFinite(data[k]));
  let minLower = Infinity;
  for (let j = 0; j < h / 2; j++)
    for (let i = 0; i < w; i++)
      for (let n = 0; n < 3; n++)
        minLower = Math.min(minLower, data[(j * w + i) * 4 + n]);
  assert.ok(minLower > 0.2, `lower hemisphere too dark: ${minLower}`);
});
