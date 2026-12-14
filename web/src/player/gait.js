import { MathUtils } from "three";
import { createBlink } from "./kabir.js";

// The two Xbot stride clips begin on the same foot but run at different
// rates. Sample both at one distance-based phase, including during fades.
export function createGait(body, mixer, [idle, walk, run]) {
  const blink = createBlink(body);
  let phase = 0,
    move = 0,
    sprint = 0;
  idle.play();
  for (const action of [walk, run]) {
    action.paused = true;
    action.play();
  }
  return (dt, distance, airborne) => {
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
    mixer.update(dt);
    blink(mixer.time);
  };
}
