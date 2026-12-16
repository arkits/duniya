import test from "node:test";
import assert from "node:assert/strict";
import {
  GRADES,
  LENS,
  zoneWeights,
  blendGrades,
  whiteBalance,
  hexToLinear,
} from "../../src/render/post/grades.ts";
import { snapToTexel } from "../../src/render/post/shadows.ts";
import { resolveQuality } from "../../src/render/post/pass.ts";

test("zone weights always sum to one and pick the right location", () => {
  for (const z of [
    {},
    { night: 1 },
    { bridge: 1 },
    { harbour: 1 },
    { bridge: 0.4, harbour: 0.7, night: 0.2 },
    { bridge: 2, harbour: -1 },
  ]) {
    const w = zoneWeights(z);
    const sum = w.fort + w.night + w.bridge + w.harbour + w.golden + w.dusk;
    assert.ok(Math.abs(sum - 1) < 1e-9, JSON.stringify(z));
    for (const v of Object.values(w)) assert.ok(v >= 0 && v <= 1);
  }
  assert.equal(zoneWeights({}).fort, 1);
  assert.equal(zoneWeights({ night: 1 }).night, 1);
  assert.equal(zoneWeights({ bridge: 1 }).bridge, 1);
  assert.equal(zoneWeights({ harbour: 1 }).harbour, 1);
});

test("a single location blends to exactly its own grade", () => {
  for (const key of Object.keys(GRADES)) {
    const g = blendGrades({ [key]: 1 });
    assert.equal(g.contrast, GRADES[key].contrast);
    assert.equal(g.bloom, GRADES[key].bloom);
    assert.deepEqual(g.hazeColor, hexToLinear(GRADES[key].haze.color));
  }
});

test("white balance warms above 6500 K, cools below, keeps luminance", () => {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const neutral = whiteBalance(6500, 0);
  neutral.forEach((c) => assert.ok(Math.abs(c - 1) < 1e-9));
  const warm = whiteBalance(7500),
    cool = whiteBalance(5500);
  assert.ok(warm[0] > warm[2]);
  assert.ok(cool[2] > cool[0]);
  for (const g of [warm, cool]) assert.ok(Math.abs(lum(g) - 1) < 1e-9);
});

test("grades stay in sane, mappable ranges", () => {
  for (const [key, g] of Object.entries(GRADES)) {
    assert.ok(Math.abs(g.exposure) <= 1, key);
    assert.ok(g.contrast > 0.8 && g.contrast < 1.3, key);
    assert.ok(g.saturation > 0.7 && g.saturation < 1.3, key);
    assert.ok(g.whiteTemp > 4000 && g.whiteTemp < 9000, key);
    assert.ok(g.haze.density > 0 && g.haze.density < 0.01, key);
    assert.ok(g.haze.opacity > 0 && g.haze.opacity <= 1, key);
    assert.ok(g.bloom >= 0 && g.bloom < 0.2, key);
  }
  // Filmic touches stay subtle.
  assert.ok(LENS.vignette < 0.35 && LENS.aberration < 0.003);
  // Chowpatty dusk is the coolest white balance; Fort/Gateway are warm.
  assert.ok(GRADES.night.whiteTemp < GRADES.fort.whiteTemp);
  assert.ok(GRADES.harbour.whiteTemp > 6500 && GRADES.fort.whiteTemp > 6500);
});

test("shadow frustum snaps to whole texels", () => {
  const texel = 116 / 4096;
  for (const x of [0, 0.013, -3.7, 41.2345, 1e3 + 0.5]) {
    const s = snapToTexel(x, texel);
    assert.ok(Math.abs(s - x) <= texel / 2 + 1e-12);
    const k = s / texel;
    assert.ok(Math.abs(k - Math.round(k)) < 1e-6);
  }
});

test("quality defaults to high outside the browser", () => {
  assert.equal(resolveQuality(), "high");
  assert.equal(resolveQuality("low"), "low");
});
