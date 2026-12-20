// Fewer pixels help a slow GPU (adaptive-resolution.ts), not a processor with
// too much to prepare: a market full of people, after a blast. While the
// game's own work hardly fits into a frame, what nobody looks at for long is
// done less often: shadows down the street, puddles, limbs far away. Nothing
// near the camera changes.

const FULL = 14.5, // ms of work a frame, of the 16.7 there are at 60 Hz
  EASY = 11.5, // with which all of it fits again
  MEMORY = 20, // frames
  STAY = 3000; // ms between two changes, so that it does not waver

/** Pure: decides from the work in each frame whether there is too much. */
export function createStrain() {
  let mean = 0,
    since = -Infinity,
    strained = false;
  return {
    get strained() {
      return strained;
    },
    /** @param work ms that the frame at `now` took the processor */
    note(work: number, now: number) {
      // A frame that compiled or loaded something says nothing about the rest.
      mean += (Math.min(work, 2 * FULL) - mean) / MEMORY;
      // Relief first: it may come at any time, and go only after a while.
      if (strained ? mean > EASY || now - since < STAY : mean < FULL) return;
      strained = !strained;
      since = now;
    },
  };
}

const strain = createStrain();
export const strained = () => strain.strained;
export const noteWork = strain.note;
