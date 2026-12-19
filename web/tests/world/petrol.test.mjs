import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createCanvas } from "@napi-rs/canvas";
import { createCityCast } from "../../src/gameplay/shot-world.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.ts";
import { onImpact } from "../../src/vehicles/damage.ts";
import { drive } from "../../src/vehicles/physics.ts";
import { parkingBays } from "../../src/vehicles/street-parking.ts";
import {
  petrolPumps,
  paintPumps,
  onForecourt,
} from "../../src/world/open/petrol.ts";
import { loadMap } from "./load-map.mjs";

function at(p, u, v, y = 0) {
  return {
    x: p.x + u * p.cos + v * p.sin,
    y: p.y + y,
    z: p.z - u * p.sin + v * p.cos,
  };
}

test("every Bhar Lo forecourt has three clear approaches and working collisions", async (t) => {
  const open = await loadMap(t);
  const parked = parkingBays(open.streets, []);
  assert.equal(petrolPumps.size, 31);
  for (const [key, p] of petrolPumps) {
    await open.streamer.prime(p.x, p.z, 0);
    open.update(p.x, p.z, 0, 0, 0);
    const tile = open.streamer.tileAt(p.x, p.z);
    assert.equal(tile.petrol, p, key);
    assert.equal(open.place(p.x, p.z), "Bhar Lo Petroleum");
    assert.ok(!parked.some((b) => onForecourt(p, b.x, b.z, 4.5)), key);
    for (const u of [-8.5, 0, 8.5]) {
      const road = at(p, u, 15);
      assert.equal(open.streets.surfaceAt(road.x, road.z)?.kerb, false, key);
      const lip = at(p, u, 12.85);
      assert.ok(
        Math.abs(open.height(lip.x, lip.z) - open.height(road.x, road.z)) <
          0.06,
        key + " lowered kerb",
      );
      for (let v = -4; v <= 15; v += 0.5) {
        const q = at(p, u, v);
        assert.ok(open.clear(q, 1.1, true), key + " driveway " + u + "," + v);
        if (v < 10) assert.equal(open.height(q.x, q.z), p.y);
      }
    }
    for (let u = -14; u <= 14; u++)
      for (let v = -10; v <= 10; v++) {
        const { x, z } = at(p, u, v);
        assert.ok(open.ground(x, z) < p.y, key + " paving");
      }
    for (const [u, v] of [
      [-4.5, 3.05],
      [4.5, -0.05],
      [-12, 7.6],
      [9, -8],
      [0, -8],
    ]) {
      assert.equal(open.clear(at(p, u, v), 0.35), false, key);
      assert.equal(open.clear(at(p, u, v), 1, true), false, key);
    }
    const overhead = open.ray(at(p, 0, 0, 1), { x: 0, y: 1, z: 0 }, 10);
    assert.ok(Math.abs(overhead - 3.93) < 0.01, key);
    const mesh = open.streamer.held
      .get(key)
      .handle.getObjectByName("Bhar Lo Petroleum");
    assert.ok(mesh.material.map);
    const matrix = new T.Matrix4();
    mesh.getMatrixAt(0, matrix);
    mesh.updateWorldMatrix(true, false);
    const front = new T.Vector3(0, 0, 10)
      .applyMatrix4(matrix)
      .applyMatrix4(mesh.matrixWorld);
    assert.ok(front.distanceTo(at(p, 0, 10)) < 0.001, key);
  }
});

test("a pump icon marks the same plot on the minimap and zoomed city map", () => {
  const { x, z } = petrolPumps.values().next().value;
  for (const unit of [0, 3]) {
    const ctx = createCanvas(80, 80).getContext("2d");
    ctx.translate(40 - x, 40 - z);
    paintPumps(ctx, x - 40, x + 40, z - 40, z + 40, unit);
    assert.ok(ctx.getImageData(40, 40, 1, 1).data[3]);
  }
});

test("a distant canopy gives way to the detailed model and shares its atlas", async (t) => {
  const open = await loadMap(t);
  const [key, p] = petrolPumps.entries().next().value;
  await open.streamer.prime(p.x, p.z, 0);
  function draw(x) {
    open.update(x, p.z, 0, 0, 1000);
    return open.streamer.held
      .get(key)
      .handle.getObjectByName("Bhar Lo Petroleum");
  }
  const far = draw(p.x + 820);
  const near = draw(p.x);
  assert.equal(near.material, far.material);
  assert.ok(near.geometry.index.count > far.geometry.index.count);
  assert.equal(near.castShadow, true);
  assert.equal(far.castShadow, false);
  assert.equal(draw(p.x + 820).geometry, far.geometry);
});

test("a round reaching a dispenser blows both islands once, even after streaming", async (t) => {
  const open = await loadMap(t);
  const [key, p] = petrolPumps.entries().next().value;
  await open.streamer.prime(p.x, p.z, 0);
  function draw(x) {
    open.update(x, p.z, 0, 0, 1000);
    return open.streamer.held
      .get(key)
      .handle.getObjectByName("Bhar Lo Petroleum").geometry;
  }
  const intact = draw(p.x);
  const cast = createCityCast({
    objects: [],
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
    ground: open.height,
    walls: open.shot,
  });
  const fire = open.pumpFire;
  const from = new T.Vector3().copy(at(p, 0, 3.05, 1.4));
  for (const target of [
    at(p, 0, 3.05, 8),
    at(p, 0, -9, 1.4),
    at(p, -12, 7.6, 2),
  ]) {
    const hit = cast(from, new T.Vector3().copy(target));
    assert.equal(hit.kind, "wall");
    assert.equal(fire.shot(hit.point), false);
  }
  const hit = cast(from, new T.Vector3().copy(at(p, 6, 3.05, 1.4)));
  assert.equal(hit.kind, "wall");
  assert.equal(fire.burnt(p), false);
  assert.equal(fire.shot(hit.point), true);
  assert.equal(fire.shot(hit.point), false);
  const burnt = draw(p.x);
  assert.notEqual(burnt, intact);
  const blasts = [];
  const blast = (q) => blasts.push(q);
  fire.update(0.01, blast);
  assert.deepEqual(blasts, [at(p, 4.5, 3.05, 0.55)]);
  fire.update(0.3, blast);
  assert.deepEqual(blasts, [at(p, 4.5, 3.05, 0.55), at(p, -4.5, 3.05, 0.55)]);
  draw(p.x + 820);
  assert.equal(draw(p.x), burnt);
  assert.equal(fire.shot(at(p, -4.5, 3.05, 1)), false);
  fire.reset();
  assert.equal(draw(p.x), intact);
});

test("driving into the pump triggers a blast and restarting cancels the chain reaction", async (t) => {
  const open = await loadMap(t);
  const p = petrolPumps.values().next().value;
  await open.streamer.prime(p.x, p.z, 0);
  open.update(p.x, p.z, 0, 0, 0);
  const fire = open.pumpFire;
  t.after(onImpact(fire.crash));
  const point = at(p, -4.5, 4.5, 0.5);
  assert.equal(fire.crash({ ...point, wall: false, loss: 10 }), false);
  assert.equal(fire.crash({ ...point, wall: true, loss: 1.8 }), false);
  const clear = makeRoadClear({
    canMove: (q, r) => open.clear(q, r, true),
    canStand: (q, r) => open.clear(q, r),
  });
  const car = new T.Group();
  car.position.copy(at(p, -4.5, 9));
  car.rotation.y = p.yaw;
  car.userData.half = 1.19;
  let speed = 9;
  const keys = new Set(["KeyW"]);
  for (let i = 0; i < 45 && !fire.burnt(p); i++)
    speed = drive(car, speed, 1 / 60, keys, clear);
  assert.ok(fire.burnt(p));
  const blasts = [];
  fire.update(0.01, (q) => blasts.push(q));
  assert.deepEqual(blasts, [at(p, -4.5, 3.05, 0.55)]);
  fire.reset();
  fire.update(1, () => assert.fail("blast after reset"));
  assert.equal(fire.burnt(p), false);
});
