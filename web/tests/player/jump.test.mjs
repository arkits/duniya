import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Bone,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";
import { createKnockdown } from "../../src/physics/knockdown.ts";
import {
  createJump,
  JUMP_HEIGHT,
  JUMP_SPEED,
  GRAVITY,
} from "../../src/player/jump.ts";

const DT = 1 / 60;

// Rebuild the real commuter skeleton from the glb's node table, wired the way
// main.ts human() does: root -> [body(scene) -> Armature -> Hips..., shadow].
const gltf = (() => {
  const b = readFileSync(new URL("../../public/commuter.glb", import.meta.url));
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
})();
function rig() {
  const make = (i) => {
    const n = gltf.nodes[i];
    if (n.mesh != null) return null;
    const o = new Bone();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    for (const c of n.children ?? []) {
      const child = make(c);
      if (child) o.add(child);
    }
    return o;
  };
  const root = new Group(),
    body = new Group();
  body.add(make(gltf.scenes[0].nodes[0]));
  const shadow = new Mesh(
    new PlaneGeometry(0.8, 0.65),
    new MeshBasicMaterial(),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.033;
  root.add(body, shadow);
  return { root, body, shadow, bone: (n) => root.getObjectByName(n) };
}
const snapshot = (root) => {
  const m = new Map();
  root.traverse((o) => o.isBone && m.set(o.name, o.quaternion.clone()));
  return m;
};
const sameQuats = (a, b, eps = 1e-9) => {
  for (let [k, q] of a) {
    const r = b.get(k).clone().normalize();
    q = q.clone().normalize();
    assert.ok(
      Math.abs(Math.abs(q.dot(r)) - 1) < eps,
      `${k} drifted (${q.toArray()} vs ${r.toArray()})`,
    );
  }
};
// Character-space (body-space) position of a bone.
const inBody = (body, o) => {
  body.updateWorldMatrix(true, true);
  return body.worldToLocal(o.getWorldPosition(new Vector3()));
};
const step = (j, n, g = 0, each) => {
  for (let i = 0; i < n; i++) {
    each?.(i);
    j.update(DT, typeof g === "function" ? g(i) : g);
  }
};

test("stays planted on the supplied ground, including a sidewalk", () => {
  const { root } = rig();
  const j = createJump(root);
  step(j, 10, 0);
  assert.equal(root.position.y, 0);
  assert.equal(j.airborne, false);
  step(j, 3, 0.15); // stepping up onto a kerb snaps
  assert.equal(root.position.y, 0.15);
  assert.equal(j.airborne, false);
  step(j, 2, 0.13); // tiny drops snap too
  assert.equal(root.position.y, 0.13);
});

test("jump follows gravity to the intended apex and lands", () => {
  const { root } = rig();
  const j = createJump(root);
  step(j, 5);
  j.request();
  let peak = 0,
    frames = 0;
  j.update(DT, 0);
  assert.equal(j.airborne, true);
  while (j.airborne && frames < 600) {
    j.update(DT, 0);
    peak = Math.max(peak, root.position.y);
    frames++;
  }
  assert.ok(Math.abs(peak - JUMP_HEIGHT) < 0.08, `peak ${peak}`);
  const expected = (2 * JUMP_SPEED) / GRAVITY / DT;
  assert.ok(Math.abs(frames - expected) < 4, `air frames ${frames}`);
  assert.equal(root.position.y, 0);
});

test("no double jump: presses in the air are ignored", () => {
  const { root } = rig();
  const j = createJump(root);
  j.request();
  step(j, 12);
  const vy = j.velocity;
  j.request();
  j.update(DT, 0);
  assert.ok(j.velocity < vy, "mid-air press must not add velocity");
  step(j, 200);
  assert.equal(j.airborne, false);
  assert.equal(root.position.y, 0);
  // The old press expired long before touchdown: no surprise re-jump.
  step(j, 5);
  assert.equal(j.airborne, false);
});

test("a press just before touchdown jumps again after landing", () => {
  const { root } = rig();
  const j = createJump(root);
  j.request();
  j.update(DT, 0);
  while (root.position.y > 0.1 || j.velocity > 0) j.update(DT, 0);
  j.request();
  step(j, 4);
  assert.equal(j.airborne, true);
  assert.ok(j.velocity > 0);
});

test("walks off a kerb, falls, and can only coyote-jump once", () => {
  const { root } = rig();
  const j = createJump(root);
  step(j, 3, 0.15);
  j.update(DT, 0); // ground drops away
  assert.equal(j.airborne, true);
  j.request();
  j.update(DT, 0);
  assert.ok(j.velocity > 0, "coyote jump right after leaving the kerb");
  j.request();
  const before = j.velocity;
  j.update(DT, 0);
  assert.ok(j.velocity < before);
  step(j, 200);
  assert.equal(root.position.y, 0);
});

test("lands on higher ground reached mid-jump", () => {
  const { root } = rig();
  const j = createJump(root);
  j.request();
  step(j, 15, 0);
  step(j, 200, 0.3);
  assert.equal(j.airborne, false);
  assert.equal(root.position.y, 0.3);
});

test("shadow stays on the ground and shrinks while airborne", () => {
  const { root, shadow } = rig();
  const j = createJump(root);
  step(j, 2, 0.15);
  j.request();
  step(j, 20, 0.15);
  root.updateMatrixWorld(true);
  const y = shadow.getWorldPosition(new Vector3()).y;
  assert.ok(Math.abs(y - (0.15 + 0.033)) < 1e-9, `shadow at ${y}`);
  assert.ok(shadow.scale.x < 1);
  step(j, 200, 0.15);
  assert.equal(shadow.position.y, 0.033);
  assert.equal(shadow.scale.x, 1);
});

test("pose: knees bend forward and feet tuck up at the apex", () => {
  const { root, body, bone } = rig();
  const j = createJump(root);
  step(j, 2);
  const foot0 = inBody(body, bone("LeftFoot")),
    knee0 = inBody(body, bone("LeftLeg")),
    hand0 = inBody(body, bone("LeftHand"));
  j.request();
  j.update(DT, 0);
  while (j.velocity > 0) j.update(DT, 0);
  const foot = inBody(body, bone("LeftFoot")),
    knee = inBody(body, bone("LeftLeg")),
    hand = inBody(body, bone("LeftHand"));
  assert.ok(foot.y - foot0.y > 0.2, `foot rises ${foot.y - foot0.y}`);
  assert.ok(knee.z - knee0.z > 0.15, `knee comes forward ${knee.z - knee0.z}`);
  assert.ok(foot.z < knee.z, "shin folds back behind the knee");
  assert.ok(hand.y > hand0.y + 0.1, "arms lift for balance");
  assert.ok(hand.x > hand0.x, "left arm swings outward");
});

test("landing squats with feet planted, then recovers", () => {
  const { root, body, bone } = rig();
  const j = createJump(root);
  step(j, 2);
  root.updateMatrixWorld(true);
  const footY = () => bone("LeftFoot").getWorldPosition(new Vector3()).y;
  const hipsY = () => bone("Hips").getWorldPosition(new Vector3()).y;
  const foot0 = footY(),
    hips0 = hipsY();
  j.request();
  j.update(DT, 0);
  while (j.airborne) j.update(DT, 0);
  let deepest = hips0;
  for (let i = 0; i < 10; i++) {
    j.update(DT, 0);
    root.updateMatrixWorld(true);
    deepest = Math.min(deepest, hipsY());
    assert.ok(Math.abs(footY() - foot0) < 0.08, `foot planted ${footY()}`);
  }
  assert.ok(hips0 - deepest > 0.12, `squat depth ${hips0 - deepest}`);
  step(j, 60);
  assert.equal(body.position.y, 0);
});

test("no cumulative bone drift without a mixer", () => {
  const { root } = rig();
  const before = snapshot(root);
  const j = createJump(root);
  for (let n = 0; n < 4; n++) {
    j.request();
    step(j, 120);
  }
  sameQuats(before, snapshot(root), 1e-9);
});

test("no drift with a mixer rewriting bones every frame", () => {
  const { root, bone } = rig();
  const anim = snapshot(root);
  // A fake clip pose: tilt every limb a bit, rewritten each frame like a mixer.
  const wobble = (i) => {
    for (const [name, q] of anim)
      bone(name)
        .quaternion.copy(q)
        .multiply(
          new Quaternion().setFromAxisAngle(
            new Vector3(1, 0, 0),
            0.2 * Math.sin(i * 0.3),
          ),
        );
  };
  const j = createJump(root);
  let i = 0;
  for (let n = 0; n < 3; n++) {
    j.request();
    step(j, 120, 0, () => wobble(i++));
  }
  wobble(i);
  const expected = snapshot(root);
  wobble(i);
  j.update(DT, 0);
  sameQuats(expected, snapshot(root), 1e-9);
});

test("reset mid-air restores bones, body and ground state", () => {
  const { root, body, shadow } = rig();
  const before = snapshot(root);
  const j = createJump(root);
  j.request();
  step(j, 20);
  assert.equal(j.airborne, true);
  root.position.y = 0;
  j.reset();
  assert.equal(j.airborne, false);
  assert.equal(body.position.y, 0);
  assert.equal(shadow.position.y, 0.033);
  sameQuats(before, snapshot(root), 1e-9);
  j.request();
  j.update(DT, 0);
  assert.equal(j.airborne, true, "can jump again after reset");
});

test("bad dt / groundY never produce NaN", () => {
  const { root } = rig();
  const j = createJump(root);
  j.request();
  j.update(NaN, 0);
  j.update(10, NaN);
  j.update(-1, 0);
  step(j, 100, 0);
  assert.ok(Number.isFinite(root.position.y));
  root.traverse((o) =>
    assert.ok(o.quaternion.toArray().every(Number.isFinite), o.name),
  );
});

test("works on a bare root without a skeleton or shadow", () => {
  const root = new Group();
  const j = createJump(root);
  j.request();
  step(j, 100, 0.2);
  assert.equal(root.position.y, 0.2);
});

test("rest pose comes from the skeleton even if the mixer already ran", async () => {
  const { Skeleton, SkinnedMesh, BufferGeometry } = await import("three");
  const a = rig(),
    b = rig();
  for (const r of [a, b]) {
    const bones = [];
    r.root.traverse((o) => o.isBone && bones.push(o));
    r.root.updateMatrixWorld(true);
    const mesh = new SkinnedMesh(new BufferGeometry(), new MeshBasicMaterial());
    r.body.add(mesh);
    mesh.bind(new Skeleton(bones));
  }
  // b's legs were already posed mid-stride by a clip before createJump.
  b.bone("LeftUpLeg").quaternion.multiply(
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.6),
  );
  const ja = createJump(a.root),
    jb = createJump(b.root);
  for (const j of [ja, jb]) {
    j.request();
    j.update(DT, 0);
    while (j.velocity > 0) j.update(DT, 0);
  }
  const qa = a.bone("LeftUpLeg").quaternion,
    qb = b.bone("LeftUpLeg").quaternion;
  // Without the skeleton rest pose b would stay ~0.6 rad off; the residue is
  // the eased leg weight (~0.99 at the apex).
  assert.ok(qa.angleTo(qb) < 0.01, `same airborne leg pose ${qa.angleTo(qb)}`);
});

test("a thrown rider stays on the ground while sliding, lying and getting up", () => {
  for (const fps of [30, 60, 144]) {
    const root = new Group(),
      jump = createJump(root),
      knocks = createKnockdown(),
      floor = 0.3;
    root.position.y = floor;
    jump.reset();
    knocks.hit(root, 0, -1, 12);
    let tilt = 0;
    for (let t = 0; t < 10 && knocks.state(root); t += 1 / fps) {
      knocks.ground(root);
      jump.update(1 / fps, floor);
      assert.equal(jump.airborne, false, "left the ground at " + fps);
      knocks.update(1 / fps);
      tilt = Math.max(tilt, knocks.state(root)?.tilt ?? 0);
      const y = root.position.y - floor;
      assert.ok(y > -1e-9 && y < 0.14, `${y} m up at ${fps} fps`);
    }
    assert.ok(tilt > 1.4, "knocked flat");
    assert.equal(knocks.state(root), undefined, "back on their feet");
    assert.ok(Math.abs(root.position.y - floor) < 1e-9);
    assert.ok(root.position.z < -5, "slid along the throw");
  }
});
