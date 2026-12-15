import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { ROLL_DV, rollKick, unroll } from "../../src/physics/rollover.js";
import { createPhysics } from "../../src/physics/solver.js";
import { makeRoadClear } from "../../src/vehicles/collisions.js";
import { drive } from "../../src/vehicles/physics.js";

const DT = 1 / 60;
function car(x = 0, z = 0, yaw = 0) {
  const root = new Group();
  root.userData.half = 1.19;
  root.add(new Mesh(new BoxGeometry(1.7, 1.4, 4), new MeshStandardMaterial()));
  const shade = new Mesh(new BoxGeometry(2, 0.01, 4.4));
  shade.userData.groundShadow = true;
  root.add(shade);
  root.position.set(x, 0.015, z);
  root.rotation.y = yaw;
  return root;
}

// Drive into a parked car's flank; returns it and the furthest it leaned.
function broadside(speed, options = {}) {
  const me = car(),
    target = car(0, -3.4, Math.PI / 2);
  const cars = [me, target],
    roadClear = makeRoadClear({ cars, canMove: options.clear ?? (() => true) });
  const physics = createPhysics({ cars, roadClear, ...options });
  let lean = 0,
    v = speed;
  for (let i = 0; i < 60 * 8; i++) {
    v = drive(me, v, DT, new Set(["Space"]), roadClear);
    v = physics.step(DT, { active: me, speed: v });
    lean = Math.max(lean, physics.bodies.get(target).tilt ?? 0);
  }
  return { target, lean, physics };
}

test("only a hard sideways blow trips a car, and never a bus", () => {
  assert.equal(rollKick(car(), ROLL_DV - 0.1), null);
  const kick = rollKick(car(), -9);
  assert.equal(kick.side, -1);
  assert.ok(kick.rate > 0 && kick.lift > 0);
  const bus = car();
  bus.userData.parkedBus = true;
  assert.equal(rollKick(bus, 12), null);
});

test("a modest side hit rocks the car and drops it back upright", () => {
  const { target, lean } = broadside(10);
  assert.ok(lean > 0.04 && lean < 0.7, "rocked " + lean);
  assert.equal(target.userData.roll, undefined, "back on its wheels");
  assert.equal(target.children.length, 2, "parts returned to the root");
  assert.equal(target.rotation.z, 0);
});

test("a big side hit rolls the car over, and it lies still on its side or roof", () => {
  const { target } = broadside(19);
  const st = target.userData.roll;
  assert.ok(st?.done, "came to rest");
  assert.ok(st.angle > 1.2, "over: " + st.angle);
  assert.ok(target.position.z < -5, "carried along: " + target.position.z);
  // The body group lies tilted; the shadow stays on the root, hidden.
  assert.equal(target.userData.rollBody.parent, target);
  const shade = target.children.find((o) => o.userData.groundShadow);
  assert.equal(shade.visible, false);
  unroll(target);
  assert.equal(target.userData.roll, undefined);
  assert.equal(target.userData.rollBody, undefined);
  assert.equal(shade.visible, true);
});

test("a car knocked over a kerb comes to rest on the footpath", () => {
  // 15 cm up from z = -8 onwards.
  const ground = (x, z) => (z < -8 ? 0.15 : 0);
  const { target } = broadside(16, {
    ground,
    settle: (o) => (o.position.y = ground(0, o.position.z) + 0.015),
  });
  assert.ok(target.position.z < -8.5, "reached it: " + target.position.z);
  assert.ok(target.position.y > 0.1, "stands on it: " + target.position.y);
});

test("a car thrown at a wall stays on this side of it", () => {
  const clear = (q, r) => q.z > -9 + r && q.z < 200;
  const { target } = broadside(26, {
    clear: (x, z, r) => clear({ x, z }, r),
  });
  assert.ok(target.position.z > -9, "at " + target.position.z);
});
