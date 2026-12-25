// What a BEST driver has around them: a seat behind a half-height bulkhead, the
// engine under a padded cover to their left, and down the back the saloon with
// its benches, grab rails and hanging straps. All of it stands where
// scripts/bus.py has it, so the passengers of the exterior model fit in.
import { chrome, ochre, rubber, seam, steel, sides } from "./cabin-parts.ts";
import type { batch } from "./cabin-parts.ts";
import type { CabinLayout } from "./cabin-layout.ts";

// Stations of scripts/bus.py in body space. Benches back onto the windows' posts.
const ROW = 0.97,
  LAST = 4.365; // the rearmost row; the ninth is level with the driver
const FLOOR = 1.657,
  SILL = 1.625,
  HEAD = 2.63;
const BULKHEAD = -3.74;
const doorway = (side: number, row: number) =>
  side < 0 && (row === 1 || row === 9);

/** @param localZ from a station along the bus to the cabin's own space */
export function saloon(
  b: ReturnType<typeof batch>,
  p: CabinLayout,
  localZ: (station: number) => number,
) {
  const { box, rod } = b;
  const {
    width: w,
    seat,
    trim,
    dash,
    eye: [x, height],
  } = p;
  const at = (y: number) => y - height + 1.225;
  const front = localZ(-4.9),
    end = localZ(4.9),
    wall = localZ(BULKHEAD);

  // The driver's seat, fluted, on its box.
  box(x, 0.42, -0.07, 0.42, 0.2, 0.44, dash, 0.02);
  box(x, 0.557, -0.075, 0.5, 0.14, 0.52, seat, 0.06);
  box(x, 0.86, 0.25, 0.5, 0.62, 0.13, seat, 0.055, -0.15);
  for (let i = -3; i <= 3; i++)
    box(x + i * 0.062, 0.87, 0.188, 0.058, 0.5, 0.035, seat, 0.015, -0.15);
  // The engine is beside them, under rexine worn at the corners.
  box(-0.08, 0.49, -0.08, 0.72, 0.31, 1.02, dash, 0.05);
  box(-0.08, 0.647, -0.08, 0.62, 0.02, 0.9, seat, 0.009);
  for (const s of sides)
    box(-0.08 + s * 0.35, 0.6, -0.08, 0.02, 0.03, 0.84, steel, 0.006);

  // Bulkhead: green panel, then bars up to the ceiling.
  box(x, at(1.79), wall, 0.74, 0.27, 0.03, trim, 0.01);
  box(x, at(1.45), wall, 0.74, 0.42, 0.04, trim, 0.01);
  for (const y of [1.95, 2.12, 2.29])
    rod([0.43, at(y), wall], [w, at(y), wall], 0.012, chrome);
  rod([0.43, at(FLOOR), wall], [0.43, at(HEAD), wall], 0.018, ochre);

  // The saloon floor is a step up from the cab, with treaded rubber.
  const middle = (wall + end) / 2,
    long = end - wall;
  box(0, at(FLOOR) - 0.06, middle, 2 * w, 0.11, long, dash);
  for (let i = -3; i <= 3; i++)
    box(i * 0.12, at(FLOOR), middle, 0.03, 0.008, long, seam);

  for (const s of sides) {
    box(s * w, at(1.38), (front + end) / 2, 0.07, 0.5, end - front, trim);
    box(s * w, at(SILL), (front + end) / 2, 0.1, 0.04, end - front, seam, 0.01);
    box(s * w, at(HEAD), (front + end) / 2, 0.09, 0.07, end - front, p.accent);
    rod(
      [s * 0.436, at(2.47), wall],
      [s * 0.436, at(2.47), end - 0.1],
      0.02,
      chrome,
    );
    for (let row = 0; row < 10; row++) {
      const centre = LAST - ROW * row,
        post = localZ(centre + ROW / 2);
      box(s * w, at(2.13), post, 0.06, HEAD - SILL, 0.09, p.accent, 0.014);
      if (doorway(s, row)) {
        // Two leaves with a post between them.
        const z = localZ(centre);
        box(s * w, at(2.13), z, 0.04, HEAD - SILL, 0.05, rubber, 0.01);
        rod(
          [s * (w - 0.09), at(FLOOR), z],
          [s * (w - 0.09), at(2.3), z],
          0.014,
          ochre,
        );
        continue;
      }
      // Bars across the lower half of each window.
      for (const y of [1.772, 1.874, 2.399])
        rod(
          [s * (w + 0.03), at(y), localZ(centre - 0.45)],
          [s * (w + 0.03), at(y), localZ(centre + 0.45)],
          0.011,
          chrome,
        );
      if (row === 9) continue; // where the driver is
      const back = localZ(centre + 0.203),
        colour = row % 3 ? trim : seat;
      box(
        s * 0.803,
        at(1.783),
        back,
        0.687,
        0.452,
        0.107,
        colour,
        0.045,
        -0.146,
      );
      box(s * 0.803, at(1.69), back - 0.22, 0.687, 0.07, 0.36, colour, 0.03);
      const rail = back + 0.04;
      rod(
        [s * 0.474, at(2.021), rail],
        [s * 1.12, at(2.021), rail],
        0.018,
        chrome,
      );
      if (row % 2)
        rod(
          [s * 0.46, at(1.63), back],
          [s * 0.46, at(HEAD), back],
          0.02,
          ochre,
        );
      else {
        // A strap with its triangular grip.
        const z = localZ(centre),
          grip = at(2.166);
        rod([s * 0.436, at(2.47), z], [s * 0.436, at(2.29), z], 0.012, rubber);
        for (const k of sides)
          rod(
            [s * 0.436, at(2.29), z],
            [s * 0.436, grip, z + k * 0.085],
            0.011,
            ochre,
          );
        rod(
          [s * 0.436, grip, z - 0.085],
          [s * 0.436, grip, z + 0.085],
          0.012,
          ochre,
        );
      }
    }
  }
  // The emergency window at the back, in two halves.
  box(0, at(1.38), end, 2 * w, 0.5, 0.07, trim);
  box(0, at(2.13), end, 0.08, HEAD - SILL, 0.06, p.accent, 0.014);
}
