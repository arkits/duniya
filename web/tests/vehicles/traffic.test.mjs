// Headless checks for traffic.ts: `node traffic.test.mjs`
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { BLOCKS } from "../../src/world/fort-plan.ts";
import {
  createTraffic,
  compatible,
  DEFAULTS,
} from "../../src/vehicles/traffic.ts";

const DT = 1 / 60;
function vehicle(x, z, angle, small = false) {
  const root = new T.Group();
  root.userData.half = small ? 0.65 : 1.19;
  root.position.set(x, 0.015, z);
  root.rotation.y = angle;
  return root;
}
// Same street blocks as world.ts (block slabs incl. sidewalk).
const slabs = [];
for (const [i, j] of BLOCKS) slabs.push([i * 72 + 36, j * 84 + 42]);
const onSidewalkOrBlock = (x, z) =>
  slabs.some(
    ([cx, cz]) => Math.abs(x - cx) < 28 - 0.2 && Math.abs(z - cz) < 34 - 0.2,
  );

// Distance between two car capsules (sampled; good enough for assertions).
function axis(root) {
  const h = root.userData.half,
    a = root.rotation.y;
  return [root.position.x, root.position.z, -Math.sin(a) * h, -Math.cos(a) * h];
}
function capsuleGap(a, b) {
  const [ax, az, aux, auz] = axis(a),
    [bx, bz, bux, buz] = axis(b);
  let best = Infinity;
  for (let i = -1; i <= 1; i += 0.25)
    for (let j = -1; j <= 1; j += 0.25)
      best = Math.min(
        best,
        Math.hypot(ax + aux * i - bx - bux * j, az + auz * i - bz - buz * j),
      );
  return best;
}
// main.ts roadClear's touch test for `car` against `other`.
function touches(car, other) {
  const [x, z, ux, uz] = axis(car);
  return [-1, 0, 1].some((t) => {
    const q = new T.Vector3(x + ux * t, 0.015, z + uz * t);
    if (other.position.distanceToSquared(q) > 12) return false;
    const local = q
      .sub(other.position)
      .applyQuaternion(other.quaternion.clone().invert());
    return (
      Math.hypot(
        local.x,
        Math.max(0, Math.abs(local.z) - other.userData.half),
      ) < 1.87
    );
  });
}

const parked = () => [
  vehicle(-6.55, 27.65, 0),
  vehicle(6.5, -9, Math.PI, true),
  vehicle(-6.3, -42, 0, true),
  vehicle(6.4, 39, Math.PI),
  vehicle(65.7, -35, 0),
  vehicle(78.4, 16, Math.PI, true),
];

function run(sim, seconds, step) {
  for (let t = 0; t < seconds; t += DT) {
    step?.(t);
    sim.update(DT, sim.pos, sim.cars, sim.active);
    sim.check?.();
  }
}

test("pool is capped and every root comes from vehicle()", () => {
  let made = 0;
  const { traffic } = createTraffic((...a) => (made++, vehicle(...a)));
  assert.equal(made, DEFAULTS.count);
  assert.equal(traffic.length, 22);
  assert.ok(traffic.every((t) => t.root.isObject3D));
});

test("turn compatibility rules", () => {
  const t = (din, move) => ({ din, move });
  assert.ok(compatible(t(0, "right"), t(0, "left"))); // same approach
  assert.ok(compatible(t(0, "straight"), t(2, "left"))); // opposite, no crossing
  assert.ok(!compatible(t(0, "right"), t(2, "straight"))); // crosses oncoming
  assert.ok(!compatible(t(0, "straight"), t(1, "straight"))); // perpendicular
  assert.ok(compatible(t(0, "left"), t(1, "left")));
});

test("long run: no collisions, stays on the road, smooth, turns, yields", () => {
  const sim = createTraffic(vehicle);
  sim.pos = new T.Vector3(-4.18, 0, 31);
  sim.cars = parked();
  sim.active = null;
  const prev = new Map();
  let turnsTaken = 0,
    travelled = 0,
    minGap = Infinity;
  sim.check = () => {
    const live = sim.traffic.filter((t) => t.live);
    assert.ok(live.length <= 22);
    for (const [k, set] of sim.occupants) {
      const list = [...set];
      for (const a of list)
        for (const b of list)
          assert.ok(
            a === b ||
              compatible(a.turn, b.turn) ||
              sim.clearOf(a, b.turn) ||
              sim.clearOf(b, a.turn),
            "conflicting junction use at " + k,
          );
    }
    for (let i = 0; i < live.length; i++) {
      const a = live[i],
        p = a.root.position;
      assert.ok(
        !onSidewalkOrBlock(p.x, p.z),
        `car on block at ${p.x.toFixed(1)},${p.z.toFixed(1)}`,
      );
      assert.ok(p.x > -3.6 && p.x < 220 && Math.abs(p.z) < 258);
      for (const c of sim.cars)
        minGap = Math.min(minGap, capsuleGap(a.root, c));
      for (let j = i + 1; j < live.length; j++)
        minGap = Math.min(minGap, capsuleGap(a.root, live[j].root));
      const last = prev.get(a);
      if (last && last.seg && last.live) {
        const moved = Math.hypot(p.x - last.x, p.z - last.z);
        if (moved < 2) {
          // not a respawn
          travelled += moved;
          const dy = Math.atan2(
            Math.sin(a.root.rotation.y - last.y),
            Math.cos(a.root.rotation.y - last.y),
          );
          assert.ok(Math.abs(dy) < 0.06, "heading jump " + dy);
          if (
            last.seg !== a.seg &&
            a.seg.kind === "turn" &&
            a.seg.move !== "straight"
          )
            turnsTaken++;
        }
      }
      prev.set(a, {
        x: p.x,
        z: p.z,
        y: a.root.rotation.y,
        seg: a.seg,
        live: a.live,
      });
    }
  };
  // Wander the player around the grid so cars are culled and respawned.
  run(sim, 240, (t) => {
    sim.pos.set(36 + 60 * Math.sin(t / 30), 0, 84 * Math.sin(t / 47));
    sim.pos.x = Math.round(sim.pos.x / 72) * 72 - 4; // walk along avenues' left edge
  });
  assert.ok(minGap > 1.5, "cars got too close: " + minGap.toFixed(2));
  assert.ok(turnsTaken > 20, "too few turns: " + turnsTaken);
  assert.ok(
    travelled > 22 * 240 * 3,
    "traffic barely moved: " + travelled.toFixed(0),
  );
});

test("initial taxi lane stays clear while the player accelerates north", () => {
  const sim = createTraffic(vehicle);
  sim.cars = parked();
  sim.active = sim.cars[0];
  sim.pos = sim.active.position;
  let speed = 0;
  sim.update(DT, sim.pos, sim.cars, sim.active);
  for (const t of sim.traffic)
    if (t.live) {
      const p = t.root.position;
      assert.ok(!(p.x < -3.4 && p.z > -32 && p.z < 34), "spawned in keep-out");
      assert.ok(p.distanceTo(sim.pos) >= 20);
    }
  run(sim, 6, () => {
    speed = Math.min(32, speed + 10 * DT);
    sim.active.position.z -= speed * DT;
    for (const t of sim.traffic)
      assert.ok(
        !touches(sim.active, t.root),
        "traffic blocks taxi at z=" + sim.pos.z.toFixed(1),
      );
  });
  assert.ok(speed * 3.6 > 80);
});

test("traffic queues behind a blocking car and the player instead of driving through", () => {
  const sim = createTraffic(vehicle, { seed: 3 });
  sim.cars = parked();
  // Player car stopped in the northbound inner lane of the main avenue.
  const blocker = vehicle(-2.1, -40, 0);
  sim.cars.push(blocker);
  sim.active = blocker;
  sim.pos = blocker.position;
  let queued = 0;
  run(sim, 120, () => {
    for (const t of sim.traffic) {
      if (!t.live) continue;
      const p = t.root.position;
      assert.ok(capsuleGap(t.root, blocker) > 1.5, "drove into the player car");
      if (Math.abs(p.x + 2.1) < 0.3 && p.z > -40 && p.z < -28 && t.v < 0.3)
        queued++;
    }
  });
  assert.ok(queued > 60, "no car ever queued behind the player");
});

test("far cars are recycled near the player", () => {
  const sim = createTraffic(vehicle);
  sim.cars = [];
  sim.active = null;
  sim.pos = new T.Vector3(-4, 0, -160);
  run(sim, 1, null);
  sim.pos.set(140, 0, 160);
  run(sim, 8, null);
  const live = sim.traffic.filter((t) => t.live);
  assert.ok(live.length >= 15, "only " + live.length + " live");
  for (const t of live)
    assert.ok(t.root.position.distanceTo(sim.pos) <= DEFAULTS.cull + 1);
  for (const t of sim.traffic)
    if (!t.live) assert.ok(!t.root.visible && t.root.position.y < -100);
});

test("nothing comes or goes in front of the player", () => {
  const sim = createTraffic(vehicle, { count: 34, visible: 420 }),
    was = new Map();
  let recycled = 0;
  for (let k = 0; k < 6000; k++) {
    // Up and down the middle avenue, looking the way they go.
    const leg = Math.floor(k / 1000) % 2,
      along = (k % 1000) * 0.3,
      pos = { x: 70, z: leg ? -150 + along : 150 - along },
      look = { x: 0, z: leg ? 1 : -1 };
    sim.update(1 / 30, pos, [], null, null, look);
    for (const t of sim.traffic) {
      const p = t.root.position,
        old = was.get(t),
        seen = (q) =>
          (q.z - pos.z) * look.z > 0.55 * Math.hypot(q.x - pos.x, q.z - pos.z);
      was.set(t, { x: p.x, z: p.z, live: t.live });
      if (k < 2 || !old || Math.hypot(p.x - old.x, p.z - old.z) < 15) continue;
      recycled++;
      assert.ok(!(t.live && seen(p)), "appeared in plain view");
      assert.ok(!(old.live && seen(old)), "vanished in plain view");
    }
  }
  assert.ok(recycled > 5, `${recycled} recycled`);
});

test("a car on fire gives up the junction it had reserved", () => {
  const sim = createTraffic(vehicle, {
    count: 30,
    seed: 1,
    nearSpawn: [10, 60],
    nearCount: 30,
  });
  const pos = new T.Vector3(70, 0, 0);
  let held = null;
  for (let i = 0; i < 60 * 120 && !held; i++) {
    sim.update(DT, pos, [], null);
    held = sim.traffic.find((c) => c.live && c.turn && c.seg !== c.turn);
  }
  assert.ok(held, "someone is about to turn");
  const { node } = held.turn;
  held.root.userData.fire = { char: 0 };
  sim.update(DT, pos, [], null);
  assert.equal(held.turn, null);
  assert.ok(!sim.occupants.get(node)?.has(held));
});
