import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { retargetClip } from "../../src/player/retarget.ts";
import { createGait } from "../../src/player/gait.ts";
import {
  createExpression,
  createHeadMotion,
} from "../../src/player/expression.ts";
import { createJump } from "../../src/player/jump.ts";
import { createBlink } from "../../src/player/kabir.ts";
import { createKnockdown } from "../../src/physics/knockdown.ts";
import { riderJoints } from "../../src/player/rider-fall.ts";
import { fallRig } from "../../src/physics/ragdoll.ts";
import { bicycleModel } from "../../src/world/bicycle.ts";
import { scooterModel } from "../../src/world/scooter.ts";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";
import { specFor, SPECS } from "../../src/vehicles/handling.ts";
import { mountRider } from "../../src/player/rider.ts";
import { fightPose } from "../../src/player/fight-pose.ts";
import { loadout } from "../../src/gameplay/shooting.ts";
import {
  KUKRI,
  PUNCHES,
  KICKS,
  TALWAR,
  WHIP,
} from "../../src/gameplay/melee.ts";
import { createArmRig } from "../../src/player/arm-rig.ts";
import { kukriModel } from "../../src/player/kukri.ts";
import { kukriPose } from "../../src/player/kukri-pose.ts";
import { aimPose } from "../../src/player/aim-pose.ts";
import { createSoleProbe, dressPlayer } from "../../src/player/wardrobe.ts";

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

test("the shipped commuter skeleton falls at the hips and restores its pose", async () => {
  const { scene } = await read("commuter");
  const hips = scene.getObjectByName("Hips");
  const start = hips.position.clone();
  const rig = fallRig(scene, 1, 0, 7);
  assert.ok(rig);
  const motion = { vx: 7, vz: 0 };
  for (let i = 0; i < 60; i++) {
    rig.travel(1 / 60, motion);
    rig.update(1 / 60, 1);
  }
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
  dressPlayer(body);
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

test("a low-speed scooter spill loses momentum even when the rider lands on her knees", async () => {
  const model = await read("mira");
  const dt = 1 / 30;
  const { root, advance, pos } = player(model, dt);
  const bike = new T.Group(),
    rider = mountRider(model, "scooter");
  bike.add(rider);
  bike.rotation.set(0.05, 0.72, 0.0523, "YXZ");
  root.rotation.y = bike.rotation.y + Math.PI;
  root.position.set(0.9, 0, 0.4);
  const yaw = root.rotation.y - 0.55;
  const knocks = createKnockdown();
  const state = knocks.hit(root, Math.sin(yaw), Math.cos(yaw), 5, {
    start: riderJoints(rider),
    bind: model.scene,
  });
  for (let i = 0; i < 30; i++) {
    state.rig.restore();
    advance(0);
    knocks.update(dt);
  }
  assert.ok(Math.min(pos("LeftLeg").y, pos("RightLeg").y) < 0.12);
  assert.ok(Math.hypot(state.vx, state.vz) < 2);
  knocks.reset(root);
  assert.equal(knocks.busy(root), false);
  assert.ok(pos("Head").y > 1.4);
});

test("Kabir walks on separate foot tracks and leads with the opposite shoulder", async () => {
  const { advance, pos } = player(await read("kabir"));
  // One complete walk cycle in 50 frames, after the idle blend settles.
  const speed = (1.48 * 60) / 50;
  advance(speed, 50);
  let left = false,
    right = false;
  for (let i = 0; i < 50; i++) {
    advance(speed);
    const a = pos("LeftFoot"),
      b = pos("RightFoot");
    assert.ok(Math.abs(a.x - 0.095) < 0.006);
    assert.ok(Math.abs(b.x + 0.095) < 0.006);
    assert.ok(Math.abs(pos("Hips").x) < 0.02);
    const swing = pos("LeftArm").z - pos("RightArm").z;
    if (a.z - b.z > 0.55 && swing < -0.05) left = true;
    if (b.z - a.z > 0.55 && swing > 0.05) right = true;
  }
  assert.ok(left && right);
});

for (const name of ["kabir", "mira"]) {
  const model = await read(name);
  test(name + " shifts weight without sliding the staggered boots", () => {
    const { pos, advance, sole } = player(model);
    advance(0);
    const left = pos("LeftFoot"),
      right = pos("RightFoot");
    assert.ok(left.z - right.z > 0.07);
    let min = Infinity,
      max = -Infinity;
    for (let i = 0; i < 36; i++) {
      advance(0, 15);
      const x = pos("Head").x;
      min = Math.min(min, x);
      max = Math.max(max, x);
      assert.ok(pos("LeftFoot").distanceTo(left) < 0.005);
      assert.ok(pos("RightFoot").distanceTo(right) < 0.005);
      assert.ok(Math.abs(sole()) < 0.005);
    }
    assert.ok(max - min > 0.04 && max - min < 0.09);
  });

  test(name + " banks into a running turn and straightens on exit", () => {
    const left = player(model),
      right = player(model);
    const lean = ({ root, pos }) =>
      pos("Head")
        .sub(pos("Hips"))
        .applyQuaternion(root.quaternion.clone().invert()).x;
    for (let i = 0; i < 30; i++) {
      left.root.rotation.y += 0.08;
      right.root.rotation.y -= 0.08;
      left.advance(5.5);
      right.advance(5.5);
    }
    assert.ok(lean(left) - lean(right) > 0.12);
    left.advance(5.5, 40);
    right.advance(5.5, 40);
    assert.ok(Math.abs(lean(left) - lean(right)) < 0.001);
  });

  test(name + " keeps loose fibres on their own atlas tile", () => {
    const mesh = model.scene.getObjectByName(
      name === "kabir" ? "Kabir_Strands" : "Mira_Strands",
    );
    const {
      index,
      attributes: { uv },
    } = mesh.geometry;
    // A triangle crossing the 780 px boundary would interpolate across
    // the two different mip fallbacks in the groom shader.
    const loose = (i) => uv.getX(index.getX(i)) * 2048 >= 780;
    let fibres = 0;
    for (let i = 0; i < index.count; i += 3) {
      const tile = loose(i);
      assert.equal(loose(i + 1), tile);
      assert.equal(loose(i + 2), tile);
      if (tile) fibres++;
    }
    assert.ok(fibres > 0 && fibres < index.count / 3);
  });
  test(name + " keeps a glance from accumulating over a held pose", () => {
    const body = clone(model.scene);
    const head = body.getObjectByName("Head");
    const face = createHeadMotion(body);
    const pose = head.quaternion.clone();
    face.apply(5.63);
    const look = head.quaternion.clone();
    assert.ok(look.angleTo(pose) > 0.05);
    for (let i = 0; i < 120; i++) {
      face.restore();
      assert.ok(head.quaternion.equals(pose));
      face.apply(5.63);
      assert.ok(head.quaternion.equals(look));
    }
  });
  test(
    name + " looks before turning, and keeps the lids closed through a blink",
    () => {
      const a = clone(model.scene),
        b = clone(model.scene);
      const animate = createExpression(a);
      createExpression(b);
      const part = name === "kabir" ? "Kabir_Skin" : "Mira_Skin";
      const face = a.getObjectByName(part),
        other = b.getObjectByName(part);
      const rate = name === "kabir" ? 1 : 0.937;
      const weight = (key) =>
        face.morphTargetInfluences[face.morphTargetDictionary[key]];
      assert.equal(face.geometry, other.geometry);
      assert.notEqual(
        face.geometry,
        model.scene.getObjectByName(part).geometry,
      );
      const { position, normal } = face.geometry.morphAttributes;
      assert.equal(normal.length, position.length);
      for (const attr of [...position, ...normal])
        assert.ok(attr.array.every(Number.isFinite));
      for (const key of ["gazeX", "gazeY"]) {
        const delta = position[face.morphTargetDictionary[key]];
        const sides = new Set();
        const { position: p, uv } = face.geometry.attributes;
        for (let i = 0; i < delta.count; i++) {
          if (!delta.getX(i) && !delta.getY(i)) continue;
          assert.ok(Math.abs(uv.getX(i) * 2048 - 1404) < 72);
          assert.ok(Math.abs(uv.getY(i) * 1536 - 830) < 72);
          sides.add(Math.sign(p.getX(i)));
        }
        assert.equal(sides.size, 2);
      }
      assert.equal(Math.abs(animate(4.95 / rate).yaw), 0);
      const lead = weight("gazeX");
      assert.ok(Math.abs(lead) > 0.8);
      const turn = animate(5.35 / rate).yaw;
      assert.ok(Math.abs(turn) > 0.12 && Math.sign(turn) === Math.sign(lead));
      assert.ok(Math.abs(weight("gazeX")) < Math.abs(lead) * 0.5);
      assert.equal(Math.abs(animate(5.35 / rate, 0, 1).yaw), 0);
      animate(2.24 / rate, 1, 1, 0.9);
      assert.equal(weight("blink"), 1);
      assert.equal(Math.abs(weight("gazeX")), 0);
      assert.equal(Math.abs(weight("gazeY")), 0);
      assert.ok(other.morphTargetInfluences.every((w) => w === 0));
    },
  );
  test(
    name + " relaxes after a sprint and looks into a turn while riding",
    () => {
      const { root, advance } = player(model);
      const part = name === "kabir" ? "Kabir_Skin" : "Mira_Skin";
      const face = root.getObjectByName(part);
      const weight = (key) =>
        face.morphTargetInfluences[face.morphTargetDictionary[key]];
      advance(6, 90);
      assert.ok(weight("brow") > 0.68 && weight("breath") > 0.2);
      if (name === "kabir") {
        const hair = root.getObjectByName("Kabir_Hair");
        const key = hair.morphTargetDictionary.breath;
        assert.equal(hair.morphTargetInfluences[key], weight("breath"));
        assert.ok(
          hair.geometry.morphAttributes.position[key].array.some(
            (x) => x < -0.002,
          ),
        );
      }
      advance(0, 5);
      assert.ok(weight("brow") > 0.5);
      advance(0, 250);
      assert.ok(weight("brow") < 0.1 && weight("breath") < 0.16);
      const rider = mountRider(model);
      const mounted = rider.getObjectByName(part);
      const head = rider.getObjectByName("Head");
      const original = head.quaternion.clone();
      const gaze = mounted.morphTargetDictionary.gazeX;
      rider.userData.updateFace(1 / 60, 7, 0.35);
      assert.ok(mounted.morphTargetInfluences[gaze] > 0.4);
      rider.userData.updateFace(1 / 60, 7, -0.35);
      assert.ok(mounted.morphTargetInfluences[gaze] < -0.4);
      assert.ok(head.quaternion.equals(original));
    },
  );
  test(
    name +
      " keeps the kukri in hand through all three arcs and recovers the gait",
    () => {
      const { root, advance, pos } = player(model);
      root.rotation.y = Math.PI;
      advance(1.5, 8);
      const rig = createArmRig(root);
      const prop = kukriModel(new T.Texture());
      const camera = new T.PerspectiveCamera(72, 16 / 9, 0.01, 100);
      camera.position.copy(pos("Head")).add(new T.Vector3(0, 0.09, -0.11));
      camera.rotation.x = -0.12;
      camera.updateMatrixWorld();
      const rest = new Map();
      root.traverse((o) => {
        if (o.isBone) rest.set(o, o.quaternion.clone());
      });
      for (const first of [0, 1]) {
        function sample(move, t, block = 0, variation = 0) {
          rig.begin();
          kukriPose(rig, prop, move, t, block, 0, camera, first, variation);
          rig.end();
          const center = pos("RightHandMiddle1").lerp(
            pos("RightHandRing1"),
            0.5,
          );
          assert.ok(Math.abs(center.distanceTo(prop.position) - 0.025) < 0.001);
          const along = new T.Vector3(0, 1, 0).applyQuaternion(prop.quaternion);
          const across = pos("RightHandIndex1")
            .sub(pos("RightHandPinky1"))
            .normalize();
          assert.ok(along.dot(across) > 0.94);
          const tip = prop.localToWorld(new T.Vector3(0, 0.325, -0.068));
          rig.restore();
          return tip;
        }
        const ready = sample(null, 0);
        if (first) {
          const ndc = ready.clone().project(camera);
          assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z < 1);
        }
        assert.ok(ready.distanceTo(sample(null, 0, 1)) > 0.1);
        const hits = [];
        for (const move of KUKRI) {
          const paths = [];
          for (const take of [0, 1, 2]) {
            const pose = (t) => sample(move, t, 0, take);
            assert.ok(ready.distanceTo(pose(0)) < 1e-5);
            for (let i = 1; i < 20; i++) pose(i / 20);
            const k = move.strike / move.time;
            const hit = pose(k);
            if (!take) {
              assert.ok(hit.z < ready.z - 0.1);
              for (const other of hits) assert.ok(hit.distanceTo(other) > 0.1);
              hits.push(hit);
            }
            const start = pose(k * 0.48),
              finish = pose(k + 0.2);
            assert.ok(start.distanceTo(finish) > 0.52, move.name);
            for (const [a, b] of paths)
              assert.ok(
                start.distanceTo(a) + finish.distanceTo(b) > 0.23,
                move.name,
              );
            paths.push([start, finish]);
            assert.ok(ready.distanceTo(pose(1)) < 1e-5);
          }
        }
        // The sword and the whip are swung from the same grip.
        for (const move of [...TALWAR, ...WHIP])
          for (const take of [0, 1, 2]) {
            const tips = [];
            for (let i = 0; i <= 20; i++)
              tips.push(sample(move, i / 20, 0, take));
            assert.ok(
              tips.some((tip) => tip.distanceTo(ready) > 0.4),
              move.name,
            );
            assert.ok(ready.distanceTo(tips[20]) < 1e-5);
          }
      }
      for (const [bone, q] of rest)
        assert.ok(bone.quaternion.equals(q), bone.name);
    },
  );
  test(
    name +
      " shifts weight without sliding the supporting boot or clipping the face",
    () => {
      const { root, advance, pos } = player(model);
      root.rotation.y = 0.8;
      advance(0, 6);
      const rig = createArmRig(root);
      const hips = root.getObjectByName("Hips");
      const rest = hips.position.clone();
      const sides = ["Right", "Left"];
      const feet = sides.map((side) => pos(side + "Foot"));
      const joints = ["RightHand", "LeftHand", "RightFoot", "LeftFoot", "Hips"];
      function sample(move, t, take) {
        rig.begin();
        fightPose(rig, move, t, 0, 0, take);
        rig.end();
        const frame = joints.map(pos);
        const [right, left] = sides.map((side) => pos(side + "HandMiddle1"));
        for (const hand of [left, right])
          assert.ok(hand.distanceTo(pos("Head")) > 0.13, move?.name);
        const drift = feet.map((foot, i) => foot.distanceTo(frame[i + 2]));
        assert.ok(
          (move?.foot ? Math.min(...drift) : Math.max(...drift)) < 0.004,
          move?.name,
        );
        rig.restore();
        assert.ok(hips.position.equals(rest));
        return frame;
      }
      const guard = sample(null, 0, 0);
      for (const move of [...PUNCHES, ...KICKS]) {
        const paths = [];
        for (const take of [0, 1, 2]) {
          for (const t of [0, 1])
            sample(move, t, take).forEach((p, i) =>
              assert.ok(p.distanceTo(guard[i]) < 1e-5),
            );
          for (let i = 1; i < 20; i++) sample(move, i / 20, take);
          const k = move.strike / move.time;
          const contact = sample(move, k, take);
          assert.ok(contact[4].distanceTo(guard[4]) > 0.05);
          if (move.foot) assert.ok(Math.max(contact[2].y, contact[3].y) > 0.69);
          const path = [
            ...sample(move, k * 0.5, take),
            ...contact,
            ...sample(move, k + 0.16, take),
          ];
          for (const other of paths)
            assert.ok(
              path.some((p, i) => p.distanceTo(other[i]) > 0.15),
              move.name,
            );
          paths.push(path);
        }
      }
    },
  );
  test(name + " holds every gun and restores the walking pose", () => {
    const { root, advance, pos } = player(model);
    root.rotation.y = Math.PI;
    const pose = aimPose(root);
    const prop = new T.Group();
    for (const slot of Object.keys(loadout)) {
      advance(1.5, 8);
      const rest = new Map();
      root.traverse((o) => {
        if (o.isBone) rest.set(o, o.quaternion.clone());
      });
      pose.apply(prop, slot, new T.Quaternion(), 0, 0, 0, pos("Head"), 0);
      assert.ok(pos("RightHand").distanceTo(prop.position) < 0.08);
      if (slot === "smg") {
        const support = prop.localToWorld(
          new T.Vector3(-0.008, -0.014, -0.125),
        );
        assert.ok(pos("LeftHand").distanceTo(support) < 0.1);
      }
      pose.restore();
      for (const [bone, q] of rest)
        assert.ok(bone.quaternion.equals(q), bone.name);
    }
  });
  test(name + " pedals the bicycle, freewheels and parks", () => {
    const { scene } = bicycleModel();
    const rider = mountRider(model, "bicycle");
    const animate = animateVehicle(scene);
    const fork = scene.getObjectByName("Fork");
    const crank = scene.getObjectByName("Crank");
    const stand = scene.getObjectByName("Stand");
    const front = scene.getObjectByName("WheelFront");
    const rear = scene.getObjectByName("WheelRear");
    assert.equal(specFor(scene), SPECS.bicycle);
    assert.equal(
      front.position.distanceTo(rear.position),
      SPECS.bicycle.wheelbase,
    );
    for (const wheel of [front, rear]) {
      wheel.geometry.computeBoundingBox();
      assert.ok(
        Math.abs(wheel.position.y + wheel.geometry.boundingBox.min.y) < 0.001,
      );
    }
    scene.add(rider);
    scene.rotation.set(0, 1.2, 0.14, "YXZ");
    scene.userData.physics = { steer: 0, pedalling: true };
    for (let i = 0; i < 60; i++) {
      scene.userData.physics.steer = 0.61 * Math.sin(i * 0.16);
      scene.translateZ(-0.15);
      animate(0.05, false);
      for (const [side, sign] of [
        ["Left", -1],
        ["Right", 1],
      ]) {
        const pedal = crank.getObjectByName(side + " pedal");
        const foot = rider
          .getObjectByName(side + "Foot")
          .getWorldPosition(new T.Vector3());
        const hand = rider
          .getObjectByName(side + "Hand")
          .getWorldPosition(new T.Vector3());
        const target = pedal.localToWorld(new T.Vector3(0, 0.107, 0.066));
        const grip = fork.localToWorld(
          new T.Vector3(sign * 0.265, 1.104, -0.207).sub(fork.position),
        );
        const footGap = foot.distanceTo(target),
          handGap = hand.distanceTo(grip);
        assert.ok(footGap < 0.02, side + " ankle error " + footGap);
        assert.ok(handGap < 0.02, side + " wrist error " + handGap);
      }
    }
    assert.ok(crank.rotation.x < -Math.PI * 2 && !stand.visible);
    const phase = crank.rotation.x,
      spin = front.rotation.x;
    scene.userData.physics.pedalling = false;
    scene.translateZ(-1);
    animate(0.05, false);
    assert.equal(crank.rotation.x, phase);
    assert.ok(front.rotation.x < spin);
    rider.removeFromParent();
    animate(0.05, false);
    assert.ok(stand.visible);
  });
  test(
    name + " reaches the cruiser pegs and follows both grips at full lock",
    async () => {
      const fleet = await read("models/fleet");
      const bike = fleet.scene.getObjectByName("Avenger");
      const fork = bike.getObjectByName("Fork");
      const rider = mountRider(model, bike.userData.riderPose);
      bike.add(rider);
      bike.position.set(3, 0, 4);
      bike.rotation.y = 0.91;
      const update = animateVehicle(bike);
      for (const steer of [-0.51, 0, 0.51]) {
        bike.userData.physics = { steer };
        for (let i = 0; i < 12; i++) update(0.05);
        for (const [side, s] of [
          ["Left", -1],
          ["Right", 1],
        ]) {
          const pos = (key) =>
            rider.getObjectByName(side + key).getWorldPosition(new T.Vector3());
          const wrist = fork.localToWorld(
            new T.Vector3(s * 0.328, 1.089, -0.125).sub(fork.position),
          );
          assert.ok(
            pos("Hand").distanceTo(wrist) < 0.022,
            side + " wrist at " + steer,
          );
          const foot = bike.worldToLocal(pos("Foot"));
          assert.ok(
            foot.distanceTo(new T.Vector3(s * 0.218, 0.361, -0.233)) < 0.02,
            side + " peg",
          );
        }
      }
    },
  );
  test(name + " keeps hold of the motorcycle's bars at full lock", async () => {
    const bike = (await read("motorbike")).scene;
    const fork = bike.getObjectByName("Fork");
    const rider = mountRider(model, "bike");
    bike.add(rider);
    bike.position.set(-6, 0, 2);
    bike.rotation.set(0, 2.1, -0.2, "YXZ");
    bike.userData.bike = true;
    const update = animateVehicle(bike);
    for (const steer of [-0.55, 0, 0.55]) {
      bike.userData.physics = { steer };
      for (let i = 0; i < 12; i++) update(0.05);
      for (const [side, s] of [
        ["Left", -1],
        ["Right", 1],
      ]) {
        const at = (key) =>
          fork
            .worldToLocal(
              rider
                .getObjectByName(side + key)
                .getWorldPosition(new T.Vector3()),
            )
            .add(fork.position);
        const where = side + " at " + steer;
        const wrist = new T.Vector3(s * 0.31, 1.116, -0.292);
        assert.ok(at("Hand").distanceTo(wrist) < 0.02, where + " wrist");
        // The knuckles are over the grip, 21 mm thick, and the fingers come
        // down in front of it.
        const knuckle = at("HandMiddle1"),
          tip = at("HandMiddle3");
        assert.ok(knuckle.y > 1.048 + 0.021, where + " knuckle " + knuckle.y);
        assert.ok(tip.y < knuckle.y - 0.02, where + " finger " + tip.y);
      }
    }
  });
  test(name + " keeps hold of the scooter while steering and braking", () => {
    const { scene } = scooterModel(null, new T.Texture());
    const rider = mountRider(model, "scooter");
    const animate = animateVehicle(scene);
    const front = scene.getObjectByName("WheelFront");
    const rear = scene.getObjectByName("WheelRear");
    const fork = scene.getObjectByName("Fork");
    const stand = scene.getObjectByName("Stand");
    const lamp = scene.getObjectByName("TailLamp");
    assert.equal(specFor(scene), SPECS.scooter);
    assert.equal(
      front.position.distanceTo(rear.position),
      SPECS.scooter.wheelbase,
    );
    assert.ok(fork.position.equals(front.position));
    scene.add(rider);
    scene.position.set(5, 0, -7);
    scene.rotation.set(0, 1.4, 0.15, "YXZ");
    for (const steer of [-0.63, 0, 0.63]) {
      scene.userData.physics = { steer };
      for (let i = 0; i < 10; i++) animate(0.05, true);
      assert.equal(stand.visible, false);
      assert.ok(lamp.material.emissiveIntensity > 1);
      for (const [side, sign] of [
        ["Left", -1],
        ["Right", 1],
      ]) {
        const hand = rider
          .getObjectByName(side + "Hand")
          .getWorldPosition(new T.Vector3());
        const grip = fork.localToWorld(
          new T.Vector3(sign * 0.289, 1.012, -0.232).sub(fork.position),
        );
        assert.ok(
          hand.distanceTo(grip) < 0.02,
          side + " wrist slipped off the bars",
        );
      }
    }
    assert.ok(front.rotation.x !== 0 && rear.rotation.x === front.rotation.x);
    rider.removeFromParent();
    animate(0.05, false);
    assert.ok(stand.visible && lamp.material.emissiveIntensity < 1);
  });
  test(
    name + " reaches the tractor wheel, cart reins and both footrests",
    () => {
      for (const [pose, hand, foot] of [
        ["tractor", [0.194, 1.487, 0.341], [0.337, 0.829, 0.202]],
        ["cart", [0.138, 1.422, -0.018], [0.228, 0.781, -0.093]],
      ]) {
        const rider = mountRider(model, pose);
        for (const side of ["Right", "Left"]) {
          for (const [bone, target] of [
            ["Hand", hand],
            ["Foot", foot],
          ]) {
            const p = rider
              .getObjectByName(side + bone)
              .getWorldPosition(new T.Vector3());
            p.x = Math.abs(p.x);
            assert.ok(
              p.distanceTo(new T.Vector3(...target)) < 0.04,
              pose + " " + side + bone,
            );
          }
        }
      }
    },
  );
  test(name + " sits under an auto's hood and keeps hold of its bars", () => {
    const car = new T.Group(),
      bars = new T.Object3D(),
      rider = mountRider(model, "auto");
    car.userData.auto = true;
    bars.name = "AutoSteering";
    bars.position.set(0, 1.16, -0.72);
    car.add(bars, rider);
    const at = (bone) =>
      rider.getObjectByName(bone).getWorldPosition(new T.Vector3());
    car.updateMatrixWorld(true);
    // The hood lining is at 1.668 m.
    assert.ok(at("Head").y < 1.56);
    const grips = ["Left", "Right"].map((s) =>
      bars.worldToLocal(at(s + "Hand")),
    );
    const animate = animateVehicle(car);
    for (const way of [-1, 1]) {
      car.userData.physics = { steer: way * SPECS.rickshaw.maxSteer };
      for (let i = 0; i < 30; i++) animate(0.05, false);
      car.updateMatrixWorld(true);
      assert.ok(bars.rotation.y * way > 0.2);
      for (const [i, side] of ["Left", "Right"].entries())
        assert.ok(
          at(side + "Hand").distanceTo(bars.localToWorld(grips[i].clone())) <
            0.02,
          side + " hand slipped off the bars",
        );
      // Clear of the lens at z -0.3.
      assert.ok(at("Neck").z > -0.27);
    }
  });
  test(
    name + " leaves the saddle, lands on articulated limbs and pushes up",
    () => {
      for (const [angle, dt, blocked] of [
        [0, 1 / 60, false],
        [Math.PI / 2, 1 / 30, false],
        [-Math.PI / 2, 1 / 60, true],
      ]) {
        const { root, advance, pos } = player(model, dt);
        const bike = new T.Group(),
          rider = mountRider(model);
        bike.add(rider);
        bike.position.set(6, 0, -7);
        bike.rotation.y = 0.63;
        root.rotation.y = bike.rotation.y + Math.PI;
        root.position.copy(bike.localToWorld(new T.Vector3(0.9, 0, -0.6)));
        advance(0);
        const launch = riderJoints(rider);
        const origin = root.position.clone();
        const knocks = createKnockdown();
        const yaw = root.rotation.y + angle;
        const state = knocks.hit(root, Math.sin(yaw), Math.cos(yaw), 10, {
          start: launch,
          bind: model.scene,
        });
        assert.ok(state.rig);
        assert.ok(
          pos("Hips").add(root.position).distanceTo(launch.hips) < 0.001,
        );
        let airborne = false,
          landed = false,
          brace = false,
          crouch = false;
        let lastHead = pos("Head");
        const arm = root.getObjectByName("LeftArm");
        const launchArm = arm.quaternion.clone();
        const waist = root.getObjectByName("Spine1");
        const upright = waist.quaternion.clone();
        let swing = 0,
          flex = 0,
          lowShoulder = 0,
          highShoulder = 0;
        for (let i = 0; i < 5 / dt && knocks.busy(root); i++) {
          state.rig.restore();
          advance(0);
          knocks.update(dt, () => !blocked);
          if (state.peak === 0)
            assert.ok(state.rig.settled, "rose before landing");
          const hips = pos("Hips"),
            head = pos("Head");
          assert.ok(
            head.distanceTo(lastHead) < dt * 13,
            "head jumped between poses",
          );
          lastHead = head;
          swing = Math.max(swing, arm.quaternion.angleTo(launchArm));
          airborne ||= hips.y > 1.1 && pos("RightFoot").y > 0.3;
          // A knee can hold the pelvis up after a sideways impact.
          const knee = Math.min(pos("LeftLeg").y, pos("RightLeg").y);
          landed ||=
            head.y < 0.34 && (hips.y < 0.25 || (hips.y < 0.36 && knee < 0.09));
          if (state.peak > 0) {
            flex = Math.max(flex, waist.quaternion.angleTo(upright));
            const bank = pos("LeftArm").y - pos("RightArm").y;
            lowShoulder = Math.min(lowShoulder, bank);
            highShoulder = Math.max(highShoulder, bank);
            assert.ok(
              pos("LeftLeg").distanceTo(pos("RightLeg")) < 0.78,
              "knees split during roll",
            );
          }
          if (landed && state.peak === 0) {
            for (const bone of [
              "LeftHand",
              "RightHand",
              "LeftFoot",
              "RightFoot",
              "LeftLeg",
              "RightLeg",
            ])
              assert.ok(pos(bone).y > 0, bone + " through the ground");
            brace ||=
              head.y > 0.36 &&
              Math.min(pos("LeftHand").y, pos("RightHand").y) < 0.105;
            crouch ||=
              hips.y > 0.42 &&
              hips.y < 0.65 &&
              pos("LeftLeg").distanceTo(pos("RightLeg")) > 0.24 &&
              pos("LeftFoot").y < 0.15;
          }
          assert.ok(
            Math.abs(root.rotation.x) + Math.abs(root.rotation.z) < 1e-6,
          );
        }
        assert.ok(
          airborne && swing > 0.6,
          "carried the seated pose through the fall",
        );
        assert.ok(landed, "never reached the road");
        assert.ok(
          flex > 0.15 && flex < 0.75,
          "waist failed to flex within its limits",
        );
        if (angle === 0) {
          const width = launch.LShoulder.distanceTo(launch.RShoulder);
          assert.ok(
            highShoulder - lowShoulder > 0.88 * width,
            "fell flat without rolling",
          );
        }
        if (blocked) assert.ok(root.position.distanceTo(origin) < 0.001);
        else assert.ok(root.position.distanceTo(origin) > 6);
        assert.ok(brace, "didn't brace on the road");
        assert.ok(crouch, "didn't gather the feet under the body");
        assert.equal(knocks.state(root), undefined);
        advance(1.85, 5);
        assert.ok(pos("Head").y > 1.4);
      }
    },
  );

  test(
    name + " can use both riding positions without sharing a skeleton",
    () => {
      const bike = mountRider(model),
        auto = mountRider(model, "auto");
      const hips = (r) => r.getObjectByName("Hips");
      assert.notEqual(hips(bike), hips(auto));
      assert.ok(hips(auto).getWorldPosition(new T.Vector3()).y > 0.92);
      assert.ok(hips(bike).getWorldPosition(new T.Vector3()).y < 0.91);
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
  test(
    name +
      " keeps the authored bind geometry and the eyelids and lashes blink together",
    () => {
      const prefix = name === "kabir" ? "Kabir_" : "Mira_";
      const eyes = name === "kabir" ? 1.646 : 1.597;
      const authored = model.scene
        .getObjectByName(prefix + "Cloth")
        .geometry.attributes.position.array.slice();
      const a = player(model);
      const get = (p, name) => p.root.getObjectByName(prefix + name);
      assert.deepEqual(
        get(a, "Cloth").geometry.attributes.position.array,
        authored,
      );
      assert.equal(
        get(a, "Hair").geometry.attributes.position,
        model.scene.getObjectByName(prefix + "Hair").geometry.attributes
          .position,
      );
      const jacket = get(a, "Cloth").geometry.attributes.position.array.slice();
      const b = player(model);
      assert.equal(get(a, "Hair").geometry, get(b, "Hair").geometry);
      assert.deepEqual(
        get(b, "Cloth").geometry.attributes.position.array,
        jacket,
      );
      const blink = createBlink(a.root);
      blink(2.24);
      for (const part of ["Skin", "Hair"]) {
        const mesh = get(a, part);
        assert.equal(mesh.morphTargetInfluences[0], 1);
        assert.equal(get(b, part).morphTargetInfluences[0], 0);
        const [delta] = mesh.geometry.morphAttributes.position;
        const p = mesh.geometry.attributes.position;
        const moved = new Set();
        for (let i = 0; i < delta.count; i++) {
          if (Math.abs(delta.getY(i)) < 0.002) continue;
          moved.add(Math.sign(p.getX(i)));
          assert.ok(
            Math.abs(p.getY(i) - eyes) < 0.012 &&
              Math.abs(p.getX(i)) < (name === "kabir" ? 0.042 : 0.047),
          );
        }
        assert.equal(moved.size, 2);
      }
      blink(2.5);
      assert.equal(get(a, "Skin").morphTargetInfluences[0], 0);
    },
  );
}

test("Kabir's sling moves below the shoulder pad, leaving the boots and watch fixed", async () => {
  const { root, advance } = player(await read("kabir"));
  const bag = root.getObjectByName("Kabir_Leather");
  const { sway, bounce } = bag.morphTargetDictionary;
  const p = bag.geometry.attributes.position;
  for (const index of [sway, bounce]) {
    const delta = bag.geometry.morphAttributes.position[index];
    let travel = 0;
    for (let i = 0; i < p.count; i++) {
      const offset = new T.Vector3().fromBufferAttribute(delta, i).length();
      if (p.getY(i) > 1.34 || p.getY(i) < 1 || p.getZ(i) >= 0)
        assert.equal(offset, 0);
      travel = Math.max(travel, offset);
    }
    assert.ok(travel > 0.012 && travel < 0.024);
  }
  const w = bag.morphTargetInfluences;
  const samples = [];
  for (let i = 0; i < 60; i++) {
    advance(5.5);
    samples.push(w[sway]);
    assert.ok(w[bounce] >= 0 && w[bounce] <= 1);
  }
  assert.ok(Math.min(...samples) < -0.7 && Math.max(...samples) > 0.7);
  advance(0);
  assert.ok(w[bounce] > 0.1);
  advance(0, 60);
  assert.ok(Math.abs(w[sway]) < 0.001 && w[bounce] < 0.001);
});

test("Mira's plait swings with her gait while the roots stay planted, then settles at rest", async () => {
  const { root, advance } = player(await read("mira"));
  const hair = root.getObjectByName("Mira_Strands");
  const { sway, bounce } = hair.morphTargetDictionary;
  const points = hair.geometry.attributes.position;
  for (const index of [sway, bounce]) {
    const delta = hair.geometry.morphAttributes.position[index];
    let tip = 0;
    for (let i = 0; i < points.count; i++) {
      const length = new T.Vector3().fromBufferAttribute(delta, i).length();
      if (points.getY(i) > 1.53) assert.equal(length, 0);
      if (points.getY(i) < 1.25) tip = Math.max(tip, length);
    }
    assert.ok(tip > 0.03 && tip < 0.07);
  }
  const samples = [];
  for (let i = 0; i < 60; i++) {
    advance(5.5);
    samples.push(hair.morphTargetInfluences[sway]);
  }
  assert.ok(Math.max(...samples) > 0.85 && Math.min(...samples) < -0.85);
  advance(0, 60);
  for (const value of hair.morphTargetInfluences)
    assert.ok(Math.abs(value) < 0.001);
});
