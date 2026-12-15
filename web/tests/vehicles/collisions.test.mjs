import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Vector3 } from "three";
import {
  makeRoadClear,
  segmentDistance,
} from "../../src/vehicles/collisions.ts";
import { drive } from "../../src/vehicles/physics.ts";

const DT = 1 / 60;
// Same shape as world.ts canMove: map bounds, rectangular blocks, posts.
export function miniWorld(blocks = [], posts = []) {
  return ({ x, z }, r) =>
    x > -40 + r &&
    x < 40 - r &&
    Math.abs(z) < 200 - r &&
    !blocks.some(
      ([a, b, w, d]) =>
        x > a - r && x < a + w + r && z > b - r && z < b + d + r,
    ) &&
    !posts.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < (r + 0.15) ** 2);
}
const car = (x = 0, z = 0, yaw = 0, small = false) => {
  const c = new Object3D();
  c.userData.half = small ? 0.65 : 1.19;
  c.position.set(x, 0.015, z);
  c.rotation.y = yaw;
  return c;
};
const at = (c) => c.position.clone();
const run = (c, v, secs, keys, clear, each = () => {}) => {
  for (let t = 0; t < secs; t += DT) {
    v = drive(c, v, DT, new Set(keys), clear);
    assert.ok(Number.isFinite(v) && Number.isFinite(c.position.x));
    each(c, v);
  }
  return v;
};

test("segment distance: crossing, parallel and end-to-end", () => {
  assert.equal(segmentDistance(-1, 0, 1, 0, 0, -1, 0, 1), 0);
  assert.equal(segmentDistance(0, 0, 0, 2, 3, 0, 3, 2), 3);
  assert.equal(segmentDistance(0, 0, 0, 2, 0, 5, 0, 7), 3);
});

test("roadClear: buildings, posts, bounds, cars, live traffic only", () => {
  const me = car();
  const parked = car(0, -10);
  const hidden = car(0, 0); // traffic.ts parks dead cars at y = -1000
  hidden.position.y = -1000;
  const npc = car(10, 0, Math.PI / 2);
  const traffic = [
    { root: hidden, live: false, half: 1.19 },
    { root: npc, live: true, half: 1.19 },
  ];
  const clear = makeRoadClear({
    cars: [me, parked],
    traffic,
    canMove: miniWorld([[5, 20, 10, 10]], [[-5, 0]]),
  });
  assert.ok(clear(me, at(me)), "self and hidden traffic ignored");
  assert.ok(!clear(me, new Vector3(0, 0, -6)), "parked car ahead");
  assert.ok(clear(me, new Vector3(0, 0, -5.6)), "just short of it");
  assert.ok(!clear(me, new Vector3(-4.2, 0, 0)), "post");
  assert.ok(!clear(me, new Vector3(4.2, 0, 22)), "building");
  assert.ok(!clear(me, new Vector3(-39.5, 0, 0)), "map edge");
  // Traffic car lying across x = 10: our side touches at x ≈ 10 - 1.19 - 1.87.
  assert.ok(!clear(me, new Vector3(7, 0, 0)));
  traffic[1].live = false;
  assert.ok(clear(me, new Vector3(7, 0, 0)), "despawned traffic ignored");
});

test("penetration is 0 when clear and grows with overlap", () => {
  const me = car();
  const other = car(0, -12);
  const clear = makeRoadClear({
    cars: [me, other],
    canMove: miniWorld([[3, -5, 10, 10]]),
  });
  const p = (x, z) => clear.penetration(me, new Vector3(x, 0, z));
  assert.equal(p(0, 0), 0);
  assert.ok(p(2.5, 0) > 0 && p(3.5, 0) > p(2.5, 0), "building");
  assert.ok(p(0, -8) > 0 && p(0, -9) > p(0, -8), "car");
  assert.ok(p(0, -9) > p(0, -8.5));
});

test("trapped by traffic beside a building: cannot dig into the building", () => {
  // Building wall at x = 3 on our right; a traffic car has pushed into our
  // left side so we start overlapping. Steering right into the wall must not
  // get through it, but driving away must still work.
  const me = car(3 - 0.96 - 0.05, 0);
  const npc = car(me.position.x - 1.5, 0);
  const canMove = miniWorld([[3, -60, 20, 120]]);
  const clear = makeRoadClear({
    cars: [me],
    traffic: [{ root: npc, live: true }],
    canMove,
  });
  assert.ok(!clear(me, at(me)), "starts trapped");
  let worst = 0;
  run(me, 0, 3, ["KeyW", "KeyD"], clear, (c) => {
    worst = Math.max(worst, c.position.x);
  });
  assert.ok(worst < 3, `entered building, x reached ${worst}`);
  assert.ok(me.position.z < -3, `escaped forward, z=${me.position.z}`);
  assert.ok(clear(me, at(me)), "ended clear");
});

test("boolean-only roadClear: a trapped car cannot tunnel through a block", () => {
  const me = car(0, 0);
  // Already inside the front of a solid block 30 m deep.
  const canMove = miniWorld([[-10, -31, 20, 30]]);
  const plain = (c, next) => makeRoadClear({ canMove })(c, next);
  run(me, 0, 8, ["KeyW"], plain);
  assert.ok(me.position.z > -10, `tunnelled to z=${me.position.z}`);
});

test("slides along a diagonal wall instead of stopping dead", () => {
  // Wall to the left that closes in at ~27° across the car's path.
  const me = car(0, 0);
  const wall = (q) => q.x < (-q.z - 6) * 0.5;
  const clear = makeRoadClear({
    canMove: (q, r) => !wall({ x: q.x - r, z: q.z }),
  });
  let overlaps = 0;
  run(me, 12, 3, ["KeyW"], clear, (c) => {
    if (!clear(c, at(c))) overlaps++;
  });
  assert.equal(overlaps, 0);
  assert.ok(me.position.z < -20, `stuck at z=${me.position.z}`);
  assert.ok(me.rotation.y < -0.2, "body aligned with the wall");
});

test("parked flush against a wall, steering away drives off it", () => {
  // Wall on the right; car 5 mm from it, heading -z.
  const me = car(0, 0);
  const clear = makeRoadClear({ canMove: miniWorld([[0.965, -100, 30, 200]]) });
  assert.ok(clear(me, at(me)));
  run(me, 0, 2, ["KeyW", "KeyA"], clear);
  assert.ok(me.rotation.y > 0.4, `heading ${me.rotation.y}`);
  assert.ok(me.position.x < -1.5, `x ${me.position.x}`);
});

test("steering into a post never rotates the body through it", () => {
  const me = car(0, 0);
  const clear = makeRoadClear({ canMove: miniWorld([], [[1.25, -2.2]]) });
  assert.ok(clear(me, at(me)));
  run(me, 0, 3, ["KeyW", "KeyD"], clear, (c) =>
    assert.ok(
      clear(c, at(c)),
      `inside post at ${c.position.x},${c.position.z}`,
    ),
  );
  run(me, 0, 2, ["KeyS", "KeyA"], clear, (c) => assert.ok(clear(c, at(c))));
});

test("impact speed: full speed head-on once, normal share when glancing", () => {
  const me = car(0, 0);
  const clear = makeRoadClear({ canMove: miniWorld([[-20, -40, 40, 5]]) });
  const hits = [];
  let before = 0,
    prev = 20;
  run(me, 20, 2, ["KeyW"], clear, (c, v) => {
    if (c.userData.physics.impact) {
      if (!hits.length) before = prev;
      hits.push(c.userData.physics.impact);
    }
    prev = v;
  });
  assert.ok(Math.abs(hits[0] - before) < 0.5, `impact ${hits[0]} at ${before}`);
  assert.ok(before > 20);
  assert.ok(
    hits.slice(1).every((h) => h < 3),
    `repeat hits ${hits}`,
  );
  assert.ok(me.position.z > -35 + 2.15 && me.position.z < -35 + 2.5);

  const g = car(0, 0, -0.25);
  const side = makeRoadClear({ canMove: miniWorld([[2.5, -100, 30, 200]]) });
  let first = 0;
  run(g, 20, 2, ["KeyW"], side, (c) => {
    first ||= c.userData.physics.impact;
  });
  assert.ok(first > 0 && first < 10, `glancing impact ${first}`);
  assert.ok(g.position.z < -25, "kept going along the wall");
});

test("reverse: stops at a wall behind, steers with the tail, capped speed", () => {
  const me = car(0, 0);
  const clear = makeRoadClear({ canMove: miniWorld([[-20, 15, 40, 5]]) });
  let v = run(me, 0, 6, ["KeyS"], clear);
  assert.ok(
    me.position.z < 15 - 2.15 && me.position.z > 15 - 2.5,
    `z ${me.position.z}`,
  );
  assert.ok(v <= 0 && v > -1.6);
  // Nose-out from the wall: forward again works immediately.
  v = run(me, v, 1, ["KeyW"], clear);
  assert.ok(v > 2);

  const r = car(0, 0);
  const open = makeRoadClear({ canMove: miniWorld() });
  v = run(r, 0, 4, ["KeyS"], open);
  assert.ok(v >= -7.5 && v < -6);
  run(r, v, 1, ["KeyS", "KeyA"], open);
  assert.ok(r.rotation.y < -0.2, "reverse + A swings the nose right");
});

test("traffic nudging into a stopped car never wedges it into a wall", () => {
  const canMove = miniWorld([[1.02, -100, 30, 200]]);
  const me = car(0, 0);
  const npc = car(-4, 0);
  const clear = makeRoadClear({
    cars: [me],
    traffic: [{ root: npc }],
    canMove,
  });
  let v = 0;
  for (let t = 0; t < 2; t += DT) {
    npc.position.x = Math.min(npc.position.x + 2 * DT, -1.6); // pushes in
    v = drive(me, v, DT, new Set(["KeyW", "KeyD"]), clear);
    assert.ok(
      me.position.x + 0.96 <= 1.02 + 1e-9,
      `in wall at ${me.position.x}`,
    );
  }
  v = run(me, v, 2, ["KeyW"], clear);
  assert.ok(me.position.z < -6, "drives away");
});

test("rickshaw handles walls with the same rules", () => {
  const me = car(0, 0, -0.35, true);
  const clear = makeRoadClear({ canMove: miniWorld([[1.5, -100, 30, 200]]) });
  run(me, 10, 3, ["KeyW"], clear, (c) => assert.ok(clear(c, at(c))));
  assert.ok(me.position.z < -15);
});
