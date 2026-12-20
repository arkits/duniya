// Trade sharpness for frame rate. While frames come too slowly the world is
// drawn at a lower resolution and scaled up (film.ts); the HUD stays sharp.
//
// Only the time between frames is known, and a display never shows frames
// faster than it refreshes. So spare speed is found by trying one step up. A
// step that proved too much is left alone for a while, longer each time, and
// given up again at the second late frame: the pace matters more than a sharper
// picture now and then. A slow processor gains nothing from fewer pixels: if
// the lowest step hardly helps, full sharpness comes back.

const STEPS = [1, 0.92, 0.85, 0.77, 0.7, 0.63, 0.56, 0.5];
/** When to change step, in ms per frame, and the fewest lines to draw. */
interface Pace {
  slow: number; // slower than this, sharpness drops
  fast: number; // faster than this, a sharper step is worth a try
  lines: number; // on the short side of the picture
}
// Three frames late in a second already show as a stutter while driving.
const STEADY: Pace = { slow: 17.4, fast: 17, lines: 480 };
export const SMOOTH: Pace = { slow: 18.2, fast: 17.2, lines: 400 };
const WINDOW = 1000; // ms of frames behind each decision
const GLANCE = 500; // ms of them that tell whether a sharper step works
const HITCH = 250; // ms: a load or a compile, not the pace of the game
const LATE = 24; // ms: a frame that missed its turn at 60 Hz
const AT_MOST = 34; // ms that a single frame counts for, so one is no trend
const SETTLE = 200; // ms after a change until its effect is measured
const TRY = 4000; // ms of good pace before sharpening
const BAR = [30000, 240000]; // ms until a step that failed is tried, doubling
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
  { slow, fast, lines }: Pace = STEADY,
  from = 1,
): (now: number | null, width?: number, height?: number) => number {
  let at = -1, // index into the steps, once they are known
    last: number | null = null,
    skip = SETTLE,
    time = 0, // of the frames since the last decision,
    counted = 0, // the same with no frame counted for more than AT_MOST,
    late = 0, // how many of them missed their turn
    frames = 0; // and how many there were
  let before = 0, // ms per frame when sharpness began to drop
    good = 0, // ms spent at a good pace on this step
    trying = false, // the last change was a step up
    rest = 0, // ms left before dropping is allowed again
    penalty = GIVE_UP[0];
  // For each step, when it may be tried again and how long it is barred for
  // the next time it turns out to be too much.
  const until = STEPS.map(() => 0),
    bar = STEPS.map(() => BAR[0]);

  function move(to: number) {
    at = to;
    good = 0;
    skip = SETTLE;
  }
  function soften(to: number, now: number) {
    until[at] = now + bar[at];
    bar[at] = Math.min(BAR[1], bar[at] * 2);
    move(to);
  }
  function decide(now: number, steps: number[]) {
    const lowest = steps.length - 1,
      ms = time / frames,
      pace = counted / frames;
    rest = Math.max(0, rest - time);
    if (pace > slow) {
      good = 0;
      if (trying) {
        // Too ambitious: back to the step that worked.
        trying = false;
        return soften(Math.min(lowest, at + 1), now);
      }
      if (at < lowest) {
        if (rest) return;
        if (!before) before = ms;
        return soften(Math.min(lowest, at + (pace > 1.2 * slow ? 2 : 1)), now);
      }
      if (before && ms > before * WORTH) {
        rest = penalty;
        penalty = Math.min(GIVE_UP[1], penalty * 2);
        until.fill(0);
        move(0);
      }
      before = 0; // judged: this step stays while it is needed
      return;
    }
    if (trying) {
      trying = false;
      bar[at] = BAR[0];
    }
    if (pace > fast || at === 0) {
      good = 0;
      return;
    }
    good += time;
    if (good < TRY || now < until[at - 1]) return;
    before = 0;
    move(at - 1);
    skip = SETTLE / 3;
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
      time = counted = late = frames = 0;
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
    counted += Math.min(ms, AT_MOST);
    frames++;
    if (ms > LATE) late++;
    // No need to watch to the end when it is clear already.
    if (time >= (trying ? GLANCE : WINDOW) || late >= (trying ? 2 : 4)) {
      decide(now, steps);
      time = counted = late = frames = 0;
    }
    return steps[at];
  };
}
