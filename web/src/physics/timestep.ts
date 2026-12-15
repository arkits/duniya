// How a drawn frame is cut into simulation steps.
//
// Hits are resolved once per step, so the longer a step, the further two cars
// slide past each other before their momentum is exchanged and the weaker a
// glancing crash comes out. Frames longer than MAX_STEP are therefore cut into
// equal steps no longer than that. Shorter frames stay whole: every step then
// ends exactly at a drawn frame, so motion is smooth on fast displays without
// interpolating every pose between two steps.

/** Longest simulation step, in seconds. */
export const MAX_STEP = 1 / 60;
// A 60 Hz display's frames wander around 16.7 ms: leave those whole.
const JITTER = 0.05;

/** The number of equal steps a frame of `dt` seconds is simulated in. */
export function stepsFor(dt: number): number {
  return Math.max(1, Math.ceil(dt / MAX_STEP - JITTER));
}
