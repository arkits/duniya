// Fighting and arrest poses, drawn on the arm rigs (arm-rig.ts) on top of
// whatever the gait is doing. `t` runs 0..1 through a blow; blows come from
// gameplay/melee.ts.
import { MathUtils, Vector3 } from "three";
import type { Object3D } from "three";
import type { createArmRig } from "./arm-rig.ts";

const { smoothstep, lerp } = MathUtils;
const SIDES = ["Right", "Left"] as const;

type Rig = ReturnType<typeof createArmRig>;
/** One attack: thrown with a hand or a foot, landing `strike` s in of `time`. */
export interface Blow {
  name: string;
  time: number;
  strike: number;
  hand?: string;
  foot?: string;
}

/** How far a blow is thrown: 1 at contact, then back to the guard. */
export function extension(blow: Blow, t: number) {
  const k = blow.strike / blow.time;
  return smoothstep(t, 0, k) * (1 - smoothstep(t, k + 0.08, 1));
}

// Four beats timed to the gameplay event. Cross the middle key with
// continuous velocity even when anticipation and follow-through differ.
export function actionCurve(
  blow: Blow,
  t: number,
  rest: number[],
  keys: number[][],
  load = 0.5,
  follow = 0.17,
) {
  const k = blow.strike / blow.time;
  const time = [0, k * load, k, k + follow, 1];
  const poses = [rest, ...keys, rest];
  let i = 0;
  while (i < 3 && t > time[i + 1]) i++;
  const span = time[i + 1] - time[i];
  const u = (t - time[i]) / span;
  return rest.map((_, j) => {
    const speed = (keys[2][j] - keys[0][j]) / (time[3] - time[1]);
    const tangent = i === 1 ? -u : i === 2 ? 1 - u : 0;
    return (
      lerp(poses[i][j], poses[i + 1][j], u * u * (3 - 2 * u)) +
      u * (1 - u) * span * speed * tangent
    );
  });
}

// Each take has a windup, contact and follow-through. Wrist offsets from guard (out, up, forward in
// arm lengths), chest turn, elbow flare, and forward weight transfer.
const straight = [
  [0.16, -0.09, -0.12, -0.23, 0.28, -0.03],
  [0.12, 0.04, 0.57, 0.46, 0.06, 0.085],
  [0.05, 0, 0.49, 0.52, 0.14, 0.09],
];
const rising = [
  [0.26, -0.58, -0.17, -0.45, 0.46, -0.055],
  [0.08, -0.08, 0.44, 0.52, 0.1, 0.065],
  [-0.05, 0.34, 0.25, 0.68, 0, 0.09],
];
const wide = [
  [0.69, -0.08, -0.19, -0.52, 0.89, -0.045],
  [-0.06, 0.06, 0.41, 0.61, 0.99, 0.07],
  [-0.36, 0.04, 0.18, 0.87, 0.84, 0.105],
];
const high = [
  [0.62, 0.4, -0.21, -0.36, 0.86, -0.025],
  [0.04, 0.02, 0.53, 0.56, 0.56, 0.09],
  [-0.22, -0.34, 0.28, 0.72, 0.56, 0.12],
];
const low = [
  [0.36, -0.31, -0.18, -0.38, 0.68, -0.05],
  [0.07, -0.26, 0.52, 0.48, 0.32, 0.08],
  [-0.18, -0.2, 0.37, 0.61, 0.44, 0.1],
];
const punches: Record<string, number[][][]> = {
  jab: [straight, low, wide],
  cross: [high, straight, rising],
  hook: [wide, rising, high],
  // With claws on: swipes, no straight punches.
  rake: [high, wide, low],
  tear: [wide, rising, high],
  maul: [rising, high, wide],
};
const zero = [0, 0, 0, 0, 0, 0];

// Guard, block, punch or kick, on a rig between begin() and end().
export function fightPose(
  rig: Rig,
  blow: Blow | null,
  t: number,
  block = 0,
  recoil = 0,
  variation = 0,
  clawed = 0, // hands lower and further out, with steel on them
) {
  const kick = blow?.foot ? kickPose(rig, blow, t, variation) : null;
  const take = blow?.hand && punches[blow.name]?.[variation];
  const [out, up, forward, turn, flare, drive] =
    take && blow
      ? actionCurve(blow, t, zero, take, take === straight ? 0.34 : 0.5, 0.14)
      : zero;
  const weight = take
    ? smoothstep(t, 0, 0.21) * (1 - smoothstep(t, 0.63, 1))
    : 0;
  const sign = blow?.hand === "Right" ? 1 : -1;
  if (take) {
    const dip = 0.031 * weight + Math.max(0, -up) * 0.084;
    rig.stance(
      rig.local(-sign * turn * 0.069, -dip, drive),
      sign * turn * 0.36,
      weight,
    );
    rig.twist(sign * turn * 0.64);
    rig.lean(-1.4 * drive);
    rig.balance(sign * (0.08 * weight - turn * 0.19), sign * turn);
  } else if (blow?.hand) {
    // Keep the existing constable swing.
    rig.twist(sign * 0.3 * extension(blow, t));
  }
  rig.lean(-0.14 * block + 0.2 * recoil);
  // A shoulder can travel behind the head during a turn. Keep the
  // resting fist in front of the face, even on the narrower skeleton.
  const center = rig.shoulder("Right").lerp(rig.shoulder("Left"), 0.5);
  for (const side of SIDES) {
    const s = side === "Right" ? 1 : -1;
    const shoulder = rig.shoulder(side);
    const target = center
      .clone()
      .add(
        rig.local(
          s * lerp(0.15 + 0.05 * clawed, 0.125, block),
          lerp(0.05 - 0.19 * clawed, 0.17, block),
          lerp(0.235 + 0.15 * clawed, 0.29, block) - 0.1 * recoil,
        ),
      );
    const bend = rig.local(
      s * lerp(0.55, 0.25, block),
      -1,
      -0.15 + 0.5 * block,
    );
    const palm = rig.local(-s * (1 - block), -0.4 * (1 - block), -block);
    if (blow?.hand === side) {
      const reach = rig.length(side);
      if (take) {
        target.lerp(shoulder.add(rig.local(-s * 0.12, 0.05, 0.22)), weight);
        target.add(rig.local(s * out, up, forward).multiplyScalar(reach));
        bend.lerp(rig.local(s, -0.12, -0.22), flare);
        palm.lerp(rig.local(0, -1, 0), smoothstep(forward, 0, 0.47));
      } else {
        const e = extension(blow, t);
        target.lerp(shoulder.add(rig.local(-s * 0.06, 0.05, 0.98 * reach)), e);
        palm.lerp(rig.local(0, -1, 0), e);
      }
    } else if (kick) {
      const swing = kick.side === side;
      if (swing) bend.lerp(rig.local(s * 0.45, -0.5, -1), kick.weight);
      target.add(
        rig
          .local(
            s * (swing ? 0.46 : 0.07),
            swing ? -0.38 : 0.065,
            swing ? -0.19 : 0.075,
          )
          .multiplyScalar(kick.weight),
      );
    } else if (take) {
      target.add(rig.local(s * 0.028, 0.05, -0.025).multiplyScalar(weight));
    }
    rig.reach(side, target, bend, { fist: true, palm });
  }
}

// Ankle paths in fractions of leg length. The knee gathers before
// extension and folds again before blending back into the live stride.
// Columns are side, height, depth, hip turn, lean, and lateral tilt.
const front = [
  [0.09, -0.39, 0.27, 0.02, 0.08, 0.05],
  [-0.04, 0.13, 0.97, 0.23, 0.32, 0.12],
  [-0.04, -0.24, 0.46, 0.14, 0.18, 0.08],
];
const push = [
  [0.27, -0.21, 0.24, 0.23, 0.19, 0.15],
  [0.02, 0.29, 0.93, 0.5, 0.45, 0.21],
  [-0.16, 0.03, 0.53, 0.41, 0.29, 0.17],
];
const lowArc = [
  [0.59, -0.46, 0.17, -0.15, 0.08, 0.13],
  [0.02, -0.13, 0.97, 0.59, 0.19, 0.16],
  [-0.39, -0.29, 0.54, 0.79, 0.13, 0.08],
];
const round = [
  [0.67, -0.22, 0.04, -0.08, 0.11, 0.17],
  [0.03, 0.27, 0.94, 0.69, 0.34, 0.32],
  [-0.49, 0.07, 0.42, 0.94, 0.27, 0.19],
];
const crescent = [
  [-0.31, -0.3, 0.46, 0.4, 0.21, 0.14],
  [-0.01, 0.41, 0.89, 0.29, 0.38, 0.2],
  [0.58, 0.01, 0.48, -0.1, 0.18, 0.16],
];
const sideKick = [
  [0.38, -0.22, -0.03, 0.48, 0.07, 0.32],
  [0.18, 0.19, 0.94, 1.07, 0.33, 0.46],
  [0.19, -0.06, 0.41, 0.95, 0.17, 0.36],
];
const kicks = {
  front: [front, push, lowArc],
  roundhouse: [round, crescent, sideKick],
};
export function kickPose(rig: Rig, blow: Blow, t: number, variation = 0) {
  const roundhouse = blow.name === "roundhouse";
  const take = (roundhouse ? kicks.roundhouse : kicks.front)[variation];
  const side = (roundhouse ? variation !== 1 : variation === 1)
    ? "Left"
    : blow.foot!;
  const s = side === "Right" ? 1 : -1;
  const k = blow.strike / blow.time;
  const weight = smoothstep(t, 0, k * 0.53) * (1 - smoothstep(t, k + 0.18, 1));
  const [x, y, z, turn, lean, bank] = actionCurve(
    blow,
    t,
    take[0],
    take,
    0.54,
    0.19,
  );
  const L = rig.legLength(side);
  rig.stance(
    rig.local(-s * 0.11, -0.033, 0.045).multiplyScalar(weight),
    s * turn * weight,
    weight,
    side,
  );
  rig.lean(lean * weight);
  rig.twist(-s * turn * weight * 0.4);
  rig.balance(-s * bank * weight, s * turn * weight * 0.6, lean * weight);
  const sideways = take === sideKick || take === round || take === lowArc;
  rig.kick(
    side,
    rig.hip(side).add(rig.local(s * x, y, z).multiplyScalar(L)),
    rig.local(s * (sideways ? 0.75 : 0.19), z, -y + 0.18),
    rig.local(
      s * (sideways ? -0.53 : 0.09),
      take === push || take === sideKick ? 0.57 : -0.12,
      0.86,
    ),
    weight,
  );
  return { side, weight };
}

// The cuffs, `t` seconds in: the prisoner's hands go up, then behind their
// back, and the officer takes them by the shoulder, then by both wrists.
export function cuffPose(rig: Rig, cop: Rig, prisoner: Object3D, t: number) {
  // Prisoner: hands up, then behind the back.
  rig.begin();
  const back = smoothstep(t, 0.9, 1.5);
  for (const side of SIDES) {
    const s = side === "Right" ? 1 : -1,
      shoulder = rig.shoulder(side);
    const up = shoulder.clone().add(rig.local(s * 0.24, 0.4, 0.06)),
      behind = shoulder.clone().add(rig.local(-s * 0.09, -0.46, -0.2));
    rig.reach(
      side,
      up.lerp(behind, back),
      rig.local(s, -0.5, -0.2).lerp(rig.local(s * 0.6, -0.2, -1), back),
    );
  }
  rig.end(smoothstep(t, 0, 0.35));
  // Officer: a hand on the shoulder, then both on the wrists.
  cop.begin();
  const wrists = smoothstep(t, 1.1, 1.6);
  for (const side of SIDES) {
    const s = side === "Right" ? 1 : -1,
      wrist = prisoner
        .getObjectByName(side + "Hand")!
        .getWorldPosition(new Vector3());
    const start =
      side === "Right"
        ? rig.shoulder("Right")
        : cop.shoulder(side).add(cop.local(-s * 0.05, -0.2, 0.42));
    cop.reach(side, start.lerp(wrist, wrists), cop.local(s * 0.5, -1, -0.3));
  }
  cop.end(smoothstep(t, 0.2, 0.7));
}
