// Parked cars live in the same list as the ones in Fort, so they can be
// bumped, entered and driven away. Only nearby bays need a physical car.
import { distanceOut, FOOTPATH, isOpen } from "../world/open/geo.ts";
import { inGrounds } from "../world/open/landmarks.ts";
import { hash } from "../world/open/scatter.ts";
import { localStreet, atCrossing } from "../world/open/streets.ts";
import { groundAt } from "../world/open/tile.ts";
import { repair } from "./damage.ts";
import type { FareStop, Street } from "../types/streets.ts";
import type { OpenWorld, Streets } from "../types/open-world.ts";
import type { Point, TrafficEntry, Vehicle, XZ } from "../types/vehicles.ts";

/** A place to park at the kerb. */
interface Bay extends Point {
  yaw: number;
  pitch: number;
}
/**
 * A place in an auto-rickshaw rank rather than at the kerb. Without a height
 * the auto settles on whatever slope is there.
 */
export interface RankBay extends XZ {
  yaw: number;
  y?: number;
  pitch?: number;
  /** Painted green, rather than black. */
  green?: boolean;
}
type Place = Omit<Bay, "y" | "pitch"> &
  Omit<RankBay, "x" | "z" | "yaw"> & { rank?: boolean };

const span = 128;
const distance = (a: XZ, b: XZ) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

/** Where an auto's three tyres rest on sloping ground. */
function settle(
  tile: Parameters<typeof groundAt>[0],
  { x, z, yaw }: RankBay,
): { y: number; pitch: number; roll: number } {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const level = (u: number, v: number) =>
    groundAt(tile, x + u * c + v * s, z - u * s + v * c);
  const left = level(-0.669, 0.803),
    right = level(0.669, 0.803),
    back = (left + right) / 2,
    front = level(0, -1.09);
  return {
    y: front + ((back - front) * 1.09) / 1.893,
    pitch: Math.atan2(front - back, 1.893),
    roll: Math.atan2(right - left, 1.338),
  };
}

// Lay out both kerbs once, leaving the intersections, hailed taxi stops
// and the tight bends clear. The nose on the left kerb follows the road.
export function parkingBays(streets: Streets, stops: FareStop[]): Bay[] {
  const reserved: Map<Street | undefined, FareStop[]> = new Map();
  for (const stop of stops) {
    if (!reserved.has(stop.street)) reserved.set(stop.street, []);
    reserved.get(stop.street)!.push(stop);
  }
  const bays: Bay[] = [];
  for (const street of streets.streets) {
    if (!localStreet(street) || street.core) continue;
    const keep = reserved.get(street) ?? [];
    for (let k = 0, s = 18; s < street.length - 16; k++, s += 9) {
      if (atCrossing(street, s, 6)) continue;
      for (const side of [-1, 1]) {
        if (hash(street.id, k, side * 9137) > 0.62) continue;
        const p = streets.along(street, s);
        const offset = side * (street.half - 1.12);
        const x = p.x - offset * p.dz,
          z = p.z + offset * p.dx;
        if (!isOpen(x, z) || distanceOut(x, z) < 18 || inGrounds(x, z, 4))
          continue;
        if (keep.some((q) => distance(q, { x, z }) < 10 ** 2)) continue;
        if (
          [-6, 0, 6].some((d) =>
            streets.paved(x + d * p.dx, z + d * p.dz, street, FOOTPATH + 2.5),
          )
        )
          continue;
        const dx = -side * p.dx,
          dz = -side * p.dz;
        // Check tyre clearance and grade at both bumpers.
        const end = (d: number) => {
          const on = streets.surfaceAt(x + d * dx, z + d * dz);
          return on?.street === street &&
            !on.kerb &&
            on.edge > FOOTPATH + 0.98 &&
            on.edge < FOOTPATH + 1.32
            ? on.y
            : NaN;
        };
        const front = end(2.4),
          back = end(-2.4);
        if (!Number.isFinite(end(0))) continue;
        if (!(
          Math.abs(front - back) < 0.34 &&
          Math.abs((front + back) / 2 - p.y) < 0.055
        ))
          continue;
        bays.push({
          x,
          z,
          y: p.y,
          yaw: Math.atan2(-dx, -dz),
          pitch: Math.atan2(front - back, 4.8),
        });
      }
    }
  }
  return bays;
}

export function createStreetParking(
  open: Pick<OpenWorld, "streets" | "covers" | "streamer" | "clear">,
  stops: FareStop[],
  cars: Vehicle[],
  make: (i: number, rank: RankBay | null) => Vehicle,
  low = false,
  ranks: RankBay[] = [],
) {
  const cells: Map<string, Place[]> = new Map(),
    occupied: Map<Place, Vehicle> = new Map(),
    spare: Vehicle[] = [],
    // Autos kept for the next rank, by colour.
    black: Vehicle[] = [],
    green: Vehicle[] = [];
  const pool = (b: Place) => (!b.rank ? spare : b.green ? green : black);
  const range = low ? 88 : 118,
    limit = low ? 12 : 24;
  const places: Place[] = [
    ...parkingBays(open.streets, stops),
    ...ranks.map((r) => ({ ...r, rank: true })),
  ];
  for (const b of places) {
    const key = Math.floor(b.x / span) + "_" + Math.floor(b.z / span);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(b);
  }
  let last: (XZ & { loading: boolean }) | null = null,
    created = 0;
  function retire(bay: Place) {
    const car = occupied.get(bay)!;
    occupied.delete(bay);
    cars.splice(cars.indexOf(car), 1);
    car.visible = false;
    car.position.y = -1000;
    repair(car);
    delete car.userData.physics;
    pool(bay).push(car);
  }
  function update(p: XZ, active: Vehicle | null, movers: TrafficEntry[]) {
    if (last && distance(last, p) < 16 && !last.loading) return;
    last = { x: p.x, z: p.z, loading: false };
    // Hold a car the player took, even if it is miles from its original bay.
    // When the pool fills up, prefer a nearby gap over a distant parked car.
    const distant: { bay: Place; d: number }[] = [];
    for (const [bay, car] of occupied) {
      if (car === active) continue;
      const d = distance(car.position, p);
      if (d > (range + 30) ** 2) retire(bay);
      else if (d > (range * 0.8) ** 2) distant.push({ bay, d });
    }
    if (!open.covers(p.x, p.z)) return;
    distant.sort((a, b) => a.d - b.d);
    const candidates: Place[] = [];
    const cx = Math.floor(p.x / span),
      cz = Math.floor(p.z / span);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++) {
        for (const b of cells.get(i + "_" + j) ?? []) {
          const d = distance(b, p);
          if (d < range ** 2 && d > 5 ** 2 && !occupied.has(b))
            candidates.push(b);
        }
      }
    candidates.sort((a, b) => distance(a, p) - distance(b, p));
    for (const b of candidates) {
      if (
        occupied.size >= limit &&
        (!distant.length || distance(b, p) > (range * 0.55) ** 2)
      )
        break;
      const tile = open.streamer.tileAt(b.x, b.z);
      if (!tile?.ready) {
        if (open.streamer.has(b.x, b.z)) last.loading = true;
        continue;
      }
      if (
        (b.y !== undefined &&
          Math.abs(groundAt(tile, b.x, b.z) - b.y) > 0.35) ||
        !open.clear(b, 1, true) ||
        cars.some((c) => distance(c.position, b) < (b.rank ? 9 : 36)) ||
        movers.some(
          (m) => m.live !== false && distance(m.root.position, b) < 25,
        )
      )
        continue;
      if (occupied.size >= limit) retire(distant.pop()!.bay);
      const car = pool(b).pop() ?? make(created++, b.rank ? b : null);
      const {
        y,
        pitch = 0,
        roll,
      } = b.y === undefined ? settle(tile, b) : { ...b, y: b.y, roll: 0 };
      car.position.set(b.x, y + 0.015, b.z);
      car.rotation.set(pitch, b.yaw, roll, "YXZ");
      car.visible = true;
      cars.push(car);
      occupied.set(b, car);
    }
  }
  /** Every bay empty; the next update parks cars around the player again. */
  function reset() {
    for (const bay of occupied.keys()) retire(bay);
    last = null;
  }
  return { update, reset };
}
