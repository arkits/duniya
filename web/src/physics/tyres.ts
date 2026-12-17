// Four sprung tyres under a car nobody is driving: one that was hit, rolled
// back onto its wheels or left with its engine running. Each tyre pushes up
// on its corner and drags against the road, so a car slides, spins to a stop,
// trips over a kerb or rocks on its springs on its own.

import { G } from "./rigid.ts";
import type { Hull } from "./hull.ts";
import type { XZ } from "../types/vehicles.ts";

const SAG = 0.045; // m the springs give under the car's own weight
const DAMPING = 0.45; // of critical
const BUMP = 0.25; // m of travel before the body takes the load
export const RIDE = 0.015; // m the model's origin sits above the road

const q = { x: 0, y: 0, z: 0, w: 1 },
  t = { x: 0, y: 0, z: 0 },
  c = { x: 0, y: 0, z: 0 },
  v = { x: 0, y: 0, z: 0 },
  w = { x: 0, y: 0, z: 0 },
  at = { x: 0, y: 0, z: 0 },
  j = { x: 0, y: 0, z: 0 };

/**
 * One step h of tyre forces on a body.
 * `roll` and `slide` are the decelerations along and across the wheels at
 * full load.
 * @returns how many tyres touch the road
 */
export function tyres(
  { rb, wheels }: Pick<Hull, "rb" | "wheels">,
  mass: number,
  h: number,
  roll: number,
  slide: number,
  ground: (x: number, z: number, feet: number) => number,
  origin: XZ,
) {
  if (!wheels.length) return 0;
  rb.rotation(q);
  // Up and forward (-Z) axes of the body.
  const uy = 1 - 2 * (q.x * q.x + q.z * q.z);
  if (uy < 0.35) return 0;
  let fx = -2 * (q.x * q.z + q.w * q.y),
    fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  const l = Math.hypot(fx, fz) || 1;
  fx /= l;
  fz /= l;
  rb.translation(t);
  rb.worldCom(c);
  rb.linvel(v);
  rb.angvel(w);
  const share = mass / wheels.length,
    load = share * G,
    k = load / SAG,
    damp = 2 * DAMPING * Math.sqrt(k * share);
  let down = 0;
  for (const p of wheels) {
    if (p.lost) continue;
    // The tyre's contact point: p.x along the body's X, p.z along its Z.
    at.x = t.x + (1 - 2 * (q.y * q.y + q.z * q.z)) * p.x;
    at.y = t.y + 2 * (q.x * q.y + q.w * q.z) * p.x;
    at.z = t.z + 2 * (q.x * q.z - q.w * q.y) * p.x;
    at.x += 2 * (q.x * q.z + q.w * q.y) * p.z;
    at.y += 2 * (q.y * q.z - q.w * q.x) * p.z;
    at.z += (1 - 2 * (q.x * q.x + q.y * q.y)) * p.z;
    const road = ground(at.x + origin.x, at.z + origin.z, at.y),
      give = SAG + RIDE + road - at.y;
    if (!(give > 0)) continue;
    const rx = at.x - c.x,
      ry = at.y - c.y,
      rz = at.z - c.z;
    const vx = v.x + w.y * rz - w.z * ry,
      vy = v.y + w.z * rx - w.x * rz,
      vz = v.z + w.x * ry - w.y * rx;
    const push = Math.min(
      9 * load,
      Math.max(0, k * Math.min(give, BUMP) - damp * vy),
    );
    if (!push) continue;
    down++;
    // Drag along the wheel and across it, each up to its share of the load
    // and never past a standstill.
    const along = vx * fx + vz * fz,
      across = vz * fx - vx * fz, // toward the car's right
      stop = share * 0.45;
    const a = Math.max(
        -(roll / G) * push * h,
        Math.min((roll / G) * push * h, -along * stop),
      ),
      s = Math.max(
        -(slide / G) * push * h,
        Math.min((slide / G) * push * h, -across * stop),
      );
    j.x = fx * a - fz * s;
    j.y = push * h;
    j.z = fz * a + fx * s;
    rb.applyImpulseAtPoint(j, at, true);
  }
  return down;
}

/** Corners whose wheel has come off (damage.ts) no longer hold the car up. */
export function bare(corners: Hull["wheels"], wheels: Hull["wheels"]) {
  for (const c of corners)
    c.lost = wheels.some((w) => w.lost && w.x * c.x > 0 && w.z * c.z > 0);
}
