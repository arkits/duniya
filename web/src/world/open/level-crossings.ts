// Where streets cross the lines that trains run on: gates, when they close, and
// how far a driver is from one. No three.js, so traffic and the tests share it.
import { BED, railNet } from "./rail-net.ts";
import { railAt } from "./rail-track.ts";
import { atGrade } from "./streets.ts";
import { legs, project, TRAIN, type Leg } from "./train-routes.ts";
import type { Trains } from "./train-sim.ts";
import type { Streets } from "../../types/open-world.ts";
import type { Street } from "../../types/streets.ts";

const MARGIN = 3.4, // m from the ballast to a gate
  WARNING = 15, // s before a train that the gates begin to close
  LONGEST = 210, // m, however fast it comes
  FALL = 4.5, // s that a boom takes
  LAMPS = 3; // s that the lamps flash before it moves

export interface Gate {
  x: number;
  y: number;
  z: number;
  /** Of the way that those who wait at it look. */
  dx: number;
  dz: number;
  street: Street;
  /** Along the street, for those it stops. */
  dir: 1 | -1;
  /** m along the street where they stop. */
  stop: number;
  /** m that its boom reaches across. */
  reach: number;
  crossing: Crossing;
  /** Someone drove through it: s until it is mended. */
  broken: number;
}
export interface Crossing {
  id: number;
  x: number;
  y: number;
  z: number;
  gates: Gate[];
  /** Where each of the legs goes over it. */
  at: { leg: Leg; from: number; to: number }[];
  closed: boolean;
  /** s since the lamps came on. */
  warned: number;
  /** 0 up, 1 down. */
  boom: number;
}

function overRails(x: number, z: number, y: number) {
  const bed = railNet.bedAt(x, z, 0.3);
  return (
    (!!bed && Math.abs(bed.y - BED.top - y) < 2.5) || railAt(x, z) !== null
  );
}

export function createCrossings(
  streets: Pick<Streets, "streets" | "along" | "surfaceAt">,
) {
  const all: Crossing[] = [],
    byStreet = new Map<Street, Gate[]>();
  // Every service leg, thinned out, to tell which rails trains use.
  const near = (x: number, z: number, reach: number) =>
    legs
      .map((leg) => ({ leg, ...project(leg, x, z) }))
      .filter((p) => p.d < reach);

  interface Span {
    street: Street;
    from: number;
    to: number;
  }
  const spans: Span[] = [];
  const p = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
  for (const street of streets.streets) {
    if (!atGrade(street)) continue;
    let run: Span | null = null;
    for (let s = 0; s <= street.length + 0.5; s += 0.5) {
      const { x, y, z, dx, dz } = streets.along(
          street,
          Math.min(s, street.length),
          p as never,
        ),
        hit = [-1, -0.5, 0, 0.5, 1].some((side) =>
          overRails(
            x - dz * street.half * side,
            z + dx * street.half * side,
            y,
          ),
        );
      if (hit) {
        if (!run) spans.push((run = { street, from: s, to: s }));
        run.to = Math.min(s, street.length);
      } else if (run && s - run.to > 2 * MARGIN + 6) run = null;
    }
  }
  for (const span of spans) {
    const { street, from, to } = span;
    // Only those that a train really goes over.
    let used = false;
    for (let s = from; s <= to && !used; s += 2) {
      const { x, z } = streets.along(street, s, p as never);
      used = near(x, z, 2.5).length > 0;
    }
    if (!used) continue;
    const mid = streets.along(street, (from + to) / 2, p as never),
      here = { x: mid.x, y: mid.y, z: mid.z };
    let crossing = all.find((c) => Math.hypot(c.x - here.x, c.z - here.z) < 38);
    if (!crossing) {
      crossing = {
        id: all.length,
        ...here,
        gates: [],
        at: [],
        closed: false,
        warned: 0,
        boom: 0,
      };
      all.push(crossing);
    }
    const c = crossing;
    for (let s = from; s <= to; s += 1) {
      const { x, z } = streets.along(street, s, p as never);
      for (const hit of near(x, z, 2.5)) {
        const known = c.at.find((a) => a.leg === hit.leg);
        if (!known) c.at.push({ leg: hit.leg, from: hit.s, to: hit.s });
        else {
          known.from = Math.min(known.from, hit.s);
          known.to = Math.max(known.to, hit.s);
        }
      }
    }
    for (const dir of [1, -1] as const) {
      const stop = dir > 0 ? from - MARGIN : to + MARGIN;
      // The street begins on the rails: those on the way out are not stopped.
      if (stop < 4 || stop > street.length - 4) continue;
      const { x, y, z, dx, dz } = streets.along(street, stop, p as never),
        off = -(street.half + 0.55) * dir,
        gate: Gate = {
          x: x - dz * off,
          y,
          z: z + dx * off,
          dx: dx * dir,
          dz: dz * dir,
          street,
          dir,
          stop: stop - 1.2 * dir,
          reach: Math.min(8, street.half + 0.35),
          crossing: c,
          broken: 0,
        };
      gate.y = streets.surfaceAt(gate.x, gate.z)?.y ?? y;
      c.gates.push(gate);
      byStreet.set(street, [...(byStreet.get(street) ?? []), gate]);
    }
  }
  const crossings = all.filter((c) => c.gates.length);
  for (const [id, c] of crossings.entries()) c.id = id;

  /** Is a train coming, or on it? */
  function due(c: Crossing, trains: Trains["trains"]) {
    for (const { leg, from, to } of c.at)
      for (const t of trains) {
        if (t.leg !== leg) continue;
        const nose = t.s + TRAIN / 2;
        if (t.s - TRAIN / 2 > to + 3 || nose < from - LONGEST) continue;
        if (nose > from - 3) return true;
        const stop = leg.stops[t.next],
          // It calls at a station first.
          calls = !t.driven && stop && stop.s + TRAIN / 2 < from,
          waits = t.v < 0.3 && t.dwell > 7;
        if (calls ? t.dwell <= 7 && t.dwell > 0 : !waits)
          if (from - nose < Math.max(t.v, 5) * WARNING) return true;
      }
    return false;
  }

  return {
    crossings,
    step(dt: number, trains: Trains["trains"]) {
      for (const c of crossings) {
        c.closed = due(c, trains);
        c.warned = c.closed ? c.warned + dt : 0;
        const down = c.closed && c.warned > LAMPS;
        c.boom = Math.min(
          1,
          Math.max(0, c.boom + ((down ? 1 : -1) * dt) / FALL),
        );
        for (const g of c.gates)
          if (!c.boom) g.broken = Math.max(0, g.broken - dt);
      }
    },
    /** The closed gate ahead of someone at `s`, or null. */
    ahead(street: Street, dir: number, s: number) {
      let found: Gate | null = null,
        best = Infinity;
      for (const g of byStreet.get(street) ?? []) {
        if (g.dir !== dir || !g.crossing.closed) continue;
        const left = (g.stop - s) * dir;
        if (left > 0 && left < best) [found, best] = [g, left];
      }
      return found;
    },
    nearest(x: number, z: number, reach: number) {
      let best: Crossing | null = null;
      for (const c of crossings) {
        const d = Math.hypot(c.x - x, c.z - z);
        if (d < reach) [best, reach] = [c, d];
      }
      return best;
    },
  };
}
export type Crossings = ReturnType<typeof createCrossings>;
