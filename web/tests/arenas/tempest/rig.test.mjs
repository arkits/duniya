import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createBoss } from "../../../src/arenas/tempest/boss.ts";
import { createWeapon, WEAPON } from "../../../src/arenas/tempest/weapon.ts";
import { CONFIG } from "../../../src/arenas/tempest/fight.ts";
import {
  BOSS,
  SEA_LEVEL,
  SPAWN,
  ORIGIN,
} from "../../../src/arenas/tempest/layout.ts";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const loader = {
  async loadAsync(path) {
    const buffer = await readFile(
      new URL("../../../public" + path, import.meta.url),
    );
    return new GLTFLoader().parseAsync(
      buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      ),
      "",
    );
  },
};
const maps = Object.fromEntries(
  ["hide", "visage", "torso", "skirt", "metal", "steel"].map((n) => [
    n,
    new T.Texture(),
  ]),
);
const position = (o) => o.getWorldPosition(new T.Vector3());

test("Vritra's support hand stays on the trident throughout the storm cycle", async () => {
  const group = new T.Group();
  group.position.set(ORIGIN.x, 0, ORIGIN.z);
  const uniforms = { time: { value: 0 }, flash: { value: 0 } };
  const b = await createBoss(loader, {
    group,
    uniforms,
    position: BOSS,
    scale: BOSS.scale,
    sea: SEA_LEVEL,
    maps,
  });
  const staff = b.root.getObjectByName("StormTrident");
  const wrist = b.root.getObjectByName("SupportWrist");
  const grips = staff.children.filter((o) => o.name === "Grip");
  assert.equal(grips.length, 2);
  const actor = new T.Vector3(SPAWN.x, 0, SPAWN.z);
  const play = (name, seconds) => {
    b.play(name);
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      uniforms.time.value += 1 / 60;
      b.update(1 / 60, actor);
      const end = wrist.localToWorld(new T.Vector3(0, 1, 0));
      assert.ok(end.distanceTo(position(grips[1])) < 1e-6, name);
      assert.ok(Number.isFinite(b.tridentTip().length()));
    }
  };
  play("idle", 0.5);
  const face = b.root.getObjectByName("Expression");
  assert.ok(face.morphTargetInfluences[0] < 0.4);
  const { position: rest } = face.geometry.attributes;
  const [roar] = face.geometry.morphAttributes.position;
  const lowersJaw = Array.from(
    { length: rest.count },
    (_, i) => rest.getY(i) - roar.getY(i),
  );
  assert.ok(Math.max(...lowersJaw) > 0.3);
  const [left, right] = b.hands();
  assert.ok(left.distanceTo(right) > 12 && left.y > b.head().y);
  assert.ok(b.tridentTip().y > b.chest().y);
  play("sweep", CONFIG.strikeTelegraph);
  assert.ok(b.hands()[0].y < left.y - 1);
  play("idle", 1);
  b.U.charge.value = 1;
  play("slam", CONFIG.waveTelegraph - 0.35);
  assert.ok(face.morphTargetInfluences[0] > 0.9, "jaw opens at full charge");
  b.U.charge.value = 0;
  const raised = b.tridentTip();
  // At full extension, the shaft and support hand must clear the chest.
  const chest = b.root.getObjectByName("Cuirass");
  const support = chest.worldToLocal(position(grips[1]));
  assert.ok(support.z > 2.45, "hand in front of the breastplate");
  const upper = b.root.children.find(
    (m) => m.isSkinnedMesh && m.skeleton.bones.includes(wrist),
  ).skeleton.bones[0];
  assert.ok(upper.scale.y > 2.8, "support elbow keeps its reach");
  play("slam", 0.4);
  assert.ok(raised.y - b.tridentTip().y > 7);
  // Staggered halfway through, he comes back to the blow where it has got to.
  const whole = b.tridentTip();
  play("idle", 1);
  play("slam", 0.7);
  play("stagger", 0.5);
  b.play("slam", 1.2);
  play("slam", CONFIG.waveTelegraph + 0.05 - 1.2);
  assert.ok(b.tridentTip().distanceTo(whole) < 1, "strikes on time");
  play("defeated", 4);
  assert.ok(b.head().y < SEA_LEVEL);
  assert.equal(b.root.visible, false);
  b.reset();
  play("idle", 0.2);
  assert.ok(b.head().y > SEA_LEVEL + 6);
  assert.equal(b.root.visible, true);
});

test("both heroes cast from the equipped blade and recover their pose and wardrobe", async () => {
  const { weapon, wielder } = createWeapon(maps);
  let previous;
  for (const name of ["kabir", "mira"]) {
    const root = new T.Group();
    root.add((await loader.loadAsync("/" + name + ".glb")).scene);
    const hand = root.getObjectByName("RightHand");
    const rest = hand.quaternion.clone();
    const fabric = [];
    root.traverse((o) => {
      if (o.material?.name.endsWith("_Cloth"))
        fabric.push([
          o.material,
          o.material.color.clone(),
          o.material.roughness,
        ]);
    });
    assert.ok(fabric.length > 0);
    wielder.attach({ root });
    previous?.();
    previous = () => {
      assert.ok(hand.quaternion.equals(rest));
      assert.equal(root.children.length, 1);
      for (const [m, c, r] of fabric) {
        assert.ok(m.color.equals(c));
        assert.equal(m.roughness, r);
      }
    };
    wielder.update(1 / 60, 0);
    assert.equal(weapon.parent, hand);
    assert.ok(position(hand).distanceTo(position(weapon)) < 0.17);
    const tip = () => weapon.localToWorld(new T.Vector3(0, WEAPON.tip, 0));
    const start = tip();
    assert.ok(
      Math.abs(start.distanceTo(position(weapon)) - WEAPON.tip) < 0.001,
    );
    wielder.swing(0);
    for (let i = 0; i < 15; i++) wielder.update(1 / 60, i / 60);
    assert.ok(start.distanceTo(tip()) > 0.32);
  }
  wielder.detach();
  previous();
  assert.equal(weapon.parent, null);
});
