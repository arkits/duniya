import test from "node:test";
import assert from "node:assert/strict";
import { dress, stature, idlePose, PIECES } from "../../src/crowd/crowd-outfits.js";

const lcg = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

test("crowd wardrobe mixes Indian and western dress for both scans", () => {
  const rnd = lcg(11);
  const kinds = {};
  for (let i = 0; i < 400; i++) {
    const o = dress(rnd, { female: i % 2 === 0 });
    kinds[o.kind] = (kinds[o.kind] ?? 0) + 1;
    for (const k of ["top", "bottom", "drape"])
      assert.ok(Number.isInteger(o[k]));
    assert.ok(o.skin >= 0 && o.skin <= 1 && o.hair >= 0 && o.hair <= 1);
    if (o.kind === "sari")
      assert.ok(o.mask & PIECES.long && o.mask & PIECES.pallu);
    if (i % 2)
      assert.ok(!(o.mask & (PIECES.long | PIECES.shawl)), "men wear no sari");
  }
  for (const k of ["sari", "salwar", "western", "shirt", "tee", "kurta"])
    assert.ok(kinds[k] > 10, k + " " + kinds[k]);
});

test("police wear khaki with a cap and belt; children are short", () => {
  const rnd = lcg(5);
  const o = dress(rnd, { role: "police" });
  assert.equal(o.kind, "police");
  assert.ok(o.mask & PIECES.cap && o.mask & PIECES.belt);
  for (let i = 0; i < 50; i++) {
    assert.ok(stature(rnd, false, true) < 1.35);
    const h = stature(rnd, true, false);
    assert.ok(h >= 1.5 && h <= 1.65);
  }
  assert.equal(idlePose(rnd, "photo"), 13);
});
