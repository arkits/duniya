// Parked cars live in the same list as the ones in Fort, so they can be
// bumped, entered and driven away. Only nearby bays need a physical car. Which
// model stands in a bay is fixed, so those further off are drawn as one batch
// per model, and the real ones take their places unnoticed.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { distanceOut, FOOTPATH, isOpen } from "../world/open/geo.ts";
import { inGrounds } from "../world/open/landmarks.ts";
import { atDriveway } from "../world/open/petrol.ts";
import { hash } from "../world/open/scatter.ts";
import { localStreet, atCrossing } from "../world/open/streets.ts";
import { groundAt } from "../world/open/tile.ts";
import { repair } from "./damage.ts";
import { vehicleSight } from "./far-vehicle.ts";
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
  Omit<RankBay, "x" | "z" | "yaw"> & {
    rank?: boolean;
    kind: number;
    /** Where the car goes. Null if nothing fits there after all. */
    stand?: Matrix4 | null;
  };

const span = 128; // m a side of the cells that bays are looked up in
const STEP = 16; // m the player moves before anything changes
const JUMP = 100; // m: the player did not drive there
const AT_ONCE = 45; // m within which a car can't wait for its turn
const LOOKS = 40; // bays to check for room in one frame
const ROOM = 1.5; // times further off a real car has to be to give up its
// place in the pool to a nearer bay
// m round a bay's middle that a car takes, across and along: nobody may stand
// there when it arrives
const ACROSS = 1.1,
  ALONG = 2.5;
const ONE: [number] = [1];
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
        if (atDriveway(x, z)) continue;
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

/** Pure: one of `shares` by its share of the whole; `roll` is from 0 to 1. */
export function pickKind(shares: readonly number[], roll: number) {
  let left = roll * shares.reduce((a, b) => a + b, 0);
  const at = shares.findIndex((share) => (left -= share) < 0);
  return at < 0 ? shares.length - 1 : at;
}

/** Pure: those of `places` that a car fits in next to the ones before it. */
function apart(places: Place[]) {
  const size = 6,
    taken: Map<string, Place[]> = new Map();
  return places.filter((b) => {
    const cx = Math.floor(b.x / size),
      cz = Math.floor(b.z / size);
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cz - 1; j <= cz + 1; j++)
        for (const o of taken.get(i + "_" + j) ?? [])
          if (distance(o, b) < (b.rank && o.rank ? 3 : size) ** 2) return false;
    const key = cx + "_" + cz;
    if (!taken.has(key)) taken.set(key, []);
    taken.get(key)!.push(b);
    return true;
  });
}

/**
 * @param make a car of one kind: an index into `shares`, or past its end a
 *   black auto and then a green one, for the ranks
 */
export function createStreetParking(
  open: Pick<OpenWorld, "streets" | "covers" | "streamer" | "clear">,
  stops: FareStop[],
  cars: Vehicle[],
  make: (kind: number, rank: boolean) => Vehicle,
  {
    low = false,
    ranks = [],
    reserved = [],
    shares = ONE,
    far,
  }: {
    low?: boolean;
    ranks?: RankBay[];
    /** Hand-placed queue of a particular model, e.g. the CSMT taxis. */
    reserved?: (Bay & { kind: number })[];
    /** How common each kind of car is at the kerb. */
    shares?: readonly number[];
    /** Draw cars of a kind at these places, until called again. */
    far?: (kind: number, places: Matrix4[]) => void;
  } = {},
) {
  const kinds = shares.length + 2,
    cells: Map<string, Place[]> = new Map(),
    occupied: Map<Place, Vehicle> = new Map(),
    // Bays the player turned up in. They stay empty until out of sight.
    empty: Set<Place> = new Set(),
    spare: Vehicle[][] = Array.from({ length: kinds }, () => []);
  const range = low ? 88 : 118,
    limit = low ? 12 : 24,
    sight = far ? vehicleSight() : range;
  const places = apart([
    // Autos first: their ranks are laid out by hand.
    ...ranks.map((r) => ({
      ...r,
      rank: true,
      kind: shares.length + (r.green ? 1 : 0),
    })),
    ...reserved.map((b) => ({ ...b })),
    ...parkingBays(open.streets, stops).map((b) => ({
      ...b,
      kind: pickKind(
        shares,
        hash(Math.round(b.x * 10), Math.round(b.z * 10), 4813),
      ),
    })),
  ]);
  for (const b of places) {
    const key = Math.floor(b.x / span) + "_" + Math.floor(b.z / span);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(b);
  }
  let last: XZ | null = null,
    wait = Infinity; // frames until it is worth another look
  const where = new Vector3(),
    turn = new Quaternion(),
    angles = new Euler(),
    size = new Vector3(1, 1, 1);
  function retire(bay: Place) {
    const car = occupied.get(bay)!;
    occupied.delete(bay);
    cars.splice(cars.indexOf(car), 1);
    car.visible = false;
    car.position.y = -1000;
    repair(car);
    delete car.userData.physics;
    spare[bay.kind].push(car);
  }
  /** Whether there is room in a bay, for good. The map has to be there. */
  function standIn(b: Place, tile: Parameters<typeof groundAt>[0]) {
    if (
      (b.y !== undefined && Math.abs(groundAt(tile, b.x, b.z) - b.y) > 0.35) ||
      !open.clear(b, 1, true)
    )
      return null;
    const {
      y,
      pitch = 0,
      roll,
    } = b.y === undefined ? settle(tile, b) : { ...b, y: b.y, roll: 0 };
    return new Matrix4().compose(
      where.set(b.x, y + 0.015, b.z),
      turn.setFromEuler(angles.set(pitch, b.yaw, roll, "YXZ")),
      size,
    );
  }
  /** Whether someone at `p` stands where a car in this bay would go. */
  function inTheWay(b: Place, p: XZ, driving: boolean) {
    const dx = p.x - b.x,
      dz = p.z - b.z,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      // A car of their own needs as much room again.
      margin = driving ? ALONG : 0.5;
    return (
      Math.abs(dx * c - dz * s) < ACROSS + margin &&
      Math.abs(dx * s + dz * c) < ALONG + margin
    );
  }
  function park(b: Place) {
    const car = spare[b.kind].pop() ?? make(b.kind, !!b.rank);
    car.position.setFromMatrixPosition(b.stand!);
    car.rotation.setFromRotationMatrix(b.stand!, "YXZ");
    car.visible = true;
    cars.push(car);
    occupied.set(b, car);
  }
  function update(p: XZ, active: Vehicle | null, movers: TrafficEntry[]) {
    const moved = last ? distance(last, p) : Infinity;
    if (moved < STEP ** 2 && --wait > 0) return;
    // Nobody sees cars arrive where the player has only just appeared.
    const jump = moved > JUMP ** 2;
    if (moved >= STEP ** 2) last = { x: p.x, z: p.z };
    wait = Infinity;
    for (const b of empty)
      if (jump || distance(b, p) > sight ** 2) empty.delete(b);
    // Hold a car the player took, even if it is miles from its original bay.
    // When the pool fills up, prefer a nearby gap over a distant parked car.
    const distant: { bay: Place; d: number }[] = [],
      freed: Place[] = [];
    for (const [bay, car] of occupied) {
      if (car === active) continue;
      const d = distance(car.position, p);
      if (d > (range + 30) ** 2) retire(bay);
      // One that has been pushed out of its bay stays as it was left, until
      // it is well down the street.
      else if (d > (range * 0.8) ** 2 || distance(car.position, bay) < 0.1)
        distant.push({ bay, d });
    }
    distant.sort((a, b) => a.d - b.d);
    const inSight: Place[] = [],
      candidates: { b: Place; d: number }[] = [];
    const reach = Math.ceil(sight / span),
      cx = Math.floor(p.x / span),
      cz = Math.floor(p.z / span);
    let looks = jump ? Infinity : LOOKS;
    for (let i = cx - reach; i <= cx + reach; i++)
      for (let j = cz - reach; j <= cz + reach; j++)
        for (const b of cells.get(i + "_" + j) ?? []) {
          const d = distance(b, p);
          if (d > sight ** 2 || occupied.has(b) || empty.has(b)) continue;
          if (b.stand === undefined) {
            const tile = open.streamer.tileAt(b.x, b.z);
            if (!tile?.ready) {
              if (open.streamer.has(b.x, b.z)) wait = Math.min(wait, 10);
              continue;
            }
            if (looks-- <= 0) {
              wait = 1;
              continue;
            }
            b.stand = standIn(b, tile);
          }
          if (!b.stand) continue;
          // Not even a stand-in may be drawn around the player.
          if (inTheWay(b, p, false)) {
            empty.add(b);
            continue;
          }
          // Somebody else's car, left in this one's place.
          if (cars.some((c) => distance(c.position, b) < (b.rank ? 4 : 25)))
            continue;
          inSight.push(b);
          if (d < range ** 2) candidates.push({ b, d });
        }
    if (open.covers(p.x, p.z)) {
      candidates.sort((a, b) => a.d - b.d);
      let made = 0;
      for (const { b, d } of candidates) {
        // A full pool takes a nearer bay over the furthest car in it.
        if (
          occupied.size >= limit &&
          (!distant.length || distant.at(-1)!.d < ROOM ** 2 * d)
        )
          break;
        // Its stand-in shows until whatever is in the way has moved on.
        if (
          inTheWay(b, p, !!active) ||
          movers.some(
            (m) => m.live !== false && distance(m.root.position, b) < 25,
          )
        ) {
          wait = Math.min(wait, 10);
          continue;
        }
        // A new car takes a moment to put together. Where a batch shows one
        // already, it can wait for the next frame.
        if (!jump && far && d > AT_ONCE ** 2 && made++) {
          wait = 1;
          break;
        }
        if (occupied.size >= limit) {
          const { bay } = distant.pop()!;
          retire(bay);
          freed.push(bay);
        }
        park(b);
      }
    }
    if (!far) return;
    const shown: Matrix4[][] = Array.from({ length: kinds }, () => []);
    // A car given up for a nearer one is drawn in the batch from now on.
    for (const b of [...inSight, ...freed])
      if (!occupied.has(b) && distance(b, p) < sight ** 2)
        shown[b.kind].push(b.stand!);
    shown.forEach((list, kind) => far(kind, list));
  }
  /** Every bay empty; the next update parks cars around the player again. */
  function reset() {
    for (const bay of occupied.keys()) retire(bay);
    empty.clear();
    last = null;
  }
  return { update, reset };
}
