import type { XZ } from "../types/vehicles.ts";

const STEP = 0.75; // m between the spots tried near the point
const SPREAD = 0.08; // and further out, as a share of the distance

/**
 * The nearest point to (x, z) that `fits`, or null when there is none within
 * `reach`. Looks in widening rings, so the spot found is exact close by and
 * within about a tenth of the distance further off.
 */
export function nearestSpot(
  { x, z }: XZ,
  fits: (x: number, z: number) => boolean,
  reach: number,
): XZ | null {
  if (fits(x, z)) return { x, z };
  for (let r = STEP; r <= reach; r += Math.max(STEP, r * SPREAD)) {
    const n = Math.ceil((2 * Math.PI * r) / Math.max(STEP, r * SPREAD));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI,
        u = x + Math.sin(a) * r,
        v = z + Math.cos(a) * r;
      if (fits(u, v)) return { x: u, z: v };
    }
  }
  return null;
}

const BOOM = 4.5; // m behind the player that the camera wants

/**
 * The heading nearest to `yaw` with the most room behind it for the camera,
 * for someone who may have their back to a wall. Yaw 0 faces -z.
 */
export function roomyHeading(
  { x, z }: XZ,
  yaw: number,
  fits: (x: number, z: number) => boolean,
) {
  let best = yaw,
    most = -1;
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const a = yaw + (turn * Math.PI) / 4;
    let room = 0;
    while (
      room < BOOM &&
      fits(x + Math.sin(a) * (room + 0.5), z + Math.cos(a) * (room + 0.5))
    )
      room += 0.5;
    if (room > most) [best, most] = [a, room];
    if (room >= BOOM) break;
  }
  return best;
}
