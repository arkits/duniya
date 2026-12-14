import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, MeshStandardMaterial } from "three";
import { startRoll, stepRoll, unroll } from "../../src/physics/rollover.js";

function car() {
  const root = new Group();
  root.userData.half = 1.19;
  root.add(new Mesh(new BoxGeometry(1.7, 1.4, 4), new MeshStandardMaterial()));
  const shade = new Mesh(new BoxGeometry(2, 0.01, 4.4));
  shade.userData.groundShadow = true;
  root.add(shade);
  return root;
}
const run = (root, seconds = 4) => {
  let travel = 0,
    landings = 0;
  for (
    let t = 0;
    t < seconds && root.userData.roll && !root.userData.roll.done;
    t += 1 / 60
  )
    travel += stepRoll(root, 1 / 60, () => landings++);
  return { travel, landings };
};

test("a modest side kick lifts two wheels and drops back upright", () => {
  const root = car();
  assert.ok(startRoll(root, 1, 5));
  stepRoll(root, 0.1);
  const lifted = root.userData.roll.angle;
  assert.ok(lifted > 0.05, "lifted " + lifted);
  run(root);
  assert.equal(root.userData.roll, undefined, "back on its wheels");
  assert.equal(root.children.length, 2, "parts returned to the root");
  assert.equal(root.rotation.z, 0);
});

test("a big side kick rolls the car over onto its side or roof", () => {
  const root = car();
  startRoll(root, -1, 11);
  const { travel, landings } = run(root, 6);
  const st = root.userData.roll;
  assert.ok(st?.done, "came to rest");
  assert.ok(st.angle > 1.2, "over: " + st.angle);
  assert.ok(landings >= 1);
  // Rolling toward local -X carries it that way.
  assert.ok(travel < -0.5, "travel " + travel);
  // The body group lies tilted; the shadow stays on the root, hidden.
  const body = root.userData.rollBody;
  assert.equal(body.parent, root);
  assert.ok(Math.abs(body.rotation.z) > 1.2);
  const shade = root.children.find((o) => o.userData.groundShadow);
  assert.equal(shade.visible, false);
  unroll(root);
  assert.equal(root.userData.roll, undefined);
  assert.equal(shade.visible, true);
});
