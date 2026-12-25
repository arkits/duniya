import * as T from "three";
import { workshop } from "./fort-detail.ts";

// Fort's plain plastered fronts. Each is a photo of twelve metres by nine, cut
// into steps: the windows are set back into the wall, and the hoods,
// condensers and pipes stand out of it, each keeping its own piece of the photo.

/** x0, x1, y0, y1 in thousandths of the photo, from its top left. */
type Rect = readonly [number, number, number, number];
interface Tile {
  /** Across, then down, the edges of the windows. */
  columns: readonly (readonly [number, number])[];
  rows: readonly (readonly [number, number])[];
  /** The photo's hoods: how far above a window, how thick and how much wider. */
  hood: readonly [number, number, number];
  condensers: readonly Rect[];
  pipes: readonly (readonly [number, number])[];
}
const TILES = {
  hooded: {
    columns: [
      [52, 211],
      [302, 460],
      [544, 719],
      [798, 958],
    ],
    rows: [
      [116, 260],
      [426, 571],
      [736, 881],
    ],
    hood: [36, 17, 28],
    condensers: [
      [77, 146, 266, 318],
      [392, 461, 264, 318],
      [845, 921, 253, 307],
      [98, 175, 573, 630],
      [553, 622, 580, 630],
      [304, 386, 872, 928],
      [803, 884, 875, 932],
    ],
    pipes: [[494, 508]],
  },
  banded: {
    columns: [
      [27, 256],
      [308, 497],
      [536, 728],
      [783, 976],
    ],
    rows: [
      [100, 275],
      [411, 596],
      [735, 925],
    ],
    hood: [32, 18, 18],
    condensers: [
      [904, 971, 215, 268],
      [548, 633, 550, 596],
    ],
    pipes: [
      [272, 286],
      [755, 770],
    ],
  },
  ochre: {
    columns: [
      [51, 233],
      [313, 453],
      [536, 716],
      [791, 959],
    ],
    rows: [
      [122, 268],
      [443, 595],
      [759, 900],
    ],
    hood: [36, 20, 24],
    condensers: [
      [325, 410, 223, 285],
      [806, 885, 554, 615],
      [591, 671, 879, 940],
    ],
    pipes: [[746, 758]],
  },
  grilled: {
    columns: [
      [28, 234],
      [305, 490],
      [531, 725],
      [795, 978],
    ],
    rows: [
      [98, 272],
      [413, 586],
      [733, 923],
    ],
    hood: [26, 18, 14],
    condensers: [
      [122, 209, 230, 290],
      [806, 894, 548, 610],
      [884, 970, 866, 929],
    ],
    pipes: [
      [258, 278],
      [735, 752],
    ],
  },
} satisfies Record<string, Tile>;
export type FrontName = keyof typeof TILES;

/** The wall's thickness: what stands behind it must be at least this far back. */
export const REVEAL = 0.27;
/** How far the hoods stand out from it. */
export const HOOD = 0.52;

/**
 * A panel a unit wide and high, with depths in metres, for the photo's
 * `floors` topmost storeys of three.
 */
export function frontRelief(name: FrontName, floors = 3) {
  const { columns, rows, hood, condensers, pipes }: Tile = TILES[name];
  const end = (1000 * floors) / 3;
  const steps: (readonly [Rect, number])[] = pipes.map(([a, b]) => [
    [a, b, 0, end],
    0.1,
  ]);
  for (const [y0, y1] of rows) {
    if (y1 > end) continue;
    for (const [x0, x1] of columns) {
      const [up, thick, wider] = hood;
      steps.push([[x0, x1, y0, y1], -REVEAL + 0.03]);
      steps.push([[x0 - wider, x1 + wider, y0 - up, y0 - up + thick], HOOD]);
    }
  }
  for (const box of condensers) if (box[3] < end) steps.push([box, 0.37]);

  const cuts = (from: number, last: number) =>
    [
      ...new Set([0, last, ...steps.flatMap(([r]) => [r[from], r[from + 1]])]),
    ].sort((a, b) => a - b);
  const xs = cuts(0, 1000),
    ys = cuts(2, end),
    nx = xs.length - 1,
    ny = ys.length - 1;
  const depth = new Float64Array(nx * ny);
  for (const [[x0, x1, y0, y1], d] of steps)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        if (xs[i] >= x0 && xs[i] < x1 && ys[j] >= y0 && ys[j] < y1)
          depth[j * nx + i] = d;
  // Past the edges is the back of the wall, which closes its ends.
  const at = (i: number, j: number) =>
    i < 0 || j < 0 || i >= nx || j >= ny ? -REVEAL : depth[j * nx + i];

  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = [],
    color: number[] = [],
    pane: number[] = [],
    index: number[] = [];
  /** Corners as [x, y, depth, light], and where each reads the photo. */
  function quad(corners: number[][], photo: number[][], n: number[], lamp = 0) {
    const first = position.length / 3;
    corners.forEach(([x, y, z, light], k) => {
      position.push(x / 1000 - 0.5, 0.5 - y / end, z);
      normal.push(...n);
      uv.push(photo[k][0] / 1000, 1 - photo[k][1] / 1000);
      color.push(light, light, light);
      pane.push(lamp);
    });
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  // The faces towards the street, joined into the largest rectangles.
  const done = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (done[j * nx + i]) continue;
      const d = at(i, j);
      const same = (a: number, b: number) =>
        a < nx && b < ny && !done[b * nx + a] && at(a, b) === d;
      let i1 = i + 1,
        j1 = j + 1;
      while (same(i1, j)) i1++;
      down: while (j1 < ny) {
        for (let a = i; a < i1; a++) if (!same(a, j1)) break down;
        j1++;
      }
      for (let b = j; b < j1; b++) done.fill(1, b * nx + i, b * nx + i1);
      const [x0, x1, y0, y1] = [xs[i], xs[i1], ys[j], ys[j1]];
      // A window is darkest at its head, under the lintel.
      const [head, foot] = d < 0 ? [0.5, 0.94] : [1, 1];
      const at4 = [
        [x0, y1, d, foot],
        [x1, y1, d, foot],
        [x1, y0, d, head],
        [x0, y0, d, head],
      ];
      const room =
        d < 0 ? 1 + Math.floor(x0 / 250) + 4 * Math.floor(y0 / 334) : 0;
      quad(at4, at4, [0, 0, 1], room);
    }
  // The sides of the steps, in the paint at the edge of whichever is proud.
  const IN = 5;
  for (let i = 0; i <= nx; i++)
    for (let j = 0, j1 = 1; j < ny; j = j1++) {
      const [a, b] = [at(i - 1, j), at(i, j)];
      if (a === b) continue;
      while (j1 < ny && at(i - 1, j1) === a && at(i, j1) === b) j1++;
      const side = a > b ? 1 : -1,
        [low, high] = a > b ? [b, a] : [a, b];
      const x = xs[i],
        px = x - side * IN,
        inner = low < 0 ? 0.62 : 0.9;
      const [y0, y1] = side > 0 ? [ys[j1], ys[j]] : [ys[j], ys[j1]];
      quad(
        [
          [x, y0, high, 1],
          [x, y0, low, inner],
          [x, y1, low, inner],
          [x, y1, high, 1],
        ],
        [
          [px, y0],
          [px, y0],
          [px, y1],
          [px, y1],
        ],
        [side, 0, 0],
      );
    }
  for (let j = 0; j <= ny; j++)
    for (let i = 0, i1 = 1; i < nx; i = i1++) {
      const [a, b] = [at(i, j - 1), at(i, j)];
      if (a === b) continue;
      while (i1 < nx && at(i1, j - 1) === a && at(i1, j) === b) i1++;
      // The upper one is proud over a window's head, or under a hood.
      const under = a > b,
        [low, high] = under ? [b, a] : [a, b];
      const y = ys[j],
        py = y + (under ? -IN : IN),
        light = under ? 0.45 : 1;
      const [x0, x1] = under ? [xs[i], xs[i1]] : [xs[i1], xs[i]];
      quad(
        [
          [x0, y, low, light],
          [x1, y, low, light],
          [x1, y, high, light],
          [x0, y, high, light],
        ],
        [
          [x0, py],
          [x1, py],
          [x1, py],
          [x0, py],
        ],
        [0, under ? -1 : 1, 0],
      );
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  // Which of the twelve windows it belongs to, from 1, for the lights at night.
  g.setAttribute("pane", new T.Float32BufferAttribute(pane, 1));
  g.setIndex(index);
  return g;
}

const V = T.Vector3;
const IRON = 0x3b3835,
  TEAK = 0x5b4634,
  GLASS = 0x39434a;
const random = (seed: number) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

/** How far a column of balconies stands out from the wall. */
export const BAY = 1.2;
const HALF = 1.32;

/** Three storeys of balconies, one window wide, from the wall at z = 0. */
export function balconies(seed: number) {
  const { box, beam, bake } = workshop();
  const rand = random(seed);
  for (let floor = 0; floor < 3; floor++) {
    const y = floor * 3 + 0.16;
    box(0xffffff, 0, y, BAY / 2, 2 * HALF, 0.13, BAY);
    box(0xe2ddd2, 0, y - 0.05, BAY + 0.005, 2 * HALF + 0.05, 0.075, 0.06);
    for (const s of [-1, 1])
      beam(
        0xd8d2c6,
        new V(s * 0.95, y - 0.52, 0.03),
        new V(s * 0.95, y - 0.05, 0.86),
        0.13,
        0.16,
      );
    // The way out to it.
    box(TEAK, -0.42, y + 1.14, 0.03, 1.02, 2.16, 0.09);
    box(0x23211f, -0.42, y + 1.13, 0.05, 0.84, 1.96, 0.08);
    const kind = Math.floor(rand() * 3);
    const rail = y + 0.98,
      edge = BAY - 0.06,
      side = HALF - 0.05;
    if (kind === 0) {
      // A plastered parapet with a gap at its foot for the rain.
      box(0xf4efe6, 0, y + 0.52, edge, 2 * HALF - 0.04, 0.74, 0.09);
      box(0xd6d0c4, 0, y + 0.92, edge, 2 * HALF, 0.07, 0.15);
      for (const s of [-1, 1])
        box(0xf4efe6, s * side, y + 0.52, BAY / 2, 0.09, 0.74, BAY - 0.1);
    } else {
      for (const h of [y + 0.16, rail]) {
        box(IRON, 0, h, edge, 2 * side, 0.045, 0.045);
        for (const s of [-1, 1])
          box(IRON, s * side, h, edge / 2, 0.045, 0.045, edge);
      }
      const bars = 15;
      for (let k = 0; k <= bars; k++)
        box(
          IRON,
          side * ((2 * k) / bars - 1),
          y + 0.57,
          edge,
          k % bars ? 0.02 : 0.05,
          0.8,
          0.024,
        );
      for (const s of [-1, 1])
        for (let k = 1; k < 6; k++)
          box(IRON, s * side, y + 0.57, (k * edge) / 6, 0.024, 0.8, 0.02);
    }
    if (kind === 2) {
      // Caged in up to a tin sheet, as many are.
      const roof = y + 2.38;
      for (const s of [-1, 1]) {
        box(IRON, s * side, y + 1.7, edge, 0.04, 1.42, 0.04);
        for (let k = 1; k < 4; k++)
          box(
            IRON,
            s * side,
            y + 0.98 + k * 0.35,
            edge / 2,
            0.022,
            0.022,
            edge,
          );
      }
      for (let k = 1; k < 9; k++)
        box(IRON, side * (k / 4.5 - 1), y + 1.7, edge, 0.018, 1.42, 0.018);
      for (let k = 1; k < 4; k++)
        box(IRON, 0, y + 0.98 + k * 0.35, edge, 2 * side, 0.022, 0.022);
      tin(box, roof, 2 * HALF + 0.12, BAY + 0.3, 0x8b8478);
    } else if (rand() < 0.5)
      tin(
        box,
        y + 2.5,
        2 * HALF + 0.1,
        0.95,
        rand() < 0.5 ? 0x77695a : 0x6d7471,
      );
  }
  return bake();
}
/** A sloping corrugated sheet out from the wall. */
function tin(
  box: ReturnType<typeof workshop>["box"],
  y: number,
  wide: number,
  out: number,
  color: number,
) {
  const lean = new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), 0.2);
  box(color, 0, y, out / 2, wide, 0.03, out, lean);
  for (let k = 0; k < 12; k++)
    box(
      color,
      wide * ((k + 0.5) / 12 - 0.5),
      y + 0.02,
      out / 2,
      0.06,
      0.03,
      out,
      lean,
    );
}

/** Three storeys of balconies closed in with glass, from the wall at z = 0. */
export function closedBays(seed: number) {
  const { box, bake } = workshop();
  const rand = random(seed);
  const out = BAY - 0.1,
    wide = 2 * HALF - 0.08;
  for (let floor = 0; floor < 3; floor++) {
    const y = floor * 3 + 0.12;
    box(0xe9e4d9, 0, y, out / 2 + 0.03, wide + 0.14, 0.15, out + 0.1);
    box(0xffffff, 0, y + 0.5, out / 2, wide, 0.88, out);
    // Sunk panels under the sill.
    for (const u of [-0.62, 0.62])
      box(0xcfc9bc, u, y + 0.5, out + 0.004, 0.98, 0.56, 0.02);
    box(0xddd7ca, 0, y + 0.97, out / 2 + 0.03, wide + 0.12, 0.075, out + 0.08);
    // Glass on three sides, in a frame of small panes.
    const foot = y + 1,
      high = 1.42,
      mid = foot + high / 2;
    box(GLASS, 0, mid, out / 2 - 0.03, wide - 0.1, high, out - 0.04);
    const paint = rand() < 0.5 ? TEAK : 0xb9b3a4;
    for (let k = 0; k <= 5; k++)
      box(
        paint,
        (wide - 0.08) * (k / 5 - 0.5),
        mid,
        out - 0.03,
        k % 5 ? 0.055 : 0.1,
        high,
        0.08,
      );
    for (const s of [-1, 1])
      for (let k = 0; k < 3; k++)
        box(
          paint,
          s * (wide / 2 - 0.04),
          mid,
          0.08 + k * 0.45,
          0.08,
          high,
          0.06,
        );
    for (const h of [0.03, 0.98, high - 0.03]) {
      box(paint, 0, foot + h, out - 0.03, wide - 0.06, 0.06, 0.075);
      for (const s of [-1, 1])
        box(paint, s * (wide / 2 - 0.04), foot + h, out / 2, 0.075, 0.06, out);
    }
    // A curtain, a sheet of ply, or a light left open behind the panes.
    for (let k = 0; k < 5; k++) {
      const r = rand();
      if (r > 0.6) continue;
      box(
        [0x9c9484, 0x7b6a58, 0x6f7f84, 0xa8a08f][Math.floor(r * 6.6)],
        (wide - 0.08) * ((k + 0.5) / 5 - 0.5),
        foot + (r < 0.2 ? 1.19 : 0.5),
        out - 0.045,
        (wide - 0.08) / 5 - 0.03,
        r < 0.2 ? 0.38 : 0.9,
        0.02,
      );
    }
    box(0xf4efe6, 0, y + 2.63, out / 2, wide, 0.4, out);
  }
  tin(box, 9.12, wide + 0.35, BAY + 0.35, 0x7d766a);
  return bake();
}

/** Where the larger things on a terrace are: see roofTerrace(). */
export function terracePlan(seed: number, rand = random(seed)) {
  const tall = 0.8 + 0.4 * rand(), // the parapet
    u = rand() < 0.5 ? -2.6 : 2.6, // the head of the stairs
    w = rand() < 0.5 ? -1.9 : 1.6,
    sheet = rand() < 0.6 ? -u * 0.95 : null; // u of a shed of tin sheeting
  return { tall, u, w, sheet };
}
/** What stands on a flat roof twelve metres square, from its top at y = 0. */
export function roofTerrace(seed: number) {
  const { box, beam, lathe, bake } = workshop(false);
  const rand = random(seed);
  const edge = 5.93;
  const { tall, u, w, sheet } = terracePlan(seed, rand);
  for (const s of [-1, 1])
    for (const [w, d, x, z] of [
      [2 * edge, 0.17, 0, s * edge],
      [0.17, 2 * edge, s * edge, 0],
    ]) {
      box(0xffffff, x, tall / 2, z, w + 0.004 * s, tall, d);
      box(0xd9d3c6, x, tall, z, w + 0.11, 0.08, d + 0.11);
    }
  for (const x of [-1, 0, 1])
    for (const z of [-1, 0, 1])
      if (x || z)
        box(
          0xefeae0,
          x * edge,
          tall / 2 + 0.09,
          z * edge,
          0.34,
          tall + 0.18,
          0.34,
        );
  // The head of the stairs, and a lean-to beside it.
  box(0xf1ece2, u, 1.32, w, 3.1, 2.64, 4.1);
  box(0xd3cdc0, u, 2.7, w, 3.6, 0.15, 4.6);
  box(TEAK, u - Math.sign(u) * 1.56, 1, w - 0.7, 0.05, 1.95, 0.9);
  box(0x2c3032, u, 1.7, w + 2.06, 0.9, 0.8, 0.04);
  if (sheet !== null) {
    // A shed of posts and tin sheeting.
    const x = sheet,
      lean = new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), 0.09);
    for (const a of [-1.9, 1.9])
      for (const b of [-2.6, 2.6]) box(IRON, x + a, 1.2, b, 0.07, 2.4, 0.07);
    box(0x7f8587, x, 2.47, 0, 4.7, 0.05, 6, lean);
    for (let k = 0; k < 15; k++)
      box(0x7f8587, x, 2.5, -2.9 + k * 0.415, 4.7, 0.035, 0.08, lean);
  }
  // A water tank on its stand over the stairs, with the pipes down from it.
  const tank = rand() < 0.65 ? 0x2b2c2d : 0xcfcabd;
  for (const a of [-0.55, 0.55])
    for (const b of [-0.55, 0.55])
      box(0xbdb6a8, u + a, 3.05, w + b, 0.16, 0.6, 0.16);
  lathe(
    tank,
    u,
    3.34,
    w,
    [
      [0.02, 0],
      [0.78, 0],
      [0.8, 0.45],
      [0.75, 0.5],
      [0.8, 0.55],
      [0.8, 1.05],
      [0.7, 1.3],
      [0.24, 1.42],
      [0.24, 1.52],
      [0.02, 1.52],
    ],
    12,
  );
  box(0x8f8b82, u + 0.92, 1.9, w, 0.06, 3.1, 0.06);
  // Television aerials.
  for (let k = 0; k < 2; k++) {
    const x = 4.6 * (rand() * 2 - 1),
      z = 4.6 * (rand() * 2 - 1),
      up = 2.6 + 1.6 * rand();
    beam(IRON, new V(x, 0, z), new V(x, up, z), 0.045);
    beam(IRON, new V(x - 0.7, up - 0.1, z), new V(x + 0.7, up - 0.1, z), 0.03);
    for (let j = 0; j < 5; j++)
      box(IRON, x - 0.6 + j * 0.3, up - 0.1, z, 0.022, 0.022, 0.9 - j * 0.1);
  }
  return bake();
}

/** A hipped roof of clay tiles over twelve metres square, eaves at y = 0. */
export function tiledRoof() {
  const { add, box, bake } = workshop(false);
  const eave = 6.75,
    high = 3.5,
    ridge = 1.9;
  const clay = [0x8a4f38, 0x7a4433, 0x96593f, 0x6d4034];
  const courses = 9,
    lanes = 18;
  // Overlapping courses, each a little proud of the one below it.
  for (const turn of [0, 1, 2, 3]) {
    const spin = new T.Quaternion().setFromAxisAngle(
      new V(0, 1, 0),
      (turn * Math.PI) / 2,
    );
    const long = turn % 2 === 0; // the ridge runs along x
    for (let k = 0; k < courses; k++) {
      const ring = (t: number) => ({
        out: T.MathUtils.lerp(eave, long ? 0 : ridge, t),
        half: T.MathUtils.lerp(eave, long ? ridge : 0, t),
        y: high * t,
      });
      const a = ring(k / courses),
        b = ring((k + 1) / courses);
      for (let j = 0; j < lanes; j++) {
        const [p, q] = [(2 * j) / lanes - 1, (2 * j + 2) / lanes - 1];
        const g = new T.BufferGeometry();
        const lift = 0.09,
          m = (p + q) / 2;
        // Two slopes to a lane read as the roll of the tiles.
        const row = (r: typeof a, up: number) => [
          [p * r.half, r.y + up, r.out],
          [m * r.half, r.y + up + 0.07, r.out],
          [q * r.half, r.y + up, r.out],
        ];
        const pts = [...row(a, lift), ...row(b, 0)];
        const tri = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4];
        g.setAttribute(
          "position",
          new T.Float32BufferAttribute(
            tri.flatMap((i) => pts[i]),
            3,
          ),
        );
        g.computeVertexNormals();
        add(g, clay[(j * 7 + k * 5 + turn) % 4], 0, 0, 0, 1, 1, 1, spin);
      }
    }
    // Battens under the tiles, dark in the slits between the courses.
    const [half, out] = long ? [ridge, 0] : [0, ridge];
    const under = new T.BufferGeometry();
    under.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [
          [-eave, 0, eave],
          [eave, 0, eave],
          [half, high, out],
          [-eave, 0, eave],
          [half, high, out],
          [-half, high, out],
        ].flat(),
        3,
      ),
    );
    under.computeVertexNormals();
    add(under, 0x2e1d16, 0, -0.03, 0, 1, 1, 1, spin);
    // Rafters' board along the eaves.
    const board = new T.BoxGeometry(2 * eave, 0.2, 0.06).translate(
      0,
      0,
      eave - 0.05,
    );
    add(board, TEAK, 0, 0, 0, 1, 1, 1, spin);
  }
  box(0x74402f, 0, high + 0.09, 0, 2 * ridge + 0.3, 0.16, 0.3);
  // The soffit, so that the street does not look up into the slates.
  box(0x4a3a2c, 0, -0.02, 0, 2 * eave - 0.1, 0.04, 2 * eave - 0.1);
  return bake();
}
