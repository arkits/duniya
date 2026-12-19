import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  createWanted,
  createPursuit,
  headingError,
  steerKeys,
  pickSpawn,
  respond,
  crewSize,
  RESPONSE,
  STARS_AT,
  GRACE,
  LOSE_TIME,
  MAX_STARS,
} from "../../src/gameplay/police.ts";
import { drive } from "../../src/vehicles/physics.ts";

test("there are five stars, each further off than the last", () => {
  const w = createWanted();
  assert.equal(MAX_STARS, 5);
  for (let level = 1; level <= MAX_STARS; level++) {
    w.raise(STARS_AT[level] - STARS_AT[level - 1]);
    assert.equal(w.level, level);
  }
  w.raise(50);
  assert.equal(w.level, MAX_STARS);
});

test("each star sends more, then the CID, then the army", () => {
  const least = [0, 1, 2, 3, 4, 5].map((level) => respond(level, () => 0)),
    most = [0, 1, 2, 3, 4, 5].map((level) => respond(level, () => 0.999));
  assert.deepEqual(least[0], { police: 0, cid: 0, army: 0 });
  assert.deepEqual([least[1], most[1]], Array(2).fill(least[1]));
  assert.deepEqual([least[1].police, crewSize("police", 1, () => 0)], [1, 2]);
  assert.equal(
    crewSize("police", 1, () => 0.999),
    4,
  );
  assert.deepEqual([least[2].police, most[2].police], [2, 3]);
  assert.deepEqual([least[3].police, most[3].police], [3, 5]);
  assert.deepEqual([least[3].cid, most[3].cid], [1, 1]);
  assert.ok(least[4].cid > most[3].cid && least[4].police >= most[3].police);
  assert.ok(RESPONSE.slice(0, 5).every((r) => !r.army));
  assert.ok(least[5].army >= 3);
});

test("a crime nobody saw leaves the police looking", () => {
  const w = createWanted();
  w.raise();
  assert.equal(w.level, 1);
  assert.equal(w.spotted, false);
  w.update(0.1, true);
  assert.equal(w.spotted, true);
  // One more crime in plain sight gives nothing away that they don't know.
  w.raise();
  assert.equal(w.spotted, true);
  for (let t = 0; t <= GRACE; t += 0.5) w.update(0.5, false);
  assert.equal(w.spotted, false);
});

test("the stars stay until nobody has seen the player for long enough", () => {
  const w = createWanted();
  w.raise(2);
  let event = null;
  for (let t = GRACE; t < LOSE_TIME[2] - 1; t += 0.5)
    event ??= w.update(0.5, false);
  assert.equal(event, null);
  w.update(0.5, true); // seen again: the clock restarts
  assert.equal(w.lost, 0);
  let t = 0;
  for (; !event; t += 0.5) event = w.update(0.5, false);
  assert.equal(event, "escaped");
  assert.ok(Math.abs(t - LOSE_TIME[2]) <= 0.5);
  assert.equal(w.level, 0);
  assert.equal(w.update(1, true), null);
});

test("steering turns towards the aim, backs out when stuck", () => {
  const car = new T.Group(); // faces -z
  const state = { speed: 0, stuck: 0, back: 0 };
  assert.ok(Math.abs(headingError(car, { x: 0, z: -10 })) < 1e-9);
  assert.ok(headingError(car, { x: -10, z: -10 }) > 0, "aim to the left is +");
  let keys = steerKeys(state, car, { x: -10, z: -30 }, false, 0.1);
  assert.ok(keys.has("KeyA") && keys.has("KeyW"));
  keys = steerKeys(state, car, { x: 10, z: -30 }, false, 0.1);
  assert.ok(keys.has("KeyD"));
  // Pinned against a wall with the throttle open.
  for (let i = 0; i < 15; i++)
    steerKeys(state, car, { x: 0, z: -40 }, false, 0.1);
  assert.ok(state.back > 0);
  keys = steerKeys(state, car, { x: 0, z: -40 }, false, 0.1);
  assert.ok(keys.has("KeyS"));
  // Final approach: stops short of the player.
  const calm = { speed: 0, stuck: 0, back: 0 };
  keys = steerKeys(calm, car, { x: 0, z: -3 }, true, 0.1);
  assert.ok(!keys.has("KeyW"));
});

test("a van keeps to the pace and the distance it is given", () => {
  const car = new T.Group(),
    van = (more) => ({ speed: 12, stuck: 0, back: 0, ...more });
  const ahead = { x: 0, z: -80, speed: 20 };
  assert.ok(steerKeys(van(), car, ahead, false, 0.1).has("KeyW"));
  assert.ok(steerKeys(van({ cap: 9 }), car, ahead, false, 0.1).has("KeyS"));
  const near = { x: 0, z: -16 };
  assert.ok(!steerKeys(van({ speed: 8 }), car, near, true, 0.1).has("KeyS"));
  const gun = van({ speed: 8, standoff: 13 });
  assert.ok(steerKeys(gun, car, near, true, 0.1).has("KeyS"));
});

test("a van drives down an open avenue and pulls up beside the player", () => {
  const root = new T.Group();
  root.userData.half = 1.19;
  root.position.set(72, 0, 120);
  const cop = { root, live: true, v: 0, half: 1.19 };
  const pursuit = createPursuit([cop], {
    drive,
    roadClear: () => true,
    aim: (_cop, to) => ({ ...to, final: true }),
  });
  const target = { x: 72, z: -60 };
  let top = 0;
  for (let i = 0; i < 60 * 20; i++) {
    pursuit.update(1 / 60, target);
    top = Math.max(top, cop.v);
  }
  const d = Math.hypot(root.position.x - target.x, root.position.z - target.z);
  assert.ok(top > 15, `top ${top}`);
  assert.ok(d < 8 && d > 2, `stopped ${d} m away`);
  assert.ok(cop.v < 1);
});

test("vans spawn out of sight, behind the camera and clear of traffic", () => {
  const points = [
    { x: 0, z: -120 }, // ahead
    { x: 0, z: 120 }, // behind
    { x: 0, z: 30 }, // too close
    { x: 10, z: 125 }, // behind but blocked
  ];
  const at = pickSpawn(
    points,
    { x: 0, z: 0 },
    { x: 0, z: -1 },
    (x) => x !== 10,
    60,
    150,
  );
  assert.deepEqual(at, { x: 0, z: 120 });
  assert.equal(pickSpawn([{ x: 0, z: 10 }], { x: 0, z: 0 }), null);
});
