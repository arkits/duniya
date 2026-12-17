// The flyovers of the streamed map, which carry one street over another: how
// they are built, and what of them is solid. Ramps are filled in up to where
// there is headroom beneath. From there box girders run from pier to pier.
import { HEADROOM, PARAPET } from "./streets.ts";
import { solidBox } from "./solid-box.ts";
import type { Box, LampPost, Streets } from "../../types/open-world.ts";
import type { Street, StreetPoint } from "../../types/streets.ts";

export const WALL = 1.05; // m, the height of a parapet
const THICK = 0.3; // m, and how thick it is
const DROP = 0.35; // m to the street below from which there is one
const FASCIA = 0.5, // m below the road that its outer face reaches
  GIRDER = 1.35; // and the underside of the girder
const PIER = { along: 1.5, across: 2.4 };
const LAMPS = 32; // m between lamp posts
const SINK = 1; // m that what stands on the ground goes into it

type Vec = [x: number, y: number, z: number];
/** Adds a flat face, its corners running round in either direction. */
type Quad = (a: Vec, b: Vec, c: Vec, d: Vec, normal: Vec) => void;

/** A cut through a flyover. */
interface Cut extends StreetPoint {
  s: number;
  floor: number; // the street below
}

/** A flyover at a distance along it, with the street under it. */
function cutAt(streets: Streets, street: Street, s: number): Cut {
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
const beside = (c: Cut, off: number, y: number): Vec => [
  c.x - c.dz * off,
  y,
  c.z + c.dx * off,
];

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
        HEADROOM + 1,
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
  Math.min(a.y - a.floor, b.y - b.floor) < HEADROOM;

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
    const bottom = low ? floor - SINK : Math.max(a.y, b.y) - GIRDER;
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
      PIER.along,
      pier.y - GIRDER - pier.floor + SINK,
      PIER.across,
      Math.atan2(-pier.dz, pier.dx),
    );
    box.deck = true;
    boxes.push(box);
  }
  return boxes;
}

/** The piers in a tile. */
function piersIn(streets: Streets, key: string) {
  const list: (Cut & { half: number })[] = [];
  for (const { street, k } of streets.decksIn(key))
    for (const s of street.piers)
      if (s >= street.s[k] && s < street.s[k + 1])
        list.push({ ...cutAt(streets, street, s), half: street.half });
  return list;
}

/** Lamp posts on the parapets, by turns on either side. */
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
      const side = n % 2 ? 1 : -1,
        [x, , z] = beside(c, (street.half + PARAPET - THICK / 2) * side, 0);
      list.push({
        x,
        y: c.y + WALL - 0.05,
        z,
        yaw: Math.atan2(c.dz * side, -c.dx * side),
        district: -1,
      });
    }
  return list;
}

/** The concrete of the flyovers in a tile. */
export function buildDecks(streets: Streets, key: string, quad: Quad) {
  // A face between two cuts, given by what is beside them at either edge.
  const strip = (
    a: Cut,
    b: Cut,
    from: [off: number, ya: number, yb: number],
    to: [off: number, ya: number, yb: number],
  ) => {
    const p = beside(a, from[0], from[1]),
      q = beside(b, from[0], from[2]),
      r = beside(b, to[0], to[2]),
      s = beside(a, to[0], to[1]);
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      v = [s[0] - p[0], s[1] - p[1], s[2] - p[2]],
      n: Vec = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ],
      l = Math.hypot(...n) || 1;
    quad(p, q, r, s, [n[0] / l, n[1] / l, n[2] / l]);
  };
  pieces(streets, key, (street, a, b) => {
    const inner = street.half + PARAPET - THICK,
      outer = street.half + PARAPET,
      web = street.half * 0.62,
      fill = filled(a, b);
    for (const side of [-1, 1]) {
      const face = (
        p: [off: number, ya: number, yb: number],
        q: [off: number, ya: number, yb: number],
      ) => {
        p[0] *= side;
        q[0] *= side;
        if (side > 0) strip(a, b, p, q);
        else strip(a, b, q, p);
      };
      const wall = Math.max(a.y - a.floor, b.y - b.floor) > DROP ? WALL : 0.02;
      if (wall > 1) face([inner, a.y + wall, b.y + wall], [inner, a.y, b.y]);
      face([outer, a.y + wall, b.y + wall], [inner, a.y + wall, b.y + wall]);
      if (fill) {
        face(
          [outer, a.floor - SINK, b.floor - SINK],
          [outer, a.y + wall, b.y + wall],
        );
        continue;
      }
      face(
        [outer, a.y - FASCIA, b.y - FASCIA],
        [outer, a.y + wall, b.y + wall],
      );
      face([web, a.y - 0.7, b.y - 0.7], [outer, a.y - FASCIA, b.y - FASCIA]);
      face(
        [web * 0.9, a.y - GIRDER, b.y - GIRDER],
        [web, a.y - 0.7, b.y - 0.7],
      );
      face(
        [0, a.y - GIRDER, b.y - GIRDER],
        [web * 0.9, a.y - GIRDER, b.y - GIRDER],
      );
    }
  });
  // The face of the fill, where the girders begin.
  for (const { street, k } of streets.decksIn(key)) {
    let before: Cut | null = null;
    for (let s = street.s[k]; s <= street.s[k + 1]; s += 1) {
      const c = cutAt(streets, street, s);
      if (
        before &&
        before.y - before.floor < HEADROOM !== c.y - c.floor < HEADROOM
      ) {
        const up = c.y > before.y ? 1 : -1,
          w = street.half + PARAPET - 0.02,
          foot = c.floor - SINK;
        quad(
          beside(c, -w, foot),
          beside(c, w, foot),
          beside(c, w, c.y - 0.1),
          beside(c, -w, c.y - 0.1),
          [c.dx * up, 0, c.dz * up],
        );
      }
      before = c;
    }
  }
  for (const pier of piersIn(streets, key)) {
    const block = (
      along: number,
      wide: number,
      high: number,
      foot: number,
      head: number,
    ) => {
      // Narrower at the foot than at the head.
      const at = (u: number, v: number, y: number): Vec => [
        pier.x + pier.dx * u - pier.dz * v,
        y,
        pier.z + pier.dz * u + pier.dx * v,
      ];
      const ring = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      ring.forEach(([u0, v0], i) => {
        const [u1, v1] = ring[(i + 1) % 4],
          nu = (u0 + u1) / 2,
          nv = (v0 + v1) / 2;
        quad(
          at((u0 * along) / 2, (v0 * wide) / 2, foot),
          at((u1 * along) / 2, (v1 * wide) / 2, foot),
          at((u1 * along) / 2, (v1 * high) / 2, head),
          at((u0 * along) / 2, (v0 * high) / 2, head),
          [pier.dx * nu - pier.dz * nv, 0, pier.dz * nu + pier.dx * nv],
        );
      });
    };
    const under = pier.y - GIRDER,
      cap = 2 * 0.56 * pier.half;
    block(PIER.along, PIER.across, PIER.across, pier.floor - SINK, under - 0.9);
    block(PIER.along + 0.3, PIER.across, cap, under - 0.9, under + 0.04);
  }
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
