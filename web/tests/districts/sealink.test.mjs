import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deckHeight,
  seaLinkHeight,
  seaLinkClear,
  LANES,
  SPAWN,
  X0,
  X1,
  H,
  CREST,
  TOWERS,
  PLAZA_X,
  MEDIAN,
} from "../../src/districts/sealink.ts";

test("deck starts level with the city street and ends level on Bandra", () => {
  assert.equal(deckHeight(X0), 0);
  assert.equal(deckHeight(-12), 0);
  assert.equal(deckHeight(PLAZA_X), 0);
  assert.equal(deckHeight(X1), 0);
  assert.equal(seaLinkHeight(-830, 9), 0);
});

test("profile is continuous, smooth and drivable (grade under 11 %)", () => {
  let prev = deckHeight(X0),
    prevSlope = 0,
    peak = 0;
  for (let x = X0 - 0.25; x >= X1; x -= 0.25) {
    const h = deckHeight(x),
      slope = (h - prev) / 0.25;
    assert.ok(Math.abs(h - prev) < 0.03, `jump at x=${x}`);
    assert.ok(Math.abs(slope) < 0.11, `grade ${slope} at x=${x}`);
    assert.ok(Math.abs(slope - prevSlope) < 0.004, `kink at x=${x}`);
    prev = h;
    prevSlope = slope;
    peak = Math.max(peak, h);
  }
  assert.ok(Math.abs(peak - (H + CREST)) < 0.01);
  for (const t of TOWERS) assert.ok(deckHeight(t) > H);
});

test("height is only defined on the structure", () => {
  assert.equal(seaLinkHeight(-7, 0), -Infinity);
  assert.equal(seaLinkHeight(-851, 0), -Infinity);
  assert.equal(seaLinkHeight(-300, 11.5), -Infinity);
  assert.equal(seaLinkHeight(-300, -3), deckHeight(-300));
});

test("lanes are clear for a car-sized body along their whole extent", () => {
  for (const lane of LANES)
    for (let x = lane.x0; x >= lane.x1; x -= 0.5)
      assert.ok(seaLinkClear(x, lane.z, 1), `lane ${lane.z} at ${x}`);
  assert.ok(seaLinkClear(SPAWN.x, SPAWN.z, 1));
  assert.equal(SPAWN.yaw, Math.PI / 2);
});

test("barriers, median and the far end block movement", () => {
  assert.ok(!seaLinkClear(-300, 8.6, 0.5)); // outer barrier face at 9
  assert.ok(seaLinkClear(-300, 8.4, 0.5));
  assert.ok(!seaLinkClear(-300, -9.2, 0));
  assert.ok(!seaLinkClear(-300, 0.3, 0)); // median
  assert.ok(!seaLinkClear(-300, 0.9, 0.5));
  assert.ok(seaLinkClear(-300, 1.1, 0.5));
  assert.ok(!seaLinkClear(-849.5, 0, 1)); // end barrier at x = -850
  assert.ok(seaLinkClear(-848.9, 0, 1));
  assert.ok(!seaLinkClear(-830, 10.2, 0.5)); // plaza side at 10.6
  assert.ok(seaLinkClear(-830, 10, 0.5));
  // Median ends leave the full width open at both ends for turning.
  assert.ok(seaLinkClear(MEDIAN.x1 + 1.2, 0, 1));
  assert.ok(seaLinkClear(MEDIAN.x0 - 1.2, 0, 1));
  assert.ok(!seaLinkClear(MEDIAN.x1 - 0.5, 0, 1));
});

test("join edge with the city street is open", () => {
  assert.ok(seaLinkClear(-8, 4, 1.5));
  assert.ok(seaLinkClear(-9, 8.5, 1.2)); // promenade side is the city's to judge
  assert.ok(!seaLinkClear(-7.9, 4, 0)); // beyond x0 is not ours
  assert.ok(!seaLinkClear(-14, 8.5, 1)); // seawall stub / barrier from x -12.6
});

test("a car can U-turn in the Bandra plaza", () => {
  for (let a = 0; a <= Math.PI; a += 0.05) {
    const r = 6.25,
      x = PLAZA_X - 22 - Math.sin(a) * r,
      z = Math.cos(a) * r;
    assert.ok(seaLinkClear(x, z, 1.1), `${x},${z}`);
  }
});
