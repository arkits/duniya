import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadCrowd, populate, POSE } from "../../src/crowd/crowd.ts";
import { bakedJoints, createFall } from "../../src/crowd/fall.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { righten } from "../../src/physics/tipping.ts";

// Load the crowd bakes from public/ without a browser.
const root = new URL("../../public", import.meta.url);
globalThis.fetch = async (url) => {
  const data = readFileSync(new URL("." + url, root + "/"));
  return {
    arrayBuffer: async () =>
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  };
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

const DT = 1 / 60;
const shadow = (w, d) =>
  new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial());

// A motorcycle riding along -z at 9 m/s, hit broadside by the player's car.
async function crash({ clear = () => true } = {}) {
  const scene = new T.Scene();
  const bike = new T.Group(),
    car = new T.Group();
  Object.assign(bike.userData, { bike: true, half: 0.65 });
  bike.position.set(0, 0.015, 8);
  Object.assign(car.userData, { half: 1.19, halfWidth: 0.8, height: 1.5 });
  car.rotation.y = Math.PI / 2;
  car.position.set(9.5, 0.015, 2);
  let speed = 11;
  const entry = { root: bike, v: 9, live: true };
  const movers = [entry];
  const update = await populate(
    scene,
    { road: { height: () => 0.015, clear } },
    shadow,
    movers,
  );
  const physics = createPhysics({
    cars: [car],
    movers,
    roadClear: () => true,
    crowd: () => update,
    pedClear: clear,
  });
  const pos = new T.Vector3(6, 0, 4);
  const eye = new T.Vector3(6, 2, 2);
  const step = () => {
    if (!entry.knocked && !entry.rejoin) bike.position.z -= entry.v * DT;
    if (bike.userData.tip) speed *= 0.9; // brakes
    car.position.x -= speed * DT;
    speed = physics.step(DT, { active: car, speed });
    update(DT, pos, eye);
  };
  const shell = scene.getObjectByName("Traffic Shell");
  const rider = () => update.agents.find((a) => a.role === "rider");
  const helmet = () => {
    const m = new T.Matrix4();
    shell.getMatrixAt(shell.count - 1, m);
    return new T.Vector3().setFromMatrixPosition(m);
  };
  return { scene, bike, car, entry, update, step, shell, rider, helmet };
}

function comeOff(w) {
  for (let i = 0; i < 180 && !w.rider(); i++) w.step();
  assert.ok(w.rider(), "came off");
}

test("a rider comes off a crashed motorcycle where they sat, flies on, then gets up", async () => {
  const w = await crash();
  let before;
  for (let i = 0; i < 180 && !w.rider(); i++) {
    if (w.shell.count) before = w.helmet().sub(w.bike.position);
    w.step();
  }
  const a = w.rider();
  assert.ok(a, "came off");
  assert.ok(w.bike.userData.tip);
  assert.equal(a.mode, "fallen");
  assert.equal(w.shell.count, 1, "one helmet, on the rider");
  // One frame of flight and the bike's first lean, nothing more.
  assert.ok(
    w.helmet().sub(w.bike.position).distanceTo(before) < 0.45,
    "no jump out of the saddle",
  );
  const z = a.z;
  let low = Infinity;
  for (let i = 0; i < 150; i++) {
    w.step();
    const h = w.helmet();
    assert.ok(h.toArray().every(Number.isFinite));
    low = Math.min(low, h.y);
  }
  assert.ok(a.z < z - 1.5, "carried on the way they were going");
  assert.ok(low > 0.05 && low < 0.4, "lying on the road: " + low);
  for (let i = 0; i < 60 * 25; i++) w.step();
  assert.equal(a.mode, "idle");
  const d = Math.hypot(a.x - w.bike.position.x, a.z - w.bike.position.z);
  assert.ok(d < 2, "waits by the bike: " + d);
  const h = w.helmet();
  assert.ok(h.y > 1.6 && h.y < 1.9, "helmet on a standing head: " + h.y);
  assert.ok(Math.hypot(h.x - a.x, h.z - a.z) < 0.15);
});

test("a thrown rider leaves when traffic clears the bike, and the seat is filled again", async () => {
  const w = await crash();
  comeOff(w);
  const a = w.rider();
  for (let i = 0; i < 30; i++) w.step();
  righten(w.bike);
  w.step();
  w.step();
  assert.ok(a.x > 1e5);
  assert.equal(w.scene.getObjectByName("Fallen resident"), undefined);
  assert.equal(w.shell.count, 1);
});

test("a wall stops a thrown rider", async () => {
  const w = await crash({ clear: (x, z, r = 0.3) => z > -0.2 + r });
  comeOff(w);
  for (let i = 0; i < 180; i++) w.step();
  assert.ok(w.rider().z > -0.2);
});

test("shooting a rider on the ground keeps them down without standing them up first", async () => {
  const w = await crash();
  comeOff(w);
  const a = w.rider();
  for (let i = 0; i < 120; i++) w.step();
  const hips = w.update.bodyOf(a);
  assert.ok(w.update.shoot(a, hips, new T.Vector3(1, 0, 0), 4));
  for (let i = 0; i < 60 * 12; i++) {
    w.step();
    assert.ok(w.update.bodyOf(a).y < 0.45);
  }
  assert.ok(a.dead);
});

test("the ragdoll starts out in the baked riding pose", async () => {
  const model = await loadCrowd("a46bc9");
  const start = bakedJoints(model, POSE.ride);
  const fall = createFall(
    model,
    3,
    (body, gear) => ({ mesh: { geometry: body }, cloth: { geometry: gear } }),
    null,
    { start },
  );
  fall.fall(1e-4, new T.Vector3());
  fall.pose();
  const drawn = fall.batch.mesh.geometry.attributes.position,
    baked = model.frames[POSE.ride].attributes.position;
  const p = new T.Vector3(),
    q = new T.Vector3();
  let sum = 0;
  for (let i = 0; i < drawn.count; i++)
    sum += p
      .fromBufferAttribute(drawn, i)
      .distanceTo(q.fromBufferAttribute(baked, i));
  assert.ok(sum / drawn.count < 0.06, "mean offset " + sum / drawn.count);
});
