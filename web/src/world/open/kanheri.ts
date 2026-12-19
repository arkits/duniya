// Trail furniture and the shuttle island, in the entrance frame (+Z downhill).
import * as T from "three";
import { approaches } from "./approaches.ts";
import { cream, iron, props, timber } from "./district-props.ts";
import { STONE, TILE_ROOF, type Workshop } from "./heritage.ts";
import { loop } from "./kanheri-layout.ts";

const basalt = 0x63584e,
  ochre = 0xc19b63,
  teak = 0x58382a,
  green = 0x2e5846;

function sign(w: Workshop, x: number, y: number, z: number) {
  const { box } = w;
  box(x, y + 0.08, z, 4.36, 0.84, 0.75, basalt, STONE);
  box(x, y + 0.53, z, 4.52, 0.13, 0.86, ochre);
  for (const side of [-1, 1]) {
    box(x + side * 1.85, y + 1.31, z, 0.19, 1.8, 0.23, teak);
    box(x + side * 1.85, y + 2.18, z, 0.26, 0.16, 0.29, ochre);
  }
  box(x, y + 1.34, z, 3.7, 1.4, 0.18, teak);
  props(w).board(24, x, y + 1.34, z + 0.1, 3.47);
  box(x, y + 2.1, z, 4.26, 0.14, 0.47, timber);
}

// The ticket window and the open waiting shelter share a ridged tile roof.
function pavilion(w: Workshop, x: number, y: number, z: number) {
  const { box, put } = w,
    ticket = x < 0;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const u = x + side * 1.76,
        v = z + end * 1.16;
      box(u, y + 1.19, v, 0.16, 2.99, 0.16, teak);
      box(u, y + 0.12, v, 0.37, 0.69, 0.37, basalt, STONE);
      box(u, y + 2.51, v, 0.31, 0.21, 0.31, ochre);
      props(w).bar(
        [u, y + 2.03, v],
        [u - side * 0.6, y + 2.63, v],
        0.108,
        timber,
      );
    }
    box(x, y + 2.69, z + side * 1.16, 4.36, 0.18, 0.19, teak);
    put(
      new T.BoxGeometry(4.76, 0.14, 2.15).rotateX(side * 0.41),
      x,
      y + 3.11,
      z + side * 0.97,
      0xa0492c,
      TILE_ROOF,
    );
    box(x, y + 2.65, z + side * 1.95, 4.81, 0.17, 0.12, teak);
    for (let i = -6; i <= 6; i++)
      put(
        new T.BoxGeometry(0.055, 0.08, 2.14).rotateX(side * 0.41),
        x + i * 0.355,
        y + 3.19,
        z + side * 0.97,
        0xba603b,
      );
  }
  box(x, y + 3.59, z, 4.87, 0.19, 0.23, 0x7e3828);
  props(w).board(ticket ? 25 : 27, x, y + 2.32, z + 1.32, 2.01);
  if (ticket) {
    box(x, y + 0.36, z, 3.53, 1.33, 2.35, basalt, STONE);
    box(x, y + 1.81, z - 1.11, 3.45, 1.68, 0.11, green);
    for (const side of [-1, 1]) {
      box(x + side * 1.7, y + 1.81, z, 0.1, 1.62, 2.27, green);
      box(x + side * 1.21, y + 1.81, z + 1.12, 0.88, 1.6, 0.1, green);
      for (let j = 0; j < 8; j++)
        box(
          x + side * 1.21,
          y + 1.15 + j * 0.17,
          z + 1.2,
          0.78,
          0.055,
          0.08,
          0x52745b,
        );
    }
    box(x, y + 1.04, z + 1.25, 3.37, 0.11, 0.6, timber);
    for (let i = -3; i <= 3; i++)
      box(x + i * 0.21, y + 1.87, z + 1.13, 0.025, 1.44, 0.03, iron);
    box(x, y + 1.16, z + 1.35, 0.39, 0.12, 0.26, cream);
  } else {
    for (const side of [-1, 1])
      box(x + side * 1.04, y + 0.18, z - 0.46, 0.21, 0.58, 0.65, basalt, STONE);
    for (let i = 0; i < 4; i++) {
      box(x, y + 0.49, z - 0.21 - i * 0.16, 2.98, 0.085, 0.145, timber);
      box(x, y + 0.64 + i * 0.145, z - 0.8, 2.98, 0.128, 0.085, timber);
    }
    for (const u of [-1.04, 1.04])
      box(x + u, y + 0.76, z - 0.85, 0.08, 0.83, 0.09, iron);
  }
}

function island(w: Workshop, x: number, y: number, z: number) {
  const { box, ring, put } = w;
  ring(x, y - 0.2, z, 2.87, 0.57, basalt, 2.87, STONE, 32);
  ring(x, y + 0.37, z, 2.94, 0.12, ochre, 2.94, 0, 32);
  ring(x, y + 0.49, z, 2.72, 0.05, 0x44372c, 2.72, 0, 32);
  // A bronze eight-spoked wheel, edged in brass on both faces.
  box(x, y + 0.7, z, 2.2, 0.53, 1.1, basalt, STONE);
  box(x, y + 0.98, z, 1.81, 0.17, 0.96, ochre);
  const h = y + 2.14;
  put(new T.TorusGeometry(1.16, 0.124, 8, 36), x, h, z, 0x95612c);
  for (const side of [-1, 1])
    put(
      new T.TorusGeometry(1.16, 0.033, 5, 36),
      x,
      h,
      z + side * 0.119,
      0xe1b55b,
    );
  for (let i = 0; i < 4; i++)
    put(
      new T.BoxGeometry(0.115, 2.76, 0.13).rotateZ((i * Math.PI) / 4),
      x,
      h,
      z,
      0xc19241,
    );
  put(
    new T.CylinderGeometry(0.27, 0.27, 0.4, 16).rotateX(Math.PI / 2),
    x,
    h,
    z,
    0xe5b763,
  );
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      u = x + 2.25 * Math.sin(a),
      v = z + 2.25 * Math.cos(a);
    put(
      new T.IcosahedronGeometry(0.54).scale(1, 0.76, 1).rotateY(i),
      u,
      y + 0.61,
      v,
      i % 3 ? 0x536526 : 0x7b8635,
    );
    for (let j = -1; j <= 1; j++)
      put(
        new T.IcosahedronGeometry(0.092),
        u + 0.19 * j,
        y + 0.98 - 0.06 * Math.abs(j),
        v + 0.15 * Math.cos(i + j),
        i % 2 ? 0xe99820 : 0xffcb43,
      );
  }
}

function marker(w: Workshop, x: number, y: number, z: number) {
  w.box(x, y + 0.31, z, 1.98, 1.33, 0.66, basalt, STONE);
  w.box(x, y + 1.02, z, 2.15, 0.13, 0.75, ochre);
  props(w).board(26, x, y + 0.65, z + 0.35, 1.73);
}

// Broad leaves spill over the rolled rims of the terracotta pots.
function planter({ ring, put }: Workshop, x: number, y: number, z: number) {
  ring(x, y - 0.12, z, 0.31, 0.7, 0x9a432b, 0.48, 0, 12);
  ring(x, y + 0.53, z, 0.52, 0.11, 0xc46b40, 0.52, 0, 12);
  ring(x, y + 0.64, z, 0.46, 0.02, 0x402a1c, 0.46, 0, 12);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      r = 0.13 + 0.025 * i;
    put(
      new T.OctahedronGeometry(1)
        .scale(0.128, 0.49, 0.06)
        .rotateZ(0.32 + 0.071 * i)
        .rotateY(a),
      x - r * Math.cos(a),
      y + 1.05 - 0.019 * i,
      z + r * Math.sin(a),
      i % 2 ? 0x45602d : 0x84943b,
    );
    if (i < 7)
      put(
        new T.IcosahedronGeometry(0.1),
        x - 0.82 * r * Math.cos(a),
        y + 1.36 - 0.02 * i,
        z + 0.82 * r * Math.sin(a),
        i % 2 ? 0xe45629 : 0xffb327,
      );
  }
}

function bollard({ ring }: Workshop, x: number, y: number, z: number) {
  ring(x, y - 0.1, z, 0.16, 0.89, iron, 0.127, 0, 8);
  for (const h of [0.52, 0.68])
    ring(x, y + h, z, 0.145, 0.07, 0xffbd45, 0.145, 0, 8);
  ring(x, y + 0.79, z, 0.148, 0.091, iron, 0.078, 0, 8);
}

const cave = approaches.get("kanheri")!;
const shelter = { x: 6.9, z: 42 };
const centre = { x: cave.x - loop.x, z: cave.z - loop.z };
// The shelter's solid footprint is the bench, set back from its centre.
type TrailFeature = {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  offset?: number;
  draw: (w: Workshop, x: number, y: number, z: number) => void;
};
export const trailFeatures: TrailFeature[] = [
  { x: -4.28, z: 35.32, w: 2, d: 0.7, h: 1.08, draw: marker },
  { x: 5.32, z: 35.6, w: 4.36, d: 0.76, h: 2.2, draw: sign },
  { x: -6.9, z: 42, w: 3.7, d: 2.52, h: 3.2, draw: pavilion },
  { ...shelter, w: 3.14, d: 0.77, h: 1.13, offset: -0.53, draw: pavilion },
  {
    ...centre,
    w: 5.17,
    d: 5.17,
    h: 0.85,
    draw: island,
  },
  ...[-9.34, -4.44, 4.44, 9.34].map((x) => ({
    x,
    z: 43.65,
    w: 0.88,
    d: 0.88,
    h: 1.33,
    draw: planter,
  })),
  ...[-4.4, -2.2, 2.2, 4.4].map((x) => ({
    x,
    z: 47.8,
    w: 0.3,
    d: 0.3,
    h: 0.87,
    draw: bollard,
  })),
];
export function trailWalls(
  solid: (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    bottom?: number,
  ) => void,
) {
  for (const f of trailFeatures)
    solid(f.x, f.z + (f.offset ?? 0), f.w, f.d, f.h);
  // The centre of the shelter stays open beneath the eaves.
  for (const side of [-1, 1])
    for (const end of [-1, 1])
      solid(shelter.x + side * 1.76, shelter.z + end * 1.16, 0.24, 0.24, 2.65);
  solid(shelter.x, shelter.z, 4.7, 3.9, 3.61, 2.58);
  solid(centre.x, centre.z, 2.56, 0.68, 3.5);
}
