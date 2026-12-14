import { MathUtils } from "three";
import { createHeadMotion } from "./expression.js";

// The two Xbot stride clips begin on the same foot but run at different
// rates. Sample both at one distance-based phase, including during fades.
export function createGait(body, mixer, [idle, walk, run]) {
  const face = createHeadMotion(body);
  let effort = 0,
    focus = 0,
    turn = 0,
    turnHeading = body.parent.rotation.y;
  const braid = createBraid(body);
  let phase = 0,
    move = 0,
    sprint = 0;
  idle.play();
  for (const action of [walk, run]) {
    action.paused = true;
    action.play();
  }
  return (dt, distance, airborne, focused = false) => {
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
    mixer.update(dt);
    effort = MathUtils.damp(effort, sprint, sprint > effort ? 3.4 : 0.76, dt);
    const facing = body.parent.rotation.y;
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
    braid(phase, move, sprint);
  };
}

export function createBraid(body) {
  const hair = body.getObjectByName("Mira_Strands");
  const shapes = hair?.morphTargetDictionary;
  return (phase, move, sprint) => {
    if (shapes?.sway != null && shapes.bounce != null) {
      // The plait follows the opposite shoulder a fraction of a stride late.
      const angle = phase * 2 * Math.PI - 0.6;
      const amount = move * (0.36 + 0.64 * sprint);
      const weights = hair.morphTargetInfluences;
      weights[shapes.sway] = amount * Math.sin(angle);
      weights[shapes.bounce] = amount * (0.65 - 0.35 * Math.cos(angle * 2));
    }
  };
}
