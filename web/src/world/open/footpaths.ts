// Walking routes along the footpaths of the streamed map. At a junction a
// walker follows the kerb round into the next street, so nobody has to cross
// the traffic. Plain data, no three.js.
//
// A route is { street, dir, side, s, off, via }: `side` is +1 or -1 across the
// street, `off` the distance from the kerb, `via` points still to pass on the
// way round a corner.
import { FOOTPATH } from "./geo.ts";
import type { Street, StreetPoint } from "../../types/streets.ts";
import type { PathRoute, Streets } from "../../types/open-world.ts";
import type { XZ } from "../../types/vehicles.ts";

const STEP = 9; // m between waypoints, short enough to follow a bend
const FULL = Math.PI * 2;

export function createFootpaths(streets: Streets) {
  const p = {} as StreetPoint;
  const at = (street: Street, side: number, s: number, off: number): XZ => {
    streets.along(street, s, p);
    const w = (street.half + off) * side;
    return { x: p.x - p.dz * w, z: p.z + p.dx * w };
  };

  // Where a footpath stops short of the streets that cross its end.
  const trims: Map<number, (number | null)[]> = new Map();
  function trim(street: Street, side: number) {
    const key = street.id * 2 + (side > 0 ? 1 : 0);
    let ends = trims.get(key);
    if (ends) return ends;
    const most = Math.min(40, street.length / 2);
    ends = [0, street.length].map((end) => {
      const inward = end ? -1 : 1;
      for (let d = 0; d < most; d += 1.5) {
        const q = at(street, side, end + inward * d, FOOTPATH / 2);
        if (!streets.paved(q.x, q.z, street, 1.2)) return end + inward * d;
      }
      return null; // under another street all the way
    });
    trims.set(key, ends);
    return ends;
  }

  const usable = (street: Street, side: number) => {
    const [a, b] = trim(street, side);
    return a != null && b != null && b - a > 2;
  };

  /** Streets leaving a node: { street, dir, angle } with dir outward. */
  function arms(node: number) {
    const list: { street: Street; dir: number; angle: number }[] = [];
    for (const street of streets.at(node))
      for (const dir of street.a === street.b
        ? [1, -1]
        : [street.a === node ? 1 : -1]) {
        streets.along(
          street,
          dir > 0 ? Math.min(5, street.length) : Math.max(0, street.length - 5),
          p,
        );
        list.push({ street, dir, angle: Math.atan2(p.dz * dir, p.dx * dir) });
      }
    return list;
  }

  /** Continue into the next street round the corner, or turn back. */
  function corner(r: PathRoute) {
    const node = r.dir > 0 ? r.street.b : r.street.a,
      all = arms(node),
      own = all.find((a) => a.street === r.street && a.dir === -r.dir),
      // Which way round the junction this footpath faces.
      turn = -r.side * r.dir;
    let next = null,
      least = Infinity;
    for (const a of all) {
      if (a === own) continue;
      const gap = ((((a.angle - own!.angle) * turn) % FULL) + FULL) % FULL;
      if (gap < least) [least, next] = [gap, a];
    }
    const side = next && -turn * next.dir,
      start =
        next && usable(next.street, side!)
          ? trim(next.street, side!)[next.dir > 0 ? 0 : 1]
          : null;
    if (start == null) {
      r.dir = -r.dir;
      return;
    }
    // Keep to the outside of the bend where the corner opens wide.
    if (least > Math.PI) {
      const [x, , z] = streets.nodes[node],
        reach = Math.max(r.street.half, next!.street.half) + r.off,
        from = own!.angle + (turn * Math.PI) / 2,
        sweep = least - Math.PI,
        n = Math.ceil(sweep / 0.6);
      for (let k = 1; k < n; k++) {
        const angle = from + (turn * sweep * k) / n;
        r.via.push({
          x: x + Math.cos(angle) * reach,
          z: z + Math.sin(angle) * reach,
        });
      }
    }
    Object.assign(r, { street: next!.street, dir: next!.dir, side, s: start });
    r.via.push(at(r.street, r.side, r.s, r.off));
  }

  return {
    trim,
    point: (r: PathRoute, s: number = r.s) => at(r.street, r.side, s, r.off),
    /** The next point to walk to. Advances the route. */
    next(r: PathRoute): XZ {
      if (!r.via.length) {
        const limit = trim(r.street, r.side)[r.dir > 0 ? 1 : 0] ?? r.s,
          s = r.s + r.dir * STEP;
        if ((limit - s) * r.dir > 0) r.s = s;
        else if ((limit - r.s) * r.dir > 1) r.s = limit;
        else corner(r);
        if (!r.via.length) return at(r.street, r.side, r.s, r.off);
      }
      return r.via.shift()!;
    },
    /** A route starting `s` along one side of a street, or null. */
    on(
      street: Street,
      s: number,
      side: number,
      off: number,
      dir: number,
    ): PathRoute | null {
      const [a, b] = trim(street, side);
      if (!usable(street, side) || b! - a! < 12) return null;
      return {
        street,
        dir,
        side,
        s: Math.max(a!, Math.min(b!, s)),
        off,
        via: [],
      };
    },
  };
}
