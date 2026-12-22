// The flyovers of the streamed map, which carry one street over another: their
// measures, and what of them is solid. Ramps are filled in up to where there is
// headroom beneath. From there box girders run from pier to pier. deck-mesh.ts
// draws them.
import { FILL, PARAPET } from "./streets.ts";
import { solidBox } from "./solid-box.ts";
import type { Box, LampPost, Streets } from "../../types/open-world.ts";
import type { Street, StreetPoint } from "../../types/streets.ts";

export const WALL = 1.05; // m, the height of a parapet
const THICK = 0.3; // m, and how thick it is
export const DROP = 0.08; // m to the street below from which there is one
export const GIRDER = 1.35; // m from the road to the underside of a girder
export const PIER = { along: 1.5, across: 2.4 },
  PLINTH = { along: 2.3, across: 3.2 }; // the kerbed block it stands on
/** m from a deck to the concrete its lamps stand on. */
export const PARAPET_TOP = 0.84;
const LAMPS = 32; // m between pairs of lamp posts
export const SINK = 1; // m that what stands on the ground goes into it

export type Vec = [x: number, y: number, z: number];

/** A cut through a flyover. */
export interface Cut extends StreetPoint {
  s: number;
  floor: number; // the street below
}

/** A flyover at a distance along it, with the street under it. */
export function cutAt(streets: Streets, street: Street, s: number): Cut {
  const p = streets.along(street, s) as Cut;
  p.s = s;
  // Looks the way the road does on average, for its sides to bend smoothly.
  const a = streets.along(street, s - 4),
    b = streets.along(street, s + 4),
    l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  p.dx = (b.x - a.x) / l;
  p.dz = (b.z - a.z) / l;
  p.floor = streets.surfaceAt(p.x, p.z)?.y ?? p.y;
  return p;
}
/** A place beside the middle of a cut: `off` m to the right, `lift` m up. */
export const beside = (c: Cut, off: number, y: number): Vec => [
  c.x - c.dz * off,
  y,
  c.z + c.dx * off,
];

/** m from the road to the underside. Less where a girder meets its ramp. */
export const depthAt = (c: Cut) =>
  Math.max(0.6, Math.min(GIRDER, c.y - c.floor - 2.95));

const spans = new WeakMap<Street, ReturnType<typeof measure>>();
function measure(streets: Streets, street: Street) {
  /** Where the road first gets that high, coming from either end. */
  const first = (high: number, from: number, to: number) => {
    const way = Math.sign(to - from),
      short = (s: number) => {
        const c = cutAt(streets, street, s);
        return c.y - c.floor < high;
      };
    let s = from;
    while ((to - s) * way > 0 && short(s)) s += way;
    let back = s - way;
    for (let k = 0; k < 8; k++) {
      const mid = (s + back) / 2;
      if (short(mid)) back = mid;
      else s = mid;
    }
    return Math.max(0, Math.min(street.length, s));
  };
  const { length } = street,
    half = length / 2;
  return {
    /** Between these it has parapets, */
    from: first(DROP, 0, half),
    to: first(DROP, length, half),
    /** and between these it is open underneath. */
    rise: first(FILL, 0, half),
    fall: first(FILL, length, half),
  };
}
/** Where along a flyover its parts begin and end, in m. */
export function wallSpan(streets: Streets, street: Street) {
  let span = spans.get(street);
  if (!span) spans.set(street, (span = measure(streets, street)));
  return span;
}

/** The pieces of the flyovers in a tile, short enough to be straight. */
function pieces(
  streets: Streets,
  key: string,
  fn: (street: Street, a: Cut, b: Cut) => void,
) {
  for (const { street, k } of streets.decksIn(key)) {
    const s0 = street.s[k],
      s1 = street.s[k + 1];
    // The ramps are cut finer, for their sides to follow the street below.
    const low =
        cutAt(streets, street, (s0 + s1) / 2).y -
          cutAt(streets, street, (s0 + s1) / 2).floor <
        FILL + 1,
      n = Math.max(1, Math.round((s1 - s0) / (low ? 2 : 8)));
    let a = cutAt(streets, street, s0);
    for (let i = 1; i <= n; i++) {
      const b = cutAt(streets, street, s0 + ((s1 - s0) * i) / n);
      fn(street, a, b);
      a = b;
    }
  }
}
/** Filled in below: too low to pass under. */
const filled = (a: Cut, b: Cut) =>
  Math.min(a.y - a.floor, b.y - b.floor) < FILL;

/** What the flyovers in a tile keep people, cars and the camera out of. */
export function deckBoxes(streets: Streets, key: string): Box[] {
  const boxes: Box[] = [];
  pieces(streets, key, (street, a, b) => {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      long = Math.hypot(dx, dz),
      top = Math.min(a.y, b.y) - 0.05,
      low = filled(a, b),
      floor = Math.min(a.floor, b.floor);
    if (top < floor + 0.1) return;
    const bottom = low
      ? floor - SINK
      : Math.max(a.y - depthAt(a), b.y - depthAt(b));
    const box = solidBox(
      (a.x + b.x) / 2,
      bottom,
      (a.z + b.z) / 2,
      long + 0.2,
      top - bottom,
      2 * (street.half + PARAPET),
      Math.atan2(-dz, dx),
    );
    box.deck = true;
    box.overhead = !low;
    boxes.push(box);
  });
  for (const pier of piersIn(streets, key)) {
    const box = solidBox(
      pier.x,
      pier.floor - SINK,
      pier.z,
      PLINTH.along,
      pier.y - depthAt(pier) - pier.floor + SINK,
      PLINTH.across,
      Math.atan2(-pier.dz, pier.dx),
    );
    box.deck = true;
    boxes.push(box);
  }
  return boxes;
}

/** The piers in a tile. */
export function piersIn(streets: Streets, key: string) {
  const list: (Cut & { street: Street })[] = [];
  for (const { street, k } of streets.decksIn(key))
    for (const s of street.piers)
      if (s >= street.s[k] && s < street.s[k + 1])
        list.push({ ...cutAt(streets, street, s), street });
  return list;
}

/** Lamp posts on both parapets. */
export function deckLamps(streets: Streets, key: string): LampPost[] {
  const list: LampPost[] = [];
  for (const { street, k } of streets.decksIn(key))
    for (
      let n = Math.ceil(street.s[k] / LAMPS);
      n * LAMPS < street.s[k + 1];
      n++
    ) {
      const c = cutAt(streets, street, n * LAMPS);
      if (c.y - c.floor < 1.5) continue;
      const a = cutAt(streets, street, Math.max(0, n * LAMPS - 5)),
        b = cutAt(streets, street, Math.min(street.length, n * LAMPS + 5));
      const slope = (b.y - a.y) / 10;
      for (const side of [-1, 1]) {
        const [x, , z] = beside(c, (street.half + 0.46) * side, 0);
        list.push({
          x,
          y: c.y + PARAPET_TOP,
          z,
          yaw: Math.atan2(c.dz * side, -c.dx * side),
          rise: -side * slope,
          district: -1,
        });
      }
    }
  return list;
}

/**
 * The flyovers near a square of ground, as convex blocks for the physics: the
 * corners of each, x y z. Their sides and piers come from the walls that
 * terrain.ts traces.
 */
export function deckBlocks(
  streets: Streets,
  x: number,
  z: number,
  size: number,
): Float32Array[] {
  const mid = streets.deckNear(x + size / 2, z + size / 2, size);
  if (!mid.length) return [];
  const list: Float32Array[] = [];
  for (const { street, k } of mid) {
    const a = cutAt(streets, street, street.s[k] + 0.001),
      b = cutAt(streets, street, street.s[k + 1] - 0.001),
      outer = street.half + PARAPET;
    const block = (o0: number, o1: number, bottom: number, top: number) =>
      list.push(
        new Float32Array(
          [a, b].flatMap((c) =>
            [o0, o1].flatMap((o) =>
              [bottom, top].flatMap((lift) => beside(c, o, c.y + lift)),
            ),
          ),
        ),
      );
    block(-outer, outer, -0.5, 0);
    if (Math.max(a.y - a.floor, b.y - b.floor) < DROP) continue;
    block(outer - THICK, outer, -0.1, WALL);
    block(-outer, THICK - outer, -0.1, WALL);
  }
  return list;
}
