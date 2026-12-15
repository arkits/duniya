import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createBoss } from "../../../src/arenas/temple/boss.ts";
import { createAxe, createWielder } from "../../../src/arenas/temple/weapon.ts";
import { RULES } from "../../../src/arenas/temple/fight.ts";
import { BOSS, HALL, SPAWN } from "../../../src/arenas/temple/layout.ts";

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
const maps = {
  face: new T.Texture(),
  regalia: new T.Texture(),
  metal: new T.Texture(),
};
const position = (o) => o.getWorldPosition(new T.Vector3());

test("Taraka lifts and strikes the water on the combat clock", async () => {
  const boss = await createBoss(loader, BOSS, maps);
  const camera = new T.Vector3(-1, 1.4, 7);
  const target = new T.Vector3(SPAWN.x, 0, SPAWN.z);
  const lowerArms = [];
  boss.root.traverse((m) => {
    if (m.name === "ArmSkin") lowerArms.push(m);
  });
  assert.equal(lowerArms.length, 2);
  function checkElbows() {
    for (const arm of lowerArms) {
      const { position: p, skinWeight: w } = arm.geometry.attributes;
      const elbow = position(arm.skeleton.bones[1]);
      let samples = 0;
      for (let i = 0; i < p.count; i++) {
        if (w.getX(i) < 0.28 || w.getX(i) > 0.72) continue;
        const vertex = arm.localToWorld(
          arm.getVertexPosition(i, new T.Vector3()),
        );
        assert.ok(
          vertex.distanceTo(elbow) < 0.085 * BOSS.scale,
          "both links meet at the elbow",
        );
        samples++;
      }
      assert.ok(samples > 0, "shared elbow rings");
    }
  }
  let t = 0;
  const advance = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      t += 1 / 60;
      boss.update(
        1 / 60,
        t,
        (p) => p,
        camera,
        target,
        boss.state === "dead" ? i / 60 : 0,
        false,
      );
    }
  };
  boss.reset();
  advance(0.7);
  checkElbows();
  const face = boss.root.getObjectByName("Expression");
  const rest = face.morphTargetInfluences[0];
  assert.ok(rest > 0 && rest < 0.2);
  const tip = boss.sockets.trident_tip;
  assert.ok(Math.abs(position(tip).y - HALL.water) < 0.15);
  const a = position(boss.sockets["orb_u.L"]),
    b = position(boss.sockets["orb_u.R"]);
  assert.ok(a.distanceTo(b) > 3 && a.y > 4 && b.y > 4);
  boss.telegraph();
  advance(RULES.telegraph);
  checkElbows();
  assert.ok(
    face.morphTargetInfluences[0] > 0.9,
    "brows lower during the wind-up",
  );
  assert.ok(position(tip).y > 1.5);
  boss.slam();
  advance(RULES.impactDelay);
  checkElbows();
  assert.ok(position(tip).y < HALL.water);
  boss.die();
  advance(1);
  assert.equal(face.morphTargetInfluences[0], 0, "face relaxes on defeat");
  assert.equal(boss.fx.visible, false);
  boss.reset();
  advance(0.2);
  assert.ok(boss.fx.visible && boss.root.visible);
  assert.equal(boss.state, "idle");
});

test("each player can wield the axe, swing and return to the original pose", async () => {
  const weapon = createAxe(maps);
  const wielder = createWielder(weapon);
  for (const name of ["kabir", "mira"]) {
    const root = new T.Group();
    root.add((await loader.loadAsync("/" + name + ".glb")).scene);
    const hand = root.getObjectByName("RightHand");
    const start = hand.quaternion.clone();
    wielder.attach({ root });
    wielder.update(0.016, 0);
    const blade = () => weapon.axe.localToWorld(new T.Vector3(0.24, 0.5, 0));
    const rest = blade();
    assert.ok(rest.y > 0.85 && rest.y < 1.9);
    assert.equal(weapon.axe.parent, hand);
    assert.ok(position(hand).distanceTo(position(weapon.axe)) < 0.17);
    wielder.swing(0);
    for (let i = 1; i <= 9; i++) wielder.update(1 / 60, i / 60);
    assert.ok(blade().distanceTo(rest) > 0.3);
    wielder.detach();
    assert.equal(weapon.axe.parent, null);
    assert.ok(hand.quaternion.equals(start));
    assert.equal(root.children.length, 1);
  }
});
