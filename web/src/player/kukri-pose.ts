import { Euler, MathUtils, Quaternion, Matrix4, Vector3 } from "three";
import type { createArmRig } from "./arm-rig.ts";
import type { PerspectiveCamera } from "three";
import type { Object3D } from "three";

// Wrist relative to the shoulder midpoint (right, up, forward), then
// yaw, roll, pitch and chest turn. Each arc has an anticipation, contact
// and follow-through. All start and finish at the same moving guard.
const ready = [0.275, -0.07, 0.36, 0.98, 0.28, -0.12, 0.06];
const arcs = {
  sweep: [
    [0.46, 0.13, 0.23, -0.52, -0.52, 0.24, -0.4],
    [0.065, 0, 0.55, 0.23, 0.92, -0.62, 0.32],
    [-0.25, -0.16, 0.32, 1.08, 1.35, -0.38, 0.65],
  ],
  return: [
    [-0.19, -0.15, 0.31, 1.03, 1.16, -0.34, 0.55],
    [0.04, -0.045, 0.55, 0.15, -0.85, -0.65, 0.31],
    [0.5, 0.12, 0.29, -0.88, -1, -0.26, -0.4],
  ],
  overhead: [
    [0.29, 0.37, 0.09, -0.22, -0.32, 0.94, -0.34],
    [0.075, 0.045, 0.55, 0.21, 0.1, -0.68, 0.4],
    [-0.015, -0.33, 0.37, 0.51, 0.28, -1.15, 0.5],
  ],
};
/** One blow of the combo. */
interface Slash {
  name: string;
  time: number; // s
  strike: number; // s, when it lands
  force: number;
  reach: number; // m
}
function sample(attack: Slash | null, t: number) {
  const arc = arcs[attack?.name as keyof typeof arcs];
  if (!arc) return ready;
  const k = attack!.strike / attack!.time;
  // The middle key is crossed at speed, exactly on the combo's hit frame.
  const times = [0, k * 0.52, k, k + 0.21, 1];
  const keys = [ready, ...arc, ready];
  let i = 0;
  while (i < 3 && t > times[i + 1]) i++;
  const u = (t - times[i]) / (times[i + 1] - times[i]);
  return ready.map((_, j) => {
    const tangent = (n: number) =>
      n === 2 ? (arc[2][j] - arc[0][j]) * 0.5 : 0;
    return (
      MathUtils.lerp(keys[i][j], keys[i + 1][j], u * u * (3 - 2 * u)) +
      u * (1 - u) * ((1 - u) * tangent(i) - u * tangent(i + 1))
    );
  });
}

// Called between rig.begin and rig.end, after any lower-body kick.
export function kukriPose(
  rig: ReturnType<typeof createArmRig>,
  model: Object3D,
  attack: Slash | null,
  t: number,
  block: number,
  recoil: number,
  camera: PerspectiveCamera,
  eyeBlend: number,
) {
  const [x, y, z, yaw, roll, pitch, twist] = sample(attack, t);
  const near = MathUtils.smoothstep(eyeBlend, 0.9, 1);
  rig.twist(twist);
  rig.lean(-0.14 * block + 0.2 * recoil - 0.12 * Math.max(0, twist - 0.06));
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
    x - 0.1 * block,
    y + 0.18 * block,
    -z + 0.08 * recoil,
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
  rig.reach("Right", target, rig.local(0.7, -1, -0.3), { grip: model });
  rig.reach(
    "Left",
    left.add(
      rig.local(
        0.04 + 0.05 * block,
        -0.04 + 0.2 * block,
        0.26 - 0.1 * recoil - 0.1 * twist,
      ),
    ),
    rig.local(-0.45, -1, -0.15),
    { fist: true, palm: rig.local(1, -0.2, -block) },
  );
}
