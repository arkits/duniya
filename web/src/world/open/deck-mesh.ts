// The flyovers of a tile, drawn. What of them is solid is in decks.ts, and the
// paint, joints and weathering are in the `flyover` shader of mesh.ts, which
// tells the parts apart by their CAST.
import { finish } from "./steps.ts";
import { PARAPET } from "./streets.ts";
import {
  DROP,
  GIRDER,
  PIER,
  PLINTH,
  SINK,
  beside,
  cutAt,
  depthAt,
  piersIn,
  wallSpan,
} from "./decks.ts";
import type { Cut, Vec } from "./decks.ts";
import type { Streets } from "../../types/open-world.ts";
import type { Street } from "../../types/streets.ts";

/** What a face is made of, for the shader. */
export const CAST = {
  girder: 0,
  panels: 1, // of a retaining wall
  barrier: 2,
  hazard: 3, // black and yellow stripes
  steel: 4,
  joint: 5,
  pier: 6,
  chevron: 7,
  marker: 8, // an orange post
  kerb: 9,
};

const HIGH = 0.85, // m, the concrete of a parapet, with a rail on top
  NOSE = 0.36, // and where it begins
  RAIL = 1.07,
  POSTS = 2, // m between those of the rail
  RIBS = 3, // m between those under the wings of a girder
  STRIPED = 5, // m of a parapet's end
  KERB = 0.24; // m, along the foot of a retaining wall

/** A corner of a cross-section: m from the middle, and its level. */
type Point = [off: number, y: number];

/** Grows the mesh: position, normal, and (along, up, cast) per vertex. */
function clay(ox: number, oz: number) {
  const position: number[] = [],
    normal: number[] = [],
    cast: number[] = [],
    index: number[] = [];
  const put = (p: Vec, n: Vec, along: number, up: number, kind: number) => {
    position.push(p[0] - ox, p[1], p[2] - oz);
    normal.push(...n);
    cast.push(along, up, kind);
    return position.length / 3 - 1;
  };
  /** Corners running round. It faces the way that the first normal does. */
  function face(
    p: Vec[],
    n: Vec | Vec[],
    uv: [along: number, up: number][],
    kind: number,
  ) {
    const each = (Array.isArray(n[0]) ? n : p.map(() => n)) as Vec[];
    for (let k = 2; k < p.length; k++) {
      const [a, b, c] = [p[0], p[k - 1], p[k]],
        u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        x = u[1] * v[2] - u[2] * v[1],
        y = u[2] * v[0] - u[0] * v[2],
        z = u[0] * v[1] - u[1] * v[0];
      // Where the section closes up there is nothing to draw.
      if (Math.hypot(x, y, z) < 1e-6) continue;
      const [i, j, l] = [0, k - 1, k].map((q) =>
        put(p[q], each[q], uv[q][0], uv[q][1], kind),
      );
      if (x * each[0][0] + y * each[0][1] + z * each[0][2] > 0)
        index.push(i, j, l);
      else index.push(i, l, j);
    }
  }
  /** A box on the frame of a cut, open underneath. */
  function box(
    c: Cut,
    [u, y, v]: Vec, // along, up and beside: the middle of its foot
    [long, high, wide]: Vec,
    kind: number,
    up = 0,
  ) {
    const at = (a: number, h: number, b: number): Vec => {
      const s = u + (a * long) / 2,
        o = v + (b * wide) / 2;
      return [c.x + c.dx * s - c.dz * o, y + h, c.z + c.dz * s + c.dx * o];
    };
    const ring = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    ring.forEach(([a, b], i) => {
      const [d, e] = ring[(i + 1) % 4],
        nu = (a + d) / 2,
        nv = (b + e) / 2,
        w = nu ? wide : long;
      face(
        [at(a, 0, b), at(d, 0, e), at(d, high, e), at(a, high, b)],
        [c.dx * nu - c.dz * nv, 0, c.dz * nu + c.dx * nv],
        [
          [-w / 2, up],
          [w / 2, up],
          [w / 2, up + high],
          [-w / 2, up + high],
        ],
        kind,
      );
    });
    face(
      ring.map(([a, b]) => at(a, high, b)),
      [0, 1, 0],
      ring.map(([a, b]) => [(a * long) / 2, (b * wide) / 2]),
      kind === CAST.kerb ? CAST.girder : kind,
    );
  }
  return {
    face,
    box,
    result: () =>
      index.length
        ? {
            position: new Float32Array(position),
            normal: new Float32Array(normal),
            mould: new Float32Array(cast),
            index,
          }
        : null,
  };
}

const smooth = (t: number) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
/** How high the concrete of a parapet stands. It slopes up from its end. */
const concreteAt = (c: Cut) =>
  NOSE + (HIGH - NOSE) * smooth((c.y - c.floor - DROP) / 0.35);

/**
 * The right half of a flyover in cross-section, from the road over the parapet
 * and round underneath. Each stretch between corners has its own cast.
 */
function section(street: Street, c: Cut, filled: boolean, ends: boolean) {
  const e = street.half,
    top = concreteAt(c),
    w = top / HIGH,
    { y, floor } = c,
    foot = floor + KERB;
  const wall = ends ? CAST.hazard : CAST.barrier;
  const points: Point[] = [
      [e + 0.1, y - 0.02],
      [e + 0.12, y + 0.1 * w],
      [e + 0.28, y + 0.34 * w],
      [e + 0.36, y + top - 0.03],
      [e + 0.39, y + top],
      [e + 0.53, y + top],
      [e + 0.56, y + top - 0.03],
    ],
    casts = [wall, wall, wall, wall, wall, wall];
  // Then the edge beam, which stands out from what is below it.
  const beam = (lift: number, least: number) => Math.max(y + lift, least);
  if (filled) {
    points.push(
      [e + 0.56, beam(-0.06, foot + 0.04)],
      [e + PARAPET, beam(-0.1, foot)],
      [e + PARAPET, beam(-0.42, foot)],
      [e + 0.5, beam(-0.46, foot)],
      [e + 0.5, foot],
      [e + PARAPET, foot - 0.03],
      [e + PARAPET, floor - SINK],
    );
    casts.push(
      wall,
      CAST.girder,
      CAST.girder,
      CAST.girder,
      CAST.panels,
      CAST.kerb,
      CAST.kerb,
    );
  } else {
    const deep = depthAt(c),
      web = e * 0.6,
      wing = y - 0.42 - (0.26 * deep) / GIRDER,
      under = y - deep;
    points.push(
      [e + 0.56, y - 0.06],
      [e + PARAPET, y - 0.1],
      [e + PARAPET, y - 0.42],
      [e + 0.5, y - 0.42],
      [e + 0.46, y - 0.36],
      [web + 0.35, wing],
      [web, wing - 0.1],
      [web * 0.87, under + 0.08],
      [web * 0.87 - 0.1, under],
      [0, under],
    );
    casts.push(wall, ...Array<number>(9).fill(CAST.girder));
  }
  return { points, casts };
}

/** Stretches of a flyover in a tile between which its cross-section changes. */
function* stretches(streets: Streets, key: string, fine: boolean) {
  for (const { street, k } of streets.decksIn(key)) {
    const span = wallSpan(streets, street),
      s0 = street.s[k],
      s1 = street.s[k + 1];
    const marks = [
      s0,
      s1,
      span.from,
      span.to,
      span.from + STRIPED,
      span.to - STRIPED,
      span.rise,
      span.fall,
    ]
      .filter((s) => s >= s0 && s <= s1)
      .sort((a, b) => a - b);
    for (let i = 1; i < marks.length; i++) {
      const [from, to] = [marks[i - 1], marks[i]];
      if (to - from < 0.01) continue;
      const mid = (from + to) / 2,
        filled = mid < span.rise || mid > span.fall,
        // The ramps are cut finer, to follow the street below.
        n = Math.max(1, Math.round((to - from) / (filled ? 2 : fine ? 4 : 8)));
      const cuts = Array.from({ length: n + 1 }, (_, j) =>
        cutAt(streets, street, from + ((to - from) * j) / n),
      );
      yield {
        street,
        cuts,
        filled,
        walled: mid > span.from && mid < span.to,
        ends: mid < span.from + STRIPED || mid > span.to - STRIPED,
      };
    }
  }
}

/** The mesh of the flyovers in a tile, without their roads, or null. */
export function mouldDecks(...args: Parameters<typeof moulding>) {
  return finish(moulding(...args));
}
/** The same in steps of a millisecond or so. */
export function* moulding(
  streets: Streets,
  key: string,
  ox: number,
  oz: number,
  fine: boolean,
) {
  const out = clay(ox, oz);
  const level = (c: Cut, off: number, dy: number): Vec => {
    // A normal of the section, turned to face the way the cut does.
    const l = Math.hypot(off, dy) || 1;
    return [(-c.dz * off) / l, dy / l, (c.dx * off) / l];
  };
  /** Draws one edge of the section from cut a to cut b, on one side. */
  const edge = (
    a: Cut,
    b: Cut,
    side: number,
    [p, q]: [Point, Point],
    [r, s]: [Point, Point],
    kind: number,
    ground: boolean,
  ) => {
    const n = (c: Cut, [o0, y0]: Point, [o1, y1]: Point) =>
        // To the left of the way round, which is out of the concrete.
        level(c, (y0 - y1) * side, o1 - o0),
      up = (c: Cut, y: number) => y - (ground ? c.floor : c.y);
    const flat = Math.abs(p[1] - q[1]) < 1e-4 && Math.abs(p[0] - q[0]) < 1e-4;
    const na = flat ? n(b, r, s) : n(a, p, q),
      nb = Math.abs(r[1] - s[1]) < 1e-4 && r[0] === s[0] ? na : n(b, r, s);
    out.face(
      [
        beside(a, p[0] * side, p[1]),
        beside(b, r[0] * side, r[1]),
        beside(b, s[0] * side, s[1]),
        beside(a, q[0] * side, q[1]),
      ],
      [na, nb, nb, na],
      [
        [a.s, up(a, p[1])],
        [b.s, up(b, r[1])],
        [b.s, up(b, s[1])],
        [a.s, up(a, q[1])],
      ],
      kind,
    );
  };
  const rail = (a: Cut, b: Cut, street: Street, side: number) => {
    const at = (c: Cut, o: number, h: number): Point => [
        street.half + 0.46 + o,
        c.y + h,
      ],
      ring = [
        [-0.04, RAIL - 0.08],
        [-0.04, RAIL],
        [0.04, RAIL],
        [0.04, RAIL - 0.08],
        [-0.04, RAIL - 0.08],
      ];
    for (let k = 1; k < ring.length; k++) {
      const [o0, h0] = ring[k - 1],
        [o1, h1] = ring[k];
      edge(
        a,
        b,
        side,
        [at(a, o0, h0), at(a, o1, h1)],
        [at(b, o0, h0), at(b, o1, h1)],
        CAST.steel,
        false,
      );
    }
  };

  // Counted over them all: many are only a cut or two long.
  let done = 0;
  for (const { street, cuts, filled, walled, ends } of stretches(
    streets,
    key,
    fine,
  ))
    for (let i = 1; i < cuts.length; i++) {
      if (++done % 8 === 0) yield;
      const a = cuts[i - 1],
        b = cuts[i];
      if (!walled) {
        // On the level, the side of the overlay.
        const off = street.half + PARAPET - 0.25;
        for (const side of [-1, 1])
          edge(
            a,
            b,
            side,
            [
              [off, a.y],
              [off, a.floor - 0.2],
            ],
            [
              [off, b.y],
              [off, b.floor - 0.2],
            ],
            CAST.girder,
            false,
          );
        continue;
      }
      const p = section(street, a, filled, ends),
        q = section(street, b, filled, ends);
      for (let k = 1; k < p.points.length; k++)
        for (const side of [-1, 1])
          edge(
            a,
            b,
            side,
            [p.points[k - 1], p.points[k]],
            [q.points[k - 1], q.points[k]],
            p.casts[k - 1],
            p.casts[k - 1] === CAST.panels || p.casts[k - 1] === CAST.kerb,
          );
      if (fine && !ends) for (const side of [-1, 1]) rail(a, b, street, side);
    }

  /** Both the ends of a flyover that are in this tile, or neither. */
  for (const street of new Set(streets.decksIn(key).map((d) => d.street))) {
    yield;
    const span = wallSpan(streets, street),
      mine = streets.decksIn(key).filter((d) => d.street === street),
      here = (s: number) =>
        mine.some(({ k }) => s >= street.s[k] && s < street.s[k + 1]);
    for (const [s, way] of [
      [span.from, -1],
      [span.to, 1],
    ])
      if (here(s)) {
        const c = cutAt(streets, street, s),
          { points } = section(street, c, true, true),
          outward: Vec = [c.dx * way, 0, c.dz * way];
        for (const side of [-1, 1]) {
          const hub: Point = [street.half + 0.4, c.y + 0.1],
            rim = [...points, [street.half + 0.1, c.floor - SINK] as Point];
          rim.forEach((p, i) => {
            const q = rim[(i + 1) % rim.length],
              trio = [hub, p, q];
            out.face(
              trio.map(([o, y]) => beside(c, o * side, y)),
              outward,
              trio.map(([o, y]) => [o, y - c.y]),
              CAST.hazard,
            );
          });
          if (!fine) continue;
          // A board to keep clear of it, and posts that lead up to that.
          const off = (street.half + 0.42) * side,
            stand = cutAt(streets, street, s - way * 0.9);
          out.box(stand, [0, stand.y, off], [0.06, 0.95, 0.06], CAST.steel);
          const corner = (o: number, h: number): Vec => {
            const [x, y, z] = beside(stand, off + o, stand.y + h);
            return [x + c.dx * way * 0.05, y, z + c.dz * way * 0.05];
          };
          const square = [
            [-0.3, 0.62],
            [0.3, 0.62],
            [0.3, 1.42],
            [-0.3, 1.42],
          ];
          for (const [turn, kind] of [
            [1, CAST.chevron],
            [-1, CAST.steel],
          ])
            out.face(
              square.map(([o, h]) => corner(o, h)),
              [outward[0] * turn, 0, outward[2] * turn],
              square.map(([o, h]) => [o / 0.6, (h - 0.62) / 0.8]),
              kind,
            );
          for (const d of [1.5, 3.2, 5]) {
            const t = s + way * d;
            if (t < 0.5 || t > street.length - 0.5) continue;
            const p = cutAt(streets, street, t);
            out.box(p, [0, p.y, off], [0.11, 0.8, 0.11], CAST.marker);
            out.box(p, [0, p.y, off], [0.26, 0.05, 0.26], CAST.joint);
          }
        }
      }
    // The face of the fill, where the girders begin.
    for (const [s, way] of [
      [span.rise, 1],
      [span.fall, -1],
    ])
      if (here(s)) {
        const c = cutAt(streets, street, s),
          w = street.half + 0.5,
          foot = c.floor - SINK,
          head = c.y - 0.4;
        out.face(
          [
            beside(c, -w, foot),
            beside(c, w, foot),
            beside(c, w, head),
            beside(c, -w, head),
          ],
          [c.dx * way, 0, c.dz * way],
          [
            [-w, foot - c.floor],
            [w, foot - c.floor],
            [w, head - c.floor],
            [-w, head - c.floor],
          ],
          CAST.panels,
        );
      }
    if (!fine) continue;
    // Joints across the road and down the sides, over each support.
    for (const s of [span.rise, ...street.piers, span.fall]) {
      if (!here(s)) continue;
      yield;
      const a = cutAt(streets, street, s - 0.09),
        b = cutAt(streets, street, s + 0.09),
        w = street.half + 0.1;
      out.face(
        [
          beside(a, -w, a.y + 0.012),
          beside(b, -w, b.y + 0.012),
          beside(b, w, b.y + 0.012),
          beside(a, w, a.y + 0.012),
        ],
        [0, 1, 0],
        [
          [-0.09, -w],
          [0.09, -w],
          [0.09, w],
          [-0.09, w],
        ],
        CAST.joint,
      );
      const p = section(street, a, false, false).points,
        q = section(street, b, false, false).points,
        swell = (list: Point[]) =>
          list.map(([o, y], i): Point => {
            const [o0, y0] = list[Math.max(0, i - 1)],
              [o1, y1] = list[Math.min(list.length - 1, i + 1)],
              l = Math.hypot(o1 - o0, y1 - y0) || 1;
            return [o - ((y1 - y0) / l) * 0.015, y + ((o1 - o0) / l) * 0.015];
          });
      const [from, to] = [swell(p), swell(q)];
      for (let k = 1; k < from.length; k++)
        for (const side of [-1, 1])
          edge(
            a,
            b,
            side,
            [from[k - 1], from[k]],
            [to[k - 1], to[k]],
            CAST.joint,
            false,
          );
    }
    // Posts of the rail, and ribs that carry the wings of the girders.
    for (
      let n = Math.ceil((span.from + STRIPED) / POSTS);
      n * POSTS < span.to - STRIPED;
      n++
    ) {
      if (!here(n * POSTS)) continue;
      const c = cutAt(streets, street, n * POSTS);
      for (const side of [-1, 1])
        out.box(
          c,
          [0, c.y + HIGH - 0.02, (street.half + 0.46) * side],
          [0.05, RAIL - HIGH - 0.04, 0.05],
          CAST.steel,
        );
    }
    for (let n = Math.ceil(span.rise / RIBS); n * RIBS < span.fall; n++) {
      const s = (n + 0.5) * RIBS;
      if (!here(s) || s > span.fall - 0.3) continue;
      if (n % 12 === 0) yield;
      const c = cutAt(streets, street, s),
        { points } = section(street, c, false, false),
        // Under the edge beam, the root of the wing and down the web.
        [tip, root, knee, low] = [
          points[11],
          points[12],
          points[13],
          points[14],
        ];
      const reach: Point = [
        knee[0] + (low[0] - knee[0]) * 0.55,
        knee[1] + (low[1] - knee[1]) * 0.55,
      ];
      for (const side of [-1, 1]) {
        const at = ([o, y]: Point, u: number): Vec => {
          const [x, , z] = beside(c, o * side, y);
          return [x + c.dx * u, y, z + c.dz * u];
        };
        const fin = [tip, root, knee, reach];
        for (const u of [-0.11, 0.11])
          out.face(
            fin.map((p) => at(p, u)),
            [c.dx * Math.sign(u), 0, c.dz * Math.sign(u)],
            fin.map(([o, y]) => [o, y - c.y]),
            CAST.girder,
          );
        out.face(
          [at(tip, -0.11), at(tip, 0.11), at(reach, 0.11), at(reach, -0.11)],
          level(c, (tip[1] - reach[1]) * side, reach[0] - tip[0]),
          [
            [-0.11, 0],
            [0.11, 0],
            [0.11, 1],
            [-0.11, 1],
          ],
          CAST.girder,
        );
      }
    }
  }

  for (const pier of piersIn(streets, key)) {
    yield;
    const under = pier.y - depthAt(pier),
      half = pier.street.half * 0.6 * 0.87, // of the underside
      seat = 0.2, // m that the bearings hold the girder up
      cap = under - (fine ? seat : -0.04),
      plinth = pier.floor + 0.4;
    /** Its outline at a height, with the corners cut off. */
    const ring = (along: number, wide: number, cut: number) => {
      const u = along / 2,
        v = wide / 2;
      return fine
        ? [
            [-u + cut, -v],
            [u - cut, -v],
            [u, -v + cut],
            [u, v - cut],
            [u - cut, v],
            [-u + cut, v],
            [-u, v - cut],
            [-u, -v + cut],
          ]
        : [
            [-u, -v],
            [u, -v],
            [u, v],
            [-u, v],
          ];
    };
    const place = ([u, v]: number[], y: number): Vec => [
      pier.x + pier.dx * u - pier.dz * v,
      y,
      pier.z + pier.dz * u + pier.dx * v,
    ];
    const shaft = (low: number[][], y0: number, high: number[][], y1: number) =>
      low.forEach((p, i) => {
        const j = (i + 1) % low.length,
          q = low[j],
          du = q[0] - p[0],
          dv = q[1] - p[1],
          l = Math.hypot(du, dv) || 1,
          nu = dv / l,
          nv = -du / l,
          // Leans out as far as the middle of this side does.
          flare =
            ((high[i][0] + high[j][0] - p[0] - q[0]) * nu +
              (high[i][1] + high[j][1] - p[1] - q[1]) * nv) /
            2 /
            (y1 - y0);
        const m = Math.hypot(1, flare);
        out.face(
          [place(p, y0), place(q, y0), place(high[j], y1), place(high[i], y1)],
          [
            (pier.dx * nu - pier.dz * nv) / m,
            -flare / m,
            (pier.dz * nu + pier.dx * nv) / m,
          ],
          [
            [-l / 2, y0 - pier.floor],
            [l / 2, y0 - pier.floor],
            [l / 2, y1 - pier.floor],
            [-l / 2, y1 - pier.floor],
          ],
          CAST.pier,
        );
      });
    out.box(
      pier,
      [0, pier.floor - SINK, 0],
      [PLINTH.along, SINK + 0.4, PLINTH.across],
      CAST.kerb,
      -SINK,
    );
    const wide = 2 * half + 0.5,
      neck = Math.max(plinth + 1, cap - 1.55),
      lip = cap - 0.5;
    let last = ring(PIER.along, PIER.across, 0.3),
      y = neck;
    shaft(last, plinth - 0.01, last, neck);
    // The head spreads in a curve to the width of the girder.
    const steps = fine ? 5 : 1;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        next = ring(
          PIER.along + 0.3 * t,
          PIER.across + (wide - PIER.across) * t * t,
          0.3 - 0.16 * t,
        ),
        to = neck + (lip - neck) * Math.sqrt(1 - (1 - t) ** 2 * 0.999);
      shaft(last, y, next, to);
      last = next;
      y = to;
    }
    shaft(last, y, last, cap);
    if (!fine) continue;
    out.face(
      last.map((p) => place(p, cap)),
      [0, 1, 0],
      last.map(([u, v]) => [u, v]),
      CAST.girder,
    );
    for (const side of [-1, 1]) {
      out.box(
        pier,
        [0, cap, side * half * 0.68],
        [0.9, seat * 0.55, 0.9],
        CAST.girder,
      );
      out.box(
        pier,
        [0, cap + seat * 0.55, side * half * 0.68],
        [0.62, seat * 0.5, 0.62],
        CAST.joint,
      );
    }
    // A downpipe from the gutters.
    const pipe = PIER.along / 2 + 0.07;
    out.box(
      pier,
      [pipe, plinth, PIER.across * 0.22],
      [0.12, lip - plinth - 0.2, 0.12],
      CAST.steel,
    );
    for (const h of [0.6, 2.2])
      if (plinth + h < lip - 0.4)
        out.box(
          pier,
          [pipe - 0.02, plinth + h, PIER.across * 0.22],
          [0.16, 0.06, 0.22],
          CAST.joint,
        );
  }
  return out.result();
}
