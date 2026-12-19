import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadCrowd, POSE } from "../../src/crowd/crowd.ts";
import { createPoseBlends, morphed } from "../../src/crowd/pose-blend.ts";
import { bend, bind } from "../../src/crowd/skin.ts";
import { pieces, standingJoints } from "../../src/physics/ragdoll.ts";

const root = new URL("../../public", import.meta.url);
globalThis.fetch = async (url) => {
  const data = readFileSync(new URL("." + url, root + "/"));
  return {
    arrayBuffer: async () =>
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  };
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

const DT = 1 / 60;
const figure = (_model, body, cloth) => {
  const material = new T.MeshBasicMaterial();
  const mesh = new T.InstancedMesh(body, material, 1);
  mesh.setColorAt(0, new T.Color());
  const clothes = new T.InstancedMesh(cloth, material, 1);
  return { mesh, cloth: clothes, attrs: {} };
};
/** What a batch of one pose draws for its first instance. */
const batchOf = (body, cloth, weights) => {
  const batch = figure(0, body, cloth);
  if (weights)
    batch.mesh.morphTexture = {
      image: { data: Float32Array.from(weights), width: weights.length },
    };
  return batch;
};

test("somebody changing pose moves there in small steps", async () => {
  const { frames, garments } = await loadCrowd("a46bc9");
  const made = [];
  const blends = createPoseBlends((...args) => {
    made.push(figure(...args));
    return made.at(-1);
  });
  const a = { model: 0 };
  const poses = {
    phone: [frames[POSE.phone], garments[POSE.phone], null],
    stand: [frames[0], garments[0], [0.9, 0.06, 0.04]],
    walk: [frames[POSE.walk], garments[POSE.walk], [1, 0, 0, 0, 0, 0, 0, 0]],
  };
  let before = null,
    worst = 0,
    alone = 0;
  const shown = (name) => {
    const [body, cloth, weights] = poses[name];
    const batch = batchOf(body, cloth, weights);
    blends.begin();
    if (blends.draw(a, batch, body, cloth, 0, DT)) {
      alone++;
      const drawn = made.find((f) => f.mesh.visible);
      return drawn.mesh.geometry.attributes.position.array.slice();
    }
    const out = new Float32Array(body.attributes.position.array.length);
    morphed(body, "position", weights ?? [1], out);
    return out;
  };
  for (const [name, frame] of [
    ["phone", 10],
    ["stand", 12], // and off again before they have finished
    ["walk", 60],
    ["phone", 60],
  ])
    for (let i = 0; i < frame; i++) {
      const now = shown(name);
      if (before)
        for (let j = 0; j < now.length; j++)
          worst = Math.max(worst, Math.abs(now[j] - before[j]));
      before = now;
    }
  assert.ok(alone > 40);
  assert.equal(blends.size, 0);
  assert.ok(worst < 0.09, "a jump of " + worst);
  assert.ok(made.length <= 3, "figures are used again: " + made.length);
});

test("nobody is blended out of a pose that was not seen", async () => {
  const { frames, garments } = await loadCrowd("a46bc9");
  const blends = createPoseBlends(figure);
  const a = { model: 0 };
  const draw = (pose, options) =>
    blends.draw(
      a,
      batchOf(frames[pose], garments[pose]),
      frames[pose],
      garments[pose],
      0,
      DT,
      options,
    );
  blends.begin();
  draw(0);
  blends.begin(); // out of sight
  blends.begin();
  assert.equal(draw(POSE.phone), false);
  blends.begin();
  assert.equal(draw(0, { near: false }), false, "too far away to tell");
});

test("an arm lifts away from the body without dragging it along", async () => {
  for (const id of ["a46bc9", "acf520"]) {
    const { frames, garments, height } = await loadCrowd(id);
    const rest = standingJoints(height),
      raised = {};
    for (const name in rest) raised[name] = rest[name].clone();
    for (const [s, side] of [
      ["L", 1],
      ["R", -1],
    ]) {
      const arm = rest[s + "Elbow"].distanceTo(rest[s + "Shoulder"]),
        fore = rest[s + "Wrist"].distanceTo(rest[s + "Elbow"]);
      const out = new T.Vector3(side, 0.1, 0).normalize();
      raised[s + "Elbow"].copy(rest[s + "Shoulder"]).addScaledVector(out, arm);
      raised[s + "Wrist"].copy(raised[s + "Elbow"]).addScaledVector(out, fore);
    }
    const now = pieces(rest, raised);
    const body = frames[0].clone();
    bend(frames[0], body, bind(frames[0], height), now);
    const p = body.attributes.position,
      q = frames[0].attributes.position,
      index = body.index.array;
    const a = new T.Vector3(),
      b = new T.Vector3();
    let longest = 0;
    for (let i = 0; i < index.length; i++) {
      const [m, n] = [index[i], index[i % 3 === 2 ? i - 2 : i + 1]];
      // Below the shoulder itself, which has to stretch.
      if (q.getY(m) > 0.74 * height || q.getY(n) > 0.74 * height) continue;
      const before = a
        .fromBufferAttribute(q, m)
        .distanceTo(b.fromBufferAttribute(q, n));
      const after = a
        .fromBufferAttribute(p, m)
        .distanceTo(b.fromBufferAttribute(p, n));
      longest = Math.max(longest, after - before);
    }
    assert.ok(longest < 0.12, `${id} webs by ${longest}`);
    // Nothing worn on the trunk goes up with the arms.
    const cloth = garments[0].clone();
    bend(garments[0], cloth, bind(garments[0], height), now);
    const worn = cloth.attributes.position,
      was = garments[0].attributes.position;
    for (let i = 0; i < worn.count; i++)
      assert.ok(Math.abs(worn.getY(i) - Math.max(0, was.getY(i))) < 0.001);
  }
});
