import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Bone, Group, Vector3 } from "three";
import { planVault, contact, VAULT } from "../../src/player/vault.ts";
import { createJump } from "../../src/player/jump.ts";
import { ledgeTop } from "../../src/world/grounding.ts";

// A seawall-like wall across the run: z 3 .. 3 + depth, top above the floor.
function world({
  top = 0.94,
  depth = 0.75,
  floor = 0.13,
  far = floor,
  blocked = () => false,
} = {}) {
  const z0 = 3,
    z1 = 3 + depth,
    inWall = (z, r = 0) => z > z0 - r && z < z1 + r;
  return {
    top,
    z0,
    z1,
    floor,
    inWall,
    ledge: (x, z, r) => (inWall(z, r) ? top : 0),
    clear: (x, z) => !inWall(z, 0.32) && !blocked(x, z),
    ground: (x, z) => (z > z1 ? far : floor),
  };
}
const start = (z = 0, speed = 5.5, y = 0.13) => ({
  x: 0,
  z,
  y,
  dx: 0,
  dz: 1,
  speed,
  hip: 0.96,
});

test("a sprint at a waist-high wall plans a vault over it", () => {
  const w = world();
  const plan = planVault(start(), w);
  assert.ok(plan);
  assert.equal(plan.top, 0.94);
  assert.ok(
    plan.takeoff <= w.z0 - VAULT.gap + VAULT.step + 1e-9,
    "leaves the ground in good time",
  );
  assert.ok(plan.land > w.z1 + 0.3, "lands clear of the far face");
  // The hips pass over the top with room to spare, and it lands on the floor.
  const mid = plan.at(plan.tTake + (plan.center - plan.takeoff) / plan.vx);
  assert.ok(mid.y + plan.hip > plan.top + VAULT.hipClear - 0.08);
  const end = plan.at(plan.duration + 0.1);
  assert.equal(end.phase, "land");
  assert.ok(Math.abs(end.z - plan.land) < 1e-9 && end.y === plan.yl);
  // Ballistic: a constant downward acceleration through the flight.
  const a = plan.at(plan.tTake + 0.1).y,
    b = plan.at(plan.tTake + 0.2).y,
    c = plan.at(plan.tTake + 0.3).y;
  assert.ok(Math.abs(a - 2 * b + c + plan.g * 0.01) < 1e-9);
  const { touch, release } = contact(plan);
  assert.ok(touch > 0 && touch < release && release < plan.flight);
});

test("no vault when standing, too far, too low, too tall, too thick or blocked", () => {
  assert.equal(planVault(start(0, 0.3), world()), null, "standing still");
  assert.equal(planVault(start(-3), world()), null, "out of reach");
  assert.equal(
    planVault(start(), world({ top: 0.3 })),
    null,
    "a kerb: just run on",
  );
  assert.equal(planVault(start(), world({ top: 1.6 })), null, "needs a climb");
  assert.equal(planVault(start(), world({ depth: 2 })), null, "a platform");
  assert.equal(
    planVault(start(), world({ blocked: (x, z) => z > 4 && z < 6 })),
    null,
    "nowhere to land",
  );
  assert.equal(
    planVault(start(), world({ blocked: (x, z) => z > 1.2 && z < 1.6 })),
    null,
    "something in the way first",
  );
  assert.equal(
    planVault(start(), world({ far: -2 })),
    null,
    "a big drop behind",
  );
  // Tall things nearby (a pillar): never vault into them.
  const w = world();
  assert.equal(
    planVault(start(), {
      ...w,
      ledge: (x, z, r) => (w.inWall(z, r) ? Infinity : 0),
    }),
    null,
  );
});

test("low obstacles are hurdled, waist-high ones get a hand", () => {
  assert.ok(planVault(start(), world({ top: 0.94 })).plant > 0.99);
  assert.ok(planVault(start(), world({ top: 0.55 })).plant < 0.2);
});

test("street furniture: the seawall, benches and crates vault; pillars do not", () => {
  assert.equal(ledgeTop(-13, 40, 0.3), 0.94); // seawall
  assert.equal(ledgeTop(-13, 84, 0.3), 0.94); // unbroken along the front
  assert.equal(ledgeTop(-30, 40, 0.3), 0);
  assert.equal(ledgeTop(-11.789, 17, 0.3), 1.11); // promenade bench
  assert.equal(ledgeTop(8.3, 11, 0.3), Infinity); // sign pole
});

// The real skeletons, as in jump.test.mjs: soles, knees and hips stay above
// the top while over it, and the planted hand lands on the top.
function rig(file) {
  const b = readFileSync(new URL(`../../public/${file}.glb`, import.meta.url));
  const gltf = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const make = (i) => {
    const n = gltf.nodes[i];
    if (n.mesh != null && !n.children) return null;
    const o = new Bone();
    o.name = n.name ?? "";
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
  for (const i of gltf.scenes[0].nodes) {
    const o = make(i);
    if (o) body.add(o);
  }
  root.add(body);
  return root;
}

for (const file of ["kabir", "mira"])
  for (const [top, depth, speed] of [
    [0.94, 0.75, 5.5], // seawall at a sprint
    [0.94, 0.75, 2.4], // seawall at a jog
    [1.11, 0.54, 5.5], // bench
    [0.69, 0.735, 5.5], // crate
  ])
    test(`${file} clears a ${top} m top at ${speed} m/s and plants a hand`, () => {
      const root = rig(file),
        bone = (n) => root.getObjectByName(n),
        w = world({ top, depth });
      root.position.set(0, w.floor, 0);
      root.updateMatrixWorld(true);
      const hip = bone("Hips").getWorldPosition(new Vector3()).y - w.floor;
      const jump = createJump(root);
      for (let i = 0; i < 10; i++) jump.update(1 / 60, w.floor);
      const plan = planVault({ ...start(0, speed, w.floor), hip }, w);
      assert.ok(plan, "plans a vault");
      const { touch, release } = contact(plan);
      jump.vault(plan);
      const v = new Vector3(),
        parts = [
          "LeftToeBase",
          "RightToeBase",
          "LeftFoot",
          "RightFoot",
          "LeftLeg",
          "RightLeg",
          "Hips",
        ];
      let low = Infinity,
        handErr = 0,
        t = 0;
      while (jump.vaulting && t < 3) {
        jump.update(1 / 60, w.floor);
        t += 1 / 60;
        root.updateMatrixWorld(true);
        for (const n of parts) {
          bone(n).getWorldPosition(v);
          if (w.inWall(v.z, 0.05)) low = Math.min(low, v.y - top);
        }
        const a = t - plan.tTake;
        if (plan.plant > 0.9 && a > touch + 0.02 && a < release - 0.02) {
          const errs = plan.hands.map((h) => {
            bone(h.s > 0 ? "LeftHand" : "RightHand").getWorldPosition(v);
            return v.distanceTo(new Vector3(h.x + h.s * 0.1, h.y + 0.035, h.z));
          });
          handErr = Math.max(handErr, Math.min(...errs));
        }
      }
      assert.ok(!jump.vaulting, "lands");
      assert.ok(Math.abs(root.position.y - w.floor) < 1e-6);
      assert.ok(root.position.z > w.z1 + 0.3);
      assert.ok(low > 0.08, `lowest joint ${low.toFixed(3)} m over the top`);
      assert.ok(handErr < 0.1, `hand ${handErr.toFixed(3)} m off the top`);
    });
