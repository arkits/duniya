import test from "node:test";
import assert from "node:assert/strict";
import {
  shouldDeploy,
  shouldRecall,
  createOfficer,
  createZeal,
  crewTempers,
  stepOfficer,
  grabbed,
  EXIT,
  HOLD,
  DOOR_HOLD,
  STUCK,
  SPACE,
  RING,
  REACH,
  ROUGH,
  RUN,
  CORDON,
  surround,
  separate,
} from "../../src/gameplay/arrest.ts";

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

const closest = (list) => {
  let least = Infinity;
  for (const [i, a] of list.entries())
    for (const b of list.slice(i + 1))
      least = Math.min(least, Math.hypot(a.x - b.x, a.z - b.z));
  return least;
};

test("officers get their own places round the player, all in reach", () => {
  assert.ok(RING < REACH);
  const me = { x: 3, z: -2 };
  // Arriving together from one side, two of them from the same spot.
  const crew = [0, 0, 0.3, 0.4, -0.2, 0.1].map((x) =>
    createOfficer(me.x + x, me.z + 12),
  );
  const places = surround(crew, me);
  assert.ok(closest(places) > SPACE - 0.02, `${closest(places)}`);
  for (const q of places)
    assert.ok(Math.abs(Math.hypot(q.x - me.x, q.z - me.z) - RING) < 1e-6);
  // Too many for the ring: spread evenly instead.
  const eight = surround([...crew, ...crew.slice(0, 2)], me);
  assert.ok(closest(eight) > 0.95 * 2 * RING * Math.sin(Math.PI / 8));
});

test("a lone officer keeps coming from where they are", () => {
  const [q] = surround([createOfficer(0, 9)], { x: 0, z: 0 });
  assert.ok(Math.abs(q.x) < 1e-9 && Math.abs(q.z - RING) < 1e-9);
});

test("places avoid walls and the officer with the cuffs", () => {
  const me = { x: 0, z: 0 };
  const crew = [createOfficer(0, 5), createOfficer(0.1, 5)];
  const clear = (x, z) => z < 0.5;
  const places = surround(crew, me, {
    radius: CORDON,
    taken: [3 * Math.PI], // any turn count
    clear,
  });
  for (const q of places) {
    assert.ok(clear(q.x, q.z));
    assert.ok(Math.hypot(q.x, q.z + CORDON) > SPACE - 0.05);
  }
  assert.ok(closest(places) > SPACE - 0.05);
  assert.deepEqual(surround(crew, me, { clear: () => false }), [null, null]);
});

test("a whole squad closes in without overlapping", () => {
  const me = { x: 0, z: 0 },
    step = 1 / 30;
  const crew = Array.from({ length: 6 }, (_, i) =>
    createOfficer(i % 2 ? 0.05 : 0, 14 + 0.1 * i),
  );
  for (let t = 0; t < 7; t += step) {
    const places = surround(crew, me);
    for (const [i, o] of crew.entries())
      stepOfficer(o, step, {
        goal: places[i],
        stop: 0.1,
        look: me,
        recall: false,
      });
    separate(crew, step);
    if (t > 1.5) assert.ok(closest(crew) > 0.55, `t=${t} ${closest(crew)}`);
  }
  assert.ok(closest(crew) > SPACE - 0.15, `${closest(crew)}`);
  for (const o of crew) {
    assert.ok(Math.hypot(o.x, o.z) < REACH, "in reach");
    const off = Math.atan2(-o.x, -o.z) - o.yaw;
    assert.ok(Math.cos(off) > 0.95, "facing the player");
  }
});

test("a fixed officer stays put while the other gives way", () => {
  const a = { x: 0, z: 0, fixed: true },
    b = { x: 0, z: 0 };
  for (let i = 0; i < 60; i++) separate([a, b], 1 / 60);
  assert.deepEqual([a.x, a.z], [0, 0]);
  assert.ok(Math.hypot(b.x, b.z) > SPACE - 1e-6);
});

test("every crew has a patient constable and a hard one", () => {
  let seed = 7,
    rough = 0,
    first = 0;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 400; i++) {
    const pair = crewTempers(rnd);
    assert.ok(Math.min(...pair) <= 0.5 && Math.max(...pair) >= 0.5);
    rough += pair.some((t) => t > ROUGH);
    first += pair[0] > pair[1];
  }
  assert.ok(rough > 140 && rough < 260, rough + " crews with a rough one");
  assert.ok(first > 140 && first < 260, "on either side of the SUV");
});

test("temper makes a constable faster, quicker to cuff and slower to cool", () => {
  const calm = createZeal(0.1),
    hard = createZeal(0.95);
  assert.ok(!calm.rough && hard.rough);
  assert.ok(hard.anger > 2 * calm.anger && hard.settle < calm.settle);
  assert.ok(hard.lag < calm.lag);
  assert.ok(createZeal(1).run < 5.5, "a sprint still gets away");
  const covered = ({ run: top }) =>
    run(createOfficer(0, 0), 5, {
      goal: { x: 0, z: 90 },
      door: { x: 0, z: 0 },
      run: top,
    }).z;
  assert.ok(covered(hard) > covered(calm) + 1);
  assert.ok(covered(calm) < RUN * 5);
  const cuffs = ({ hold: patience }) => {
    const o = createOfficer(0, 0);
    o.state = "chase";
    let t = 0;
    const at = { distance: 0.8, onFoot: true, speed: 0, patience };
    while (!grabbed(o, 1 / 60, at)) t += 1 / 60;
    return t;
  };
  assert.ok(cuffs(hard) < 0.6 * cuffs(calm));
  // How hard they hit is down to build alone.
  assert.equal(createZeal(0, 0.5).power, createZeal(1, 0.5).power);
  assert.ok(createZeal(0.5, 1).power > 1.5 * createZeal(0.5, 0).power);
});
