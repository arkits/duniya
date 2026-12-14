import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { retargetClip } from "../../src/player/retarget.js";
import { createGait } from "../../src/player/gait.js";
import { createJump } from "../../src/player/jump.js";
import { createBlink } from "../../src/player/kabir.js";
import { fallRig } from "../../src/physics/ragdoll.js";
import { mountRider } from "../../src/player/rider.js";
import { createSoleProbe, dressPlayer } from "../../src/player/wardrobe.js";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
async function read(name) {
  const b = await readFile(
    new URL("../../public/" + name + ".glb", import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    "",
  );
}
const source = await read("Xbot");
const textures = [new T.Texture(), new T.Texture()];

test("the shipped commuter skeleton falls at the hips and restores its pose", async () => {
  const { scene } = await read("commuter");
  const hips = scene.getObjectByName("Hips");
  const start = hips.position.clone();
  const rig = fallRig(scene, 1, 0, 7);
  assert.ok(rig);
  for (let i = 0; i < 60; i++) rig.update(1 / 60, 1);
  assert.ok(hips.getWorldPosition(new T.Vector3()).y < 0.45);
  rig.restore();
  assert.ok(hips.position.equals(start));
});

function player(model, dt = 1 / 60) {
  const body = clone(model.scene);
  const root = new T.Group().add(body);
  const mixer = new T.AnimationMixer(body);
  const actions = ["idle", "walk", "run"].map((name) =>
    mixer.clipAction(
      retargetClip(
        T.AnimationClip.findByName(source.animations, name),
        source.scene,
        model.scene,
      ),
    ),
  );
  dressPlayer(body, textures);
  const gait = createGait(body, mixer, actions);
  const jump = createJump(root);
  const sole = createSoleProbe(root);
  const pos = (name) =>
    root
      .getObjectByName(name)
      .getWorldPosition(new T.Vector3())
      .sub(root.position);
  function advance(speed, count = 1, terrain) {
    for (let frame = 0; frame < count; frame++) {
      gait(dt, dt * speed, jump.airborne);
      jump.update(dt, terrain?.(0, 0) ?? 0, sole, dt * speed, terrain);
    }
  }
  return { root, jump, advance, pos, sole };
}

for (const name of ["kabir", "mira"]) {
  const model = await read(name);
  test(
    name + " can use both riding positions without sharing a skeleton",
    () => {
      const bike = mountRider(model, textures),
        auto = mountRider(model, textures, true);
      const hips = (r) => r.getObjectByName("Hips");
      assert.notEqual(hips(bike), hips(auto));
      assert.ok(hips(auto).getWorldPosition(new T.Vector3()).y > 1);
      assert.ok(hips(bike).getWorldPosition(new T.Vector3()).y < 0.95);
      for (const rider of [bike, auto]) {
        rider.updateMatrixWorld(true);
        rider.traverse((o) =>
          assert.ok(o.matrixWorld.elements.every(Number.isFinite)),
        );
      }
    },
  );
  test(
    name +
      " jumps from a sprint without cycling or crossing boots, then plants on impact",
    () => {
      // Cover opposite takeoff legs and the game's slowest simulation step.
      for (const dt of [1 / 60, 1 / 20])
        for (const start of [0.42, 0.72]) {
          const { jump, advance, pos, sole } = player(model, dt);
          advance(5.5, Math.round(start / dt));
          const leading =
            pos("RightLeg").z > pos("LeftLeg").z + 0.03 ? "Right" : "Left";
          const trailing = leading === "Left" ? "Right" : "Left";
          jump.request();
          advance(5.5);
          while (jump.velocity > 0) advance(5.5);
          const knee = pos(leading + "Leg");
          const boot = pos(leading + "Foot");
          const behind = pos(trailing + "Foot");
          assert.ok(
            knee.z > 0.24 && knee.z > boot.z,
            "leading knee bends forward",
          );
          assert.ok(boot.z - behind.z > 0.38, "trailing boot folds behind");
          assert.ok(sole() > 0.1, "both boots lift at the apex");
          while (jump.airborne) {
            assert.ok(pos("LeftFoot").x - pos("RightFoot").x > 0.1);
            advance(5.5);
          }
          for (let i = 0; i < 0.1 / dt; i++) {
            assert.ok(
              Math.abs(sole()) < 0.012,
              "landing sole offset " + sole(),
            );
            advance(5.5);
          }
        }
    },
  );

  test(
    name + " greeting raises the right hand and yields to locomotion",
    () => {
      const { jump, advance, pos } = player(model);
      advance(0);
      jump.wave();
      advance(0, 55);
      assert.ok(pos("RightHand").y > pos("RightArm").y);
      assert.ok(pos("RightHandMiddle3").y > pos("RightHand").y);
      advance(1.85, 4);
      assert.ok(pos("RightHand").y < pos("RightArm").y);
    },
  );

  test(
    name + " keeps one boot on a 20 cm step and the other on the road",
    () => {
      const { advance, pos, root, jump } = player(model);
      const step = (x) => (x >= 0 ? 0.2 : 0);
      advance(0, 50, step);
      const rise = () => pos("LeftFoot").y - pos("RightFoot").y;
      assert.ok(Math.abs(rise() - 0.2) < 0.03, String(rise()));
      assert.equal(root.position.y, 0.2);
      root.rotation.y = Math.PI;
      advance(0, 60, step);
      assert.ok(Math.abs(rise() + 0.2) < 0.03, String(rise()));
      jump.request();
      advance(0, 60, step);
      assert.ok(Math.abs(rise() + 0.2) < 0.03, String(rise()));
      advance(0, 60, () => 0.2);
      assert.ok(Math.abs(rise()) < 0.03, String(rise()));
    },
  );

  if (name === "kabir")
    test("Kabir's sleeves and jeans only split their UVs at the inner seam", () => {
      for (const part of ["Cloth", "Denim"]) {
        const { position, uv } = model.scene.getObjectByName("Kabir_" + part)
          .geometry.attributes;
        const vertices = new Map();
        const seams = new Set();
        for (let i = 0; i < position.count; i++) {
          const x = position.getX(i),
            y = position.getY(i),
            z = position.getZ(i);
          // Between the shoulder and cuff, or below the cargo pockets.
          if (
            part === "Cloth"
              ? Math.abs(x) < 0.26 || Math.abs(x) > 0.49
              : y < 0.2 || y > 0.56
          )
            continue;
          const key = [x, y, z].map((v) => Math.round(v * 1e5)).join();
          if (
            vertices.has(key) &&
            Math.abs(uv.getX(i) - vertices.get(key)) > 0.01
          ) {
            assert.ok(
              part === "Cloth" ? y < 1.39 : Math.abs(x) < 0.04,
              part + " exposed UV split at " + key,
            );
            seams.add(Math.sign(x));
          }
          vertices.set(key, uv.getX(i));
        }
        assert.equal(seams.size, 2, part + " needs a wrap on both sides");
      }
    });
  if (name === "kabir")
    test("Kabir keeps the authored bind geometry and the eyelids and lashes blink together", () => {
      const authored = model.scene
        .getObjectByName("Kabir_Cloth")
        .geometry.attributes.position.array.slice();
      const a = player(model);
      const get = (p, name) => p.root.getObjectByName("Kabir_" + name);
      assert.deepEqual(
        get(a, "Cloth").geometry.attributes.position.array,
        authored,
      );
      assert.equal(
        get(a, "Hair").geometry,
        model.scene.getObjectByName("Kabir_Hair").geometry,
      );
      const jacket = get(a, "Cloth").geometry.attributes.position.array.slice();
      const b = player(model);
      assert.deepEqual(
        get(b, "Cloth").geometry.attributes.position.array,
        jacket,
      );
      const blink = createBlink(a.root);
      blink(2.24);
      for (const name of ["Skin", "Hair"]) {
        const mesh = get(a, name);
        assert.equal(mesh.morphTargetInfluences[0], 1);
        assert.equal(get(b, name).morphTargetInfluences[0], 0);
        const [delta] = mesh.geometry.morphAttributes.position;
        const p = mesh.geometry.attributes.position;
        const moved = new Set();
        for (let i = 0; i < delta.count; i++) {
          if (Math.abs(delta.getY(i)) < 0.002) continue;
          moved.add(Math.sign(p.getX(i)));
          assert.ok(
            Math.abs(p.getY(i) - 1.646) < 0.012 && Math.abs(p.getX(i)) < 0.042,
          );
        }
        assert.equal(moved.size, 2);
      }
      blink(2.5);
      assert.equal(get(a, "Skin").morphTargetInfluences[0], 0);
    });
}
