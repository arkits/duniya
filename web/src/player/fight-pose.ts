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

// Guard, block, punch or kick, on a rig between begin() and end().
export function fightPose(
  rig: Rig,
  blow: Blow | null,
  t: number,
  block = 0,
  recoil = 0,
) {
  const k = blow ? blow.strike / blow.time : 0;
  const e = blow ? extension(blow, t) : 0;
  if (blow?.hand)
    rig.twist(
      (blow.hand === "Right" ? 1 : -1) * (blow.name === "hook" ? 0.5 : 0.3) * e,
    );
  if (blow?.foot) kickPose(rig, blow, t, k);
  // Hunch behind the forearms; a blow rocks the trunk back.
  rig.lean(-0.14 * block + 0.2 * recoil);
  for (const side of SIDES) {
    const s = side === "Right" ? 1 : -1,
      shoulder = rig.shoulder(side),
      guardAt = shoulder
        .clone()
        .add(
          rig.local(
            -s * lerp(0.12, 0.09, block),
            lerp(0.05, 0.17, block),
            lerp(0.22, 0.27, block) - 0.1 * recoil,
          ),
        );
    let target = guardAt,
      bend = rig.local(s * lerp(0.55, 0.25, block), -1, -0.15 + 0.5 * block),
      palm = rig.local(-s * (1 - block), -0.4 * (1 - block), -block);
    if (blow?.hand === side) {
      const hook = blow.name === "hook",
        reach = rig.length(side);
      target = guardAt.lerp(
        shoulder.add(
          hook
            ? rig.local(-s * 0.3, 0.06, 0.62 * reach)
            : rig.local(-s * 0.06, 0.05, 0.98 * reach),
        ),
        e,
      );
      if (hook) bend.lerp(rig.local(s, -0.2, -0.25), e);
      palm.lerp(rig.local(0, -1, 0), e);
    }
    rig.reach(side, target, bend, { fist: true, palm });
  }
}
// The knee comes up first, then the shin snaps out at the moment of contact,
// and the foot returns to where the gait left it.
export function kickPose(rig: Rig, blow: Blow, t: number, k: number) {
  const side = blow.foot!,
    s = side === "Right" ? 1 : -1,
    L = rig.legLength(side),
    raise = smoothstep(t, 0, 0.6 * k) * (1 - smoothstep(t, k + 0.22, 1)),
    snap = smoothstep(t, 0.45 * k, k) * (1 - smoothstep(t, k + 0.07, k + 0.35)),
    rest = rig.foot(side);
  if (blow.name === "front") {
    rig.lean(0.26 * snap + 0.08 * raise);
    rig.kick(
      side,
      () =>
        rest.lerp(
          rig
            .hip(side)
            .add(
              rig.local(
                -s * 0.05,
                lerp(-0.42, 0.02, snap) * L,
                lerp(0.3, 0.97, snap) * L,
              ),
            ),
          raise,
        ),
      rig.local(0, 0.6, 1),
      { turn: 0.12 * s * snap },
    );
    return;
  }
  // Roundhouse: the pelvis swings the leg from the side across the front.
  const swing = lerp(1.5, -0.2, smoothstep(t, 0.25 * k, 1.1 * k)),
    out = lerp(0.6, 0.97, snap) * L;
  rig.lean(0.22 * raise);
  rig.kick(
    side,
    () =>
      rest.lerp(
        rig
          .hip(side)
          .add(
            rig.local(
              s * Math.sin(swing) * out,
              lerp(-0.25, 0.18, snap) * L,
              Math.cos(swing) * out,
            ),
          ),
        raise,
      ),
    rig.local(s, 0.35, 0.6),
    {
      turn: 0.75 * s * raise * smoothstep(t, 0.2 * k, k),
      toes:
        raise > 0.3
          ? rig.local(s * Math.sin(swing) - s * 0.5, -0.1, Math.cos(swing))
          : null,
    },
  );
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
