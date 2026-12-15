// Trade sharpness for frame rate. While frames come too slowly the world is
// drawn at a lower resolution and scaled up (film.ts); the HUD stays sharp.
//
// Only the time between frames is known, and a display never shows frames
// faster than it refreshes. So spare speed is found by trying one step up,
// waiting longer after each failure. A slow processor gains nothing from
// fewer pixels: if the lowest step hardly helps, full sharpness comes back.

const STEPS = [1, 0.85, 0.7, 0.6, 0.5];
const SLOW = 22.5; // ms per frame: below about 45 FPS, sharpness drops
const FAST = 20.5; // above about 49 FPS, a sharper step is worth a try
const WINDOW = 1000; // ms of frames behind each decision
const HITCH = 250; // ms: a load or a compile, not the pace of the game
const SETTLE = 300; // ms after a change until its effect is measured
const TRY = [4000, 64000]; // ms of good pace before sharpening, doubling
const GIVE_UP = [30000, 240000]; // ms before another attempt, doubling
const WORTH = 0.9; // the lowest step must cut the frame time to this share
const LINES = 480; // never draw the short side of the picture with fewer

/** Pure: the scales allowed for a drawing buffer of this size. */
export function stepsFor(width: number, height: number) {
  const floor = LINES / Math.min(width, height);
  if (floor <= STEPS.at(-1)!) return STEPS;
  if (floor > 0.95) return [1]; // too little to gain
  return [...STEPS.filter((s) => s > floor + 0.05), floor];
}

/** A fixed `?scale=` from 0.25 to 1, or null to adapt. */
export function fixedScale(search = globalThis.location?.search ?? "") {
  const asked = Number(new URLSearchParams(search).get("scale"));
  return asked > 0 ? Math.min(1, Math.max(0.25, asked)) : null;
}

/**
 * Call once per drawn frame with the rAF time and the drawing buffer size;
 * returns the scale to draw at. Pass null when frames stop for a while.
 */
export function createAdaptiveResolution(): (
  now: number | null,
  width?: number,
  height?: number,
) => number {
  let at = 0, // index into the steps
    last: number | null = null,
    skip = SETTLE,
    time = 0,
    frames = 0;
  let before = 0, // ms per frame when sharpness began to drop
    good = 0, // ms spent at a good pace on this step
    trying = false, // the last change was a step up
    wait = TRY[0],
    rest = 0, // ms left before dropping is allowed again
    penalty = GIVE_UP[0];

  function move(to: number) {
    at = to;
    good = 0;
    skip = SETTLE;
  }
  function decide(ms: number, span: number, lowest: number) {
    rest = Math.max(0, rest - span);
    if (ms > SLOW) {
      good = 0;
      if (trying) {
        // Too ambitious: back to the step that worked.
        trying = false;
        wait = Math.min(TRY[1], wait * 2);
        return move(Math.min(lowest, at + 1));
      }
      if (at < lowest) {
        if (rest) return;
        if (at === 0) before = ms;
        return move(Math.min(lowest, at + (ms > 2 * SLOW ? 2 : 1)));
      }
      if (before && ms > before * WORTH) {
        rest = penalty;
        penalty = Math.min(GIVE_UP[1], penalty * 2);
        move(0);
      }
      before = 0; // judged: the lowest step stays while it is needed
      return;
    }
    if (trying) {
      trying = false;
      if (at === 0) wait = TRY[0];
    }
    if (ms > FAST || at === 0) {
      good = 0;
      return;
    }
    good += span;
    if (good < wait) return;
    move(at - 1);
    trying = true;
  }

  return (now, width = Infinity, height = Infinity) => {
    const steps = stepsFor(width, height),
      lowest = steps.length - 1;
    at = Math.min(at, lowest);
    if (now === null || last === null) {
      last = now;
      time = frames = 0;
      skip = SETTLE;
      return steps[at];
    }
    const ms = now - last;
    last = now;
    if (ms > HITCH) return steps[at];
    if (skip > 0) {
      skip -= ms;
      return steps[at];
    }
    time += ms;
    frames++;
    if (time >= WINDOW) {
      decide(time / frames, time, lowest);
      time = frames = 0;
    }
    return steps[at];
  };
}
