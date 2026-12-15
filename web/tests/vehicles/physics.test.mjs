import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Vector3 } from "three";
import { drive, SPECS } from "../../src/vehicles/physics.ts";

const DT = 1 / 60;
const car = (small = false, z = 0) => {
  const c = new Object3D();
  c.userData.half = small ? 0.65 : 1.19;
  c.position.set(0, 0.015, z);
  return c;
};
// Mirrors main.js: three points along the car axis must be clear.
const clearOf =
  (blocked = () => false) =>
  (c, next) => {
    const axis = new Vector3(0, 0, c.userData.half).applyQuaternion(
      c.quaternion,
    );
    return [-1, 0, 1].every(
      (t) => !blocked(next.clone().addScaledVector(axis, t)),
    );
  };
const run = (c, v, secs, keys, clear = clearOf(), dt = DT) => {
  for (let t = 0; t < secs; t += dt) {
    v = drive(c, v, dt, new Set(keys), clear);
    assert.ok(Number.isFinite(v) && Number.isFinite(c.position.x));
  }
  return v;
};

test("bicycle pedals with either forward key, coasts and brakes to rest", () => {
  for (const key of ["KeyW", "ArrowUp"]) {
    const c = car();
    Object.assign(c.userData, { bicycle: true, bike: true, half: 0.5 });
    const speed = run(c, 0, 9, [key]);
    assert.ok(c.userData.physics.pedalling);
    assert.ok(speed > 7 && speed < SPECS.bicycle.top);
    const coasting = run(c, speed, 1, []);
    assert.ok(!c.userData.physics.pedalling);
    assert.ok(coasting < speed && coasting > speed * 0.85);
    assert.equal(run(c, coasting, 2, [key, "Space"]), 0);
    assert.ok(!c.userData.physics.pedalling);
  }
});

test("taxi passes 80 km/h well inside 65 m (smoke test path)", () => {
  const c = car();
  let v = 0;
  while (v * 3.6 <= 81) v = drive(c, v, DT, new Set(["KeyW"]), clearOf());
  assert.ok(-c.position.z < 55, `took ${-c.position.z} m`);
  assert.ok(Math.abs(c.position.x) < 1e-9);
});

test("Space brakes from 85 km/h to exactly 0 and holds", () => {
  const c = car();
  const v = run(c, 23.6, 3.5, ["Space"]);
  assert.equal(v, 0);
  assert.ok(-c.position.z < 28, `braking distance ${-c.position.z}`);
  const z = c.position.z;
  assert.equal(run(c, v, 1, []), 0);
  assert.equal(c.position.z, z);
});

test("coasting slows, S brakes then reverses, W brakes a reversing car", () => {
  const c = car();
  let v = run(c, 20, 2, []);
  assert.ok(v < 20 && v > 10);
  v = run(c, v, 6, ["KeyS"]);
  assert.ok(v < 0 && v >= -SPECS.taxi.reverseTop);
  const back = v;
  v = run(c, v, 0.3, ["KeyW"]);
  assert.ok(v > back);
});

test("A steers left forward and mirrors in reverse; no yaw at standstill", () => {
  const c = car();
  run(c, 10, 1, ["KeyW", "KeyA"]);
  assert.ok(c.rotation.y > 0.3 && c.position.x < 0);
  const r = car();
  run(r, -4, 1, ["KeyS", "KeyA"]);
  assert.ok(r.rotation.y < 0);
  const s = car();
  run(s, 0, 1, ["KeyA"]);
  assert.equal(s.rotation.y, 0);
});

test("steering is smooth and speed-sensitive", () => {
  const c = car();
  drive(c, 10, DT, new Set(["KeyA"]), clearOf());
  assert.ok(c.userData.physics.steer < 0.1, "steer ramps in");
  const turn = (v) => {
    const k = car();
    run(k, v, 0.5, ["KeyA"]);
    return k.rotation.y / (v * 0.5); // heading change per metre travelled
  };
  assert.ok(turn(6) > turn(28) * 2.5);
});

test("rickshaw: lower top speed, tighter turns, quicker steering", () => {
  const t = car(),
    a = car(true);
  const vt = run(t, 0, 25, ["KeyW"]),
    va = run(a, 0, 25, ["KeyW"]);
  assert.ok(va < 20 && vt > 30, `${va} ${vt}`);
  const tt = car(),
    aa = car(true);
  run(tt, 5, 2, ["KeyA"]);
  run(aa, 5, 2, ["KeyA"]);
  assert.ok(aa.rotation.y > tt.rotation.y);
});

test("high-speed cornering is grip limited and scrubs speed", () => {
  const c = car();
  const v = run(c, 30, 2, ["KeyW", "KeyA"]);
  assert.ok(v < 30);
  assert.ok(c.rotation.y < (SPECS.taxi.grip * 9.81 * 2) / 25);
});

test("thin wall stops car at 30 m/s even with 50 ms frames, then reverses away", () => {
  const c = car();
  const wall = clearOf((q) => q.z < -20 && q.z > -20.3);
  let v = run(c, 30, 1.5, ["KeyW"], wall, 0.05);
  assert.ok(c.position.z > -20 + 1.19, `tunnelled to ${c.position.z}`);
  assert.ok(Math.abs(v) <= 3);
  const z = c.position.z;
  v = run(c, v, 1.5, ["KeyS"], wall);
  assert.ok(v < 0 && c.position.z > z + 1);
});

test("slides along a wall at a glancing angle", () => {
  const c = car();
  c.rotation.y = -0.3; // heading forward-right toward wall at x > 1.5
  const wall = clearOf((q) => q.x > 1.5);
  run(c, 12, 2, ["KeyW"], wall);
  assert.ok(c.position.z < -8, `stuck at ${c.position.z}`);
  assert.ok(c.position.x <= 1.5);
});

test("recovers when already overlapping an obstacle", () => {
  const c = car();
  const blob = clearOf((q) => q.distanceTo(new Vector3(0, 0.015, 0)) < 1);
  const v = run(c, 0, 2, ["KeyW"], blob);
  assert.ok(c.position.z < -3, "drove out");
  assert.ok(v > 0);
});

test("external speed reset clears slip state", () => {
  const c = car();
  run(c, 30, 0.6, ["KeyA", "Space"]);
  drive(c, 0, DT, new Set(), clearOf());
  assert.equal(c.userData.physics.lat, 0);
});
