// Trade sharpness for frame rate. While frames come too slowly the world is
// drawn at a lower resolution and scaled up (film.ts); the HUD stays sharp.
//
// Only the time between frames is known, and a display never shows frames
// faster than it refreshes. So spare speed is found by trying one step up,
// waiting longer after each failure. A slow processor gains nothing from
// fewer pixels: if the lowest step hardly helps, full sharpness comes back.

const STEPS = [1, 0.92, 0.85, 0.7, 0.6, 0.5];
/** When to change step, in ms per frame, and the fewest lines to draw. */
interface Pace {
  slow: number; // slower than this, sharpness drops
  fast: number; // faster than this, a sharper step is worth a try
  lines: number; // on the short side of the picture
  /** The same for steps below a scale where the loss begins to show. */
  soft?: { below: number; slow: number; fast: number };
}
// A few frames late every second already show as a stutter while driving, so
// the first steps are for a full 60 FPS. The rest only for less than 45.
const STEADY: Pace = {
  slow: 17.4,
  fast: 17,
  lines: 480,
  soft: { below: 0.65, slow: 22.5, fast: 20.5 },
};
/** Small screens hide the loss: there the full 60 FPS come first. */
export const SMOOTH: Pace = { slow: 18.2, fast: 17.2, lines: 400 };
const WINDOW = 1000; // ms of frames behind each decision
const GLANCE = 400; // ms of them that tell whether a sharper step works
const HITCH = 250; // ms: a load or a compile, not the pace of the game
const SETTLE = 300; // ms after a change until its effect is measured
const TRY = [4000, 64000]; // ms of good pace before sharpening, doubling
const GIVE_UP = [30000, 240000]; // ms before another attempt, doubling
const WORTH = 0.9; // the lowest step must cut the frame time to this share

/** Pure: the scales allowed for a drawing buffer of this size. */
export function stepsFor(width: number, height: number, lines = STEADY.lines) {
  const floor = lines / Math.min(width, height);
  if (floor <= STEPS.at(-1)!) return STEPS;
  if (floor > 0.95) return [1]; // too little to gain
  return [...STEPS.filter((s) => s > floor + 0.05), floor];
}

/** A fixed `?scale=` from 0.25 to 1, or null to adapt. */
export function fixedScale(search = globalThis.location?.search ?? "") {
  const asked = Number(new URLSearchParams(search).get("scale"));
  return asked > 0 ? Math.min(1, Math.max(0.25, asked)) : null;
}

const STORE = "duniya-sharpness";
/** The scale the last visit came to. Getting there again takes seconds. */
export function lastScale(storage?: Pick<Storage, "getItem">) {
  try {
    const was = Number((storage ?? globalThis.localStorage).getItem(STORE));
    return was > 0 && was < 1 ? was : 1;
  } catch {
    return 1; // no storage here
  }
}
export function keepScale(scale: number, storage?: Pick<Storage, "setItem">) {
  try {
    (storage ?? globalThis.localStorage).setItem(STORE, String(scale));
  } catch {
    // Next time starts sharp again.
  }
}

/**
 * Call once per drawn frame with the rAF time and the drawing buffer size;
 * returns the scale to draw at. Pass null when frames stop for a while.
 * Starts at the step nearest to `from`.
 */
export function createAdaptiveResolution(
  { slow, fast, lines, soft }: Pace = STEADY,
  from = 1,
): (now: number | null, width?: number, height?: number) => number {
  let at = -1, // index into the steps, once they are known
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
  function decide(ms: number, span: number, steps: number[]) {
    const lowest = steps.length - 1,
      softer = (i: number) => !!soft && steps[i] < soft.below;
    rest = Math.max(0, rest - span);
    // As low as it goes for the sake of a few frames more.
    const enough =
      at > 0 && at < lowest && softer(at + 1) && ms <= soft!.slow && !trying;
    if (ms > (softer(at) ? soft!.slow : slow)) {
      good = 0;
      if (trying) {
        // Too ambitious: back to the step that worked.
        trying = false;
        wait = Math.min(TRY[1], wait * 2);
        return move(Math.min(lowest, at + 1));
      }
      if (at < lowest && !enough) {
        if (rest) return;
        if (at === 0) before = ms;
        return move(Math.min(lowest, at + (ms > 2 * slow ? 2 : 1)));
      }
      if (before && ms > before * WORTH) {
        rest = penalty;
        penalty = Math.min(GIVE_UP[1], penalty * 2);
        move(0);
      }
      before = 0; // judged: this step stays while it is needed
      return;
    }
    if (trying) {
      trying = false;
      if (at === 0) wait = TRY[0];
    }
    if (ms > (softer(at) ? soft!.fast : fast) || at === 0) {
      good = 0;
      return;
    }
    good += span;
    if (good < wait) return;
    move(at - 1);
    trying = true;
  }

  return (now, width = Infinity, height = Infinity) => {
    const steps = stepsFor(width, height, lines),
      lowest = steps.length - 1;
    if (at < 0) {
      const off = steps.map((s) => Math.abs(s - from));
      at = off.indexOf(Math.min(...off));
    }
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
    if (time >= (trying ? GLANCE : WINDOW)) {
      decide(time / frames, time, steps);
      time = frames = 0;
    }
    return steps[at];
  };
}
