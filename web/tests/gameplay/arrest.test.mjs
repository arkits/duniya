import test from "node:test";
import assert from "node:assert/strict";
import {
  shouldDeploy,
  shouldRecall,
  createOfficer,
  stepOfficer,
  grabbed,
  EXIT,
  HOLD,
  DOOR_HOLD,
  STUCK,
} from "../../src/gameplay/arrest.js";

const run = (o, seconds, opts, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) stepOfficer(o, dt, opts);
  return o;
};

test("the SUV deploys only when stopped near a slow target", () => {
  const near = { distance: 10, copSpeed: 1, onFoot: true, targetSpeed: 5 };
  assert.equal(shouldDeploy(near), true);
  assert.equal(shouldDeploy({ ...near, distance: 30 }), false);
  assert.equal(shouldDeploy({ ...near, copSpeed: 8 }), false);
  assert.equal(shouldDeploy({ ...near, onFoot: false, targetSpeed: 1 }), true);
  assert.equal(shouldDeploy({ ...near, onFoot: false, targetSpeed: 9 }), false);
});

test("the crew is recalled when the player drives off", () => {
  assert.equal(
    shouldRecall({ inCar: true, targetSpeed: 12, fromSuv: 5 }),
    true,
  );
  assert.equal(
    shouldRecall({ inCar: true, targetSpeed: 0, fromSuv: 5 }),
    false,
  );
  assert.equal(
    shouldRecall({ inCar: false, targetSpeed: 5, fromSuv: 20 }),
    false,
  );
  assert.equal(
    shouldRecall({ inCar: false, targetSpeed: 5, fromSuv: 90 }),
    true,
  );
});

test("an officer climbs out, then runs the player down", () => {
  const o = createOfficer(0, 0);
  const opts = { goal: { x: 0, z: 20 }, door: { x: 0, z: 0 }, recall: false };
  run(o, EXIT * 0.5, opts);
  assert.equal(o.state, "exit");
  assert.equal(o.z, 0);
  run(o, EXIT, opts);
  assert.equal(o.state, "chase");
  run(o, 6, opts);
  assert.ok(o.z > 18 && o.z < 20, `stops in reach, z=${o.z}`);
  assert.ok(Math.abs(o.yaw) < 0.05, "faces the player");
});

test("an officer detours round a blocked line", () => {
  const o = createOfficer(0, 0);
  o.state = "chase";
  const wall = (x, z) => !(z > 3 && z < 4 && Math.abs(x) < 1.5);
  run(o, 8, {
    goal: { x: 0, z: 10 },
    door: { x: 0, z: 0 },
    recall: false,
    clear: wall,
  });
  assert.ok(o.z > 8, `got past the wall, z=${o.z}`);
});

test("a recalled officer boards, even when the door is blocked", () => {
  const o = createOfficer(0, 10);
  o.state = "chase";
  run(o, 5, { goal: { x: 0, z: 30 }, door: { x: 0, z: 0 }, recall: true });
  assert.equal(o.state, "aboard");

  const b = createOfficer(0, 10);
  b.state = "chase";
  const blocked = (x, z) => z > 2;
  run(b, 0.2, {
    goal: { x: 0, z: 30 },
    door: { x: 0, z: 0 },
    recall: true,
    clear: blocked,
  });
  assert.equal(b.state, "return");
  run(b, STUCK + 3, {
    goal: { x: 0, z: 30 },
    door: { x: 0, z: 0 },
    recall: true,
    clear: blocked,
  });
  assert.equal(b.state, "aboard");
});

test("the grab needs time in reach and a slow target", () => {
  const o = createOfficer(0, 0);
  o.state = "chase";
  const dt = 1 / 60;
  let t = 0;
  while (!grabbed(o, dt, { distance: 0.8, onFoot: true, speed: 1 })) t += dt;
  assert.ok(Math.abs(t - HOLD) < 0.05);

  const r = createOfficer(0, 0);
  r.state = "chase";
  for (let i = 0; i < 120; i++)
    assert.equal(
      grabbed(r, dt, { distance: 0.8, onFoot: true, speed: 5 }),
      false,
    );

  const d = createOfficer(0, 0);
  d.state = "chase";
  t = 0;
  while (!grabbed(d, dt, { distance: 0.5, onFoot: false, speed: 0 })) t += dt;
  assert.ok(Math.abs(t - DOOR_HOLD) < 0.05);
  assert.equal(
    grabbed(createOfficer(0, 0), dt, { distance: 0.1, onFoot: true, speed: 0 }),
    false,
    "not while climbing out",
  );
});
