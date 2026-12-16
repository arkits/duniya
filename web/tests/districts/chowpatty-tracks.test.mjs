import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { beachTracks } from "../../src/districts/chowpatty-tracks.ts";
import { KERB_X, SEA_Y, shoreX, sandY } from "../../src/districts/chowpatty.ts";
import { CHOWPATTY, toMapX, toMapZ } from "../../src/world/sites.ts";
import { crowdPosture, POSE } from "../../src/crowd/crowd.ts";

function beach() {
  const time = { value: 0 };
  return { time, ...beachTracks({ time, kerb: KERB_X, sea: SEA_Y, sandY }) };
}

test("a planted shoe makes one impression aligned with the beach slope", () => {
  const { time, prints, step } = beach();
  const a = {},
    z = 131,
    x = shoreX(z) + 7;
  step(a, 0, x, z, 0, 1);
  step(a, 1, x + 0.24, z, 0, 1);
  time.value += 0.35;
  step(a, 0, x, z + 0.02, 0, 1);
  step(a, 1, KERB_X + 2, z, 0, 1);
  assert.equal(prints.count, 2);
  const matrix = new T.Matrix4();
  prints.getMatrixAt(0, matrix);
  const centre = new T.Vector3().setFromMatrixPosition(matrix);
  assert.ok(Math.abs(centre.y - sandY(x, z) - 0.009) < 1e-5);
  const normal = new T.Vector3().setFromMatrixColumn(matrix, 2);
  assert.ok(normal.y > 0.99 && normal.x < -0.04);
  time.value += 0.2;
  step(a, 0, x, z + 1.2, 0, 1);
  assert.equal(prints.count, 3);
  const stamps = prints.geometry.getAttribute("stamp");
  assert.equal(stamps.getY(0), -stamps.getY(1));
  assert.ok(stamps.getX(2) > stamps.getX(0));
});

test("wading contacts start ripples while dry tracks have a bounded batch", () => {
  const { time, steps, prints, step } = beach();
  const walker = {},
    z = 125;
  time.value = 14;
  step(walker, 0, shoreX(z) - 0.25, z, 0, 0.8);
  assert.equal(prints.count, 0);
  assert.equal(steps.value[0].w, 0.8);
  assert.equal(steps.value[0].z, 14);
  for (let i = 0; i < 400; i++) {
    time.value += 0.4;
    step(walker, i % 2, -26, z + (i % 7), 1, 1);
  }
  assert.equal(prints.count, prints.instanceMatrix.count);
  assert.ok(prints.geometry.getAttribute("stamp").count === prints.count);
});

test("the player leaves a track when the toe comes down", () => {
  const { prints, playerFootfalls } = beach();
  const player = new T.Group();
  player.position.set(
    toMapX(CHOWPATTY, -24, 124),
    sandY(-24, 124),
    toMapZ(CHOWPATTY, -24, 124),
  );
  const toe = new T.Bone();
  toe.name = "RightToeBase";
  toe.position.set(-0.12, 0.22, 0.1);
  player.add(toe);
  playerFootfalls(player);
  assert.equal(prints.count, 0);
  toe.position.y = 0.042;
  playerFootfalls(player);
  assert.equal(prints.count, 1);
});

test("only cross-legged speakers lift a hand, keeping resting arms planted", () => {
  for (const hand of [-1, 1]) {
    const pose = crowdPosture(POSE.sit, false, hand);
    assert.ok(pose > -1.5 && pose < 0);
    assert.equal(Math.sign(pose + 1), hand);
    assert.equal(crowdPosture(POSE.sit, true, hand), -2);
    assert.equal(crowdPosture(POSE.lounge, false, hand), -1);
    assert.equal(crowdPosture(POSE.phone, false, hand), 1);
  }
});

test("reflections use the visitor height and skip the dry upper beach", () => {
  const { reflections, reflectVisitor } = beach();
  reflectVisitor(-23, -0.12, 132, 1.84);
  assert.equal(reflections.visitorCount.value, 0);
  reflectVisitor(-58, SEA_Y, 133, 1.18);
  assert.deepEqual(reflections.visitors.value[0].toArray(), [
    -58,
    SEA_Y,
    133,
    1.18,
  ]);
  for (let i = 0; i < 30; i++) reflectVisitor(-58, SEA_Y, 135 + i, 1.66);
  assert.equal(
    reflections.visitorCount.value,
    reflections.visitors.value.length,
  );
});

test("only submerged impacts throw spray and each drop falls back into the wash", () => {
  const { time, spray, splash, steps, waterLevel, updateSpray } = beach();
  const z = 122,
    x = shoreX(z) + 0.5;
  assert.equal(splash(x + 8, z, 1), false);
  assert.equal(splash(x, z, 1), true);
  const level = waterLevel(z);
  assert.ok(level > sandY(x, z));
  assert.equal(steps.value[0].x, x);
  time.value = 0.115;
  updateSpray();
  assert.ok(spray.visible && spray.count === 10);
  const matrix = new T.Matrix4();
  for (let i = 0; i < spray.count; i++) {
    spray.getMatrixAt(i, matrix);
    const drop = new T.Vector3().setFromMatrixPosition(matrix);
    assert.ok(drop.y > level && drop.y < level + 0.32);
    assert.ok(Math.hypot(drop.x - x, drop.z - z) < 0.19);
  }
  time.value = 0.55;
  updateSpray();
  assert.ok(!spray.visible && spray.count === 0);
});
