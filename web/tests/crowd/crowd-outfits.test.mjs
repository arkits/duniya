import test from "node:test";
import assert from "node:assert/strict";
import {
  dress,
  distinguish,
  styleResident,
  stature,
  idlePose,
  PIECES,
} from "../../src/crowd/crowd-outfits.ts";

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
    assert.ok(h >= 1.44 && h <= 1.8);
  }
  assert.equal(idlePose(rnd, "photo"), 13);
});

test("children have clean faces, child outfits and no adult props", () => {
  const rnd = lcg(232);
  for (let i = 0; i < 200; i++) {
    const args = { child: true, female: i % 2 === 0 };
    const o = dress(rnd, args);
    styleResident(o, rnd(), args);
    assert.equal(o.hair, 0);
    assert.ok(o.mask & PIECES.clean);
    assert.ok(["tee", "kurta", "salwar", "western"].includes(o.kind));
    assert.equal(
      o.mask & (PIECES.phone | PIECES.uniform | PIECES.vest | PIECES.apron),
      0,
    );
  }
});

test("adult height, builds and accessories vary independently", () => {
  const rnd = lcg(135);
  const heights = [],
    weights = [],
    shoulders = [];
  let seen = 0;
  for (let i = 0; i < 500; i++) {
    const args = { child: false, female: i % 2 === 0, seated: i % 5 === 0 };
    const o = dress(rnd, args);
    const twin = { ...o },
      seed = rnd();
    const build = styleResident(o, seed, args);
    assert.deepEqual(styleResident(twin, seed, args), build);
    assert.deepEqual(twin, o);
    seen |= o.mask;
    heights.push(stature(rnd, args.female, false));
    weights.push(build[0]);
    shoulders.push(build[1]);
    if (args.seated || o.mask & PIECES.shawl)
      assert.equal(o.mask & (PIECES.pack | PIECES.sling), 0);
    assert.ok(!(o.mask & PIECES.glasses && o.mask & PIECES.shades));
    const hair = o.mask & (PIECES.curls | PIECES.part | PIECES.crop);
    if (hair) {
      assert.equal(o.mask & (PIECES.cap | PIECES.knit), 0);
      assert.ok([PIECES.curls, PIECES.part, PIECES.crop].includes(hair));
    }
  }
  const span = (a) => Math.max(...a) - Math.min(...a);
  assert.ok(
    span(heights) > 0.44 && span(weights) > 1.8 && span(shoulders) > 1.8,
  );
  for (const name of [
    "vest",
    "curls",
    "crop",
    "part",
    "knit",
    "pack",
    "sling",
    "glasses",
    "shades",
    "flowers",
    "earrings",
  ])
    assert.ok(seen & PIECES[name], name);
});

test("neighbours get distinct colours, keeping matching sari pieces together", () => {
  const rnd = lcg(22);
  for (let i = 0; i < 50; i++) {
    const o = dress(rnd, { female: i % 2 === 0 });
    const colour = () => (o.kind === "sari" ? o.drape : o.top);
    const nearby = new Set([colour()]);
    distinguish(o, nearby);
    assert.ok(!nearby.has(colour()));
    if (o.kind === "sari") assert.equal(o.bottom, o.drape);
  }
});

test("each group of three officers draws a shuffled set of uniform textures", () => {
  const rnd = lcg(7431),
    kits = [],
    orders = new Set();
  for (let group = 0; group < 6; group++) {
    const batch = Array.from({ length: 3 }, () =>
      dress(rnd, { role: "police", kits }),
    );
    for (const o of batch) assert.ok(o.mask & PIECES.uniform);
    orders.add(batch.map((o) => o.pattern).join(""));
    assert.deepEqual(batch.map((o) => o.pattern).sort(), [0, 1, 2]);
    assert.equal(new Set(batch.map((o) => o.drape)).size, 3);
  }
  assert.ok(orders.size > 1);
  assert.equal(
    dress(rnd, { role: "police", child: true }).mask & PIECES.uniform,
    0,
  );
});
