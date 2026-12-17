import { MathUtils, Quaternion, Vector3 } from "three";
import type { Object3D } from "three";
import { ragdoll } from "../physics/ragdoll.ts";
import type { Joints } from "../physics/ragdoll.ts";
import { aim, at, limb } from "./limb.ts";

const V = Vector3,
  Q = Quaternion;
const { smoothstep, lerp } = MathUtils;
const sides = [
  ["L", "Left", 1],
  ["R", "Right", -1],
] as const;
const x = new V(1, 0, 0),
  z = new V(0, 0, 1);
const pitch = (angle: number) => new Q().setFromAxisAngle(x, angle);

// Read the mounted copy before dismount removes it from the bike. The head
// joint is at the jaw, so put the centre of its collider above that pivot.
export function riderJoints(body: Object3D) {
  const joint = (name: string) => at(body.getObjectByName(name));
  // In first person the head is scaled away to nothing, so its own scale must
  // not count.
  const skull = body.getObjectByName("Head")!;
  skull.updateWorldMatrix(true, false);
  const head = new V(0, 0.075, 0)
    .applyQuaternion(skull.quaternion)
    .add(skull.position)
    .applyMatrix4(skull.parent!.matrixWorld);
  const points: Joints = {
    hips: joint("Hips"),
    waist: joint("Spine1"),
    neck: joint("Neck"),
    head,
  };
  for (const [s, prefix] of sides) {
    points[s + "Shoulder"] = joint(prefix + "Arm");
    points[s + "Elbow"] = joint(prefix + "ForeArm");
    points[s + "Wrist"] = joint(prefix + "Hand");
    points[s + "Hip"] = joint(prefix + "UpLeg");
    points[s + "Knee"] = joint(prefix + "Leg");
    points[s + "Ankle"] = joint(prefix + "Foot");
  }
  return points;
}

export function riderFall(
  root: Object3D,
  bind: Object3D,
  mounted: Joints,
  dx: number,
  dz: number,
  speed: number,
) {
  const rest = riderJoints(bind);
  const bones: Record<string, Object3D> = {};
  const neutral: Record<string, Quaternion> = {};
  const original: Record<string, Quaternion> = {};
  const animated: Record<string, Quaternion> = {};
  const fallen: Record<string, Quaternion> = {};
  const capture = (name: string, turn = new Q()) => {
    const source = bind.getObjectByName(name)!;
    bones[name] = root.getObjectByName(name)!;
    original[name] = source.quaternion.clone();
    neutral[name] = turn.multiply(source.getWorldQuaternion(new Q()));
    animated[name] = new Q();
    fallen[name] = new Q();
  };
  for (const name of ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"])
    capture(name);
  // Rapier's elbow hinges run across the body, with the arms down. Rotate
  // the T-pose into that frame before taking lengths and applying rotations.
  for (const [s, prefix, sign] of sides) {
    const down = new Q().setFromAxisAngle(z, (-sign * Math.PI) / 2);
    for (const end of ["Elbow", "Wrist"]) {
      const shoulder = rest[s + "Shoulder"];
      rest[s + end].sub(shoulder).applyQuaternion(down).add(shoulder);
    }
    for (const name of ["Arm", "ForeArm"]) capture(prefix + name, down.clone());
    for (const name of ["Shoulder", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"])
      capture(prefix + name);
  }

  const facing = root.getWorldQuaternion(new Q());
  const inverse = facing.clone().invert();
  const dir = new V(dx, 0, dz).applyQuaternion(inverse);
  const start: Joints = {};
  for (const [key, p] of Object.entries(mounted))
    start[key] = root.worldToLocal(p.clone());
  const seat = start.hips.clone().setY(0);
  const doll = ragdoll(rest, dir.x, dir.z, speed, null, {
    start,
    lift: 0.85 + speed * 0.18,
    rider: true,
  });
  const rotations = doll.rotations;
  const previous = doll.center.clone();
  const seated = start.hips.clone().sub(previous).setY(0);
  const drift = new V(dx * speed, 0, dz * speed);
  // The city solver sweeps the centre of mass against obstacles. Pass
  // blocked motion and secondary impacts back to the simulation next tick.
  function travel(dt: number, motion: { vx: number; vz: number }) {
    if (rising || !doll.world) return;
    const delta = new V(motion.vx, 0, motion.vz)
      .sub(drift)
      .applyQuaternion(inverse);
    doll.carry(delta);
    const { hips, neck } = doll.points;
    const lastHip = hips.y,
      lastNeck = neck.y;
    doll.step(dt);
    drift
      .copy(doll.center)
      .sub(previous)
      .setY(0)
      .divideScalar(dt)
      .applyQuaternion(facing);
    previous.copy(doll.center);
    motion.vx = drift.x;
    motion.vz = drift.z;
    const kneeling =
      hips.y < 0.5 && Math.min(doll.points.LKnee.y, doll.points.RKnee.y) < 0.09;
    const down = Math.max(hips.y, neck.y) < 0.4 || kneeling;
    settled =
      !doll.world ||
      (down &&
        Math.abs(hips.y - lastHip) + Math.abs(neck.y - lastNeck) < 0.55 * dt);
  }
  const hips = bones.Hips;
  const animatedHip = hips.position.clone(),
    fallenHip = new V();
  let elapsed = 0,
    settled = false,
    rising = false,
    onBack = false,
    leadSide = 1;
  const size = rest.hips.y / 0.96;

  // Remove this layer before the next gait sample. Constant animation
  // tracks may skip writing, and recovery must end at the live idle pose.
  function restore() {
    for (const key in bones) bones[key].quaternion.copy(animated[key]);
    hips.position.copy(animatedHip);
  }
  // Set absolute rotations, including the twist around each hinge. Merely
  // aiming at the next joint loses which way the torso and boots face.
  function orient(name: string, q: Quaternion) {
    const b = bones[name];
    b.quaternion
      .copy(b.parent!.getWorldQuaternion(new Q()).invert())
      .multiply(facing)
      .multiply(q)
      .multiply(neutral[name]);
  }
  function place(p: Vector3) {
    hips.position.copy(hips.parent!.worldToLocal(root.localToWorld(p)));
  }
  function fall() {
    // The root tracks the centre of mass. Preserve the offset of the
    // pelvis as it rotates, easing out the saddle offset during launch.
    const departing = 1 - smoothstep(elapsed, 0, 0.32);
    const pelvis = doll.points.hips.clone().sub(doll.center).setY(0);
    pelvis.addScaledVector(seated, -departing);
    place(pelvis.addScaledVector(seat, departing).setY(doll.points.hips.y));
    orient("Hips", rotations.pelvis);
    orient("Spine1", rotations.torso);
    const neck = rest.head.clone().sub(rest.neck).normalize();
    const head = neck.clone().applyQuaternion(rotations.head);
    const tilt = new Q().setFromUnitVectors(
      neck.applyQuaternion(rotations.torso),
      head,
    );
    orient("Neck", tilt.multiply(rotations.torso));
    for (const [s, prefix] of sides) {
      orient(prefix + "Arm", rotations[s + "Arm"]);
      orient(prefix + "ForeArm", rotations[s + "Fore"]);
      orient(prefix + "UpLeg", rotations[s + "Thigh"]);
      orient(prefix + "Leg", rotations[s + "Shin"]);
    }
  }
  function startRise() {
    // Face along the ground, towards the head when prone, feet when supine.
    // Rebase the hips so the change of heading cannot move the visible body.
    const up = new V(0, 1, 0).applyQuaternion(rotations.torso);
    onBack = new V(0, 0, 1).applyQuaternion(rotations.torso).y > 0;
    if (onBack) up.negate();
    const yaw = Math.atan2(up.x, up.z);
    // The lower shoulder braces, leaving the other side free to step.
    leadSide = doll.points.LShoulder.y > doll.points.RShoulder.y ? 1 : -1;
    root.rotation.y += yaw;
    root.getWorldQuaternion(facing);
    orient(
      "Hips",
      new Q().setFromAxisAngle(new V(0, 1, 0), -yaw).multiply(rotations.pelvis),
    );
    const anchor = root.worldToLocal(at(hips));
    place(anchor.applyAxisAngle(new V(0, 1, 0), -yaw));
    fallenHip.copy(hips.position);
    for (const key in bones) fallen[key].copy(bones[key].quaternion);
    rising = true;
    doll.dispose();
  }

  // Quaternion blends between valid poses can still swing a knee or wrist
  // into the road. Project each low endpoint onto its arc at contact height,
  // working outwards so the correction never stretches a bone.
  function support(parent: Object3D, child: Object3D, clearance: number) {
    const end = at(child);
    const floor = root.position.y + size * clearance;
    if (end.y >= floor) return;
    const start = at(parent);
    const length = end.distanceTo(start);
    const dy = Math.min(length, floor - start.y);
    end
      .sub(start)
      .setY(0)
      .setLength(Math.sqrt(length * length - dy * dy));
    aim(parent, child, end.setY(dy).add(start));
  }

  function rise(t: number) {
    const brace = smoothstep(t, 0, 0.25);
    const gather = smoothstep(t, 0.19, 0.47);
    const push = smoothstep(t, 0.32, 0.58);
    const stand = smoothstep(t, 0.56, 0.91);
    const settle = smoothstep(t, 0.82, 1);
    const idle = smoothstep(t, 0.8, 1);
    // Roll over the supporting palm, then move the pelvis over the front
    // boot. The chest and head rise last, with a little recoil at full height.
    const balance = 1 - smoothstep(t, 0.29, 0.61);
    const across = leadSide * (-0.072 * balance + 0.092 * push * (1 - stand));
    const depth = lerp(lerp(onBack ? -0.26 : -0.04, -0.09, push), 0, stand);
    const height =
      lerp(lerp(onBack ? 0.15 : 0.26, 0.48, push), 0.965, stand) -
      0.022 * settle;
    const lean = lerp(
      lerp(onBack ? -0.84 : 1.37, 0.93, gather),
      0.03,
      smoothstep(t, 0.63, 0.95),
    );
    const tilt = leadSide * (0.32 * balance - 0.1 * push * (1 - stand));
    const twist = leadSide * (onBack ? -0.46 : 0.28) * balance;
    const torso = (bend: number, twistWeight: number) =>
      new Q()
        .setFromAxisAngle(z, tilt * twistWeight)
        .multiply(pitch(bend))
        .multiply(
          new Q().setFromAxisAngle(new V(0, 1, 0), twist * twistWeight),
        );
    place(new V(across, height, depth).multiplyScalar(size));
    orient("Hips", torso(lean * 0.48, 0.32));
    orient("Spine", torso(lean * 0.82, 0.7));
    orient("Spine2", torso(lean, 1));
    orient("Neck", torso(lean * 0.51 + 0.18 * (1 - stand), 0.53));
    orient("Head", torso(lean * 0.28 + 0.12 * (1 - stand), 0.32));
    for (const [, prefix, sign] of sides) {
      const get = (name: string) => bones[prefix + name];
      const target = (side: number, y: number, forward: number) =>
        root.localToWorld(new V(sign * side, y, forward).multiplyScalar(size));
      const lead = sign === leadSide;
      const step = lead
        ? smoothstep(t, 0.19, 0.44)
        : smoothstep(t, onBack ? 0.26 : 0.44, onBack ? 0.48 : 0.68);
      const boot = lerp(onBack ? 0.43 : -0.78, lead ? 0.13 : -0.15, step);
      const toe = onBack ? 0 : 1 - step;
      const ankle =
        0.085 +
        0.115 * toe +
        (onBack ? 0.022 : 0.068) * Math.sin(Math.PI * step);
      // Swing the folded leg out to the side to clear the chest. Use the
      // hip-to-ankle axis so the knee keeps bending forward as it passes.
      const outward = 0.14 + (onBack ? 0 : 0.54 * Math.sin(Math.PI * step));
      limb(
        get("UpLeg"),
        get("Leg"),
        get("Foot"),
        target(
          lerp(0.19, 0.12, step) + 0.075 * Math.sin(Math.PI * step),
          ankle,
          boot,
        ),
        new V(sign * outward, boot - depth, height - ankle).applyQuaternion(
          facing,
        ),
      );
      orient(prefix + "Foot", pitch(1.15 * toe));
      // Plant both palms, then let one arm come through for balance while
      // the other finishes pushing off the road.
      const free = lead ? smoothstep(t, 0.21, 0.44) : smoothstep(t, 0.35, 0.61);
      const wrist = target(lead ? 0.32 : 0.37, 0.052, onBack ? -0.42 : 0.42);
      const knee = at(get("Leg"));
      const balanceHand = lead
        ? knee.add(
            new V(sign * 0.056, 0.088, -0.05)
              .multiplyScalar(size)
              .applyQuaternion(facing),
          )
        : target(0.44, height + 0.035, 0.28);
      const swing = smoothstep(t, 0.6, 0.9);
      const loose = target(0.25, height - 0.04, lead ? 0.14 : -0.04);
      wrist.lerp(balanceHand, free).lerp(loose, swing);
      limb(
        get("Arm"),
        get("ForeArm"),
        get("Hand"),
        wrist,
        new V(sign * 0.66, -0.28, -1).applyQuaternion(facing),
      );
      const palm = new Q().setFromAxisAngle(new V(0, 1, 0), -sign * 1.45);
      orient(
        prefix + "Hand",
        palm.slerp(
          new Q().setFromAxisAngle(z, -sign * 1.45),
          free * (lead ? 0.46 + 0.54 * swing : 1),
        ),
      );
    }
    hips.position.lerp(fallenHip, 1 - brace).lerp(animatedHip, idle);
    for (const key in bones)
      bones[key].quaternion
        .slerp(fallen[key], 1 - brace)
        .slerp(animated[key], idle);
    if (t < 0.74) {
      for (const [, prefix] of sides) {
        const get = (name: string) => bones[prefix + name];
        support(get("UpLeg"), get("Leg"), 0.079);
        support(get("Leg"), get("Foot"), 0.075);
        support(get("Foot"), get("ToeBase"), 0.04);
        support(get("Arm"), get("ForeArm"), 0.06);
        support(get("ForeArm"), get("Hand"), 0.054);
        support(
          get("Hand"),
          get("Hand").getObjectByName(prefix + "HandMiddle3")!,
          0.022,
        );
      }
    }
  }
  function update(dt: number, weight: number) {
    animatedHip.copy(hips.position);
    for (const key in bones) {
      animated[key].copy(bones[key].quaternion);
      bones[key].quaternion.copy(original[key]);
    }
    if (!rising) {
      elapsed += dt;
      fall();
      if (weight < 1) startRise();
    }
    if (rising) rise(1 - weight);
  }
  update(0, 1);
  return {
    update,
    restore,
    dispose: doll.dispose,
    riseTime: 1.78,
    travel,
    get settled() {
      return settled;
    },
  };
}
