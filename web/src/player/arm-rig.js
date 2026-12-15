// Procedural arms on top of the animation mixer, for punches, the cuffed
// pose and officers taking hold of the player. Works on the hero rigs and
// the commuter rig, which share bone names.
//
//   const rig = createArmRig(root)
//   rig.begin()                         after the mixer: remember its pose
//   rig.twist(angle)                    turn the chest about the vertical
//   rig.reach("Right", target, bend, { fist, palm })
//   rig.end(weight)                     blend from the mixer pose by weight
//   rig.restore()                       before the next mixer update
//   rig.local(x, y, z)                  right, up, forward in world space
//   rig.shoulder("Left")                world position of the shoulder joint
//   rig.length("Right")                 upper arm plus forearm, metres
//
// Rest-pose fingers are left alone unless a fist is asked for.
import * as T from "three";
import { aim, at, curl, limb, rotate } from "./limb.js";

const V = T.Vector3,
  Q = T.Quaternion;
const FINGERS = ["Index", "Middle", "Ring", "Pinky", "Thumb"];

export function createArmRig(root) {
  const bone = (n) => root.getObjectByName(n);
  const chest = bone("Spine1") ?? bone("Spine");
  const arms = {};
  for (const side of ["Right", "Left"]) {
    const fingers = FINGERS.map((f) =>
      [1, 2, 3].map((n) => bone(side + "Hand" + f + n)),
    ).filter((chain) => chain.every(Boolean));
    arms[side] = {
      side,
      sign: side === "Right" ? 1 : -1,
      arm: bone(side + "Arm"),
      fore: bone(side + "ForeArm"),
      hand: bone(side + "Hand"),
      fingers,
      tips: null,
      length: 0,
    };
  }
  const bones = [chest];
  for (const a of Object.values(arms))
    bones.push(a.arm, a.fore, a.hand, ...a.fingers.flat());
  const live = bones.filter(Boolean);
  const saved = live.map(() => new Q()),
    posed = live.map(() => new Q());
  let open = false,
    held = false;
  const up = new V(0, 1, 0);
  const local = (x, y, z) => {
    const yaw = root.rotation.y;
    // Facing +z at yaw 0, the character's right is -x.
    return new V(
      -Math.cos(yaw) * x + Math.sin(yaw) * z,
      y,
      Math.sin(yaw) * x + Math.cos(yaw) * z,
    );
  };
  function measure(a) {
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
  function fist(a, forward, palm) {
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
    const r = 0.011;
    const center = at(a.fingers[1][0])
      .lerp(at(a.fingers[2][0]), 0.5)
      .addScaledVector(n, r + 0.011);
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
    shoulder: (side) => at(arms[side].arm),
    length(side) {
      measure(arms[side]);
      return arms[side].length;
    },
    begin() {
      if (open) return;
      open = true;
      for (const [i, b] of live.entries()) saved[i].copy(b.quaternion);
    },
    twist(angle) {
      if (open && chest && angle)
        rotate(chest, new Q().setFromAxisAngle(up, angle));
    },
    reach(side, target, bend, { fist: clench = false, palm = null } = {}) {
      const a = arms[side];
      if (!open || !a.arm || !a.fore || !a.hand) return;
      measure(a);
      limb(a.arm, a.fore, a.hand, target, bend.clone());
      // Keep the wrist straight along the forearm.
      const forward = at(a.hand).sub(at(a.fore)).normalize();
      if (a.fingers.length)
        aim(a.hand, a.fingers[1][0], at(a.hand).add(forward));
      if (clench) fist(a, forward, palm ?? local(0, -1, 0));
    },
    end(weight = 1) {
      if (!open) return;
      open = false;
      held = true;
      if (weight >= 1) return;
      for (const [i, b] of live.entries()) {
        posed[i].copy(b.quaternion);
        b.quaternion.slerpQuaternions(saved[i], posed[i], Math.max(0, weight));
      }
    },
    restore() {
      if (!held) return;
      held = false;
      for (const [i, b] of live.entries()) b.quaternion.copy(saved[i]);
    },
  };
}
