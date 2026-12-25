// The ways that trains run: for every service one leg out and one back, as
// points every couple of metres, with its stations, its speed limits and the
// streets it crosses. rail-net.ts has the tracks. No three.js.
//
// Trains keep left, as the traffic does: up a line on its left-hand track and
// back on the other. Where one turns round it stays on the track it came in on
// and changes over just outside the station.
import { csmt, trackAt } from "./csmt-layout.ts";
import { FIRST } from "./rail-line.ts";
import {
  FAN,
  PITCH,
  frameOf,
  pointAt,
  railNet,
  slotAt,
  type Line,
} from "./rail-net.ts";
import { LAST, lineAt } from "./rail-track.ts";
import { SERVICES, type Service } from "./rail-services.ts";
import type { Point } from "../../types/vehicles.ts";

export const STEP = 2; // m between the points of a leg
export const COACH = 19.45; // m from one coach to the next
export const COACHES = 4;
export const TRAIN = COACH * COACHES;
const SWING = 3; // points of a line that a change of track takes
export const TOP = 20; // m/s, about 70 km/h
const SIDEWAYS = 1.1, // m/s², what a bend may push with
  EASE = 0.75; // m/s² that the limits are braked to with

export interface Stop {
  name: string;
  /** m along the leg of the middle of a train that stands there. */
  s: number;
  /** Which side the platform is on for those who look ahead. */
  side: -1 | 1;
}
export interface Leg {
  service: Service;
  id: number;
  /** The one that the train goes on along when it turns round. */
  back: Leg;
  n: number;
  length: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  /** Sideways slope, up to the right. */
  tilt: Float32Array;
  /** m/s at each point, low enough to brake for the bends ahead. */
  limit: Float32Array;
  stops: Stop[];
  /** m along it up to which, and from which on, it shares track with `back`. */
  first: number;
  last: number;
}

/** Where a leg runs `off` metres to the right of its line. */
function along(line: Line, u: number, off: number): [Point, number] {
  const f = frameOf(line, u, off);
  // Past Bandra it is the hand-laid track (rail-track.ts), straight from one
  // point to the next.
  if (f.z > FIRST && f.z < LAST) {
    const mid = frameOf(line, u, 0),
      at = lineAt(mid.z);
    if (at && Math.abs(at.x - mid.x) < 4) {
      const l = Math.hypot(1, at.slope),
        // Its line runs to larger z, and so does the net's there.
        way = Math.sign(f.dz) || 1;
      return [
        {
          x: at.x - (off * way) / l,
          y: at.y,
          z: mid.z + (off * way * at.slope) / l,
        },
        0,
      ];
    }
  }
  const i = Math.min(line.n - 1, Math.round(u));
  return [f, line.tilt[i]];
}

type Way = { p: Point; tilt: number }[];
/** The way from `from` to `to` in points of a line, changing over at `swap`. */
function run(
  line: Line,
  from: number,
  to: number,
  slot: (u: number) => number,
): Way {
  const way = Math.sign(to - from),
    out: Way = [];
  for (let u = from; (to - u) * way >= 0; u += 0.2 * way) {
    const [p, tilt] = along(line, u, slot(u));
    out.push({ p, tilt: tilt * way });
  }
  return out;
}

const eased = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};
/** On slot 0 before `at`, and on slot -1 from three points later. */
const swing = (at: number) => (u: number) =>
  slotAt(0) - PITCH * eased((u - at) / SWING);

function makeLeg(service: Service, id: number, way: Way): Leg {
  // Evenly spaced, and without the kinks where one track runs into another.
  const s = [0];
  for (let i = 1; i < way.length; i++)
    s.push(
      s[i - 1] +
        Math.hypot(way[i].p.x - way[i - 1].p.x, way[i].p.z - way[i - 1].p.z),
    );
  const length = Math.floor(s.at(-1)! / STEP) * STEP,
    n = length / STEP + 1;
  const raw = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let k = 0, i = 0; k < n; k++) {
    while (i < way.length - 2 && s[i + 1] < k * STEP) i++;
    const t = Math.min(1, (k * STEP - s[i]) / (s[i + 1] - s[i] || 1)),
      [a, b] = [way[i], way[i + 1]];
    raw[0][k] = a.p.x + (b.p.x - a.p.x) * t;
    raw[1][k] = a.p.y + (b.p.y - a.p.y) * t;
    raw[2][k] = a.p.z + (b.p.z - a.p.z) * t;
    raw[3][k] = a.tilt + (b.tilt - a.tilt) * t;
  }
  const [x, y, z, tilt] = raw.map((list, j) => {
    const wide = j % 2 ? 4 : 1;
    return list.map((_, k) => {
      const w = Math.min(wide, k, n - 1 - k);
      let sum = 0;
      for (let d = -w; d <= w; d++) sum += list[k + d];
      return sum / (2 * w + 1);
    });
  });
  const limit = new Float32Array(n).fill(TOP);
  const SPAN = 5; // points either way that a bend is measured over
  for (let k = SPAN; k < n - SPAN; k++) {
    const turn = Math.abs(
      Math.atan2(
        (x[k] - x[k - SPAN]) * (z[k + SPAN] - z[k]) -
          (z[k] - z[k - SPAN]) * (x[k + SPAN] - x[k]),
        (x[k] - x[k - SPAN]) * (x[k + SPAN] - x[k]) +
          (z[k] - z[k - SPAN]) * (z[k + SPAN] - z[k]),
      ),
    );
    const most = Math.max(
      5,
      Math.sqrt((SIDEWAYS * SPAN * STEP) / (turn || 1e-6)),
    );
    // For as long as any part of the train is in it.
    const reach = Math.ceil(TRAIN / 2 / STEP);
    for (let j = Math.max(0, k - reach); j <= Math.min(n - 1, k + reach); j++)
      limit[j] = Math.min(limit[j], most);
  }
  for (let k = n - 2; k >= 0; k--)
    limit[k] = Math.min(
      limit[k],
      Math.sqrt(limit[k + 1] ** 2 + 2 * EASE * STEP),
    );
  return {
    service,
    id,
    back: null!,
    n,
    length,
    x,
    y,
    z,
    tilt,
    limit,
    stops: [],
    first: 0,
    last: length,
  };
}

/** m along a leg of the place on it that is nearest to a point. */
export function project(leg: Leg, x: number, z: number, from = 0, to = leg.n) {
  let best = from,
    least = Infinity;
  for (let k = Math.max(0, from); k < Math.min(leg.n, to); k++) {
    const d = (leg.x[k] - x) ** 2 + (leg.z[k] - z) ** 2;
    if (d < least) [least, best] = [d, k];
  }
  // Between it and the next.
  const i = Math.min(leg.n - 2, Math.max(0, best - 1)),
    j = Math.min(leg.n - 1, best + 1),
    dx = leg.x[j] - leg.x[i],
    dz = leg.z[j] - leg.z[i],
    t = ((x - leg.x[i]) * dx + (z - leg.z[i]) * dz) / (dx * dx + dz * dz || 1);
  return {
    s: (i + Math.min(1, Math.max(0, t)) * (j - i)) * STEP,
    d: Math.sqrt(least),
  };
}

function plan(service: Service, id: number): [Leg, Leg] {
  const calls = railNet.data.stations.filter(([name]) =>
      service.stations.some((s) => s.name === name),
    ),
    line = railNet.lines[calls.find(([, , from]) => from >= 0)![1]],
    built = calls.filter(([, , from]) => from >= 0),
    order = built.slice().sort((a, b) => a[2] - b[2]),
    terminus = service.id === "main";
  const [head, tail] = [order[0], order.at(-1)!];
  // Where a train changes over: as scripts/mumbai/rail-net.mjs laid it.
  const near = terminus ? 9 : head[3] + 3,
    far = tail[2] - 6;
  const middle = ([, , from, to]: (typeof order)[number]) =>
    pointAt(line, (line.s[from] + line.s[to]) / 2);
  // Out: along rising points, which is what keeps left on slot -1.
  const room = (TRAIN / 2 + 6) / 10,
    start = terminus ? 0 : middle(head) - room,
    stop = middle(tail) + room;
  // The tracks of the terminus stand further apart (offsetOf in rail-net.ts).
  const spread = (u: number) =>
    terminus ? 1 + (FAN.pitch / PITCH - 1) * eased(1 - u / FAN.points) : 1;
  const out = run(line, start, stop, (u) => swing(near)(u) * spread(u)),
    home = run(
      line,
      stop,
      start,
      (u) => (u > far + SWING ? slotAt(-1) : swing(far)(u)) * spread(u),
    );
  if (terminus) {
    // On through the throat of the station to the buffers (csmt.ts).
    const inside: Way = [];
    for (let u = -245; u <= -35.5; u += 2)
      inside.push({
        p: {
          x: csmt.x - trackAt(2, u),
          y: csmt.level + 0.17,
          z: csmt.z + u,
        },
        tilt: 0,
      });
    home.push(...inside.slice(1));
    out.unshift(...inside.slice(1).reverse());
  }
  const legs = [out, home].map((way, i) =>
    makeLeg(service, id * 2 + i, way),
  ) as [Leg, Leg];
  const [a, b] = legs;
  a.back = b;
  b.back = a;
  for (const [i, leg] of legs.entries()) {
    for (const [name, , from, to] of order) {
      const last = i ? head[0] : tail[0],
        // On the track that it came in on, at either end of the line.
        slot =
          name === head[0] && !terminus ? 0 : name === tail[0] ? -1 : i - 1,
        [p] = along(line, middle([name, 0, from, to]), slotAt(slot)),
        at = project(leg, p.x, p.z);
      leg.stops.push({
        name,
        s: name === last && !terminus ? Math.min(at.s, leg.length) : at.s,
        // Slot -1 has its platform on the left of the line, slot 0 on the right.
        side: ((slot ? -1 : 1) * (i ? -1 : 1)) as -1 | 1,
      });
    }
    if (terminus) {
      const p = project(leg, csmt.x - trackAt(2, -76), csmt.z - 76);
      // The platform is to the east of the track.
      leg.stops.push({ name: "CSMT", s: p.s, side: i ? -1 : 1 });
    }
    leg.stops.sort((p, q) => p.s - q.s);
  }
  // Shared with the other leg until it has changed over.
  const spot = (leg: Leg, u: number, slot: number) => {
    const [p] = along(line, u, slotAt(slot));
    return project(leg, p.x, p.z).s;
  };
  a.first = spot(a, near + SWING, -1);
  b.last = spot(b, near, 0);
  a.last = spot(a, far + SWING, -1);
  b.first = spot(b, far, 0);
  return legs;
}

export const legs: Leg[] = SERVICES.flatMap(plan);

/** Writes where a leg is at `s` into `p`. Runs straight on past its ends. */
export function legAt(leg: Leg, s: number, p: Point) {
  const k = Math.min(leg.n - 2, Math.max(0, Math.floor(s / STEP))),
    t = s / STEP - k;
  p.x = leg.x[k] + (leg.x[k + 1] - leg.x[k]) * t;
  p.y = leg.y[k] + (leg.y[k + 1] - leg.y[k]) * t;
  p.z = leg.z[k] + (leg.z[k + 1] - leg.z[k]) * t;
  return p;
}
export const limitAt = (leg: Leg, s: number) =>
  leg.limit[Math.min(leg.n - 1, Math.max(0, Math.round(s / STEP)))];
export const tiltAt = (leg: Leg, s: number) =>
  leg.tilt[Math.min(leg.n - 1, Math.max(0, Math.round(s / STEP)))];
