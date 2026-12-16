// Boxes that share a plane flicker: the depth buffer has nothing to choose the
// nearer one by, so it picks pixel by pixel. Most models here are put together
// from boxes with the same width, depth or top as the one they sit on. This
// moves every face that lands on an earlier one out by a hair.

/** Faces nearer than this fight. */
const TOGETHER = 0.0015;
const STEP = 0.002;
// Boxes that only touch along an edge do not cover each other.
const OVERLAP = 0.004;

/** Centre and size. */
export type Solid = [
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
];

/** Settles the boxes of one model, all given in the same frame. */
export function settler() {
  // Six a box: the low and high side on each axis.
  let faces: number[] = [];
  const own = [0, 0, 0, 0, 0, 0];
  const covers = (i: number, axis: number) => {
    for (let k = 0; k < 3; k++)
      if (
        k !== axis &&
        Math.min(own[k * 2 + 1], faces[i + k * 2 + 1]) -
          Math.max(own[k * 2], faces[i + k * 2]) <
          OVERLAP
      )
        return false;
    return true;
  };
  return {
    reset() {
      faces = [];
    },
    /**
     * Adds a box and corrects it in place. Only the sides across `axes` move:
     * a drum has a flat top and foot, and a tilted box only its two ends.
     */
    add(box: Solid, axes = "xyz") {
      for (let k = 0; k < 3; k++) {
        own[k * 2] = box[k] - box[k + 3] / 2;
        own[k * 2 + 1] = box[k] + box[k + 3] / 2;
      }
      for (let side = 0; side < 6; side++) {
        const axis = side >> 1;
        if (!axes.includes("xyz"[axis])) continue;
        const out = side % 2 ? STEP : -STEP;
        // Moving off one face can land on the next.
        for (let i = 0; i < faces.length; i += 6)
          if (
            Math.abs(faces[i + side] - own[side]) < TOGETHER &&
            covers(i, axis)
          ) {
            own[side] = faces[i + side] + out;
            i = -6;
          }
      }
      faces.push(...own);
      for (let k = 0; k < 3; k++) {
        box[k] = (own[k * 2] + own[k * 2 + 1]) / 2;
        box[k + 3] = own[k * 2 + 1] - own[k * 2];
      }
      return box;
    },
  };
}
