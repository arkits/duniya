// How a patrol SUV finds the player: along the streets, which in the Fort are
// the same as anywhere. Plain data, no three.js.
//
//   const route = createPursuitRoute({ streets, covers })
//   route.aim(car, target, dt)   -> { x, z, final, speed } for steerKeys()
//   route.spawns(pos, ready)     -> [{ x, z, yaw }] on the streets around
import { TILE, tileKey } from "../world/open/geo.ts";
import { createStreetGraph } from "../world/open/street-graph.ts";
import type { Leg, StreetPoint } from "../types/streets.ts";
import type { XZ } from "../types/vehicles.ts";
import type { Aim, Cop, RoutePoint, Stance } from "../types/people.ts";
import type { OpenWorld } from "../types/open-world.ts";

const PACE = [18, 24, 30]; // m/s by street class
const CLOSE = 22; // m at which a van drives straight at the player
const REPLAN = 0.5; // s between searches
const GRIP = 7; // m/s² a van may corner at
const BRAKE = 6; // m/s² it plans to slow at
const STEP = 5; // m between points of a planned route
const PULL = 25; // m it takes to change lanes
const dist = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
/** Without a height it is on the ground. */
type Spot = XZ & { y?: number };
/** Not one on a flyover and the other under it. */
const level = (a: Spot, b: Spot) =>
  a.y === undefined || b.y === undefined || Math.abs(a.y - b.y) < 3.5;

export function createPursuitRoute({
  streets,
  covers,
}: Pick<OpenWorld, "streets" | "covers">) {
  const { locate, search } = createStreetGraph(streets);

  /** Points along a route with the speed each can be taken at. */
  function plan(from: Spot, to: Spot) {
    const a = locate(from),
      b = locate(to);
    if (!a || !b) return null;
    const legs = search(a, b);
    if (!legs) return null;
    const points: RoutePoint[] = [];
    // Under a flyover they keep left of its ramps and piers, and pull over to
    // there on the way to one.
    const lane = (leg?: Leg) =>
      leg?.street.core ? (leg.street.core + leg.street.half) / 2 : 0;
    const put = (x: number, z: number, v: number) =>
      points.push({ x, z, v, d: 0 });
    legs.forEach((leg, i) => {
      const { street, from: s0, to: s1 } = leg,
        long = Math.abs(s1 - s0),
        n = Math.max(1, Math.round(long / STEP)),
        v = PACE[street.class],
        most = street.deck ? 0 : street.half - 2,
        ease = (other: Leg | undefined, d: number) =>
          Math.min(most, lane(other)) * Math.max(0, 1 - d / PULL);
      for (let k = points.length ? 1 : 0; k <= n; k++) {
        const q = streets.along(
            street,
            s0 + ((s1 - s0) * k) / n,
            {} as StreetPoint,
          ),
          d = (long * k) / n,
          off =
            -Math.sign(s1 - s0) *
            (lane(leg) ||
              Math.max(ease(legs[i - 1], d), ease(legs[i + 1], long - d))),
          x = q.x - q.dz * off,
          z = q.z + q.dx * off,
          last = points.at(-1);
        // From one lane to the other across a junction.
        const gaps = last ? Math.ceil(dist(last, { x, z }) / (STEP * 1.6)) : 1;
        for (let m = 1; m < gaps; m++)
          put(
            last!.x + ((x - last!.x) * m) / gaps,
            last!.z + ((z - last!.z) * m) / gaps,
            v,
          );
        put(x, z, v);
      }
    });
    for (let k = 1; k < points.length; k++)
      points[k].d = points[k - 1].d + dist(points[k], points[k - 1]);
    // Corner speed from the bend over a car length or two either side.
    for (let k = 2; k < points.length - 2; k++) {
      const [p, q, r] = [points[k - 2], points[k], points[k + 2]],
        turn =
          Math.atan2(r.x - q.x, r.z - q.z) - Math.atan2(q.x - p.x, q.z - p.z),
        bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))),
        radius = dist(p, r) / 2 / Math.max(0.01, bend);
      q.v = Math.min(q.v, Math.max(6.5, Math.sqrt(GRIP * radius)));
    }
    for (let k = points.length - 2; k >= 0; k--)
      points[k].v = Math.min(
        points[k].v,
        Math.sqrt(
          points[k + 1].v ** 2 + 2 * BRAKE * (points[k + 1].d - points[k].d),
        ),
      );
    return { points, at: 0 };
  }

  /** Follow the streets from the van to `target`. */
  function follow(car: Cop, target: Spot, dt: number): Aim {
    const q = car.root.position;
    let r = car.route;
    if (!r || (r.age += dt) > REPLAN || dist(r.target, target) > 60)
      // Spread the vans' searches over different frames. No way there is an
      // answer too: the search that finds none is the longest of all.
      r = car.route = {
        ...(plan(q, target) ?? { points: [], at: 0 }),
        age: Math.random() * 0.1,
        target: { x: target.x, z: target.z },
      };
    const { points } = r;
    if (!points.length) return { x: target.x, z: target.z, final: true };
    while (
      r.at + 1 < points.length &&
      dist(q, points[r.at + 1]) <= dist(q, points[r.at])
    )
      r.at++;
    const here = points[r.at],
      end = points.at(-1)!,
      reach = 7 + (car.speed > 0 ? car.speed : 0) * 0.55;
    // The end of the road: the player is off it, so drive straight at them.
    if (end.d - here.d < 8 && dist(q, end) < 14 && level(q, target))
      return { x: target.x, z: target.z, final: true };
    let k = r.at;
    while (k + 1 < points.length && points[k].d < here.d + reach) k++;
    return { x: points[k].x, z: points[k].z, final: false, speed: here.v };
  }

  return {
    plan,
    aim(car: Cop, target: Spot, dt: number): Aim {
      const q = car.root.position;
      return dist(q, target) < CLOSE && level(q, target)
        ? { x: target.x, z: target.z, final: true }
        : follow(car, target, dt);
    },
    /** Street points within a tile or so, facing the player. */
    spawns(
      pos: XZ,
      ready: (x: number, z: number) => boolean = (_x, _z) => true,
    ): Stance[] {
      const list: Stance[] = [],
        cx = Math.floor(pos.x / TILE),
        cz = Math.floor(pos.z / TILE);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const { street, k } of [
            ...streets.inTile(tileKey(cx + i, cz + j)),
            ...streets.decksIn(tileKey(cx + i, cz + j)),
            ...streets.fortIn(tileKey(cx + i, cz + j)),
          ]) {
            const x = street.x[k],
              z = street.z[k];
            if (!street.fort && (!covers(x, z) || !ready(x, z))) continue;
            let dx = street.x[k + 1] - x,
              dz = street.z[k + 1] - z;
            if (dx * (pos.x - x) + dz * (pos.z - z) < 0) [dx, dz] = [-dx, -dz];
            const stance: Stance = { x, z, yaw: Math.atan2(-dx, -dz) };
            if (street.deck) stance.y = street.y[k];
            list.push(stance);
          }
      return list;
    },
  };
}
