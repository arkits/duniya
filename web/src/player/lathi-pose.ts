// How a constable carries and swings a lathi, drawn on the arm rig
// (arm-rig.ts) over whatever the gait is doing. The stick is part of the
// figure and follows the right hand, so the hand is turned to point it.
//
//   poseLathi(rig, lathi, { gait, guard, blow, take })
import { MathUtils, Vector3 } from "three";
import { LATHI } from "../gameplay/melee.ts";
import type { createArmRig } from "./arm-rig.ts";

type Rig = ReturnType<typeof createArmRig>;
/** In the space of the hand that holds it (crowd/constable.ts). */
export interface Lathi {
  axis: number[]; // towards the long end
  grip: number[];
}

const { smoothstep, lerp } = MathUtils;
const HIT = LATHI.strike / LATHI.time;

// One row per beat. The hand from the right shoulder (right, up, forward, in
// arm lengths), the way the stick points, the turn of the chest to the left,
// the lean forward and the step into the blow, m.
type Beat = [time: number, ...values: number[]];
const READY = [0.26, 0.02, 0.3, 0.12, 0.86, -0.5, -0.18, 0.02, 0];
// Over the head and down on the shoulder, finishing past the left knee.
const OVERHEAD: Beat[] = [
  [0, ...READY],
  [HIT * 0.52, 0.34, 0.52, -0.3, 0.16, -0.28, -0.95, -0.58, -0.1, -0.05],
  [HIT * 0.8, 0.2, 0.74, 0.22, 0.05, 0.86, -0.42, -0.12, 0.03, 0.04],
  [HIT, 0.02, 0.12, 0.93, -0.12, 0.12, 1, 0.4, 0.2, 0.13],
  [HIT + 0.13, -0.3, -0.52, 0.66, -0.42, -0.78, 0.5, 0.66, 0.3, 0.15],
  [0.82, -0.04, -0.46, 0.5, 0.05, -0.2, 0.9, 0.25, 0.12, 0.06],
  [1, ...READY],
];
// Round from the right into the ribs.
const FLANK: Beat[] = [
  [0, ...READY],
  [HIT * 0.55, 0.72, 0.1, -0.38, 0.62, 0.34, -0.72, -0.72, -0.04, -0.05],
  [HIT * 0.82, 0.72, -0.02, 0.28, 0.98, 0.2, 0.06, -0.2, 0.04, 0.03],
  [HIT, 0.26, -0.14, 0.86, 0.02, 0.02, 1, 0.42, 0.12, 0.11],
  [HIT + 0.13, -0.42, -0.16, 0.66, -0.94, 0.05, 0.3, 0.86, 0.14, 0.13],
  [0.83, -0.1, -0.2, 0.52, -0.3, 0.6, 0.6, 0.3, 0.07, 0.05],
  [1, ...READY],
];
const TAKES = [OVERHEAD, FLANK];

/** Through the beats without stopping at any of them. */
function beat(take: Beat[], t: number) {
  let i = 0;
  while (i < take.length - 2 && t > take[i + 1][0]) i++;
  const a = take[i],
    b = take[i + 1],
    span = b[0] - a[0],
    u = Math.max(0, Math.min(1, (t - a[0]) / span));
  const slope = (k: number, j: number) => {
    const before = take[k - 1],
      after = take[k + 1];
    return before && after
      ? (after[j] - before[j]) / (after[0] - before[0])
      : 0;
  };
  return READY.map((_, n) => {
    const j = n + 1,
      u2 = u * u,
      u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * a[j] +
      (u3 - 2 * u2 + u) * span * slope(i, j) +
      (3 * u2 - 2 * u3) * b[j] +
      (u3 - u2) * span * slope(i + 1, j)
    );
  });
}

const hand = new Vector3(),
  other = new Vector3(),
  way = new Vector3();
/**
 * gait   0 standing, 1 walking, 2 running, and between them
 * guard  0 carried at their side .. 1 up over the shoulder
 * blow   0..1 through a blow, or null
 * take   which of them
 */
export function poseLathi(
  rig: Rig,
  lathi: Lathi,
  {
    gait = 0,
    guard = 0,
    blow = null,
    take = 0,
  }: {
    gait?: number;
    guard?: number;
    blow?: number | null;
    take?: number;
  } = {},
) {
  rig.begin();
  const length = rig.length("Right"),
    run = Math.max(0, gait - 1);
  // Carried low, keeping some of the arm's own swing.
  const swing =
    hand
      .copy(rig.hand("Right"))
      .sub(rig.shoulder("Right"))
      .dot(rig.local(0, 0, 1)) / length;
  hand.copy(
    rig.local(
      lerp(0.16, 0.2, run),
      lerp(-0.86, -0.5, run),
      lerp(0.36, 0.42, run) + 0.35 * swing * Math.min(1, gait),
    ),
  );
  way
    .copy(
      rig.local(
        lerp(0.14, 0.2, run),
        lerp(-0.9, 0.82, run),
        lerp(-0.36, 0.5, run),
      ),
    )
    .normalize();
  const bend = rig.local(0.35, -0.5, -1);
  if (guard > 0) {
    const [right, up, forward, dx, dy, dz, turn, lean, drive] =
      blow === null ? READY : beat(TAKES[take % TAKES.length], blow);
    const k = guard;
    other.copy(rig.hand("Left")).sub(rig.shoulder("Left"));
    rig.stance(
      rig.local(0, -0.05 * k - 0.16 * k * Math.max(0, lean), drive * k),
      0.4 * turn * k,
      k,
    );
    rig.twist(0.75 * turn * k);
    rig.lean(-lean * k);
    rig.balance(0, turn * k, 0);
    hand.lerp(rig.local(right, up, forward), k);
    // Up past the front of them, not through the body.
    way
      .lerp(rig.local(dx, dy, dz).normalize(), k)
      .add(rig.local(0.1, 0, 1).multiplyScalar(2 * k * (1 - k)))
      .normalize();
    bend.lerp(rig.local(1, -0.55, -0.35), k);
    // The free hand keeps the other one off, and is pulled back by the blow.
    const back = smoothstep(turn, 0, 0.7);
    other.lerp(
      rig
        .local(
          lerp(0.1, -0.34, back),
          lerp(-0.2, -0.42, back),
          lerp(0.66, 0.28, back),
        )
        .multiplyScalar(length),
      k,
    );
    rig.reach(
      "Left",
      rig.shoulder("Left").add(other),
      rig.local(-0.8, -1, -0.2),
    );
  }
  rig.wield(
    "Right",
    rig.shoulder("Right").addScaledVector(hand, length),
    bend,
    way,
    lathi.axis,
  );
  rig.end(1);
}
