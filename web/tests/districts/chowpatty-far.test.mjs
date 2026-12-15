import test from "node:test";
import assert from "node:assert/strict";
import {
  SHORES,
  farShore,
  onLanding,
  shoreAt,
  shoreLength,
} from "../../src/districts/chowpatty-far.ts";
import { BOUNDS } from "../../src/districts/chowpatty.ts";

test("far shore layout is deterministic", () => {
  assert.deepEqual(farShore(), farShore());
});

test("shoreAt walks each polyline with unit tangents and inland normals", () => {
  for (const pts of SHORES) {
    const L = shoreLength(pts);
    for (let s = 0; s <= L; s += L / 37) {
      const p = shoreAt(pts, s);
      assert.ok(Math.abs(Math.hypot(p.tx, p.tz) - 1) < 1e-9);
      assert.ok(Math.abs(p.tx * p.nx + p.tz * p.nz) < 1e-9);
    }
    const a = shoreAt(pts, 0),
      b = shoreAt(pts, L);
    assert.deepEqual([a.x, a.z], pts[0]);
    assert.deepEqual([b.x, b.z], pts[pts.length - 1]);
  }
});

test("buildings stand inland, well away from the beach and bridge landing", () => {
  const { buildings, lights, lamps, trees } = farShore();
  assert.ok(buildings.length > 200, "dense skyline");
  assert.ok(lamps.length > 80 && lights.length > lamps.length);
  assert.ok(trees.length > 80);
  const cx = (BOUNDS.x0 + BOUNDS.x1) / 2,
    cz = (BOUNDS.z0 + BOUNDS.z1) / 2;
  for (const b of buildings) {
    assert.ok(Math.hypot(b.x - cx, b.z - cz) > 450, `${b.x},${b.z}`);
    assert.ok(!onLanding(b.x, b.z), `on the landing road: ${b.x},${b.z}`);
    assert.ok(b.h > 5 && b.h < 200 && b.lit > 0 && b.lit < 0.5);
    // inland of the nearest waterfront segment
    let best = Infinity,
      side = 0;
    for (const pts of SHORES) {
      const L = shoreLength(pts);
      for (let s = 0; s <= L; s += 5) {
        const p = shoreAt(pts, s),
          d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < best) {
          best = d;
          side = (b.x - p.x) * p.nx + (b.z - p.z) * p.nz;
        }
      }
    }
    assert.ok(side > 0, `building in the water at ${b.x},${b.z}`);
  }
});
