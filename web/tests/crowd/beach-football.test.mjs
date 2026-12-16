import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { beachFootball } from "../../src/crowd/beach-football.ts";
import { beachTracks } from "../../src/districts/chowpatty-tracks.ts";
import { sandY, KERB_X, SEA_Y } from "../../src/districts/chowpatty.ts";

function playground() {
  const scene = new T.Scene();
  const time = { value: 0 };
  const tracks = beachTracks({ time, sandY, sea: SEA_Y, kerb: KERB_X });
  function child(z, yaw) {
    const x = -56.25;
    return {
      x,
      z,
      yaw,
      scale: 0.65,
      girth: 1.07,
      mode: "idle",
      anchor: { x, z, yaw },
    };
  }
  const a = child(120.25, 0),
    b = child(123.55, Math.PI);
  const play = beachFootball(
    scene,
    { height: sandY, ...tracks, waterLevel: (_, z) => tracks.waterLevel(z) },
    [[a, b]],
  );
  const balls = scene.getObjectByName("Beach footballs");
  const shadows = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial(),
    1,
  );
  const matrix = new T.Matrix4();
  function frame(dt, pos = a) {
    time.value += dt;
    assert.equal(play(dt, pos, shadows), balls.count);
    balls.getMatrixAt(0, matrix);
    return new T.Vector3().setFromMatrixPosition(matrix);
  }
  return { a, b, frame, balls, tracks };
}

test("passes reach both toes and lose height on successive bounces", () => {
  const { a, b, frame, tracks } = playground();
  let last = frame(0);
  const peaks = [];
  let peak = 0;
  const contacts = new Set();
  for (let i = 0; i < 300; i++) {
    const p = frame(1 / 60);
    assert.ok(p.distanceTo(last) < 0.1);
    const lift = p.y - sandY(p.x, p.z) - 0.112;
    assert.ok(lift > -0.001);
    if (lift > 0.008) peak = Math.max(peak, lift);
    else if (peak > 0) {
      peaks.push(peak);
      peak = 0;
    }
    for (const child of [a, b]) {
      const weights = child.kick.morphTargetInfluences;
      assert.ok(weights.every((w) => w >= 0 && w <= 1));
      assert.ok(weights.reduce((sum, w) => sum + w, 0) <= 1.00001);
      if (weights[1] > 0.98) {
        assert.ok(Math.abs(p.z - child.z) < 0.51);
        contacts.add(child);
      }
    }
    last = p;
  }
  assert.equal(contacts.size, 2);
  assert.ok(peaks[0] > 0.18 && peaks[0] > peaks[1] && peaks[1] > peaks[2]);
  assert.ok(tracks.steps.value.some((step) => step.w > 0));
});

test("the ball settles if a child steps away and disappears with the distant group", () => {
  const { a, b, frame, balls } = playground();
  for (let i = 0; i < 7; i++) frame(0.1);
  a.mode = "yield";
  for (let i = 0; i < 14; i++) frame(0.1);
  const resting = frame(0.1);
  assert.ok(Math.abs(resting.z - a.z) < 0.5);
  for (let i = 0; i < 12; i++)
    assert.ok(frame(0.1).distanceTo(resting) < 0.001);
  a.mode = "idle";
  for (let i = 0; i < 16; i++) frame(0.1);
  assert.ok(Math.abs(frame(0.1).z - b.z) < 0.6);
  frame(0.1, { x: 60, z: 15 });
  assert.equal(balls.visible, false);
});
