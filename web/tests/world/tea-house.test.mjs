import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { teaHouseShell, teaCounter } from "../../src/world/tea-house.js";
import {
  TEA_HOUSE,
  teaAwning,
  AWNING_WALL,
} from "../../src/world/shop-layout.js";
import { windDepth, windTime } from "../../src/render/breeze.js";
import { steamSource } from "../../src/districts/chowpatty-steam.js";
import { groundHeight } from "../../src/world/grounding.js";

test("Fort tea counter fits inside the opening and keeps the walking lane clear", () => {
  const { x, z, depth } = TEA_HOUSE;
  const solids = [];
  const box = (x, y, z, w, h, d) =>
    solids.push(
      new T.Box3().setFromCenterAndSize(
        new T.Vector3(x, y, z),
        new T.Vector3(w, h, d),
      ),
    );
  teaHouseShell(box, 3.65, 0xffffff);
  const opening = new T.Box3(
    new T.Vector3(x, 0.25, z - 2.74),
    new T.Vector3(x + depth, 2.7, z + 2.74),
  );
  assert.ok(solids.every((s) => !s.intersectsBox(opening)));
  const scene = new T.Scene();
  teaCounter(scene, box);
  scene.updateMatrixWorld();
  assert.ok(solids.every((s) => s.min.x >= x - 0.57));
  const cans = new T.Box3().setFromObject(scene.getObjectByName("chai-metal"));
  assert.ok(cans.min.x >= x - 0.57);
  assert.ok(Math.abs(cans.min.y - groundHeight(cans.min.x, z + 1, 0)) < 0.003);
  const { pitch, depth: reach, strips } = teaAwning();
  const lip = AWNING_WALL.height - Math.sin(pitch) * reach;
  assert.ok(strips.every((s) => lip - s.drop > 2.1));
  const steam = scene.getObjectByName("fort-tea-steam");
  assert.equal(steam.material.uniforms.time, windTime);
  const matrix = new T.Matrix4();
  const sources = ["vada", "chai"].map((kind) =>
    steamSource(scene.getObjectByName("fort-" + kind), kind),
  );
  const clouds = new Set();
  for (let i = 0; i < steam.count; i++) {
    steam.getMatrixAt(i, matrix);
    const origin = new T.Vector3().setFromMatrixPosition(matrix);
    const match = sources.find((p) => p.distanceTo(origin) < 1e-5);
    assert.ok(match);
    clouds.add(match);
  }
  assert.equal(clouds.size, 2);
  const snacks = scene.getObjectByName("fort-snack-strips");
  assert.equal(snacks.customDepthMaterial, windDepth);
  const { position, flex } = snacks.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) === 0) assert.equal(flex.getX(i), 0);
    if (position.getY(i) < -0.75) assert.ok(flex.getX(i) > 0.08);
  }
});
