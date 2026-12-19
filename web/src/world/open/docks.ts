// Trombay: the lookout wall on the hill, and the refinery, quay and ships it
// looks down on. The dock basin itself is dredged in district-layout.ts.
import * as T from "three";
import { STONE, TILE_ROOF, type Workshop } from "./heritage.ts";
import {
  HARBOUR,
  containers,
  flare,
  stacks,
  tanks,
} from "./district-layout.ts";
import { props, cream, iron, tin } from "./district-props.ts";

const noise = (k: number) => {
  const n = Math.sin(k * 71.7 + 3.1) * 43758.5453;
  return n - Math.floor(n);
};
const boxes = [
  0xa8402c, 0x2b5f86, 0xd08a2e, 0x3c7a55, 0x8f9496, 0x7a2f35, 0x2f4660,
  0xc9c1ad,
];

// Rubble masonry, laid dry with a broken top, and a run of chain link.
export function lookout({ box, put, ring, fine }: Workshop) {
  box(0, 0.16, -6, 31, 0.5, 0.46, 0x6f6352, STONE);
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 46; k++) {
      const n = noise(k + row * 50);
      if (row === 2 && n < 0.3) continue;
      const w = 0.5 + 0.34 * noise(k * 3 + row),
        h = 0.25 + 0.09 * n;
      put(
        (fine
          ? new T.DodecahedronGeometry(0.62).scale(w * 0.74, h * 1.25, 0.46)
          : new T.BoxGeometry(w * 1.1, h, 0.6)
        ).rotateY(0.9 * (n - 0.5)),
        -15.3 + (k + (row % 2) / 2) * 0.675,
        0.09 + row * 0.235,
        -6 + 0.1 * (n - 0.5),
        [0x8c7b63, 0x77694f, 0x9a8a70, 0x6a5f50][Math.floor(n * 4)],
      );
    }
  if (!fine) return;
  for (const x of [-9.6, -6.9, -4.2]) {
    ring(x, 0, -4.9, 0.045, 2.35, 0x6d7069, 0.045, 0, 7);
    ring(x, 2.35, -4.9, 0.06, 0.06, iron, 0.03, 0, 7);
  }
  for (const y of [0.1, 2.24]) box(-6.9, y, -4.9, 5.4, 0.04, 0.04, 0x6d7069);
  for (let k = -11; k < 28; k++)
    for (const s of [-1, 1]) {
      // Clip each diagonal to the panel.
      const x0 = -9.6 + k * 0.196,
        a = Math.max(0, (-9.6 - x0) / 2.1),
        b = Math.min(1, (-4.2 - x0) / 2.1);
      if (b <= a) continue;
      const mid = (a + b) / 2,
        u = x0 + mid * 2.1;
      put(
        new T.BoxGeometry(
          0.011,
          (b - a) * Math.hypot(2.1, 2.14),
          0.011,
        ).rotateZ(-Math.atan2(2.1, 2.14) * s),
        s > 0 ? u : -13.8 - u,
        0.1 + mid * 2.14,
        -4.9,
        0x8b8f88,
      );
    }
}

// Lengthwise hull with a raked bow at +X. The waterline is at y = 0.
function hull(length: number, beam: number, height: number) {
  const half = beam / 2,
    b = length / 2;
  const s = new T.Shape();
  s.moveTo(-b, -half * 0.8);
  s.lineTo(-b + beam * 0.3, -half);
  s.lineTo(b - beam * 1.25, -half);
  s.quadraticCurveTo(b - beam * 0.4, -half * 0.8, b, 0);
  s.quadraticCurveTo(b - beam * 0.4, half * 0.8, b - beam * 1.25, half);
  s.lineTo(-b + beam * 0.3, half);
  s.lineTo(-b, half * 0.8);
  const g = new T.ExtrudeGeometry(s, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 5,
    steps: 1,
  }).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  // The stem rakes back towards the water.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    if (x > b - beam && p.getY(i) < 0.5) p.setX(i, x - (x - b + beam) * 0.35);
  }
  g.computeVertexNormals();
  return g;
}
type Ship = {
  /** Middle of the hull in the harbour's frame. */
  u: number;
  v: number;
  length: number;
  beam: number;
  colour: number;
  cargo: "boxes" | "oil" | "bulk";
  turn: number;
};
export const ships: Ship[] = [
  {
    u: -62,
    v: -78,
    length: 118,
    beam: 19,
    colour: 0x24415c,
    cargo: "boxes",
    turn: 0,
  },
  {
    u: 72,
    v: -77,
    length: 98,
    beam: 17,
    colour: 0x8c2f24,
    cargo: "oil",
    turn: 0,
  },
  {
    u: 150,
    v: -168,
    length: 108,
    beam: 18,
    colour: 0x2c5148,
    cargo: "bulk",
    turn: 2.8,
  },
  {
    u: -150,
    v: -190,
    length: 92,
    beam: 16,
    colour: 0x3a3f46,
    cargo: "oil",
    turn: 0.35,
  },
  {
    u: 40,
    v: -330,
    length: 84,
    beam: 15,
    colour: 0x7d4a2a,
    cargo: "bulk",
    turn: Math.PI / 2,
  },
];
const WATER = -1.85; // the sea, below the level of the site

function ship({ put, fine }: Workshop, s: Ship, index: number) {
  const { length, beam } = s,
    cos = Math.cos(s.turn),
    sin = Math.sin(s.turn);
  const add = (
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    colour: number,
    finish = 0,
  ) =>
    put(
      g.rotateY(s.turn),
      s.u + x * cos + z * sin,
      WATER + y,
      s.v - x * sin + z * cos,
      colour,
      finish,
    );
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    finish = 0,
  ) => add(new T.BoxGeometry(w, h, d), x, y, z, colour, finish);
  const deck = s.cargo === "oil" ? 5.6 : 7.4;
  add(hull(length, beam, 2), 0, -0.6, 0, 0x86301f);
  add(hull(length, beam, deck - 1.4), 0, 1.4, 0, s.colour);
  add(hull(length * 0.985, beam * 0.95, 0.4), 0, deck, 0, 0x6f4a3c);
  // Accommodation block, bridge wings and funnel at the stern.
  const stern = -length / 2 + 12;
  box(stern, deck + 5.5, 0, 9, 11, beam * 0.72, 0xe9e4d6);
  box(stern + 0.6, deck + 12, 0, 6.5, 2.4, beam * 1.02, 0xe9e4d6);
  box(stern + 3.9, deck + 12.2, 0, 0.2, 1, beam * 0.96, 0x22303a);
  for (let k = 0; k < 3; k++)
    box(stern + 4.56, deck + 2.6 + k * 3, 0, 0.1, 0.9, beam * 0.6, 0x35434c);
  box(
    stern - 6,
    deck + 8.5,
    0,
    4,
    9,
    4.4,
    [0xd97a25, 0x27557a, 0xb8352a][index % 3],
  );
  box(stern - 6, deck + 13.3, 0, 4.2, 1.2, 4.6, 0x23211f);
  const from = stern + 9,
    to = length / 2 - beam * 1.1;
  if (s.cargo === "boxes")
    for (let x = from + 3; x < to - 3; x += 7)
      for (let r = 0; r < 5; r++) {
        const n = noise(x * 3 + r * 11 + index),
          tall = 2 + Math.floor(n * 3.6);
        for (let h = 0; h < tall; h++)
          box(
            x,
            deck + 1.8 + h * 2.7,
            (r - 2) * (beam * 0.185),
            6.4,
            2.6,
            beam * 0.175,
            boxes[Math.floor(noise(x + r * 5 + h * 17) * boxes.length)],
            tin,
          );
      }
  else if (s.cargo === "oil") {
    for (const z of [-1.1, 0, 1.1])
      box((from + to) / 2, deck + 1.5, z, to - from, 0.5, 0.5, 0xa94a33);
    for (let x = from + 6; x < to; x += 13) {
      box(x, deck + 0.9, 0, 1.1, 1.1, beam * 0.8, 0x9c9488);
      box(x, deck + 3.4, 0, 0.7, 6, 0.7, 0xd9d2c0);
    }
  } else
    for (let x = from + 7; x < to - 4; x += 17) {
      box(x, deck + 1.4, 0, 12, 2, beam * 0.66, 0x7f8a82);
      box(x + 8, deck + 7, 0, 1.2, 13, 1.2, 0xd8a13c);
      if (fine || index === 2)
        add(
          new T.BoxGeometry(13, 0.8, 0.8).rotateZ(0.55),
          x + 3,
          deck + 15.4,
          0,
          0xd8a13c,
        );
    }
  box(length / 2 - beam * 0.5, deck + 4, 0, 0.5, 8, 0.5, 0xe0d8c6);
}

export function harbour(w: Workshop) {
  const { put, box, ring, fine } = w,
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
  for (const x of stacks) {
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
  // Made ground, quay wall and fenders.
  const { width, quay } = HARBOUR;
  box(0, -0.9, 5, width * 2, 2.5, 130, 0x8b8172);
  box(0, -3.34, quay + 3, width * 2, 7.4, 8, 0x9d968a, STONE);
  box(0, 0.42, quay - 0.6, width * 2, 0.3, 0.7, 0xd0a02c);
  for (let x = -width + 6; x < width; x += 12)
    box(x, -1.54, quay - 1.4, 1.3, 3.2, 0.9, 0x24231f);
  for (const [i, s] of ships.entries()) w.later(() => ship(w, s, i));
  // Containers in blocks behind the crane rails.
  for (const [b, { u, v, du, dv }] of containers.entries())
    for (let x = 0; x < 3; x++)
      for (let z = 0; z < 4; z++) {
        const n = noise(b * 31 + x * 7 + z),
          tall = 1 + Math.floor(n * 3.5);
        for (let h = 0; h < tall; h++)
          box(
            u + x * du,
            1.75 + h * 2.7,
            v + z * dv,
            6.2,
            2.6,
            2.5,
            boxes[
              Math.floor(noise(b + x * 13 + z * 5 + h * 29) * boxes.length)
            ],
            tin,
          );
      }
  // Transit sheds west of the tanks.
  for (let k = 0; k < 3; k++) {
    const v = -18 + k * 30;
    box(-124, 5.2, v, 58, 10, 22, 0x9aa09a, tin);
    for (const s of [-1, 1])
      put(
        new T.BoxGeometry(59, 0.4, 12.4).rotateX(s * 0.32),
        -124,
        12,
        v + s * 5.7,
        [0x7f4a35, 0x6b7c80, 0x8a6a45][k],
        TILE_ROOF,
      );
  }
  // Distillation columns, spheres and pipe racks fill the refinery.
  for (let i = 0; i < 9; i++) {
    const x = 84 + (i % 3) * 11,
      z = -22 + Math.floor(i / 3) * 15,
      h = 17 + 17 * noise(i);
    ring(x, 0, z, 1.5 + noise(i + 4), h, 0xb5b2a8, 1.4 + noise(i + 4), 0, 10);
    for (let y = 6; y < h; y += 5.5)
      ring(x, y, z, 3, 0.3, [cream, rust, grey][i % 3], 3, 0, 8);
    bar([x, h - 2, z], [x + 7, 5, z + 4], 0.5, grey);
  }
  for (let i = 0; i < 4; i++) {
    const x = 128 + (i % 2) * 17,
      z = 8 + Math.floor(i / 2) * 18;
    put(new T.SphereGeometry(6.4, 16, 10), x, 9, z, 0xdcd6c6);
    for (let k = 0; k < 6; k++)
      ring(
        x + 5.6 * Math.sin((k * Math.PI) / 3),
        0,
        z + 5.6 * Math.cos((k * Math.PI) / 3),
        0.35,
        8,
        0x9a958a,
        0.35,
        0,
        6,
      );
  }
  for (const z of [-30, 33]) {
    for (let k = -1; k <= 1; k++)
      box(78, 7 + k, z + k, 130, 0.7, 0.7, 0xa9a49a);
    for (let x = 16; x <= 140; x += 12) box(x, 3.4, z, 0.6, 7, 3.4, 0x77736a);
  }
  // The flare: a guyed stack with a flame. plumes.ts adds the smoke.
  ring(flare.u, 0, flare.v, 1.1, flare.h, rust, 0.7, 0, 10);
  for (let k = 0; k < 3; k++)
    bar(
      [flare.u, flare.h * 0.8, flare.v],
      [flare.u + 15 * Math.sin(k * 2.1), 0, flare.v + 15 * Math.cos(k * 2.1)],
      0.16,
      iron,
    );
  put(new T.ConeGeometry(1.3, 4.6, 7), flare.u, flare.h + 2, flare.v, 0xff8a24);
  // Gantry cranes ride the quay between the ships.
  for (const x of [-96, -40]) {
    const blue = 0x2d6da0;
    for (const s of [-1, 1])
      for (const z of [quay + 5, quay + 19]) {
        box(x + s * 7, 15.6, z, 1.3, 30.8, 1.3, blue);
        box(x + s * 7, 12, quay + 12, 1, 1, 14, blue);
      }
    box(x, 31, quay + 12, 16, 1.8, 17, blue);
    box(x, 33, quay - 8, 2.6, 2, 66, blue);
    box(x, 41, quay + 6, 1.4, 17, 1.4, blue);
    for (const z of [quay - 38, quay + 22])
      bar([x, 49, quay + 6], [x, 34, z], 0.4, blue);
    box(x, 29.8, quay - 18, 2.6, 2, 3, cream);
    box(x, 22, quay - 18, 0.2, 14, 0.2, iron);
  }
}
