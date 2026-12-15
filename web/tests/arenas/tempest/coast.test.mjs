import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RINGS,
  SPAWN,
  BOSS,
  WALL_BREAKS,
  toPolar,
  skyline,
} from "../../../src/arenas/tempest/layout.ts";
import { sprayTexture } from "../../../src/arenas/tempest/textures.ts";

test("the spawn looks through a break in the seawall towards Vritra", () => {
  let lo = 0,
    hi = 1;
  const line = (t) => [
    SPAWN.x + (BOSS.x - SPAWN.x) * t,
    SPAWN.z + (BOSS.z - SPAWN.z) * t,
  ];
  for (let i = 0; i < 20; i++) {
    const t = (lo + hi) / 2;
    if (toPolar(...line(t)).r > RINGS.wall) lo = t;
    else hi = t;
  }
  const [, z] = line(lo);
  assert.ok(WALL_BREAKS.some(([start, end]) => start < z && z < end));
});

test("the city has repeatable silhouettes and lights mounted on rooftop masts", () => {
  const parts = skyline();
  assert.deepEqual(parts, skyline());
  const beacons = parts.filter((p) => p.kind === 2);
  assert.ok(beacons.length > 0);
  for (const b of beacons) {
    assert.ok(
      parts.some(
        (p) =>
          p.kind === 1 &&
          p.x === b.x &&
          p.z === b.z &&
          Math.abs(p.y + p.h - b.y) < 1e-6,
      ),
    );
  }
});

test("spray carries sparse drops separately from its soft mist envelope", () => {
  const spray = sprayTexture();
  const { data } = spray.image;
  let drops = 0,
    mist = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i]) drops++;
    if (data[i + 3]) mist++;
  }
  assert.ok(drops > 0 && mist > 4 * drops);
  assert.deepEqual(data, sprayTexture().image.data);
});
