// Parkour vaults over low walls, benches and crates.
//
// planVault() looks along the run for a low obstacle, solves a ballistic arc
// that carries the hips over it, checks the whole path and the landing, and
// returns a plan; plan.at(t) gives the body's position t seconds after the
// press. jump.ts poses the body along it (hands planted on the top, hips
// turned, knees tucked to one side) and main.ts moves the player with it.
//
// No three.js import: the planner only needs the callbacks it is given, so
// it runs in tests. Distances are along the run direction from the start.
//
//   ledge(x, z, r)  top height of a vaultable obstacle under a disc of radius r,
//                   0 when there is none, Infinity when something too tall is there
//   clear(x, z, y)  can the player stand at (x, z) with soles at y?
//   ground(x, z)    floor height at (x, z)

import type { XZ } from "../types/vehicles.ts";

/** A run at an obstacle: feet at y, along unit (dx, dz). */
interface RunUp extends XZ {
  y: number;
  dx: number;
  dz: number;
  speed: number;
  hip?: number; // m, hips above the soles
  side?: number;
}
interface Ground {
  ledge: (x: number, z: number, r: number) => number;
  clear: (x: number, z: number, y: number) => boolean;
  ground: (x: number, z: number, y?: number) => number;
}

/** Where the body is, t seconds into a vault. */
export interface Frame extends XZ {
  y: number;
  d: number; // m along the line of travel
  phase: "run" | "air" | "land";
  air: number; // s since take-off
  vy: number;
}
/** A vault that clears its obstacle. */
export type VaultPlan = NonNullable<ReturnType<typeof planVault>>;

export const VAULT = {
  minSpeed: 1.2, // m/s: walking pace or faster
  reach: 3.4, // m: furthest near face a press can commit to
  minRise: 0.3, // m above the take-off floor: lower than this, just run on
  maxRise: 1.25, // m: taller needs a climb, not a vault
  maxDepth: 1.2, // m: thicker than this is a platform, not a wall
  radius: 0.3, // body disc
  gravity: 12, // m/s²: under jump.ts's 24, the hands push and carry weight
  hipClear: 0.32, // m of hips above the top at the crossing
  minRun: 2.6, // m/s horizontal through the air
  maxRun: 6.8,
  handIn: 0.13, // m from the near face to the hand plant
  handSpan: 0.21, // m either side of the line of travel
  gap: 0.8, // m: least take-off distance before the near face
  step: 0.05,
};

/**
 * Plans a vault from (x, z) with soles at y, running along unit (dx, dz) at
 * `speed`. hip is the height of the hips above the soles. Returns null when
 * there is nothing to vault or no safe way over.
 */
export function planVault(
  { x, z, y, dx, dz, speed, hip = 0.95, side = 1 }: RunUp,
  { ledge, clear, ground }: Ground,
  cfg = VAULT,
) {
  if (!(speed >= cfg.minSpeed)) return null;
  const n = Math.hypot(dx, dz);
  if (!n) return null;
  dx /= n;
  dz /= n;
  const at = (d: number) => [x + dx * d, z + dz * d];
  const r = cfg.radius;

  // 1. Find the obstacle: where the body disc first touches a ledge, and
  // where it is free of it again on the far side.
  let near = -1,
    far = -1,
    top = 0;
  for (let d = cfg.step; d <= cfg.reach + cfg.maxDepth + 2 * r; d += cfg.step) {
    const [px, pz] = at(d);
    const h = ledge(px, pz, r);
    if (h === Infinity) return null;
    if (near < 0) {
      if (h > 0) {
        near = d;
        top = h;
      } else if (!clear(px, pz, y) && !(ledge(px, pz, r + 0.12) > 0))
        return null; // something else in the way
      else if (d > cfg.reach) return null;
    } else if (h > 0) top = Math.max(top, h);
    else {
      far = d;
      break;
    }
  }
  if (near < 0 || far < 0) return null;
  const depth = far - near - 2 * r; // the obstacle's own thickness
  if (depth > cfg.maxDepth) return null;
  const rise = top - y;
  if (rise < cfg.minRise || rise > cfg.maxRise) return null;

  // 2. Solve the arc. Hips peak over the middle of the obstacle; the run-up
  // continues on the ground until the take-off point.
  const g = cfg.gravity,
    center = (near + far) / 2,
    hipApex = top + cfg.hipClear,
    // Soles at the apex: hips clear of the top, and never so flat a hop
    // that the knees cannot tuck in time (at least 0.17 s rising).
    apex = Math.max(hipApex - hip, y + 0.5 * cfg.gravity * 0.17 ** 2);
  const up = Math.sqrt((2 * (apex - y)) / g);
  let vx = Math.min(cfg.maxRun, Math.max(cfg.minRun, speed * 1.05));
  // Leave the ground far enough out for the knees to tuck before the face.
  let takeoff = Math.min(center - vx * up, near + r - cfg.gap);
  if (takeoff < 0) {
    if (near + r < cfg.gap * 0.6) return null; // too close to the face
    takeoff = 0;
  }
  vx = Math.max(vx, (center - takeoff) / up);
  if (vx > cfg.maxRun + 1.5) return null;
  // Landing floor depends on where it lands, and where it lands on its height.
  let yl = y,
    land = center,
    down = 0;
  for (let k = 0; k < 3; k++) {
    down = Math.sqrt((2 * Math.max(0.05, apex - yl)) / g);
    land = center + vx * down;
    const [lx, lz] = at(land);
    yl = ground(lx, lz);
  }
  if (apex - yl > 1.9 || yl - y > 0.4) return null; // big drop or a step up
  const vy = g * up,
    flight = up + down,
    run = Math.max(speed, 2.2),
    tTake = takeoff / run;

  const plan = {
    x,
    z,
    y,
    dx,
    dz,
    top,
    near,
    far,
    face: near + r,
    back: far - r,
    center,
    takeoff,
    land,
    yl,
    vx,
    vy,
    g,
    hip,
    run,
    tTake,
    flight,
    duration: tTake + flight,
    side: side < 0 ? -1 : 1,
    // Waist-high and up: a hand on the top. Lower: hurdled, hands free.
    plant: smooth((rise - 0.48) / 0.24),
    // Hands on the top just past the near face, shoulder width apart. The
    // body travels along the line, so left is (dz, -dx) at yaw atan2(dx, dz).
    hands: [-1, 1].map((s) => {
      const d = near + r + cfg.handIn;
      return {
        x: x + dx * d + dz * s * cfg.handSpan,
        z: z + dz * d - dx * s * cfg.handSpan,
        y: top,
        s,
      };
    }),
    at(t: number, out = {} as Frame): Frame {
      return sample(plan, t, out);
    },
  };

  // 3. Check the path: off the obstacle it must be clear at the soles'
  // height; over it, the hips must clear the top.
  for (let d = takeoff; d <= land; d += cfg.step) {
    const [px, pz] = at(d);
    const s = sample(plan, plan.tTake + (d - takeoff) / vx);
    const h = ledge(px, pz, r);
    if (h > 0) {
      // Directly over the top, the hips must be clear of it.
      if (ledge(px, pz, 0) > 0 && s.y + hip < h + cfg.hipClear - 0.08)
        return null;
    } else if (
      !(ledge(px, pz, r + 0.12) > 0) &&
      !clear(px, pz, Math.max(s.y, Math.min(y, yl)))
    )
      return null;
  }
  const [lx, lz] = at(land);
  if (!clear(lx, lz, yl) || ledge(lx, lz, r) > 0) return null;
  return plan;
}

const smooth = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};

/** Position and phase of a plan at time t (s since the press). */
export function sample(plan: VaultPlan, t: number, out = {} as Frame): Frame {
  const { x, z, dx, dz, tTake, takeoff, vx, vy, g, y, yl, flight } = plan;
  let d, h, phase: Frame["phase"];
  if (t < tTake) {
    d = plan.run * t;
    h = y;
    phase = "run";
  } else {
    const s = Math.min(t - tTake, flight);
    d = takeoff + vx * s;
    h = y + vy * s - 0.5 * g * s * s;
    phase = t - tTake >= flight ? "land" : "air";
    if (phase === "land") h = yl;
  }
  out.x = x + dx * d;
  out.z = z + dz * d;
  out.y = h;
  out.d = d;
  out.phase = phase;
  out.air = Math.max(0, Math.min(t - tTake, flight));
  out.vy = phase === "air" ? vy - g * (t - tTake) : 0;
  return out;
}

/**
 * Hand contact times (s into the flight): the hands reach the top as the
 * hips close on it and push off once the hips are past them.
 */
export function contact(plan: VaultPlan) {
  const handD = plan.face + VAULT.handIn,
    at = (d: number) => (d - plan.takeoff) / plan.vx;
  const touch = at(handD - 0.45),
    release = at(handD + 0.22);
  return {
    touch: Math.min(Math.max(0.05, touch), plan.flight * 0.4),
    release: Math.min(
      Math.max(release, plan.flight * 0.45),
      plan.flight * 0.75,
    ),
    // Knees fully tucked before the feet reach the near face, held until
    // the trailing foot is past the far one.
    folded: Math.max(0.06, at(plan.face - 0.5)),
    unfold: Math.min(plan.flight * 0.85, Math.max(at(plan.back + 0.3), 0.1)),
  };
}
