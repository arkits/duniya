import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HALL,
  PILLAR,
  BOSS,
  SPAWN,
  TORCHES,
  BRAZIERS,
  PLATFORM,
  floorHeight,
  walkable,
  waterDepth,
  roots,
} from "../../../src/arenas/temple/layout.js";

test("spawn is walkable, flooded and faces the boss", () => {
  assert.ok(walkable(SPAWN.x, SPAWN.z, 0.32));
  assert.ok(waterDepth(SPAWN.x, SPAWN.z) > 0.2);
  // yaw 0 looks toward -z; the boss must be ahead within a few degrees.
  const toBoss = Math.atan2(-(BOSS.x - SPAWN.x), -(BOSS.z - SPAWN.z));
  assert.ok(Math.abs(toBoss - SPAWN.yaw) < 0.25);
  const d = Math.hypot(BOSS.x - SPAWN.x, BOSS.z - SPAWN.z);
  assert.ok(d > 6 && d < 12, "framing distance " + d);
});

test("steps climb monotonically to the platform", () => {
  let last = 0;
  for (let x = 0; x <= HALL.halfWidth; x += 0.1) {
    const h = floorHeight(x, 0);
    assert.ok(h >= last);
    assert.equal(h, floorHeight(-x, 0));
    last = h;
  }
  assert.equal(last, PLATFORM);
  assert.ok(PLATFORM > HALL.water, "platforms stay dry");
});

test("pillars, braziers, walls and the living boss block movement", () => {
  assert.ok(!walkable(PILLAR.x, PILLAR.zs[1], 0.3));
  assert.ok(!walkable(BRAZIERS[0].x, BRAZIERS[0].z, 0.3));
  assert.ok(!walkable(HALL.halfWidth, 0, 0.3));
  assert.ok(!walkable(0, HALL.back, 0.3));
  assert.ok(!walkable(BOSS.x, BOSS.z, 0.3, true));
  assert.ok(walkable(BOSS.x, BOSS.z, 0.3, false));
});

test("the boss can be reached with the axe from walkable ground", () => {
  // Some ring of points just outside her collision radius is walkable.
  const r = BOSS.radius + 0.4;
  let ok = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.3)
    if (walkable(BOSS.x + Math.sin(a) * r, BOSS.z + Math.cos(a) * r, 0.32))
      ok++;
  assert.ok(ok > 10);
});

test("torches sit on pillar faces and roots are deterministic", () => {
  assert.ok(TORCHES.length >= 6);
  for (const t of TORCHES) assert.ok(Math.abs(Math.abs(t.x) - PILLAR.x) < 1);
  assert.deepEqual(roots(5, 3), roots(5, 3));
  for (const r of roots()) {
    assert.ok(Math.abs(r.x) < HALL.halfWidth);
    assert.ok(r.top - r.length > 1.5, "roots hang above head height");
  }
});
