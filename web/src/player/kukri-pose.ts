import { Euler, MathUtils, Quaternion, Matrix4, Vector3 } from "three";
import { actionCurve, kickPose } from "./fight-pose.ts";
import type { Blow } from "./fight-pose.ts";
import type { createArmRig } from "./arm-rig.ts";
import type { PerspectiveCamera } from "three";
import type { Object3D } from "three";

// Wrist relative to the shoulder midpoint (right, up, forward), then
// yaw, roll, pitch and chest turn. Each arc has an anticipation, contact
// and follow-through. All start and finish at the same moving guard.
const ready = [0.275, -0.07, 0.36, 0.98, 0.28, -0.12, 0.06];
// The opening poses must read from behind the player. Keep the hand
// outside the body silhouette and vary the height, plane and finish.
const diagonal = [
  [0.62, 0.26, 0.03, -0.61, -0.65, 0.4, -0.62],
  [0.06, 0.01, 0.62, 0.23, 0.92, -0.62, 0.43],
  [-0.39, -0.25, 0.21, 1.18, 1.49, -0.5, 0.95],
];
const level = [
  [0.66, 0.02, -0.04, -0.84, -1.2, -0.16, -0.66],
  [0.04, -0.04, 0.63, 0.16, 1.25, -0.62, 0.36],
  [-0.46, 0.02, 0.24, 1.27, 1.32, -0.17, 1.02],
];
const lift = [
  [0.48, -0.45, 0.02, -0.49, -1.09, -0.91, -0.45],
  [0.08, -0.08, 0.61, 0.22, 0.6, -0.9, 0.34],
  [-0.26, 0.37, 0.33, 0.98, 0.38, 0.09, 0.83],
];
const reverse = [
  [-0.36, -0.26, 0.24, 1.15, 1.42, -0.57, 0.88],
  [0.04, -0.06, 0.62, 0.15, -0.85, -0.65, 0.35],
  [0.63, 0.24, 0.11, -1.02, -1.16, 0.03, -0.61],
];
const falling = [
  [-0.29, 0.31, 0.3, 0.76, 0.6, 0.21, 0.78],
  [0.08, 0.02, 0.64, -0.09, -0.62, -0.81, 0.32],
  [0.54, -0.38, 0.08, -0.86, -1.39, -0.73, -0.47],
];
const overhead = [
  [0.31, 0.52, -0.09, -0.27, -0.26, 1.07, -0.45],
  [0.075, 0.055, 0.64, 0.21, 0.1, -0.68, 0.52],
  [-0.06, -0.46, 0.29, 0.57, 0.3, -1.16, 0.73],
];
const outward = [
  [-0.42, 0.05, 0.24, 1.05, 1.29, -0.08, 1],
  [0.025, -0.13, 0.6, -0.12, -1.21, -0.64, 0.18],
  [0.67, -0.06, 0.04, -1.14, -1.36, -0.28, -0.71],
];
const highLeft = [
  [-0.17, 0.46, 0.23, 0.85, 0.34, 0.84, 0.56],
  [0.12, 0.04, 0.62, -0.05, -0.42, -0.66, 0.29],
  [0.42, -0.47, 0.13, -0.53, -0.96, -1.09, -0.22],
];
const highRight = [
  [0.52, 0.41, -0.045, -0.64, -0.55, 0.77, -0.63],
  [0.015, 0.03, 0.63, 0.2, 0.48, -0.76, 0.57],
  [-0.34, -0.39, 0.18, 1.02, 1.12, -0.83, 0.93],
];
const arcs: Record<string, number[][][]> = {
  sweep: [diagonal, level, lift],
  return: [reverse, falling, outward],
  overhead: [overhead, highLeft, highRight],
  // The talwar
  slash: [level, diagonal, highRight],
  backhand: [outward, reverse, falling],
  cleave: [overhead, highRight, highLeft],
  // The whip: the arm throws, and the lash follows (whip.ts).
  crack: [highRight, overhead, diagonal],
  lash: [level, outward, reverse],
  sting: [overhead, highRight, highLeft],
};
// Called between rig.begin and rig.end, including kicks.
export function kukriPose(
  rig: ReturnType<typeof createArmRig>,
  model: Object3D,
  attack: Blow | null,
  t: number,
  block: number,
  recoil: number,
  camera: PerspectiveCamera,
  eyeBlend: number,
  variation = 0,
) {
  const kick = attack?.foot ? kickPose(rig, attack, t, variation) : null;
  const arc = attack && arcs[attack.name]?.[variation];
  const [x, y, z, yaw, roll, pitch, twist] =
    arc && attack ? actionCurve(attack, t, ready, arc, 0.48, 0.2) : ready;
  const weight = arc
    ? MathUtils.smoothstep(t, 0, 0.19) * (1 - MathUtils.smoothstep(t, 0.66, 1))
    : 0;
  const near = MathUtils.smoothstep(eyeBlend, 0.9, 1);
  const turn = twist - ready[6];
  const drive = (z - ready[2]) * 0.25;
  const dip = weight * (0.033 + 0.14 * Math.max(0, -y));
  if (arc) {
    rig.stance(rig.local(-turn * 0.072, -dip, drive), turn * 0.38, weight);
    rig.balance(-turn * 0.13, turn);
  }
  rig.twist(twist - turn * 0.38);
  rig.lean(-0.14 * block + 0.2 * recoil - drive * 1.65 - dip * 1.3);
  const counter = kick?.weight ?? 0;
  const left = rig.shoulder("Left");
  const right = rig.shoulder("Right");
  const center = right.clone().lerp(left, 0.5);
  const view = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(
      rig.local(1, 0, 0),
      rig.local(0, 1, 0),
      rig.local(0, 0, -1),
    ),
  );
  view.slerp(camera.quaternion, near);
  const wrist = new Vector3(
    x - 0.1 * block + 0.16 * counter,
    y + 0.18 * block - 0.12 * counter,
    -z + 0.08 * recoil + 0.17 * counter,
  );
  const target = wrist.clone().applyQuaternion(view).add(center);
  // Keep the same arc in the eye view while accounting for head sway and
  // camera pitch. The arm solver caps the result at each character's span.
  if (near) {
    // A slight bend keeps the elbow below the camera's lower edge.
    const eyeTarget = wrist
      .multiply(new Vector3(0.64, 0.56, 0.49))
      .add(new Vector3(0.06, -0.15, -0.15))
      .applyQuaternion(view)
      .add(camera.position);
    eyeTarget
      .sub(right)
      .clampLength(0, 0.86 * rig.length("Right"))
      .add(right);
    target.lerp(eyeTarget, near);
  }
  model.quaternion
    .copy(view)
    .multiply(
      new Quaternion().setFromEuler(
        new Euler(pitch, yaw + 0.2 * block, roll + 0.56 * block, "YZX"),
      ),
    );
  rig.reach(
    "Right",
    target,
    rig.local(0.7 + weight * 0.4, -1 + weight * 0.48, -0.3),
    { grip: model },
  );
  rig.reach(
    "Left",
    left.add(
      rig.local(
        0.04 + 0.05 * block - 0.18 * weight - 0.16 * counter,
        -0.04 + 0.2 * block - 0.22 * y * weight + 0.1 * counter,
        0.26 - 0.1 * recoil - 0.1 * twist - 0.16 * weight,
      ),
    ),
    rig.local(-0.45, -1, -0.15),
    { fist: true, palm: rig.local(1, -0.2, -block) },
  );
}
