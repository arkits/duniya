import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  groundAnisotropy,
  isGroundSurface,
  upgradeGroundFiltering,
} from "../../src/render/filtering.ts";

test("ground anisotropy follows quality and the device limit", () => {
  assert.equal(groundAnisotropy(16, "high"), 16);
  assert.equal(groundAnisotropy(16, "low"), 8);
  assert.equal(groundAnisotropy(4, "high"), 4);
  assert.equal(groundAnisotropy(0, "high"), 1);
});

test("ground surfaces are large and face up", () => {
  assert.ok(isGroundSurface(1, 40));
  assert.ok(!isGroundSurface(0, 40), "wall");
  assert.ok(!isGroundSurface(0.95, 0.5), "small prop top");
  assert.ok(!isGroundSurface(0.5, 40), "mixed walls and floor");
});

test("roads, paving and markings get anisotropy; walls do not", () => {
  const scene = new T.Scene();
  const tex = (a) => Object.assign(new T.Texture(), { anisotropy: a });
  const road = new T.Mesh(
    new T.PlaneGeometry(12, 200),
    new T.MeshStandardMaterial({ map: tex(8), roughnessMap: tex(8) }),
  );
  road.rotation.x = -Math.PI / 2;
  const marking = new T.Mesh(
    new T.PlaneGeometry(4, 6),
    new T.MeshStandardMaterial({ map: tex(4) }),
  );
  marking.rotation.x = -Math.PI / 2;
  const wallMap = tex(8);
  const wall = new T.Mesh(
    new T.PlaneGeometry(20, 12),
    new T.MeshStandardMaterial({ map: wallMap }),
  );
  scene.add(road, marking, wall);
  const renderer = { capabilities: { getMaxAnisotropy: () => 16 } };
  const r = upgradeGroundFiltering(renderer, scene, { quality: "high" });
  assert.deepEqual(r, { level: 16, textures: 3 });
  assert.equal(road.material.map.anisotropy, 16);
  assert.equal(road.material.roughnessMap.anisotropy, 16);
  assert.equal(marking.material.map.anisotropy, 16);
  assert.equal(wallMap.anisotropy, 8);
  // Running again changes nothing.
  assert.equal(upgradeGroundFiltering(renderer, scene).textures, 0);
});
