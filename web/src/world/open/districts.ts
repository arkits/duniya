// District scenes share the same cached geometry and two levels of detail
// as the large landmark buildings.
import * as T from "three";
import { borivali, dharavi, juhu } from "./bazaars.ts";
import { stationYard } from "./station-yard.ts";
import { hiranandani } from "./lakeside.ts";
import { banyan } from "./planting.ts";
import { shores, lamps, tanks } from "./district-layout.ts";
import { props, iron, cream, timber, tin } from "./district-props.ts";
import { STONE, GLASS, TILE_ROOF, PAVING, type Workshop } from "./heritage.ts";

function waterfront(w: Workshop, shore: (typeof shores)[number]) {
  const { edge, grade, id } = shore;
  const { put, box, fine } = w,
    { lantern, board } = props(w);
  const x = -edge,
    carter = id === "carter";
  const granite = 0x988e7e;
  function slab(
    u: number,
    y: number,
    width: number,
    h: number,
    color: number,
    finish = 0,
  ) {
    const g = new T.BoxGeometry(width, h, 80);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + grade * p.getZ(i));
    g.computeVertexNormals();
    put(g, u, y, 0, color, finish);
  }
  slab(x - 3.12, -3.54, 7.74, 7.08, carter ? 0xc0997c : 0xb8afa0, PAVING);
  slab(x - 6.68, 0.31, 0.48, 0.66, granite, STONE);
  slab(x - 6.68, 0.68, 0.61, 0.118, 0xdbc8ac);
  for (const s of [-1, 1])
    box(
      x - 5,
      grade * s * 39.72 + 0.344,
      s * 39.72,
      3.5,
      0.69,
      0.46,
      granite,
      STONE,
    );
  for (const z of lamps) {
    lantern(x - 6, grade * z, z, 3.67);
    if (z === 36) continue;
    const v = z + 7,
      y = grade * v;
    for (const d of [-0.85, 0.85]) {
      box(x - 1.2, y + 0.243, v + d, 0.54, 0.47, 0.077, iron);
      box(x - 0.91, y + 0.57, v + d, 0.067, 1.02, 0.087, iron);
    }
    for (let k = 0; k < 4; k++) {
      box(x - 1.48 + k * 0.158, y + 0.517, v, 0.14, 0.064, 2.37, timber);
      box(x - 0.96, y + 0.667 + k * 0.116, v, 0.059, 0.098, 2.37, timber);
    }
  }
  board(
    carter ? 14 : 15,
    x - 6,
    2.36,
    carter ? -18 : 18,
    2.34,
    carter ? Math.PI : 0,
  );
  if (!fine) return;
  for (let i = 0; i < 104; i++) {
    const z = -39.5 + (i % 52) * 1.53;
    const k = 0.97 + 0.55 * Math.sin(i * 68.13) ** 2;
    put(
      new T.DodecahedronGeometry(k).rotateY(i).rotateZ(i * 0.8),
      x - 8.03 - Math.floor(i / 52) * 1.76,
      grade * z - (i < 52 ? 1.47 : 2.56),
      z,
      [0x5c5449, 0x716357, 0x47403e, 0x373a39][i % 4],
    );
  }
}

// A fused, fluted trunk and the aerial roots it has let down over the years.
// The crown is made of ordinary street-tree canopies (planting.ts).
function banyanRoots({ put, fine }: Workshop) {
  const { u, v, trunk } = banyan;
  const noise = (k: number) => {
    const n = Math.sin(k * 37.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const bark = [0x6b5a48, 0x5a4a3b, 0x7a6853, 0x66543f];
  function root(points: number[][], r: number, tip: number, colour: number) {
    const curve = new T.CatmullRomCurve3(
      points.map(([x, y, z]) => new T.Vector3(x, y, z)),
    );
    const steps = fine ? 10 : 4;
    const g = new T.TubeGeometry(curve, steps, 1, fine ? 7 : 4, false);
    const { position, normal, uv } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const k = 1 - (r + (tip - r) * uv.getX(i));
      position.setXYZ(
        i,
        position.getX(i) - normal.getX(i) * k,
        position.getY(i) - normal.getY(i) * k,
        position.getZ(i) - normal.getZ(i) * k,
      );
    }
    put(g, u, 0, v, colour);
  }
  // Strands wind up the core and flare into surface roots.
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4,
      b = a + 0.5 + noise(i),
      r = trunk * (0.42 + 0.36 * noise(i + 5));
    root(
      [
        [
          Math.sin(a) * trunk * (1.6 + noise(i)),
          -0.25,
          Math.cos(a) * trunk * (1.6 + noise(i)),
        ],
        [Math.sin(a) * r * 1.25, 0.7, Math.cos(a) * r * 1.25],
        [Math.sin((a + b) / 2) * r, 2.6, Math.cos((a + b) / 2) * r],
        [Math.sin(b) * r * 1.1, 4.7, Math.cos(b) * r * 1.1],
        [Math.sin(b) * (r + 1.5), 6.6 + noise(i), Math.cos(b) * (r + 1.5)],
        [Math.sin(b) * (r + 3.3), 8.1 + noise(i), Math.cos(b) * (r + 3.3)],
      ],
      0.15 + 0.17 * noise(i + 2),
      0.07,
      bark[i % 4],
    );
  }
  // Curtains of aerial roots, some of which have reached the ground.
  for (let i = 0; i < (fine ? 64 : 10); i++) {
    const a = i * 2.4,
      r = 1.1 + 2.7 * noise(i + 60),
      x = Math.sin(a) * r,
      z = Math.cos(a) * r;
    const foot = i % 7 === 0 && x > -1.6 ? -0.1 : 2.7 + 2.5 * noise(i + 70);
    root(
      [
        [x * 0.86, 7.7 + noise(i), z * 0.86],
        [x, 5.9, z],
        [x + 0.2 * (noise(i + 9) - 0.5), (5.9 + foot) / 2, z],
        [x + 0.12, foot, z + 0.14 * noise(i)],
      ],
      foot < 0 ? 0.08 : 0.026,
      foot < 0 ? 0.11 : 0.008,
      bark[(i + 1) % 4],
    );
  }
}

function malabar(w: Workshop) {
  const { box, ring, put, fine } = w,
    { lantern } = props(w);
  const plaster = 0xead7b0;
  for (let i = -5; i <= 5; i++) {
    const z = i * 4;
    box(12, 1.17, z, 0.67, 3.36, 0.67, plaster);
    box(12, 2.87, z, 0.87, 0.19, 0.87, cream);
    if (Math.abs(i) <= 1) lantern(12, 2.97, z, 0.24);
    if (i === 5) continue;
    const gate = i === -1 || i === 0;
    if (!gate) {
      box(12, 0.27, z + 2, 0.4, 1.94, 4, plaster, STONE);
      box(12, 1.26, z + 2, 0.47, 0.12, 4, cream);
    }
    for (const y of [gate ? 0.29 : 1.45, 2.27])
      box(12, y, z + 2, 0.09, 0.084, 4, iron);
    for (let k = 1; k < 20; k++) {
      const v = z + 0.2 * k,
        top = gate ? 2.52 + 0.66 * Math.cos(v * 0.38) : 2.43;
      box(12, top / 2, v, 0.047, top, 0.047, iron);
      if (fine) ring(12, top, v, 0.059, 0.126, 0xb6984f, 0.004, 0, 5);
    }
  }
  banyanRoots(w);
  // The curved road reveals the villa above its boundary wall.
  box(28, 4.2, 0, 16, 12, 28, plaster);
  for (const y of [1.7, 5.86, 10.26])
    box(27.72, y, 0, 17.2, 0.39, 28.74, cream);
  put(
    new T.ConeGeometry(Math.SQRT2, 4.52, 4)
      .rotateY(Math.PI / 4)
      .scale(9.03, 1, 14.92),
    28,
    12.68,
    0,
    0xa6492e,
    TILE_ROOF,
  );
  for (let j = -3; j <= 3; j++) {
    for (const y of [3.91, 8]) {
      box(19.94, y, j * 3.87, 0.18, 3, 2.29, cream);
      box(19.82, y, j * 3.87, 0.14, 2.72, 1.85, 0x2e4651, GLASS);
      box(19.73, y, j * 3.87, 0.09, 2.8, 0.07, cream);
    }
    ring(19.28, 1, j * 3.87 + 1.6, 0.26, 9.16, cream, 0.21, 0, 10);
  }
}

function aarey(w: Workshop) {
  const { box, ring, put, fine } = w,
    { bar, board, cable } = props(w);
  const grey = 0xa5a89e,
    green = 0x437471;
  box(18, 1.17, 0, 5.5, 3.57, 8.5, green, tin);
  box(15.2, 1.7, 0, 0.16, 1.55, 5.67, 0x252820);
  box(14.8, 0.92, 0, 1, 0.11, 6.18, timber);
  put(
    new T.BoxGeometry(8.3, 0.17, 9.35).rotateZ(0.11),
    16.8,
    3.24,
    0,
    0x926046,
    tin,
  );
  for (const s of [-1, 1]) {
    box(13.54, 1.34, s * 4, 0.15, 3.08, 0.15, timber);
    bar([13.54, 2.06, s * 4], [14.37, 3.03, s * 4], 0.09, timber);
    for (let j = 0; j < 3; j++) {
      const z = s * (j * 0.66 + 1.42);
      ring(13.91, 0, z, 0.27, 0.64, 0xc6c5b9, 0.27, 0, 12);
      ring(13.91, 0.64, z, 0.27, 0.14, grey, 0.16, 0, 12);
      ring(13.91, 0.78, z, 0.177, 0.12, iron, 0.177, 0, 10);
    }
  }
  board(4, 13.32, 2.83, 0, 3.7, -Math.PI / 2);
  box(12, 1.29, 5, 0.12, 3.27, 0.12, iron);
  board(3, 12, 2.31, 5.12, 3.2, -0.45);
  for (const side of [-1, 1]) {
    const x = side * 10.2,
      from = side < 0 ? -37 : -34,
      to = side < 0 ? 37 : -10;
    bar([x, 0.81 + 0.025 * from, from], [x, 0.81 + 0.025 * to, to], 0.27, grey);
    for (let z = from; z <= to; z += 3) {
      box(x, 0.19 + 0.025 * z, z, 0.115, 1.36, 0.18, iron);
      if (fine)
        box(x, 0.82 + 0.025 * z, z + 0.161, 0.27, 0.14, 0.061, 0xffae2b);
    }
  }
  for (let i = 0; i < 4; i++) {
    const z = -36 + i * 21;
    ring(-10.78, -0.59 + 0.025 * z, z, 0.145, 8.5, 0x756254, 0.109, 0, 8);
    box(-10.78, 7.4 + 0.025 * z, z, 2.19, 0.127, 0.14, timber);
    if (i < 3)
      for (const x of [-11.7, -10.78, -9.86])
        cable(
          [x, 7.5 + 0.025 * z, z],
          [x, 7.5 + 0.025 * (z + 21), z + 21],
          1.1,
        );
    box(-10.3, 1.38 + 0.025 * z, z, 0.083, 2.06, 0.08, iron);
    box(-10.3, 2.1 + 0.025 * z, z, 0.89, 1.16, 0.078, 0xf8ba24);
    for (const s of [-1, 1])
      put(
        new T.BoxGeometry(0.21, 0.69, 0.06).rotateZ(s * 0.75),
        -10.3,
        2.1 + 0.025 * z + 0.234 * s,
        z + 0.054,
        iron,
      );
  }
}

function trombay(w: Workshop) {
  const { box, put, fine } = w,
    { bar } = props(w);
  box(0, 0.24, -6, 31, 0.66, 0.63, 0x86775f, STONE);
  box(0, 0.61, -6, 31, 0.12, 0.74, 0xbaa686);
  if (fine) {
    for (let i = 0; i < 44; i++) {
      const x = (i % 2 ? 1 : -1) * (6 + 9 * Math.abs(Math.sin(i * 7.32))),
        z = -7.2 - (i % 4) * 0.62;
      put(
        new T.DodecahedronGeometry(1)
          .rotateY(i)
          .scale(1.11, 0.49 + 0.37 * Math.sin(i), 1.19),
        x,
        -0.28,
        z,
        i % 2 ? 0x8d7358 : 0x685744,
      );
    }
  }
  box(-12, 1.61, 5, 6, 3.36, 5, 0xb29677);
  box(-12, 3.33, 5, 6.5, 0.22, 5.5, cream);
  box(-10, 1.41, 7.55, 1.21, 2.72, 0.14, iron);
  for (let k = 0; k < 9; k++) {
    const r = 2.2 - 0.195 * k,
      b = r - 0.195,
      y = k * 3;
    const color = k % 2 ? cream : 0xa73724;
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const a: [number, number, number] = [-12 + r * s, y, -1 + r * t];
        bar(a, [-12 + b * s, y + 3, -1 + b * t], 0.145, color);
        bar(a, [-12 - b * s, y + 3, -1 + b * t], 0.076, color);
        bar(a, [-12 + b * s, y + 3, -1 - b * t], 0.076, color);
      }
    if (k % 2 && fine) {
      put(
        new T.SphereGeometry(0.86, 10, 6).scale(1, 1, 0.35),
        -12,
        y + 1,
        r - 0.8,
        0xc3bfb4,
      );
      box(-12 + r, y + 2, -1, 0.28, 2.25, 0.44, cream);
    }
  }
}

function works({ box, ring, fine }: Workshop) {
  for (const x of [-48, -14, 20, 54])
    for (const z of [-30, 7]) {
      const y = 18 - 0.071 * x - 0.055 * z;
      ring(x, -10, z, 14, y + 10, 0xe2d6bd, 14, 0, 32);
      ring(x, y - 6, z, 14.09, 1.4, 0xb24729, 14.09, 0, 32);
      ring(x, y, z, 14.17, 1.6, 0xb8b3aa, 2.8, 0, 32);
      ring(x, y + 1.6, z, 2.7, 0.77, iron, 2.7, 0, 12);
      if (fine)
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          box(
            x + Math.sin(a) * 13.8,
            y + 0.55,
            z + Math.cos(a) * 13.8,
            0.08,
            1.1,
            0.08,
            iron,
          );
          box(
            x + Math.sin(a) * 13.8,
            y + 1.1,
            z + Math.cos(a) * 13.8,
            3.73,
            0.07,
            0.07,
            iron,
            0,
            a,
          );
        }
    }
  for (let x = -60; x <= 60; x += 10) {
    box(x, 0, 33, 0.97, 19, 6.4, 0x716f69);
    box(x, 9, 33, 1.4, 0.67, 7.3, iron);
  }
  for (let k = -1; k <= 1; k++)
    box(0, 10, 33 + k * 2, 124, 1.43, 1.43, 0xaaa19a);
}

function harbour(w: Workshop) {
  const { box, ring, fine } = w,
    { bar } = props(w);
  const rust = 0xb04c2e,
    grey = 0x999893,
    ochre = 0xda8229;
  for (const x of tanks)
    for (const z of [-20, 12, 43]) {
      ring(x, -2, z, 10.7, 16, 0xd5ccba, 10.7, 0, 22);
      ring(x, 9, z, 10.78, 1.31, rust, 10.78, 0, 22);
      ring(x, 14, z, 10.9, 1.56, grey, 3, 0, 22);
    }
  for (const x of [13, 39, 65]) {
    box(x, 5, 18, 20, 14, 51, grey, tin);
    ring(x, 12, 3, 3.2, 36, 0xe2ded3, 1.96, 0, 12);
    for (let y = 26; y < 48; y += 8)
      ring(
        x,
        y,
        3,
        3.27 - 0.034 * (y - 12),
        4,
        rust,
        3.16 - 0.034 * (y - 12),
        0,
        12,
      );
    for (let i = 0; i < 4; i++) {
      ring(x - 6 + i * 4, 11, 26, 1.77, 14 + (i % 3) * 5, 0x756d61, 1.65, 0, 8);
      if (fine)
        for (let y = 14; y < 25; y += 3)
          ring(x - 6 + i * 4, y, 26, 2, 0.32, cream, 2, 0, 8);
    }
  }
  for (const x of [14, 55]) {
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        bar(
          [x + s * 10, -2, -32 + t * 8],
          [x + s * 4, 27, -32 + t * 4],
          1.46,
          ochre,
        );
    box(x, 27, -32, 15, 3, 13, ochre);
    box(x, 31, -45, 2, 2.1, 61, ochre);
    for (const s of [-1, 1]) {
      bar([x, 44, -33], [x, 31, -33 + s * 17], 0.88, ochre);
      bar([x, 44, -33], [x, 31, -33 + s * 29], 0.17, iron);
    }
  }
}
export const districtBuilders = {
  borivali(w: Workshop) {
    borivali(w);
    stationYard(w);
  },
  hiranandani,
  lakeHomes: hiranandani,
  dharavi,
  juhu,
  malabar,
  aarey,
  trombay,
  works,
  harbour,
  worli: (w: Workshop) => waterfront(w, shores[0]),
  carter: (w: Workshop) => waterfront(w, shores[1]),
};
