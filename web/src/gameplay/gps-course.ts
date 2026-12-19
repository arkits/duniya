// The way to the point picked on the city map: which streets, where to turn
// and how far along it the player is. Plain data, no three.js.
//
//   const planner = createPlanner({ streets, city })
//   const course = planner.plan(player, target)
//   follow(course, player, s)   -> { s, off } metres along it and beside it
//   nextTurn(course, s)         -> { s, angle, street } or undefined
import { AVENUES, FORT, STREETS } from "../world/fort-plan.ts";
import type { Streets } from "../types/open-world.ts";
import type { FareStop } from "../types/streets.ts";
import type { Street } from "../types/streets.ts";
import type { XZ } from "../types/vehicles.ts";
import type { createFareMap } from "./fare-map.ts";

/** Somewhere on a street, as fare-map.ts takes it. */
export type Stop = XZ & Partial<FareStop>;
export interface Turn {
  /** m along the course. */
  s: number;
  /** How far round, in radians. To the right is positive. */
  angle: number;
  /** The one it leads into, where that has a name. */
  street: string;
}
interface CoursePoint extends XZ {
  /** Unknown in the Fort, which is flat. */
  y?: number;
  street?: Street;
  s: number; // m from the start
}
export interface Course {
  points: CoursePoint[];
  length: number;
  turns: Turn[];
}

const SPAN = 12; // m either side of a corner its angle is taken over
const BEND = 0.52; // radians: less than this is straight on
const AHEAD = 260; // m along the course the player is looked for
const BEHIND = 80;

export const inFort = ({ x, z }: XZ) =>
  x > FORT.x0 && x < FORT.x1 && z > FORT.z0 && z < FORT.z1;
const closest = (list: number[], v: number) =>
  list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** The index of the stretch that holds a point `s` along. */
function stretch({ points }: Course, s: number) {
  let lo = 0,
    hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].s <= s) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The point `s` metres along, with the direction of travel there. */
export function pointAt(course: Course, s: number) {
  s = Math.max(0, Math.min(course.length, s));
  const k = stretch(course, s),
    a = course.points[k],
    b = course.points[k + 1],
    l = b.s - a.s,
    t = (s - a.s) / l,
    street = b.street ?? a.street;
  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    y:
      a.y === undefined || b.y === undefined
        ? (a.y ?? b.y)
        : a.y + (b.y - a.y) * t,
    dx: (b.x - a.x) / l,
    dz: (b.z - a.z) / l,
    street,
  };
}

/** The same point over in the left lane, clear of whatever stands midway. */
export function laneAt(course: Course, s: number) {
  const p = pointAt(course, s),
    { core = 0, half = 8, span = false } = p.street ?? {},
    // Beside the piers of a flyover overhead, or the median of the sea link.
    off = core || span ? (core + half) / 2 : half * 0.4;
  return { ...p, x: p.x + p.dz * off, z: p.z - p.dx * off };
}

/**
 * The nearest point of the course to the player, close to where they last were
 * on it: it may pass the same place twice.
 */
export function follow(course: Course, at: XZ, last = 0) {
  const { points } = course;
  let s = last,
    off = Infinity;
  for (
    let k = stretch(course, Math.max(0, last - BEHIND));
    k + 1 < points.length && points[k].s <= last + AHEAD;
    k++
  ) {
    const a = points[k],
      b = points[k + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      t = Math.max(
        0,
        Math.min(
          1,
          ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz),
        ),
      ),
      d = Math.hypot(a.x + dx * t - at.x, a.z + dz * t - at.z);
    if (d < off) {
      off = d;
      s = a.s + (b.s - a.s) * t;
    }
  }
  return { s, off };
}

/** The next corner to take from `s`, kept up until it has been taken. */
export const nextTurn = ({ turns }: Course, s: number) =>
  turns.find((turn) => turn.s > s - 2);

export function createPlanner({
  streets,
  city,
}: {
  streets: Pick<Streets, "along" | "streets" | "ways">;
  city: Pick<ReturnType<typeof createFareMap>, "route" | "locate">;
}) {
  const byId = new Map(streets.streets.map((street) => [street.id, street]));

  /** The nearest place on a street, or null out of reach of any. */
  function snap(at: XZ & { y?: number }): Stop | null {
    if (inFort(at)) {
      const x = closest(AVENUES, at.x),
        z = closest(STREETS, at.z);
      return Math.abs(at.x - x) <= Math.abs(at.z - z)
        ? { x, z: at.z, open: false }
        : { x: Math.max(AVENUES[0], at.x), z, open: false };
    }
    const place = city.locate(at, 4000);
    if (!place) return null;
    const { x, y, z } = streets.along(place.street, place.s);
    return { ...place, x, y, z, open: true };
  }

  /** Whether more than one way leads on from where two streets join. */
  function junction(a?: Street, b?: Street) {
    if (!a || !b) return true; // the Fort turns only at its crossings
    const node = [a.a, a.b].find((n) => n === b.a || n === b.b);
    return node !== undefined && streets.ways(node).length > 2;
  }

  function turnsOf(course: Course) {
    const turns: Turn[] = [],
      { points, length } = course;
    for (let k = 1; k < points.length - 1; k++) {
      const before = points[k],
        after = points[k + 1];
      // The last point of a street is also the first of the next.
      if (before.street === after.street && before.street) continue;
      if (!junction(before.street, after.street)) continue;
      const { s } = before;
      if (s < 4 || s > length - 4) continue;
      const a = pointAt(course, s - SPAN),
        b = pointAt(course, s + SPAN),
        ux = before.x - a.x,
        uz = before.z - a.z,
        vx = b.x - before.x,
        vz = b.z - before.z,
        angle = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
      if (Math.abs(angle) < BEND) continue;
      const last = turns.at(-1),
        street = after.street?.name ?? "";
      // Both halves of one corner, where streets meet a few metres apart.
      if (last && s - last.s < SPAN && last.angle * angle > 0) {
        last.street = street || last.street;
        continue;
      }
      turns.push({ s, angle, street });
    }
    return turns;
  }

  function plan(from: XZ & { y?: number }, to: Stop): Course | null {
    const start = snap(from);
    if (!start) return null;
    const points: CoursePoint[] = [];
    for (const [x, z, y, id] of city.route(start, to).pts) {
      const street = id === undefined ? undefined : byId.get(id),
        last = points.at(-1),
        step = last ? Math.hypot(x - last.x, z - last.z) : 0;
      if (last && step < 0.05) {
        // Keep the one that knows more about where it is.
        last.y ??= y;
        last.street ??= street;
        continue;
      }
      points.push({ x, z, y, street, s: last ? last.s + step : 0 });
    }
    // Already there: something to point along all the same.
    if (points.length < 2) {
      const [p] = points;
      points.push({ ...p, z: p.z + 0.1, s: 0.1 });
    }
    const course: Course = {
      points,
      length: points.at(-1)!.s,
      turns: [],
    };
    course.turns = turnsOf(course);
    return course;
  }

  return { snap, plan };
}
