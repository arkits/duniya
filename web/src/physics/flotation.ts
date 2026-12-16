// Vehicles in water. A closed car rides at first on the air in its cabin, then
// fills through its sills, goes down by the end with the engine in it and
// comes to rest on the bed. The contact solver (solver.ts) moves it as a loose
// body; this adds what the water does to one.
//
//   lifted(depth, data)       share of its weight the water carries
//   soakEngine(root, h, wet)  stall it, put out its fire, let it dry out
//   createFlotation(sea)      .hold(root, hull, size, h, origin) per substep
//
// On root.userData:
//   flood    0..1, how full of water it is
//   soaked   s of drying before the engine would turn over again
//   afloat   { lift, depth } while the water or the air under a quay has it

import { clearFire, engineAt } from "../vehicles/fire.ts";
import { rollShape } from "./hull.ts";
import { G } from "./rigid.ts";
import type { Hull } from "./hull.ts";
import type { Vehicle, VehicleData, XZ } from "../types/vehicles.ts";

const DRAFT = 0.62; // m of water that carries an empty car
const SPARE = 1.45; // times its weight that a dry cabin could hold up
const STEEL = 0.12; // share of the weight that the bare metal displaces
const SILL = 0.3; // m above the road at which water starts to come in
const LEAK = 0.032, // share of the cabin filled per second while it floats
  POUR = 0.17; // and more once it is under
const STALL = 0.6; // s with the engine under water before it dies
const DRY = 4; // s in the air before it runs again

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** Nothing that holds air: it goes straight down. */
const open = (u: VehicleData) => !!(u.bike || u.auto || u.riderPose);

function buoyed(depth: number, flood: number, u: VehicleData) {
  if (depth <= 0) return 0;
  return (
    Math.min(u.bike ? 0 : SPARE, depth / DRAFT) * (1 - flood) +
    STEEL * clamp(depth / 1.2)
  );
}
export const lifted = (depth: number, u: VehicleData) =>
  buoyed(depth, u.flood ?? 0, u);

/** The cabin fills. `depth` is the water over the road beneath it. */
export function fill(u: VehicleData, depth: number, h: number) {
  if (depth <= SILL) {
    if (u.flood) u.flood = Math.max(0, u.flood - 0.04 * h);
    return;
  }
  const under = clamp((depth - SILL) / 1.4);
  u.flood = clamp(
    (u.flood ?? 0) + (LEAK + POUR * under * under) * (open(u) ? 5 : 1) * h,
  );
}

const spot = { x: 0, y: 0, z: 0 };
/** Height above the road and distance behind the middle of the engine. */
export function engineSpot(root: Vehicle) {
  engineAt(root, spot as Parameters<typeof engineAt>[1]);
  if (root.userData.riderPose === "tractor") spot.y += 0.4;
  return spot;
}
export function soakEngine(root: Vehicle, h: number, wet: boolean) {
  const u = root.userData;
  if (u.bicycle || u.riderPose === "cart") return;
  if (!wet) {
    if (u.soaked) u.soaked = Math.max(0, u.soaked - h);
    return;
  }
  if (u.fire && !u.fire.blown) clearFire(root);
  const t = u.soaked ?? 0;
  u.soaked = t + h > STALL ? STALL + DRY : t + h;
}
export const stalled = (u: VehicleData) => (u.soaked ?? 0) > STALL;

interface Sea {
  /** The moving surface, or null where there is no water. */
  height(x: number, z: number): number | null;
  /** Something broke the surface. */
  enter(x: number, z: number, mass: number, speed: number, r: number): void;
}

const CORNERS = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
const t = { x: 0, y: 0, z: 0 },
  c = { x: 0, y: 0, z: 0 },
  v = { x: 0, y: 0, z: 0 },
  w = { x: 0, y: 0, z: 0 },
  q = { x: 0, y: 0, z: 0, w: 1 },
  at = { x: 0, y: 0, z: 0 },
  j = { x: 0, y: 0, z: 0 };

/** A body's axes in the world: right, up and back. */
function axes() {
  const { x, y, z, w: s } = q;
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + s * z), 2 * (x * z - s * y)],
    [2 * (x * y - s * z), 1 - 2 * (x * x + z * z), 2 * (y * z + s * x)],
    [2 * (x * z + s * y), 2 * (y * z - s * x), 1 - 2 * (x * x + y * y)],
  ];
}

export function createFlotation(sea: Sea) {
  /**
   * One substep of water on a loose vehicle. Returns the share of its weight
   * that is carried, 0 in the dry.
   */
  function hold(
    root: Vehicle,
    { rb }: Pick<Hull, "rb">,
    { mass, half, radius }: { mass: number; half: number; radius: number },
    h: number,
    origin: XZ,
  ) {
    const u = root.userData,
      { w: wide, H } = rollShape(root),
      long = 0.8 * (half + radius);
    rb.translation(t);
    rb.worldCom(c);
    const level = sea.height(c.x + origin.x, c.z + origin.z);
    const reach = half + radius + H;
    if (level === null || Math.min(t.y, c.y) - reach > level) {
      if (u.afloat) u.afloat.lift = u.afloat.depth = 0;
      return 0;
    }
    rb.rotation(q);
    rb.linvel(v);
    rb.angvel(w);
    const [right, up, back] = axes();
    const flood = u.flood ?? 0,
      share = mass / CORNERS.length,
      rear = engineSpot(root).z > 0 ? -1 : 1;
    let lift = 0,
      wet = 0,
      deep = 0;
    for (const [sx, sz] of CORNERS) {
      const lx = sx * wide * 0.8,
        lz = sz * long;
      const surface =
        sea.height(
          t.x + right[0] * lx + back[0] * lz + origin.x,
          t.z + right[2] * lx + back[2] * lz + origin.z,
        ) ?? level;
      // Water over this corner, whichever way up it is.
      const foot = t.y + right[1] * lx + back[1] * lz,
        depth = surface - Math.min(foot, foot + up[1] * H);
      deep += depth / CORNERS.length;
      if (depth <= 0) continue;
      // The end with the engine fills first.
      const full = clamp(1.5 * flood - (sz * rear < 0 ? 0 : 0.5));
      const carry = buoyed(depth, full, u),
        under = clamp(depth / H);
      lift += carry / CORNERS.length;
      wet += under / CORNERS.length;
      // Pushed at the middle of what is under water: past the waterline the
      // air left beneath the roof keeps it the right way up.
      const ly = H * (0.15 + 0.6 * under);
      at.x = t.x + right[0] * lx + up[0] * ly + back[0] * lz;
      at.y = t.y + right[1] * lx + up[1] * ly + back[1] * lz;
      at.z = t.z + right[2] * lx + up[2] * ly + back[2] * lz;
      const rx = at.x - c.x,
        ry = at.y - c.y,
        rz = at.z - c.z;
      const vx = v.x + w.y * rz - w.z * ry,
        vy = v.y + w.z * rx - w.x * rz,
        vz = v.z + w.x * ry - w.y * rx;
      // Drag along each axis of the body: long and slim, broad and flat.
      const drag = (axis: number[], slow: number, fast: number) => {
        const s = vx * axis[0] + vy * axis[1] + vz * axis[2],
          k = (slow + fast * Math.abs(s)) * under * h;
        return (-s * k) / (1 + k);
      };
      const a = drag(right, 1.2, 0.8),
        b = drag(up, 2.4, 2.6),
        d = drag(back, 0.35, 0.22);
      j.x = share * (right[0] * a + up[0] * b + back[0] * d);
      j.y =
        share *
        (right[1] * a + up[1] * b + back[1] * d + Math.min(carry, 2) * G * h);
      j.z = share * (right[2] * a + up[2] * b + back[2] * d);
      rb.applyImpulseAtPoint(j, at, true);
    }
    const was = u.afloat;
    if (wet > 0 && (!was || was.lift === 0) && !u.tip) {
      const fall = Math.hypot(v.y, 0.4 * Math.hypot(v.x, v.z));
      if (fall > 0.8)
        sea.enter(c.x + origin.x, c.z + origin.z, 0.5 * mass, fall, 1.3);
    } else if (wet > 0 && !was && v.y < -1)
      sea.enter(c.x + origin.x, c.z + origin.z, 0.5 * mass, -v.y, 0.8);
    if (wet > 0 || was) {
      u.afloat ??= { lift: 0, depth: 0 };
      u.afloat.lift = lift;
      u.afloat.depth = Math.max(0, deep);
    }
    fill(u, deep, h);
    const e = engineSpot(root),
      ey = t.y + up[1] * e.y + back[1] * e.z;
    soakEngine(
      root,
      h,
      ey <
        (sea.height(
          c.x + back[0] * e.z + origin.x,
          c.z + back[2] * e.z + origin.z,
        ) ?? -Infinity),
    );
    return lift;
  }
  return { hold };
}
export type Flotation = ReturnType<typeof createFlotation>;
