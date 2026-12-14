import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { loadBoss } from "../../../src/arenas/mill/boss.js";

test("Mahishasura's secondary arms follow the animated chest and settle with the body", async () => {
  const boss = await loadBoss("/arenas/mill/mahishasura.glb", {
    async loadAsync(path) {
      const bytes = await readFile(
        new URL("../../../public" + path, import.meta.url),
      );
      return new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .parseAsync(
          bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ),
          "",
        );
    },
  });
  // Exercise the same large translation as the arena, including the
  // attached bind mode used by the skinned meshes.
  boss.root.position.set(24000, 0, -1);
  const sculpt = boss.root.getObjectByName("Asura_Skin");
  const mane = boss.root.getObjectByName("Asura_Mane");
  const tips = boss.root.getObjectByName("maneTips");
  assert.equal(tips.parent.name, "head");
  // A rigid splice easily passes a hand-position check. Require vertices
  // that actually span each bend, with a normalized pair of influences.
  const blends = new Set();
  for (const mesh of [sculpt, mane]) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const names = mesh.skeleton.bones.map((b) => b.name);
    for (let i = 0; i < skinIndex.count; i++) {
      const x = skinWeight.getX(i),
        y = skinWeight.getY(i);
      assert.ok(x >= 0 && y >= 0 && Math.abs(x + y - 1) < 1e-6);
      if (x > 0.15 && y > 0.15) {
        blends.add(names[skinIndex.getX(i)] + "/" + names[skinIndex.getY(i)]);
      }
    }
  }
  assert.ok(blends.has("head/maneTips"));
  for (const s of ["L", "R"]) {
    for (const joint of [
      "chest/crestArm" + s,
      "crestArm" + s + "/crestForearm" + s,
      "clavicle" + s + "/upperarm" + s,
      "upperarm" + s + "/forearm" + s,
      "forearm" + s + "/hand" + s,
      "hips/thigh" + s,
      "thigh" + s + "/shin" + s,
    ])
      assert.ok(blends.has(joint), joint);
  }
  const { skinIndex, position } = sculpt.geometry.attributes;
  const arms = ["L", "R"].map((side) => {
    const arm = boss.root.getObjectByName("crestArm" + side);
    const fore = boss.root.getObjectByName("crestForearm" + side);
    assert.equal(arm.parent, boss.chest);
    assert.equal(fore.parent, arm);
    const joint = sculpt.skeleton.bones.indexOf(fore);
    let vertex = -1;
    for (let i = 0; i < position.count; i++)
      if (
        skinIndex.getX(i) === joint &&
        (vertex < 0 ||
          Math.abs(position.getX(i)) > Math.abs(position.getX(vertex)))
      )
        vertex = i;
    assert.ok(vertex >= 0);
    return () => sculpt.getVertexPosition(vertex, new Vector3());
  });
  let t = 0;
  function pose(state, frames, impactIn = null) {
    boss.play(state);
    for (let i = 0; i < frames; i++)
      boss.update(1 / 60, (t += 1 / 60), {
        state,
        timer: i / 60,
        impactIn,
        hit: 0,
      });
    boss.root.updateMatrixWorld(true);
    // Constant scale channels can share storage in the compressed GLB.
    // Resizing the head must not shrink limbs or compound across clips.
    assert.ok(
      Math.abs(boss.root.getObjectByName("head").scale.x - 0.823) < 0.001,
      state,
    );
    assert.ok(
      Math.abs(boss.root.getObjectByName("handR").scale.x - 1) < 0.001,
      state,
    );
    const points = arms.map((sample) => sample());
    for (const p of points) assert.ok(p.length() < 11, state);
    return points;
  }
  const idle = pose("idle", 45);
  const restingHair = tips.quaternion.clone();
  assert.ok(idle[0].x > 3.5 && idle[1].x < -3.5);
  const raised = pose("slam", 55, 0.65);
  assert.ok(tips.quaternion.angleTo(restingHair) > 0.1);
  pose("slam", 60, 0);
  assert.ok(tips.quaternion.angleTo(restingHair) < 0.12);
  const fallen = pose("dead", 180);
  const reset = pose("idle", 120);
  for (const i of [0, 1]) {
    assert.ok(raised[i].y > idle[i].y + 0.3);
    assert.ok(fallen[i].y < idle[i].y - 1.5);
    assert.ok(Math.abs(reset[i].y - idle[i].y) < 1);
  }
});
