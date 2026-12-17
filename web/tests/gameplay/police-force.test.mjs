import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  createPoliceForce,
  policeFleet,
} from "../../src/gameplay/police-force.ts";
import { aimAt } from "../../src/gameplay/foot-police.ts";
import { CALL, LOSE_TIME } from "../../src/gameplay/police.ts";

const DT = 1 / 20;
const suv = () => {
  const root = new T.Group();
  Object.assign(root.userData, { half: 1.3, halfWidth: 0.9, doorZ: 0 });
  return root;
};
/** A long straight road with the player at the origin, and no scenery. */
function scene({ patrols = [], beats = [], sees = () => true } = {}) {
  const cops = policeFleet(suv),
    asked = new Set(),
    crowd = { left: [], back: [] };
  for (const c of cops)
    if (!c.ready) Object.assign(c, { root: suv(), half: 1.3, ready: true });
  const members = [];
  const out = (m) => m.duty === "on" && !!m.o;
  const foot = {
    members,
    out,
    enlist(kind) {
      const h = { root: new T.Group() };
      const m = { h, kind, duty: "on", o: null, cop: null, agent: null };
      members.push(m);
      return m;
    },
    post(m, { x, z }) {
      m.h.root.position.set(x, 0, z);
      m.o = { state: "chase" };
    },
    stow: (m) => Object.assign(m, { duty: "off", o: null, agent: null }),
    climbIn() {},
    begin() {},
    end() {},
    casualties: () => [],
    // Straight back to where they came from once they are called off.
    step: (m, _dt, { recall }) => recall,
  };
  const force = createPoliceForce({
    cops,
    foot,
    // On rails: wherever it is pointed, at a fixed speed.
    drive(root, _v, dt, keys) {
      if (!keys.has("KeyW")) return 0;
      const { x, z } = root.position,
        d = Math.hypot(x, z) || 1;
      root.position.x -= (x / d) * 14 * dt;
      root.position.z -= (z / d) * 14 * dt;
      root.rotation.y = Math.atan2(x, z);
      return 14;
    },
    roadClear: () => true,
    settle() {},
    aim: (_c, to) => ({ ...to, final: true }),
    roads: () =>
      Array.from({ length: 90 }, (_, i) => ({
        x: 0,
        z: 10 * (i - 45),
        yaw: 0,
      })),
    cars: [],
    movers: [],
    repair() {},
    sight: (from, to) => sees(from, to),
    clear: () => true,
    patrols,
    callIn(patrol, body) {
      const { root } = patrol;
      Object.assign(patrol, { root: body, live: false });
      return root;
    },
    beats: () => beats.filter((a) => !a.onCall),
    leaveCrowd(a) {
      a.onCall = true;
      crowd.left.push(a);
    },
    joinCrowd(a) {
      a.onCall = null;
      crowd.back.push(a);
    },
    match() {},
    prepare: (kind) => asked.add(kind),
  });
  const s = {
    pos: new T.Vector3(),
    car: null,
    speed: 0,
    door: { x: 0, z: 0 },
    facing: 0,
    view: { x: 0, z: -1 },
    guarding: false,
    cuffed: false,
    down: false,
    hidden: false,
    indoors: false,
  };
  let time = 0;
  /** Runs for `seconds`, or until `stop`. Returns [event, s it took]. */
  const run = (seconds, stop = () => false) => {
    for (let t = 0; t < seconds; t += DT) {
      const event = force.step(DT, s, (time += DT));
      if (event || stop()) return [event, t];
    }
    return [null, seconds];
  };
  run(DT);
  return { force, foot, cops, s, run, asked, crowd };
}
const count = (force, kind) => force.live.filter((c) => c.kind === kind).length;

test("with no police about, a crime brings nobody at first", () => {
  const { force, run } = scene();
  force.crime();
  const [, t] = run(60, () => force.live.length > 0);
  assert.ok(t >= CALL[0] - 0.1 && t <= CALL[1] + 0.1, `sent after ${t} s`);
  assert.equal(force.spotted, false);
  // From a way off, too.
  const [unit] = force.live;
  assert.ok(unit.root.position.length() > 140);
  const [, arrival] = run(60, () => force.spotted);
  assert.ok(arrival > 4);
  assert.ok(unit.sees);
});

test("out of sight the stars stay for a while, then everyone goes home", () => {
  const { force, s, run } = scene();
  s.hidden = true;
  force.crime();
  const [event, t] = run(200);
  assert.equal(event, "escaped");
  assert.ok(t > LOSE_TIME[1] - 4);
  assert.ok(force.live.every((c) => c.leaving));
  assert.equal(force.sirens.length, 0);
});

test("a patrol car that sees the player gives chase, others drive on", () => {
  const at = (z, yaw) => {
    const t = { root: suv(), live: true, v: 8, police: true };
    t.root.position.z = z;
    t.root.rotation.y = yaw;
    return t;
  };
  const near = at(30, 0),
    far = at(-140, Math.PI),
    body = near.root;
  const { force, run } = scene({ patrols: [near, far] });
  run(1);
  assert.equal(force.live.length, 0, "no crime, no chase");
  force.crime();
  run(0.5);
  assert.deepEqual(
    force.live.map((c) => c.root),
    [body],
  );
  assert.notEqual(near.root, body);
  assert.equal(force.spotted, true);
  assert.equal(far.live, true);
});

test("walls hide the player from a patrol round the corner", () => {
  const t = { root: suv(), live: true, v: 8, police: true };
  t.root.position.z = 25;
  const { force, run } = scene({ patrols: [t], sees: () => false });
  force.crime();
  run(5);
  assert.equal(force.spotted, false);
  assert.equal(force.live.length, 0);
});

test("a constable on the beat runs over, and goes back to it", () => {
  const a = { x: 4, y: 0, z: 14, yaw: Math.PI, role: "police", mode: "wander" };
  const { force, foot, crowd, s, run } = scene({ beats: [a] });
  force.crime();
  run(0.5);
  assert.deepEqual(crowd.left, [a]);
  assert.equal(foot.members.filter(foot.out).length, 1);
  s.hidden = true;
  for (const m of foot.members) m.sees = false;
  force.cops.forEach((c) => (c.ready = false));
  const [event] = run(200);
  assert.equal(event, "escaped");
  run(0.2);
  assert.deepEqual(crowd.back, [a]);
  assert.equal(foot.members.filter(foot.out).length, 0);
});

test("the CID comes at three stars and the army at five", () => {
  for (const [weight, cid, army] of [
    [2, 0, 0],
    [4, 1, 0],
    [7, 3, 0],
    [11, 3, 4],
  ]) {
    const { force, s, run, asked } = scene();
    s.car = suv(); // moving, so that nobody gets out
    s.speed = 20;
    force.crime(weight);
    let most = { cid: 0, army: 0 };
    run(80, () => {
      for (const k of ["cid", "army"])
        most[k] = Math.max(most[k], count(force, k));
      return force.live.length >= 9;
    });
    run(8);
    for (const k of ["cid", "army"])
      most[k] = Math.max(most[k], count(force, k));
    assert.deepEqual(most, { cid, army }, `crimes of ${weight}`);
    assert.equal(asked.has("army"), weight >= 7);
  }
});

test("taking a patrol car leaves its crew in the road and after the player", () => {
  const t = { root: suv(), live: true, v: 3, police: true };
  t.root.position.set(3, 0, 0);
  const { force, foot, s, run } = scene({ patrols: [t] });
  const body = t.root,
    fresh = suv();
  assert.equal(force.seize(t, fresh), body);
  force.crime(2);
  assert.equal(t.root, fresh);
  const crew = foot.members.filter(foot.out);
  assert.equal(crew.length, 2);
  for (const m of crew) {
    assert.equal(m.cop, null);
    assert.ok(m.h.root.position.distanceTo(body.position) < 2);
    m.sees = true;
  }
  s.car = body;
  run(0.5);
  assert.equal(force.wanted.level, 2);
  assert.equal(force.spotted, true);
  // Long gone: nobody is left standing about.
  s.pos.set(0, 0, 500);
  run(0.2);
  assert.equal(foot.members.filter(foot.out).length, 0);
});

test("a unit of the response can be taken, its crew aboard or not", () => {
  for (const onFoot of [true, false]) {
    const { force, foot, s, run } = scene();
    // Too fast for the crew to get out, or standing there.
    s.car = suv();
    s.speed = onFoot ? 0 : 20;
    force.crime();
    run(60, () =>
      onFoot
        ? force.live.some((c) => c.parked)
        : force.live.some((c) => c.root.position.length() < 30),
    );
    const [c] = force.live,
      body = c.root,
      fresh = suv(),
      { seats } = c;
    assert.equal(!!c.parked, onFoot);
    const before = foot.members.filter(foot.out);
    assert.equal(before.length, onFoot ? seats : 0);
    assert.equal(force.seize(c, fresh), body);
    assert.equal(body.visible, true);
    assert.equal(c.root, fresh);
    assert.equal(c.live, false);
    assert.equal(fresh.visible, false);
    const after = foot.members.filter(foot.out);
    assert.equal(after.length, seats, "nobody vanishes, nobody is doubled");
    if (onFoot) assert.deepEqual(after, before);
    // The place it held is free for the next one.
    run(60, () => c.live);
    assert.ok(c.live);
    assert.equal(c.root, fresh);
  }
});

test("a vehicle whose crew is dead gives nobody up", () => {
  const { force, foot, run } = scene();
  force.crime();
  run(60, () => force.live.some((c) => c.parked));
  const [c] = force.live;
  for (const m of c.crew.splice(0)) foot.stow(m);
  c.lost = true;
  force.seize(c, suv());
  assert.equal(foot.members.filter(foot.out).length, 0);
});

test("reset sends everybody away at once", () => {
  const { force, foot, run } = scene();
  force.crime(4);
  run(60);
  assert.ok(force.live.length > 0);
  force.reset();
  assert.equal(force.live.length + foot.members.filter(foot.out).length, 0);
  assert.equal(force.wanted.level, 0);
});

test("rifles are worse at range and against somebody moving", () => {
  assert.ok(aimAt(8, 0) > aimAt(20, 0));
  assert.ok(aimAt(10, 0) > aimAt(10, 5));
  assert.ok(aimAt(60, 30) > 0);
});
