// The railway beyond Bandra (rail-net.ts) is laid by a script. What it lays has
// to stay off the streets, off itself and off what was built by hand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  csmt,
  end,
  inTerminus,
  trackAt,
} from "../../src/world/open/csmt-layout.ts";
import { FOOTPATH } from "../../src/world/open/geo.ts";
import { onForecourt, petrolPumps } from "../../src/world/open/petrol.ts";
import {
  END,
  carLength,
  frameOf,
  offsetOf,
  railNet,
  slotAt,
  throughRoutes,
} from "../../src/world/open/rail-net.ts";
import { FIRST } from "../../src/world/open/rail-line.ts";
import { LAST, lineAt } from "../../src/world/open/rail-track.ts";
import { createStreets } from "../../src/world/open/streets.ts";

const streets = createStreets(
  JSON.parse(
    readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
  ),
);
const { tracks, cars, platforms, gantries } = railNet;
const where = (p) => `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;

test("the map follows both rail corridors from Mahalaxmi and Byculla to Parel", () => {
  const routes = throughRoutes();
  // West and east of the split, then the shared yard, then the single
  // remaining Western track beside Senapati Bapat Marg.
  for (const [x, z] of [
    [21, -1750],
    [319, -1750],
    [216, -2200],
    [324, -2200],
    [356, -2500],
    [454, -2700],
    [768, -3300],
  ]) {
    assert.ok(railNet.bedAt(x, z, 1), where({ x, z }));
    const drawn = routes.filter(({ line, from, to }) => {
      for (let i = from; i < to; i++) {
        const a = line.z[i],
          b = line.z[i + 1];
        if (a > z === b > z) continue;
        const t = (z - a) / (b - a);
        if (Math.abs(line.x[i] + t * (line.x[i + 1] - line.x[i]) - x) < 5)
          return true;
      }
      return false;
    });
    assert.equal(drawn.length, 1, where({ x, z }));
  }
});

test("trains, platforms and masts stand clear of every street", () => {
  for (const c of cars)
    for (const u of [-0.5, 0, 0.5]) {
      const long = carLength(c.kind) * u,
        x = c.x + Math.cos(c.yaw) * long,
        z = c.z - Math.sin(c.yaw) * long;
      assert.ok(!streets.paved(x, z, null, 2), where({ x, z }));
    }
  for (const { line, k, from, to } of platforms)
    for (let u = from; u <= to; u += 0.5) {
      const p = frameOf(line, u, slotAt(k));
      assert.ok(!streets.paved(p.x, p.z, null, 1), where(p));
    }
  for (const { line, i, posts } of gantries)
    for (const off of posts) {
      const p = frameOf(line, i, off);
      assert.ok(!streets.paved(p.x, p.z, null, 1), where(p));
    }
});

test("no track comes to an end on a street or its footpath", () => {
  let stops = 0;
  for (const t of tracks)
    for (const [i, u] of [t.from, t.to].entries()) {
      const off = offsetOf(t, u);
      if (t.ends[i] === END.open) {
        const p = frameOf(t.line, u, off);
        assert.ok(!streets.paved(p.x, p.z), where(p));
      }
      if (t.ends[i] !== END.buffer) continue;
      stops++;
      for (const w of [-1.25, 0, 1.25]) {
        const p = frameOf(t.line, u, off + w);
        assert.ok(!streets.paved(p.x, p.z, null, FOOTPATH), where(p));
      }
    }
  assert.ok(stops > 40, `${stops} buffer stops`);
});

test("no train stands in another", () => {
  for (const a of cars)
    for (const b of cars) {
      if (a.train >= b.train || Math.hypot(a.x - b.x, a.z - b.z) > 21) continue;
      const [c, s] = [Math.cos(a.yaw), Math.sin(a.yaw)],
        half = carLength(b.kind) / 2;
      for (let t = -half; t <= half; t += 1) {
        const dx = b.x + Math.cos(b.yaw) * t - a.x,
          dz = b.z - Math.sin(b.yaw) * t - a.z,
          u = Math.abs(dx * c - dz * s) - carLength(a.kind) / 2,
          v = Math.abs(dx * s + dz * c);
        assert.ok(u > 0 || v > 3.2, where(a));
      }
    }
});

test("tracks meet the streets that they cross at their level", () => {
  let met = 0;
  for (const t of tracks) {
    if (t.k !== 0) continue;
    for (let i = t.from + 1; i < t.to; i++) {
      const p = frameOf(t.line, i, 0),
        on = streets.surfaceAt(p.x, p.z);
      if (!on?.street || on.kerb || on.street.deck) continue;
      met++;
      assert.ok(Math.abs(p.y - on.y) < 0.35, `${where(p)} ${p.y} ${on.y}`);
    }
  }
  assert.ok(met > 40, `${met} crossings`);
});

test("the line runs on from CSMT and through Bandra without a step", () => {
  const fans = tracks.filter((t) => t.ends[0] === END.fan);
  assert.equal(fans.length, 4);
  for (const i of [0, 1, 2, 3]) {
    const x = csmt.x - trackAt(i, end),
      z = csmt.z + end;
    assert.ok(
      fans.some((t) => {
        const p = frameOf(t.line, t.from, offsetOf(t, t.from));
        return (
          Math.hypot(p.x - x, p.z - z) < 0.1 &&
          Math.abs(p.y - csmt.level - 0.17) < 0.02
        );
      }),
      `track ${i}`,
    );
  }
  for (const z of [FIRST, LAST]) {
    const at = lineAt(z),
      ends = tracks.filter((t) =>
        [t.from, t.to].some((i) => {
          const p = frameOf(t.line, i, 0);
          return (
            Math.hypot(p.x - at.x, p.z - z) < 0.2 && Math.abs(p.y - at.y) < 0.05
          );
        }),
      );
    assert.ok(ends.filter((t) => t.k === 0 || t.k === -1).length >= 2, `${z}`);
  }
});

test("what was built by hand keeps its ground", () => {
  const pumps = [...petrolPumps.values()];
  for (const t of tracks)
    for (let u = t.from; u <= t.to; u += 0.5) {
      const p = frameOf(t.line, u, offsetOf(t, u));
      assert.ok(!pumps.some((q) => onForecourt(q, p.x, p.z, 1)), where(p));
      if (p.z > csmt.z + end + 1) assert.ok(!inTerminus(p.x, p.z), where(p));
    }
});
