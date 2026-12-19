import test from "node:test";
import assert from "node:assert/strict";
import {
  beatPoint,
  beats,
  beatsNear,
  followBeat,
  STRIP,
} from "../../src/world/fort-walks.ts";
import {
  AVENUES,
  BLOCKS,
  HALF,
  KERB,
  STREETS,
  WALK,
} from "../../src/world/fort-plan.ts";
import { createStreetCrowd } from "../../src/crowd/street-crowd.ts";
import { createSim } from "../../src/crowd/crowd-ai.ts";

const random = (seed) => () =>
  ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
/** On a footpath: off the carriageways, and not inside a building. */
const onPavement = (x, z) => {
  const road =
    AVENUES.some((a) => Math.abs(x - a) < HALF) ||
    STREETS.some((s) => Math.abs(z - s) < HALF);
  const built = BLOCKS.some(
    ([i, j]) =>
      x > 72 * i + HALF + WALK &&
      x < 72 * (i + 1) - HALF - WALK &&
      z > 84 * j + HALF + WALK &&
      z < 84 * (j + 1) - HALF - WALK,
  );
  return !road && !built;
};

test("the walks of Fort keep to the pavement, corners included", () => {
  for (const [n, beat] of beats.entries())
    for (const dir of [1, -1])
      for (const off of STRIP) {
        const r = { beat, k: 0, t: 10, off, dir };
        let last = beatPoint(r),
          walked = 0;
        const sides = new Set();
        for (let i = 0; i < 60; i++) {
          const q = followBeat(r),
            l = Math.hypot(q.x - last.x, q.z - last.z);
          assert.ok(l < 9, `beat ${n}: a step of ${l} m`);
          walked += l;
          sides.add(r.k);
          for (let t = 0; t <= 1; t += 0.1) {
            const x = last.x + (q.x - last.x) * t,
              z = last.z + (q.z - last.z) * t;
            assert.ok(
              x < -HALF ||
                x > KERB.x ||
                Math.abs(z) > KERB.z ||
                onPavement(x, z),
              `beat ${n} at ${x}, ${z}`,
            );
          }
          last = q;
        }
        assert.ok(walked > 250, `beat ${n}: ${walked} m`);
        assert.equal(sides.size, beat.sides.length);
      }
});

test("every street of Fort has people on it", () => {
  const rnd = random(7),
    sim = createSim({ rnd }),
    site = {
      live: true,
      height: () => 0.12,
      clear: (x, z) => onPavement(x, z),
    };
  const make = (mode) =>
    sim.add({ x: 1e6, z: 1e6, site, mode, speed: 1.2, pose: 0 });
  const none = {
    inTile: () => [],
    at: () => [],
    surfaceAt: () => null,
  };
  const crowd = createStreetCrowd({
    sim,
    rnd,
    walkers: Array.from({ length: 78 }, () => make("wander")),
    circles: Array.from({ length: 10 }, () => [make(), make()]),
    open: {
      streets: none,
      covers: () => false,
      coverAt: () => 1,
      ready: () => true,
      clear: site.clear,
      fort: () => true,
    },
  });
  for (const x of AVENUES.slice(1))
    for (const z of [-126, -42, 42, 126]) {
      const pos = { x: x - 10, y: 0.12, z };
      for (let k = 0; k < 200; k++) {
        crowd.update(pos, { x: 0, z: -1 });
        sim.update(1 / 30, pos);
      }
      const near = sim.agents.filter(
        (a) => Math.hypot(a.x - pos.x, a.z - pos.z) < 60,
      );
      assert.ok(near.length > 12, `${near.length} people at ${x}, ${z}`);
      for (const a of near) assert.ok(onPavement(a.x, a.z));
    }
  assert.ok(beatsNear(72, 0, 100).length > 60);
});
