// Procedural limbs on top of the animation mixer, for punches, kicks, the
// cuffed pose and officers taking hold of the player. Works on the hero rigs and
// the commuter rig, which share bone names.
//
//   const rig = createArmRig(root)
//   rig.begin()                         after the mixer: remember its pose
//   rig.twist(angle)                    turn the chest about the vertical
//   rig.lean(angle)                     tip the trunk back, or forward if < 0
//   rig.stance(offset, turn, weight, freeSide?)     plant supporting feet
//   rig.kick("Right", target, bend, toes, weight)
//                                       one foot to target, the other planted
//   rig.reach("Right", target, bend, { fist, palm, grip })
//   rig.wield("Right", target, bend, way, axis)
//                                       point what is fixed in that hand
//   rig.end(weight)                     blend from the mixer pose by weight
//   rig.restore()                       before the next mixer update
//   rig.local(x, y, z)                  right, up, forward in world space
//   rig.shoulder("Left")                world position of the shoulder joint
//   rig.hand("Right")                   and of the wrist
//   rig.knuckles("Right", object)       fix an object across that fist
//   rig.length("Right")                 upper arm plus forearm, metres
//   rig.hip("Right"), rig.foot("Right"), rig.legLength("Right")
//
// A grip supplies the prop orientation and receives its world position.
import * as T from "three";
import { aim, at, curl, limb, rotate } from "./limb.ts";
import type { Object3D } from "three";

interface Arm {
  side: string;
  sign: number;
  arm: Object3D;
  fore: Object3D;
  hand: Object3D;
  fingers: Object3D[][];
  /** Axis of each distal bone; measured on first use. */
  tips: T.Vector3[];
  length: number;
}
interface Leg {
  thigh: Object3D;
  shin: Object3D;
  foot: Object3D;
  toe: Object3D;
}

const V = T.Vector3,
  Q = T.Quaternion;
const FINGERS = ["Index", "Middle", "Ring", "Pinky", "Thumb"];

export function createArmRig(root: Object3D) {
  const bone = (n: string) => root.getObjectByName(n);
  const chest = bone("Spine1") ?? bone("Spine");
  const arms: Record<string, Arm> = {};
  for (const side of ["Right", "Left"]) {
    const fingers = FINGERS.map((f) =>
      [1, 2, 3].map((n) => bone(side + "Hand" + f + n)!),
    ).filter((chain) => chain.every(Boolean));
    arms[side] = {
      side,
      sign: side === "Right" ? 1 : -1,
      arm: bone(side + "Arm")!,
      fore: bone(side + "ForeArm")!,
      hand: bone(side + "Hand")!,
      fingers,
      tips: null!,
      length: 0,
    };
  }
  const neck = bone("Neck"),
    hips = bone("Hips"),
    waist = bone("Spine");
  const legs: Record<string, Leg> = {};
  for (const side of ["Right", "Left"])
    legs[side] = {
      thigh: bone(side + "UpLeg")!,
      shin: bone(side + "Leg")!,
      foot: bone(side + "Foot")!,
      toe: bone(side + "ToeBase")!,
    };
  const legged = [hips, ...Object.values(legs).flatMap(Object.values)].every(
    Boolean,
  );
  const bones = [...new Set([chest, waist, hips, neck])];
  for (const l of Object.values(legs)) bones.push(l.thigh, l.shin, l.foot);
  for (const a of Object.values(arms))
    bones.push(a.arm, a.fore, a.hand, ...a.fingers.flat());
  const live = bones.filter(Boolean);
  const saved = live.map(() => new Q()),
    posed = live.map(() => new Q());
  const base = new V();
  let open = false,
    held = false;
  const up = new V(0, 1, 0);
  const local = (x: number, y: number, z: number) => {
    const yaw = root.rotation.y;
    // Facing +z at yaw 0, the character's right is -x.
    return new V(
      -Math.cos(yaw) * x + Math.sin(yaw) * z,
      y,
      Math.sin(yaw) * x + Math.cos(yaw) * z,
    );
  };
  function measure(a: Arm) {
    if (a.length) return;
    a.length =
      at(a.fore).distanceTo(at(a.arm)) + at(a.hand).distanceTo(at(a.fore));
    // The rigs have no fingertip bones: keep each distal bone's axis.
    a.tips = a.fingers.map(([, b, c]) =>
      at(c)
        .sub(at(b))
        .normalize()
        .applyQuaternion(c.getWorldQuaternion(new Q()).invert()),
    );
  }
  function fist(a: Arm, forward: T.Vector3, palm: T.Vector3, grip?: Object3D) {
    if (a.fingers.length < 5) return;
    // Roll the hand about its own axis so the palm faces `palm`.
    const across = at(a.fingers[0][0])
      .sub(at(a.fingers[3][0]))
      .projectOnPlane(forward)
      .normalize();
    const facing = forward.clone().cross(across).multiplyScalar(a.sign);
    const want = palm.clone().projectOnPlane(forward).normalize();
    if (want.lengthSq() > 0.5)
      rotate(
        a.hand,
        new Q().setFromAxisAngle(
          forward,
          Math.atan2(facing.clone().cross(want).dot(forward), facing.dot(want)),
        ),
      );
    const along = at(a.fingers[0][0])
      .sub(at(a.fingers[3][0]))
      .projectOnPlane(forward)
      .normalize();
    const n = forward.clone().cross(along).multiplyScalar(a.sign).normalize();
    // The palm wraps inward around a prop. Use the actual knuckle positions
    // after IK, including any reach limit, so the handle never floats free.
    if (grip) n.negate();
    const r = grip ? 0.014 : 0.011;
    const center = at(a.fingers[1][0])
      .lerp(at(a.fingers[2][0]), 0.5)
      .addScaledVector(n, r + 0.011);
    if (grip) grip.position.copy(center);
    for (const [i, chain] of a.fingers.entries()) {
      const thumb = i === 4;
      curl(
        chain,
        a.tips[i],
        center,
        along,
        r + (thumb ? 0.02 : 0.009),
        thumb ? forward.clone().negate() : forward,
        thumb ? -0.008 : 0,
      );
    }
  }
  return {
    local,
    shoulder: (side: string) => at(arms[side].arm),
    hand: (side: string) => at(arms[side].hand),
    /** Set `object` across the knuckles: Y towards the index, -Z out. */
    knuckles(side: string, object: Object3D, out = 0) {
      const { hand, fingers } = arms[side];
      if (fingers.length < 4) return;
      const [index, middle, ring, pinky] = fingers.map((chain) => at(chain[0]));
      const along = index.clone().sub(pinky).normalize(),
        middle4 = index.add(middle).add(ring).add(pinky).multiplyScalar(0.25),
        back = at(hand).sub(middle4).projectOnPlane(along).normalize();
      object.quaternion.setFromRotationMatrix(
        new T.Matrix4().makeBasis(along.clone().cross(back), along, back),
      );
      object.position.copy(middle4).addScaledVector(back, -out);
    },
    length(side: string) {
      measure(arms[side]);
      return arms[side].length;
    },
    begin() {
      if (open) return;
      open = true;
      if (hips) base.copy(hips.position);
      for (const [i, b] of live.entries()) saved[i].copy(b!.quaternion);
    },
    twist(angle: number) {
      if (open && chest && angle)
        rotate(chest, new Q().setFromAxisAngle(up, angle));
    },
    lean(angle: number) {
      if (open && waist && angle)
        rotate(waist, new Q().setFromAxisAngle(local(1, 0, 0), angle));
    },
    // Side bend and partial head counter-rotation keep the gaze forward.
    balance(bank: number, yaw: number, lean = 0) {
      if (!open) return;
      if (waist && bank)
        rotate(waist, new Q().setFromAxisAngle(local(0, 0, 1), bank));
      if (neck && yaw) rotate(neck, new Q().setFromAxisAngle(up, -0.72 * yaw));
      if (neck && lean) {
        rotate(neck, new Q().setFromAxisAngle(local(1, 0, 0), -0.78 * lean));
        rotate(neck, new Q().setFromAxisAngle(local(0, 0, 1), -0.54 * bank));
      }
    },
    hip: (side: string) => at(legs[side].thigh),
    foot: (side: string) => at(legs[side].foot),
    legLength(side: string) {
      const l = legs[side];
      return (
        at(l.shin).distanceTo(at(l.thigh)) + at(l.foot).distanceTo(at(l.shin))
      );
    },
    // Transfer weight without translating the player or dragging the soles.
    // Blend the knee poles in from the current stride as the pose takes over.
    stance(offset: T.Vector3, turn: number, weight: number, free?: string) {
      if (!open || !legged || !hips || !weight) return;
      const contacts = [];
      for (const side of ["Left", "Right"]) {
        if (side === free) continue;
        const l = legs[side];
        const bend = at(l.shin)
          .sub(at(l.thigh))
          .projectOnPlane(at(l.foot).sub(at(l.thigh)).normalize())
          .normalize();
        contacts.push({
          l,
          point: at(l.foot),
          sole: l.foot.getWorldQuaternion(new Q()),
          pole: bend.lerp(
            local((side === "Left" ? -1 : 1) * 0.3 - turn * 0.45, 0, 1),
            weight,
          ),
        });
      }
      hips.position.copy(hips.parent!.worldToLocal(at(hips).add(offset)));
      if (turn) rotate(hips, new Q().setFromAxisAngle(up, turn));
      for (const { l, point, sole, pole } of contacts) {
        limb(l.thigh, l.shin, l.foot, point, pole);
        rotate(
          l.foot,
          sole.multiply(l.foot.getWorldQuaternion(new Q()).invert()),
        );
      }
    },
    kick(
      side: string,
      target: T.Vector3,
      bend: T.Vector3,
      toes: T.Vector3,
      weight: number,
    ) {
      if (!open || !legged || !weight) return;
      const l = legs[side];
      const chain = [l.thigh, l.shin, l.foot];
      const gait = chain.map((b) => b.quaternion.clone());
      limb(l.thigh, l.shin, l.foot, target, bend);
      aim(l.foot, l.toe, at(l.foot).add(toes));
      for (const [i, b] of chain.entries())
        b.quaternion.slerp(gait[i], 1 - weight);
    },
    reach(
      side: string,
      target: T.Vector3,
      bend: T.Vector3,
      {
        fist: clench = false,
        palm = null,
        grip = null,
      }: { fist?: boolean; palm?: T.Vector3 | null; grip?: any } = {},
    ) {
      const a = arms[side];
      if (!open || !a.arm || !a.fore || !a.hand) return;
      measure(a);
      limb(a.arm, a.fore, a.hand, target, bend.clone());
      // A held prop sets the wrist direction and roll. Bare hands follow
      // the forearm.
      const forward = grip
        ? new V(0, 0, -1).applyQuaternion(grip.quaternion)
        : at(a.hand).sub(at(a.fore)).normalize();
      if (a.fingers.length)
        aim(a.hand, a.fingers[1][0], at(a.hand).add(forward));
      if (grip)
        fist(
          a,
          forward,
          new V(a.sign, 0, 0).applyQuaternion(grip.quaternion),
          grip,
        );
      else if (clench) fist(a, forward, palm ?? local(0, -1, 0));
    },
    /**
     * Bring the wrist to target and turn the hand so that `axis`, a direction
     * in its own space, runs along `way`.
     */
    wield(
      side: string,
      target: T.Vector3,
      bend: T.Vector3,
      way: T.Vector3,
      axis: number[],
    ) {
      const a = arms[side];
      if (!open) return;
      limb(a.arm, a.fore, a.hand, target, bend.clone());
      const now = new V()
        .fromArray(axis)
        .applyQuaternion(a.hand.getWorldQuaternion(new Q()));
      rotate(a.hand, new Q().setFromUnitVectors(now.normalize(), way));
    },
    end(weight = 1) {
      if (!open) return;
      open = false;
      held = true;
      if (weight >= 1) return;
      hips?.position.lerp(base, 1 - Math.max(0, weight));
      for (const [i, b] of live.entries()) {
        posed[i].copy(b!.quaternion);
        b!.quaternion.slerpQuaternions(saved[i], posed[i], Math.max(0, weight));
      }
    },
    restore() {
      if (!held) return;
      held = false;
      hips?.position.copy(base);
      for (const [i, b] of live.entries()) b!.quaternion.copy(saved[i]);
    },
  };
}
