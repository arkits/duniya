import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { BREATH, buoyant, createSwim, DRAFT } from "../../src/player/swim.ts";

const DT = 1 / 60;
// A pool 4 m deep with its surface at 0, a beach past z = 10 and a quay at
// x > 5 that stands 1.5 m out of the water.
function pool() {
  const root = new T.Group(),
    body = new T.Group(),
    hips = new T.Bone();
  hips.name = "Hips";
  body.add(hips);
  root.add(body);
  const footing = (x, z) => (x > 5 ? 1.5 : Math.min(1, z > 10 ? z - 14 : -4));
  const swim = createSwim(
    root,
    { height: (x, z) => (footing(x, z) < 0 ? 0 : null) },
    {
      footing,
      clear: (q) => q.x < 5,
      stand: (q) => q.x > 5.4 || q.z > 13,
    },
  );
  root.position.y = -DRAFT;
  swim.enter();
  const go = (seconds, keys = {}, look = {}) => {
    const events = [];
    for (let i = 0; i < seconds / DT; i++) {
      const event = swim.step(
        DT,
        { x: 0, y: 0, sprint: false, rise: false, dive: false, ...keys },
        { yaw: Math.PI, pitch: 0, ...look },
      );
      if (event) events.push(event);
      if (event === "stand") break;
    }
    return events;
  };
  return { root, swim, go };
}

test("a body hangs in the water where its weight is carried", () => {
  assert.ok(Math.abs(buoyant(DRAFT)) < 1e-9);
  assert.ok(buoyant(DRAFT + 0.2) > 0 && buoyant(DRAFT - 0.2) < 0);
  const { root, swim, go } = pool();
  swim.leave();
  root.position.y = 1;
  swim.enter(-5);
  go(8);
  assert.ok(Math.abs(root.position.y + DRAFT) < 0.06, `${root.position.y}`);
  assert.equal(swim.submerged, false);
});

test("strokes carry one forward, faster in a sprint", () => {
  const slow = pool(),
    fast = pool();
  slow.go(3, { y: 1 });
  fast.go(3, { y: 1, sprint: true });
  assert.ok(slow.root.position.z > 2, `${slow.root.position.z}`);
  assert.ok(fast.root.position.z > slow.root.position.z + 1);
});

test("one dives, steers by the eyes, and comes up again", () => {
  const { root, swim, go } = pool();
  assert.deepEqual(go(2, { dive: true }), ["dive"]);
  assert.ok(swim.submerged && swim.under);
  const deep = root.position.y;
  go(2.5, { y: 1 }, { pitch: -0.7 });
  assert.ok(root.position.y > deep + 0.3);
  go(5, { rise: true });
  assert.ok(!swim.under && !swim.submerged);
});

test("out of breath, one goes up whatever the keys say", () => {
  const { swim, go } = pool();
  go(BREATH * 0.5, { dive: true });
  assert.ok(swim.breath < 0.6 && swim.submerged);
  const events = go(BREATH * 0.6 + 6, { dive: true });
  assert.ok(events.includes("gasp"), events.join());
});

test("the feet find a beach, and the arms a quay", () => {
  const beach = pool();
  assert.ok(beach.go(20, { y: 1 }).includes("stand"));
  assert.ok(beach.root.position.y > -1.3);
  const quay = pool();
  const events = quay.go(20, { y: 1 }, { yaw: -Math.PI / 2 });
  assert.ok(events.includes("stand"));
  assert.ok(quay.root.position.x > 5 && quay.root.position.y === 1.5);
});
