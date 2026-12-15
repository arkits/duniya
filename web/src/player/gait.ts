import { Euler, MathUtils, Quaternion } from "three";
import { createHeadMotion } from "./expression.ts";
import type { Object3D, AnimationMixer } from "three";

// The two Xbot stride clips begin on the same foot but run at different
// rates. Sample both at one distance-based phase, including during fades.
export function createGait(
  body: Object3D,
  mixer: AnimationMixer,
  [idle, walk, run]: import("three").AnimationAction[],
) {
  const face = createHeadMotion(body);
  const torso = createTorsoMotion(body);
  const sling = createSlingMotion(body);
  let effort = 0,
    focus = 0,
    turn = 0,
    turnHeading = body.parent!.rotation.y;
  const braid = createBraid(body);
  let phase = 0,
    move = 0,
    sprint = 0;
  idle.play();
  for (const action of [walk, run]) {
    action.paused = true;
    action.play();
  }
  return (dt: number, distance: number, airborne: boolean, focused = false) => {
    const speed = dt > 0 ? distance / dt : 0;
    const stride = MathUtils.lerp(
      1.48,
      3.2,
      MathUtils.smoothstep(speed, 1.85, 5.5),
    );
    if (!airborne) phase = (phase + distance / stride) % 1;
    move = MathUtils.damp(
      move,
      airborne ? 0 : MathUtils.smoothstep(speed, 0, 1.62),
      18,
      dt,
    );
    sprint = MathUtils.damp(
      sprint,
      MathUtils.smoothstep(speed, 1.93, 4.92),
      14,
      dt,
    );
    idle.setEffectiveWeight(1 - move);
    walk.setEffectiveWeight(move * (1 - sprint));
    run.setEffectiveWeight(move * sprint);
    for (const action of [walk, run])
      action.time = phase * action.getClip().duration;
    face.restore();
    torso.restore();
    mixer.update(dt);
    effort = MathUtils.damp(effort, sprint, sprint > effort ? 3.4 : 0.76, dt);
    const facing = body.parent!.rotation.y;
    const delta = facing - turnHeading;
    turnHeading = facing;
    const rate = dt > 0 ? Math.atan2(Math.sin(delta), Math.cos(delta)) / dt : 0;
    turn = MathUtils.damp(
      turn,
      move * MathUtils.clamp(rate / 5, -1, 1),
      16,
      dt,
    );
    focus = MathUtils.damp(
      focus,
      focused || airborne ? 1 : move * 0.68,
      15,
      dt,
    );
    face.apply(mixer.time, effort, focus, turn);
    torso.apply(
      dt,
      mixer.time,
      move,
      sprint,
      effort,
      turn,
      focused || airborne,
    );
    sling(dt, phase, move, sprint, turn);
    braid(phase, move, sprint);
  };
}

// Bend above the pelvis so planted feet never move with the idle shift.
// Restore the mixer pose even on frames where a constant track isn't written.
function createTorsoMotion(body: Object3D) {
  const spine = body.getObjectByName("Spine")!;
  const chest = body.getObjectByName("Spine2")!;
  const lower = spine.quaternion.clone();
  const upper = chest.quaternion.clone();
  const rotation = new Quaternion();
  const angles = new Euler(0, 0, 0, "YXZ");
  const side = body.getObjectByName("Mira_Skin") ? -1 : 1;
  let freedom = 1,
    load = 0;
  return {
    restore() {
      spine.quaternion.copy(lower);
      chest.quaternion.copy(upper);
    },
    apply(
      dt: number,
      time: number,
      move: number,
      sprint: number,
      effort: number,
      turn: number,
      constrained: boolean,
    ) {
      lower.copy(spine.quaternion);
      upper.copy(chest.quaternion);
      freedom = MathUtils.damp(freedom, constrained ? 0 : 1, 20, dt);
      load = MathUtils.damp(load, move * sprint, 5, dt);
      const idle = freedom * (1 - move);
      // Hold weight on one side for a few seconds, then ease across.
      const shift = side * Math.tanh(2.1 * Math.cos(time * 0.74 + 0.29)) * idle;
      const breath =
        idle *
        (0.012 * Math.cos(time * 1.75) - 0.033 * effort * Math.sin(time * 4.9));
      const bank = turn * freedom * (0.055 + 0.12 * sprint);
      const brake = freedom * (load - move * sprint);
      angles.set(0.08 * brake + breath, 0.075 * shift, -0.09 * shift - bank);
      spine.quaternion.multiply(rotation.setFromEuler(angles));
      // The ribcage counter-rotates to keep the shoulders nearly level.
      angles.set(
        -1.5 * breath,
        0.05 * shift + 0.09 * turn * freedom,
        0.05 * shift,
      );
      chest.quaternion.multiply(rotation.setFromEuler(angles));
    },
  };
}

export function createSlingMotion(body: Object3D) {
  const bag = body.getObjectByName("Kabir_Leather");
  if (!bag?.morphTargetDictionary) return () => {};
  const { sway, bounce } = bag.morphTargetDictionary;
  const weights = bag.morphTargetInfluences;
  let swing = 0,
    lift = 0;
  return (
    dt: number,
    phase: number,
    move: number,
    sprint: number,
    turn: number,
  ) => {
    // One lateral swing per stride, two vertical impulses. Let the bag
    // trail a change of direction and settle after the shoulders stop.
    const angle = 2 * Math.PI * phase;
    const force = move * (0.32 + 0.68 * sprint);
    swing = MathUtils.damp(
      swing,
      force * Math.sin(angle) - 0.65 * turn,
      14,
      dt,
    );
    lift = MathUtils.damp(
      lift,
      force * (0.5 - 0.5 * Math.cos(2 * angle)),
      24,
      dt,
    );
    weights[sway] = MathUtils.clamp(swing, -1, 1);
    weights[bounce] = lift;
  };
}

export function createBraid(body: Object3D) {
  const hair = body.getObjectByName("Mira_Strands");
  const shapes = hair?.morphTargetDictionary;
  return (phase: number, move: number, sprint: number) => {
    if (shapes?.sway != null && shapes.bounce != null) {
      // The plait follows the opposite shoulder a fraction of a stride late.
      const angle = phase * 2 * Math.PI - 0.6;
      const amount = move * (0.36 + 0.64 * sprint);
      const weights = hair!.morphTargetInfluences;
      weights[shapes.sway] = amount * Math.sin(angle);
      weights[shapes.bounce] = amount * (0.65 - 0.35 * Math.cos(angle * 2));
    }
  };
}
