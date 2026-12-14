import test from "node:test";
import assert from "node:assert/strict";
import { Texture } from "three";
import { buildHall } from "../../../src/arenas/temple/environment.js";
import { templeGrade } from "../../../src/arenas/temple/index.js";
import { PLATFORM, SHRINES } from "../../../src/arenas/temple/layout.js";

test("the interior grade has finite shader inputs even with outdoor haze disabled", () => {
  assert.equal(templeGrade.opacity, 0);
  for (const [key, value] of Object.entries(templeGrade))
    assert.ok([value].flat().every(Number.isFinite), key);
});

test("shrine oil cups share the batched hall geometry and sit on the offering shelves", async () => {
  const maps = { stone: new Texture(), relief: new Texture() };
  const { group, shrineFires } = await buildHall(maps);
  assert.ok(
    group.children.length <= 8,
    "merge repeated shrine and pillar ornaments",
  );
  for (const s of SHRINES) {
    const lights = shrineFires.filter(
      (f) => Math.abs(f.z - s.z) < 1.6 && Math.sign(f.x) === Math.sign(s.x),
    );
    assert.ok(lights.length >= 2);
    for (const f of lights) {
      assert.ok(f.y > PLATFORM + 0.24 && f.y < PLATFORM + 0.41);
      assert.ok(Math.abs(f.x - s.x) < 1.6);
      assert.ok(f.size > 0);
    }
  }
  for (const m of group.children) {
    m.geometry.computeBoundingSphere();
    assert.ok(Number.isFinite(m.geometry.boundingSphere.radius));
    m.geometry.dispose();
    m.material.dispose();
  }
});
