// What is up on the roofs, for whoever lands or walks there: how high each one
// is, whether it is flat, and the parapets, tanks and stair heads on it.
//
//   const roofs = createRoofs(visit)       visit(x, z, r, fn) finds the boxes
//   roofs.under(x, z, feet, r)             the highest top below someone's feet
//   roofs.blocked(x, z, r, feet)           may a disc stand up there?
import { solidBox } from "./open/solid-box.ts";
import type { Box } from "../types/open-world.ts";
import type { Point } from "../types/vehicles.ts";

/** Something standing on a roof. A flat one can be landed on in turn. */
export type Fitting = Box & { flat?: boolean };
export interface Roof {
  /** Where feet and skids rest. */
  y: number;
  flat: boolean;
  fittings: Fitting[];
}
export interface Top {
  y: number;
  flat: boolean;
}

/** How far past an edge a body still stands, so that it falls clear of the wall. */
export const EAVE = 0.34;
const TALL = 1.8; // m, of a person
const SLACK = 0.05;
/** How much higher than a walker's feet the next step up a slope may be. */
export const FOOTHOLD = 0.5;

/** Distance from a point to a rotated footprint; 0 inside. */
export function gap(b: Box, x: number, z: number) {
  const dx = x - b.x,
    dz = z - b.z,
    u = Math.abs(dx * b.cos - dz * b.sin) - b.w / 2,
    v = Math.abs(dx * b.sin + dz * b.cos) - b.d / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
}

/** Height of the top of a box over a point, or over the nearest one on it. */
export function topAt(b: Box, x: number, z: number) {
  const top = b.y + b.h;
  if (!b.profile) return top;
  const u = (x - b.x) * b.cos - (z - b.z) * b.sin,
    i = b.profile.findIndex(([v]) => v >= u);
  if (i <= 0) return top - b.profile.at(i)![1];
  const [u0, a] = b.profile[i - 1],
    [u1, c] = b.profile[i];
  return top - a - ((c - a) * (u - u0)) / (u1 - u0);
}

/** Distance along a unit ray to a box grown by `pad`, or Infinity. */
export function strike(b: Box, o: Point, d: Point, pad: number) {
  const dx = o.x - b.x,
    dz = o.z - b.z;
  let t0 = -Infinity,
    t1 = Infinity;
  for (const [p, v, half] of [
    [dx * b.cos - dz * b.sin, d.x * b.cos - d.z * b.sin, b.w / 2 + pad],
    [dx * b.sin + dz * b.cos, d.x * b.sin + d.z * b.cos, b.d / 2 + pad],
    [o.y - b.y - b.h / 2, d.y, b.h / 2 + pad],
  ]) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(p) > half) return Infinity;
      continue;
    }
    const a = (-half - p) / v,
      c = (half - p) / v;
    t0 = Math.max(t0, Math.min(a, c));
    t1 = Math.min(t1, Math.max(a, c));
  }
  // Below every slope of its top as well.
  for (let i = 1; i < (b.profile?.length ?? 0); i++) {
    const [u0, a] = b.profile![i - 1],
      [u1, c] = b.profile![i],
      long = Math.hypot(u1 - u0, c - a),
      nu = (c - a) / long,
      ny = (u1 - u0) / long,
      over =
        (dx * b.cos - dz * b.sin - u0) * nu + (o.y - b.y - b.h + a) * ny - pad,
      away = (d.x * b.cos - d.z * b.sin) * nu + d.y * ny;
    if (away > 1e-9) t1 = Math.min(t1, -over / away);
    else if (away < -1e-9) t0 = Math.max(t0, -over / away);
    else if (over > 0) return Infinity;
  }
  return t0 <= t1 && t1 > 0 ? Math.max(0, t0) : Infinity;
}

/** The same for what stands on a roof, which only matters above its eaves. */
export function strikeFittings(
  b: Box,
  roof: Roof,
  o: Point,
  d: Point,
  reach: number,
  pad: number,
) {
  let best = Infinity;
  if (Math.max(o.y, o.y + d.y * reach) + pad > b.y + b.h)
    for (const f of roof.fittings) best = Math.min(best, strike(f, o, d, pad));
  return best;
}

/** Puts things on the roof of `b`, in its own frame and from its floor up. */
export function fitter(b: Box, floor: number) {
  const fittings: Fitting[] = [];
  function put(
    u: number,
    v: number,
    w: number,
    d: number,
    top: number,
    bottom = -0.3,
    flat = false,
  ) {
    fittings.push({
      ...solidBox(
        b.x + u * b.cos + v * b.sin,
        floor + bottom,
        b.z - u * b.sin + v * b.cos,
        w,
        top - bottom,
        d,
        b.yaw,
      ),
      flat,
    });
  }
  /** The walls round the edge. */
  function parapet(w: number, d: number, high: number, thick = 0.17) {
    for (const s of [-1, 1]) {
      put(0, (s * d) / 2, w + thick, thick, high);
      put((s * w) / 2, 0, thick, d + thick, high);
    }
  }
  return { fittings, put, parapet };
}

type Visit = (
  x: number,
  z: number,
  r: number,
  fn: (b: Box, roof: Roof) => void,
) => void;

export function createRoofs(visit: Visit) {
  return {
    under(x: number, z: number, feet: number, r = 0): Top | null {
      let best: Top | null = null;
      const consider = (b: Box, y: number, flat: boolean) => {
        // Feet climb a slope that skids only come down on.
        if (
          y <= feet + (b.profile && r ? FOOTHOLD : SLACK) &&
          y > (best?.y ?? -Infinity) &&
          gap(b, x, z) <= r
        )
          best = { y, flat };
      };
      visit(x, z, r, (b, roof) => {
        consider(b, b.profile ? topAt(b, x, z) : roof.y, roof.flat);
        for (const f of roof.fittings) consider(f, f.y + f.h, !!f.flat);
      });
      return best;
    },
    blocked(x: number, z: number, r: number, feet: number) {
      let hit = false;
      visit(x, z, r, (b, roof) => {
        hit ||=
          (feet < topAt(b, x, z) - (b.profile ? FOOTHOLD : SLACK) &&
            feet + TALL > b.y &&
            gap(b, x, z) < r) ||
          roof.fittings.some(
            (f) =>
              feet < f.y + f.h - SLACK && feet + TALL > f.y && gap(f, x, z) < r,
          );
      });
      return hit;
    },
  };
}
