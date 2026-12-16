import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  advance,
  createLoadout,
  launch,
  loadout,
} from "../../src/gameplay/shooting.ts";
import { createCityCast } from "../../src/gameplay/shot-world.ts";
import { sidearmModel } from "../../src/player/sidearms.ts";

test("short clicks survive a frame, holding the pistol fires once, and reloads belong to one slot", () => {
  const kit = createLoadout();
  assert.equal(kit.slot, null);
  kit.switch();
  kit.press();
  kit.release();
  assert.ok(kit.step(0.02));
  kit.press();
  for (let i = 0; i < 100; i++) kit.step(0.02);
  assert.equal(kit.rounds, 10);
  kit.reload();
  kit.step(0.4);
  kit.switch();
  assert.equal(kit.rounds, 30);
  assert.equal(kit.reloadLeft, 0);
  kit.equip("pistol");
  assert.equal(kit.rounds, 10);
  kit.reload();
  kit.step(1.1);
  assert.equal(kit.rounds, 12);
  kit.holster();
  assert.equal(kit.step(0.05), false);
});
test("automatic bursts preserve cadence across frame rates and stop on blur", () => {
  for (const hz of [20, 30, 60, 144]) {
    const kit = createLoadout();
    kit.switch();
    kit.switch();
    kit.press();
    for (let i = 0; i < hz; i++) kit.step(1 / hz);
    assert.equal(kit.rounds, 18);
    kit.cancel();
    assert.equal(kit.step(0.2), false);
    kit.press();
    for (let i = 0; i < 2 * hz; i++) kit.step(1 / hz);
    assert.equal(kit.rounds, 0);
    assert.ok(kit.reloadLeft > 0);
    kit.reset();
    assert.equal(kit.slot, null);
    kit.switch();
    kit.switch();
    assert.equal(kit.rounds, 30);
  }
});
const V = T.Vector3;
function city(options = {}) {
  return createCityCast({
    objects: [],
    ground: () => 0,
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
    ...options,
  });
}
test("a bolt falls in flight and stops at the first thin wall, even on a long frame", () => {
  const panel = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    2,
  );
  for (const [i, z] of [-6, -2].entries())
    panel.setMatrixAt(
      i,
      new T.Matrix4().makeScale(3, 3, 0.1).setPosition(0, 1, z),
    );
  const shot = launch("pistol", new V(0, 1, 0), new V(0, 1, -10), 0);
  const hit = advance(
    shot,
    0.08,
    city({ objects: [panel], agents: [{ x: 0, y: 0, z: -3 }] }),
  );
  assert.equal(hit.kind, "wall");
  assert.ok(Math.abs(shot.position.z + 1.95) < 0.001);
  assert.ok(shot.position.y < 1);
  assert.equal(shot.life, 0);
});
test("moving actors, rotated vehicles, and ground use nearest contact", () => {
  const car = new T.Group();
  car.rotation.y = Math.PI / 2;
  car.position.set(1.7, 0, -6);
  const a = { x: 0, y: 0, z: -2 };
  const cast = city({ agents: [a], movers: [{ root: car }] });
  const start = new V(0, 1, 0),
    end = new V(0, 1, -20);
  assert.equal(cast(start, end).ref, a);
  a.x = 2;
  assert.equal(cast(start, end).ref, car);
  car.visible = false;
  assert.equal(cast(start, end), null);
  const hit = cast(start, new V(0, -2, -3));
  assert.equal(hit.kind, "ground");
  assert.ok(Math.abs(hit.point.y) < 0.001);
});
test("both props are batched and sample all four atlas swatches without bleeding", () => {
  for (const slot of Object.keys(loadout)) {
    const atlas = new T.Texture();
    const { root, tip } = sidearmModel(slot, atlas);
    const swatches = new Set();
    assert.equal(root.children.filter((o) => o.isMesh).length, 3);
    assert.ok(tip.position.z < 0);
    for (const o of root.children) {
      if (!o.isMesh) continue;
      assert.ok(o.material.isMeshStandardMaterial);
      assert.equal(o.material.map, atlas);
      assert.equal(o.material.emissive.getHex(), 0);
      const uv = o.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i),
          v = uv.getY(i);
        assert.ok(
          u > 0.005 &&
            u < 0.995 &&
            v > 0.005 &&
            v < 0.995 &&
            Math.abs(u - 0.5) > 0.005 &&
            Math.abs(v - 0.5) > 0.005,
        );
        swatches.add(Math.floor(u * 2) + 2 * Math.floor(v * 2));
      }
    }
    assert.equal(swatches.size, 4);
  }
});
test("balloons are shootable targets in front of the far wall but ignored when off the line", () => {
  const ref = {};
  const balloon = {
    kind: "balloon",
    center: new T.Vector3(0, 2, -5),
    radius: 0.23,
    ref,
  };
  const cast = city({ targets: () => [balloon] });
  const hit = cast(new T.Vector3(0, 2, 0), new T.Vector3(0, 2, -20));
  assert.equal(hit.kind, "balloon");
  assert.equal(hit.ref, ref);
  assert.equal(hit.target, balloon);
  assert.ok(Math.abs(hit.point.z + 4.77) < 1e-6);
  const miss = cast(new T.Vector3(1, 2, 0), new T.Vector3(1, 2, -20));
  assert.equal(miss, null);
});

test("a bullet meets the water before the bed, and the ground where it is dry", () => {
  const cast = createCityCast({
    objects: [],
    ground: (x) => (x < 0 ? 0.5 : -4),
    water: (x) => (x < 0 ? null : -1.55),
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
  });
  const wet = cast(new T.Vector3(3, 2, 0), new T.Vector3(5, -6, 0));
  assert.equal(wet.kind, "water");
  assert.ok(Math.abs(wet.point.y + 1.55) < 0.02);
  const dry = cast(new T.Vector3(-3, 2, 0), new T.Vector3(-5, -6, 0));
  assert.equal(dry.kind, "ground");
  assert.ok(Math.abs(dry.point.y - 0.5) < 0.02);
});
