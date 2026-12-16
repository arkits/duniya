// The paved walk along Powai Lake, either side of the pier, and the domed
// towers on the opposite shore that face it.
import * as T from "three";
import { GLASS, PAVING, STONE, TILE_ROOF, type Workshop } from "./heritage.ts";
import { props, cream, iron, timber } from "./district-props.ts";
import {
  lakeWalk,
  lakeLamps,
  lakeSeats,
  pier,
  skyline,
} from "./pier-layout.ts";

export function lakeside(w: Workshop) {
  const { box, ring, put, fine } = w,
    { lantern, bar } = props(w);
  const { west, east, depth } = lakeWalk,
    width = east - west,
    mid = (west + east) / 2;
  const stone = 0xa39382;
  // Retaining wall down into the lake bed, coping, and warm sandstone flags.
  box(mid, -2.45, -depth / 2, width, 4.88, depth, 0xc2a283, PAVING);
  box(mid, -1.2, -depth - 0.12, width + 0.2, 2.2, 0.26, stone, STONE);
  for (const [a, b] of [
    [west, -pier.half],
    [pier.half, east],
  ]) {
    box((a + b) / 2, 0.05, -depth + 0.14, b - a, 0.16, 0.42, 0xcdbb9e);
    // Darker border courses, as laid on the real lakefront.
    for (const z of [-depth + 0.75, -0.42])
      box((a + b) / 2, 0.004, z, b - a, 0.012, 0.3, 0x8d6a52);
    const n = Math.round((b - a) / 2.35),
      step = (b - a) / n;
    for (let i = 0; i <= n; i++) {
      const x = a + i * step;
      box(x, 0.62, -depth + 0.14, 0.095, 1.1, 0.095, iron);
      ring(x, 1.16, -depth + 0.14, 0.07, 0.1, iron, 0.02, 0, 8);
      if (i === n) continue;
      if (fine)
        for (let k = 1; k < 11; k++)
          box(
            x + (k * step) / 11,
            0.62,
            -depth + 0.14,
            0.022,
            0.86,
            0.022,
            iron,
          );
    }
    for (const y of [0.2, 1.06])
      box((a + b) / 2, y, -depth + 0.14, b - a, 0.05, 0.055, iron);
    for (const x of [west, east])
      if (x === a || x === b)
        for (const y of [0.2, 1.06])
          box(x, y, -depth / 2 - 1.3, 0.05, 0.05, depth - 2.8, iron);
  }
  for (const x of lakeLamps) lantern(x, 0, -depth + 0.85, 3.5, true);
  // Cast-iron and timber benches looking across the water.
  for (const x of lakeSeats) {
    for (const side of [-1, 1]) {
      const u = x + side * 0.88;
      bar([u, 0, -0.95], [u, 0.46, -1.08], 0.06, iron);
      bar([u, 0, -1.5], [u, 0.46, -1.42], 0.06, iron);
      bar([u, 0.42, -0.98], [u, 0.98, -0.74], 0.055, iron);
      bar([u, 0.66, -1.42], [u, 0.68, -0.9], 0.05, iron);
      bar([u, 0.46, -1.42], [u, 0.66, -1.42], 0.045, iron);
    }
    for (let k = 0; k < 4; k++)
      box(x, 0.47, -1.44 + k * 0.135, 1.95, 0.04, 0.11, timber);
    for (let k = 0; k < 3; k++)
      box(x, 0.62 + k * 0.145, -0.9 + k * 0.06, 1.95, 0.1, 0.035, timber);
  }
  // A litter bin and the crocodile warning, which is real.
  ring(-9, 0, -0.95, 0.2, 0.82, 0x31473c, 0.23, 0, 12);
  ring(-9, 0.82, -0.95, 0.25, 0.07, iron, 0.2, 0, 12);
  const sign = -13;
  for (const s of [-1, 1])
    ring(sign + s * 0.62, 0, -depth + 0.36, 0.03, 1.86, 0x8f9489, 0.03, 0, 6);
  box(sign, 1.5, -depth + 0.38, 1.5, 0.86, 0.04, 0xf0b521);
  box(sign, 1.5, -depth + 0.404, 1.4, 0.76, 0.012, 0xf6ecd2);
  const triangle = new T.Shape([
    new T.Vector2(-0.27, -0.24),
    new T.Vector2(0.27, -0.24),
    new T.Vector2(0, 0.25),
  ]);
  put(
    new T.ShapeGeometry(triangle),
    sign - 0.36,
    1.5,
    -depth + 0.416,
    0xc8281f,
  );
  put(
    new T.ShapeGeometry(triangle).scale(0.7, 0.7, 1),
    sign - 0.36,
    1.485,
    -depth + 0.421,
    0xf6ecd2,
  );
  if (!fine) return;
  box(sign - 0.36, 1.46, -depth + 0.426, 0.22, 0.03, 0.006, 0x1d1b18);
  bar(
    [sign - 0.45, 1.46, -depth + 0.426],
    [sign - 0.27, 1.54, -depth + 0.426],
    0.02,
    0x1d1b18,
  );
  // Lines of lettering, too small to read from the path.
  for (const [k, length] of [0.62, 0.48, 0.56, 0.4].entries())
    box(
      sign + 0.27,
      1.75 - k * 0.15,
      -depth + 0.414,
      length,
      k ? 0.05 : 0.085,
      0.006,
      k ? 0x2b2926 : 0xb0241d,
    );
}

const halls = [
  { u: -19.5, v: 11, r: 5.6 },
  { u: 21.5, v: 11.5, r: 6.6 },
];

export function hiranandani(w: Workshop) {
  const { box, ring, put } = w;
  const sand = 0xd9c3a0,
    pale = 0xeadabd,
    shade = 0x57616a,
    roof = 0xa5492f;
  for (const { u, v, w: size, h } of skyline) {
    const half = size / 2;
    box(u, 3, v, size + 4.4, 18, size + 4.4, pale);
    box(u, 12.3, v, size + 5.2, 0.7, size + 5.2, cream);
    box(u, h / 2 + 4, v, size, h, size, sand);
    // Recessed window bays between pilasters, broken by each floor slab.
    for (const [dx, dz] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      const wide = (a: number, b: number) => (dx ? [b, a] : [a, b]);
      for (let k = -2; k <= 2; k++) {
        const off = k * size * 0.185;
        const [a, b] = wide(size * 0.1, 0.24);
        box(
          u + dx * half + (dx ? 0 : off),
          h / 2 + 5,
          v + dz * half + (dz ? 0 : off),
          a,
          h - 14,
          b,
          shade,
          GLASS,
        );
      }
      // A taller centre bay runs up into a pediment.
      const [a, b] = wide(size * 0.36, 1.2);
      box(u + dx * half, h + 3.4, v + dz * half, a, 5, b, pale);
      const gable = new T.CylinderGeometry(0, size * 0.25, 2.5, 4, 1)
        .rotateY(Math.PI / 4)
        .scale(dx ? 0.35 : 1, 1, dx ? 1 : 0.35);
      put(gable, u + dx * half, h + 7.1, v + dz * half, roof, TILE_ROOF);
    }
    for (let y = 16; y < h; y += 3.4)
      box(u, y, v, size + 0.36, 0.55, size + 0.36, sand);
    for (const y of [14, h * 0.45, h * 0.8, h + 3.8])
      box(u, y, v, size + 1.5, 0.8, size + 1.5, pale);
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        box(u + s * half, h / 2 + 4, v + t * half, 2.1, h + 0.6, 2.1, pale);
        box(u + s * half, h + 6, v + t * half, 2.7, 3.6, 2.7, pale);
        put(
          new T.ConeGeometry(2.3, 2.7, 4).rotateY(Math.PI / 4),
          u + s * half,
          h + 9.1,
          v + t * half,
          roof,
          TILE_ROOF,
        );
      }
    // Stepped crown, hipped roof and cupola.
    box(u, h + 6.8, v, size * 0.72, 6.4, size * 0.72, pale);
    box(u, h + 10.2, v, size * 0.8, 0.7, size * 0.8, cream);
    put(
      new T.ConeGeometry(size * 0.56, 6.2, 4).rotateY(Math.PI / 4),
      u,
      h + 13.6,
      v,
      roof,
      TILE_ROOF,
    );
    ring(u, h + 14.8, v, 1.3, 2.5, cream, 1.3, 0, 10);
    ring(u, h + 17.3, v, 1.6, 2.2, roof, 0.08, 0, 10);
  }
  for (const { u, v, r } of halls) {
    box(u, 4, v, r * 3.1, 17, r * 2.4, pale);
    box(u, 12.8, v, r * 3.3, 0.8, r * 2.6, cream);
    for (let k = -4; k <= 4; k++) {
      ring(u + k * r * 0.36, 1.5, v + r * 1.32, 0.42, 10.5, cream, 0.36, 0, 10);
      box(
        u + k * r * 0.36 + r * 0.18,
        6.4,
        v + r * 1.2,
        r * 0.18,
        7,
        0.2,
        shade,
        GLASS,
      );
    }
    box(u, 12, v + r * 1.32, r * 3.3, 1.1, 1.2, cream);
    ring(u, 13, v, r * 0.94, 4.6, pale, r * 0.94, 0, 24);
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      ring(
        u + Math.sin(a) * r,
        13,
        v + Math.cos(a) * r,
        0.36,
        4.4,
        cream,
        0.36,
        0,
        8,
      );
    }
    ring(u, 17.4, v, r * 1.08, 0.7, cream, r * 1.08, 0, 24);
    put(
      new T.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(
        1,
        1.12,
        1,
      ),
      u,
      18,
      v,
      0x547f86,
    );
    ring(u, 18 + r * 1.08, v, r * 0.17, 1.9, cream, r * 0.17, 0, 10);
    ring(u, 19.9 + r * 1.08, v, r * 0.2, 1.7, 0x547f86, 0.05, 0, 10);
  }
}
