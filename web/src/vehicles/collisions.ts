// Collision queries for driven vehicles.
//
// makeRoadClear({ cars, traffic, canMove, ... }) -> roadClear(car, next)
//
//   roadClear(car, next)              boolean: may `car`, oriented by its
//                                     current quaternion, stand at `next`?
//   roadClear.depths(car, next)       { solid, vehicles } overlap depths (m,
//                                     summed over samples / cars; 0 when
//                                     clear). physics.ts lets a trapped car
//                                     move only where `solid` does not grow
//                                     and `vehicles` grows at most slowly, so
//                                     it can squeeze out from between traffic
//                                     and a wall but never into a building.
//   roadClear.penetration(car, next)  solid + vehicles, for simpler callers.
//   roadClear.point(x, z, r, y)       boolean: is a disc clear of static
//                                     geometry at height y?
//   roadClear.solid(car, next)        boolean: static geometry only (no
//                                     vehicles). physics.ts and the contact
//                                     solver use it to tell a wall from a car.
//   roadClear.smash(car, next, v)     break the furniture a car moving at v
//                                     is about to hit; the velocity it has
//                                     left, or null when nothing gave. The
//                                     `smash` option, as given.
//
// The car is a capsule: a centre segment of +-userData.half along its local
// Z axis with a radius. Static geometry (buildings, posts, map edges) comes
// from world.ts canMove(point, radius), sampled along the segment; other
// vehicles are capsules too, so car-vs-car is segment-to-segment distance.
//
//   cars     array of Object3D (parked/player cars; may include `car`)
//   traffic  array of { root, live?, half? } (street-traffic.ts entries)
//   canMove  ({x,z}, r) => boolean
//   canStand ({x,z,y}, r) => boolean, optional: the same for someone on
//            foot. A car knocked onto a footpath, where it can't normally
//            go, then finds its way back to the road and not into a wall.
//   radius   static clearance radius (default 0.96, as main.ts used)
//   carRadius  per-car capsule radius (default 0.935: two cars 1.87 apart,
//              as main.ts used)

const SAMPLE = 0.6; // max spacing of static samples along the car axis (m)
// Depth search stays at r >= 0: canMove-style tests are only guaranteed to
// be monotonic in r there (a negative radius flips thin posts inside out).
const MIN_R = 0;

// Unit forward axis of an Object3D's local +Z on the ground plane.
function axisOf(o: Vehicle, out: XZ) {
  const q = o.quaternion;
  let x = 2 * (q.x * q.z + q.w * q.y),
    z = 1 - 2 * (q.x * q.x + q.y * q.y);
  const l = Math.hypot(x, z) || 1;
  out.x = x / l;
  out.z = z / l;
  return out;
}

function pointSeg2(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  const vx = bx - ax,
    vz = bz - az,
    l2 = vx * vx + vz * vz;
  const t = l2
    ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2))
    : 0;
  const dx = px - ax - t * vx,
    dz = pz - az - t * vz;
  return dx * dx + dz * dz;
}

const cross = (ax: number, az: number, bx: number, bz: number) =>
  ax * bz - az * bx;

// Distance between segments a0-a1 and b0-b1 in the XZ plane.
export function segmentDistance(
  a0x: number,
  a0z: number,
  a1x: number,
  a1z: number,
  b0x: number,
  b0z: number,
  b1x: number,
  b1z: number,
) {
  const rx = a1x - a0x,
    rz = a1z - a0z,
    sx = b1x - b0x,
    sz = b1z - b0z,
    d = cross(rx, rz, sx, sz);
  if (d) {
    const qx = b0x - a0x,
      qz = b0z - a0z,
      t = cross(qx, qz, sx, sz) / d,
      u = cross(qx, qz, rx, rz) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.sqrt(
    Math.min(
      pointSeg2(a0x, a0z, b0x, b0z, b1x, b1z),
      pointSeg2(a1x, a1z, b0x, b0z, b1x, b1z),
      pointSeg2(b0x, b0z, a0x, a0z, a1x, a1z),
      pointSeg2(b1x, b1z, a0x, a0z, a1x, a1z),
    ),
  );
}

import type {
  Point,
  RoadClear,
  TrafficEntry,
  Vehicle,
  XZ,
} from "../types/vehicles.ts";

/** May a disc of radius r stand here? */
type Stand = (q: XZ & Partial<Point>, r: number) => boolean;
export interface RoadOptions {
  cars?: Vehicle[];
  traffic?: TrafficEntry[];
  canMove: Stand;
  canStand?: Stand | null;
  radius?: number;
  carRadius?: number;
  smash?: RoadClear["smash"];
}

export function makeRoadClear({
  cars = [],
  traffic = [],
  canMove,
  canStand = null,
  radius = 0.96,
  carRadius = 0.935,
  smash = undefined,
}: RoadOptions) {
  const ax = { x: 0, z: 0 },
    bx = { x: 0, z: 0 },
    pt = { x: 0, y: 0, z: 0 };
  function width(o: Vehicle, solid = false) {
    const u = o.userData;
    if (u?.model) return u.halfWidth;
    if (u?.bike) return solid ? 0.42 : 0.413;
    return solid ? radius : carRadius;
  }

  function samples(car: Vehicle, next: Point, fn: (q: XZ) => boolean | void) {
    axisOf(car, ax);
    pt.y = next.y ?? 0;
    const half = car.userData?.half ?? 1.19;
    const n = Math.max(2, Math.ceil((2 * half) / SAMPLE)) + 1;
    for (let i = 0; i < n; i++) {
      const t = -1 + (2 * i) / (n - 1);
      pt.x = next.x + ax.x * half * t;
      pt.z = next.z + ax.z * half * t;
      if (fn(pt) === false) return false;
    }
    return true;
  }

  // Calls fn(overlapDepth) for every vehicle overlapping the capsule.
  function vehicles(
    car: Vehicle,
    next: Point,
    fn: (depth: number) => boolean | void,
  ) {
    axisOf(car, ax);
    const half = car.userData?.half ?? 1.19;
    const a0x = next.x - ax.x * half,
      a0z = next.z - ax.z * half,
      a1x = next.x + ax.x * half,
      a1z = next.z + ax.z * half;
    const check = (o: Vehicle, oHalf?: number) => {
      if (!o || o === car || o.visible === false) return true;
      const p = o.position;
      if (Math.abs(p.y - (next.y ?? p.y)) > 4) return true; // parked off-map
      const h = o.userData?.half ?? oHalf ?? 1.19;
      const reach = width(car)! + width(o)!;
      const lim = half + h + reach;
      if ((p.x - next.x) ** 2 + (p.z - next.z) ** 2 > lim * lim) return true;
      axisOf(o, bx);
      const d = segmentDistance(
        a0x,
        a0z,
        a1x,
        a1z,
        p.x - bx.x * h,
        p.z - bx.z * h,
        p.x + bx.x * h,
        p.z + bx.z * h,
      );
      return d >= reach || fn(reach - d) !== false;
    };
    for (const o of cars) if (!check(o)) return false;
    for (const t of traffic)
      if (t && t.live !== false && !check(t.root, t.half)) return false;
    return true;
  }

  function roadClear(car: Vehicle, next: Point) {
    return (
      samples(car, next, (q) => canMove(q, width(car, true)!)) &&
      vehicles(car, next, () => false)
    );
  }

  // Static geometry at a single point (physics/terrain.ts traces it).
  roadClear.point = (x: number, z: number, r: number, y = 0) =>
    (canStand ?? canMove)({ x, z, y }, r);
  roadClear.solid = (car: Vehicle, next: Point) =>
    samples(car, next, (q) => canMove(q, width(car, true)!));

  // Largest r in [MIN_R, radius] with canMove(q, r), by bisection.
  function clearance(q: XZ, radius: number, canMove: Stand) {
    if (canMove(q, radius)) return radius;
    if (!canMove(q, MIN_R)) return MIN_R - 0.5; // centre inside: saturate
    let lo = MIN_R,
      hi = radius;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      if (canMove(q, mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  roadClear.depths = (car: Vehicle, next: Point) => {
    const size = width(car, true)!;
    let solid = 0,
      cars = 0;
    samples(car, next, (q) => {
      solid += size - clearance(q, size, canMove);
      if (canStand) solid += size - clearance(q, size, canStand);
    });
    vehicles(car, next, (d) => {
      cars += d;
    });
    return { solid, vehicles: cars };
  };
  roadClear.penetration = (car: Vehicle, next: Point) => {
    const d = roadClear.depths(car, next);
    return d.solid + d.vehicles;
  };

  roadClear.smash = smash;
  return roadClear;
}
