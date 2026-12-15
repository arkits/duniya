// Parked cars live in the same list as the ones in Fort, so they can be
// bumped, entered and driven away. Only nearby bays need a physical car.
import { distanceOut, FOOTPATH, isOpen } from "../world/open/geo.js";
import { inGrounds } from "../world/open/landmarks.js";
import { hash } from "../world/open/scatter.js";
import { groundAt } from "../world/open/tile.js";
import { repair } from "./damage.js";

const raised =
  /flyover|bridge|connector|elevated|tunnel|subway|skywalk|coastal road|expressway/i;
const span = 128;
export const parkingStreet = (s) => s.class < 2 && !raised.test(s.name);
const distance = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

// Lay out both kerbs once, leaving the intersections, hailed taxi stops
// and the tight bends clear. The nose on the left kerb follows the road.
export function parkingBays(streets, stops) {
  const reserved = new Map();
  for (const stop of stops) {
    if (!reserved.has(stop.street)) reserved.set(stop.street, []);
    reserved.get(stop.street).push(stop);
  }
  const bays = [];
  for (const street of streets.streets) {
    if (!parkingStreet(street)) continue;
    const keep = reserved.get(street) ?? [];
    for (let k = 0, s = 18; s < street.length - 16; k++, s += 9) {
      for (const side of [-1, 1]) {
        if (hash(street.id, k, side * 9137) > 0.45) continue;
        const p = streets.along(street, s);
        const offset = side * (street.half - 1.12);
        const x = p.x - offset * p.dz,
          z = p.z + offset * p.dx;
        if (!isOpen(x, z) || distanceOut(x, z) < 45 || inGrounds(x, z, 4))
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
        const end = (d) => {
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

export function createStreetParking(open, stops, cars, make, low = false) {
  const cells = new Map(),
    occupied = new Map(),
    spare = [];
  const range = low ? 88 : 118,
    limit = low ? 12 : 24;
  for (const b of parkingBays(open.streets, stops)) {
    const key = Math.floor(b.x / span) + "_" + Math.floor(b.z / span);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(b);
  }
  let last = null,
    created = 0;
  function retire(bay) {
    const car = occupied.get(bay);
    occupied.delete(bay);
    cars.splice(cars.indexOf(car), 1);
    car.visible = false;
    car.position.y = -1000;
    repair(car);
    delete car.userData.physics;
    spare.push(car);
  }
  function update(p, active, movers) {
    if (last && distance(last, p) < 16 && !last.loading) return;
    last = { x: p.x, z: p.z, loading: false };
    // Hold a car the player took, even if it is miles from its original bay.
    // When the pool fills up, prefer a nearby gap over a distant parked car.
    const distant = [];
    for (const [bay, car] of occupied) {
      if (car === active) continue;
      const d = distance(car.position, p);
      if (d > (range + 30) ** 2) retire(bay);
      else if (d > (range * 0.8) ** 2) distant.push({ bay, d });
    }
    if (!open.covers(p.x, p.z)) return;
    distant.sort((a, b) => a.d - b.d);
    const candidates = [];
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
        Math.abs(groundAt(tile, b.x, b.z) - b.y) > 0.35 ||
        !open.clear(b, 1, true) ||
        cars.some((c) => distance(c.position, b) < 36) ||
        movers.some(
          (m) => m.live !== false && distance(m.root.position, b) < 25,
        )
      )
        continue;
      if (occupied.size >= limit) retire(distant.pop().bay);
      const car = spare.pop() ?? make(created++);
      car.position.set(b.x, b.y + 0.015, b.z);
      car.rotation.set(b.pitch, b.yaw, 0, "YXZ");
      car.visible = true;
      cars.push(car);
      occupied.set(b, car);
    }
  }
  return { update };
}
