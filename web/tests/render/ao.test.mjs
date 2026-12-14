import { test } from "node:test";
import assert from "node:assert/strict";
import { AO_PRESETS } from "../../src/render/post/ao.js";
import { aoTint } from "../../src/render/post/composite.js";

const mid = [0.3, 0.25, 0.2];

test("open surfaces are untouched", () => {
  for (const c of [mid, [0.01, 0.008, 0.006], [5, 4, 3]])
    for (const m of aoTint(1, c)) assert.ok(Math.abs(m - 1) < 1e-9);
});

test("occlusion darkens monotonically and never brightens", () => {
  let prev = [1, 1, 1];
  for (let a = 0.9; a >= 0; a -= 0.1) {
    const m = aoTint(a, mid);
    m.forEach((ch, i) => {
      assert.ok(ch <= prev[i] + 1e-9 && ch <= 1 && ch >= 0);
    });
    prev = m;
  }
});

test("multi-bounce keeps creases above plain AO and tints by surface", () => {
  const [r, g, b] = aoTint(0.4, [0.4, 0.2, 0.1]);
  assert.ok(Math.min(r, g, b) >= 0.4);
  assert.ok(r > b, "warm surface keeps warm bounce");
});

test("already dark pixels (dark skin, night shade) are occluded less", () => {
  const dark = aoTint(0.4, [0.004, 0.003, 0.0025]);
  const lit = aoTint(0.4, mid);
  assert.ok(dark[1] > lit[1] + 0.1);
  assert.ok(dark[1] < 1, "still grounded");
});

test("strength 0 disables AO", () => {
  for (const m of aoTint(0, mid, 0)) assert.equal(m, 1);
});

test("low quality skips the contact taps and blur", () => {
  assert.equal(AO_PRESETS.low.contact, 0);
  assert.equal(AO_PRESETS.low.blur, false);
  assert.ok(AO_PRESETS.high.contact > 0);
  assert.ok(AO_PRESETS.low.samples <= AO_PRESETS.high.samples);
});
