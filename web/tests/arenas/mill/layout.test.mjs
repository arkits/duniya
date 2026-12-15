import test from "node:test";
import assert from "node:assert/strict";
import {
  HALL,
  SPAWN,
  BOSS_START,
  FIRES,
  bays,
  columns,
  walkable,
  wetness,
} from "../../../src/arenas/mill/layout.ts";
import { RULES } from "../../../src/arenas/mill/fight.ts";

test("spawn and boss start are on open floor, a fair distance apart", () => {
  assert.ok(walkable(SPAWN.x, SPAWN.z));
  assert.ok(walkable(BOSS_START.x, BOSS_START.z, RULES.boss.radius));
  const d = Math.hypot(SPAWN.x - BOSS_START.x, SPAWN.z - BOSS_START.z);
  assert.ok(d > RULES.slam.range, "player starts outside slam range");
  assert.ok(d < 16, "but close enough to frame the boss like the mock");
});

test("bays cover the hall and columns line both galleries", () => {
  const b = bays();
  assert.equal(b[0], HALL.firstBay);
  assert.ok(b.at(-1) <= HALL.maxZ);
  assert.equal(columns().length, b.length * 2);
});

test("walls and columns block, the central aisle is clear", () => {
  assert.equal(walkable(HALL.maxX, 0), false);
  const c = columns()[0];
  assert.equal(walkable(c.x, c.z), false);
  for (let z = -40; z < 24; z += 1) assert.ok(walkable(0, z), "aisle z=" + z);
});

test("fires sit on the floor inside the hall, away from the spawn", () => {
  for (const f of FIRES) {
    assert.ok(f.x > HALL.minX && f.x < HALL.maxX);
    assert.ok(Math.hypot(f.x - SPAWN.x, f.z - SPAWN.z) > 2);
  }
});

test("wetness peaks inside puddles and is zero on dry floor", () => {
  assert.equal(wetness(0, 2), 1);
  assert.equal(wetness(15, 25), 0);
});
