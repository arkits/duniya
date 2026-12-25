// Santacruz and Sahar. Local +Z faces the kerb. The gates open off the back.
import * as T from "three";
import { bridges, columns, piers, vaults } from "./airport-layout.ts";
import { props } from "./district-props.ts";
import { GLASS, LAMP, type Workshop } from "./heritage.ts";

const pearl = 0xf4f1e7,
  alloy = 0xb8c1c1,
  blue = 0x315261,
  glass = 0x497581,
  night = 0x1b303d,
  gold = 0xe2ad4a,
  warm = 0xffdda1;
function hall(w: Workshop, width: number, depth: number, high: number) {
  const { box, later } = w;
  box(0, high / 2, 0, width, high, depth, glass, GLASS);
  for (const side of [-1, 1]) {
    const z = side * (depth / 2 + 0.06);
    later(() => {
      for (let i = -width / 2; i <= width / 2; i += 3)
        box(i, high / 2, z, 0.105, high, 0.22, alloy);
      for (let i = 0; i < high; i += 3.4)
        box(0, i, z, width, 0.19, 0.26, alloy);
      for (let i = 0; i < high; i += 6.8)
        box(0, i + 0.42, z, width, 0.64, 0.17, night);
      for (let i = -depth / 2; i <= depth / 2; i += 3)
        box(side * (width / 2 + 0.05), high / 2, i, 0.18, high, 0.14, alloy);
    });
  }
  box(0, high, 0, width + 2, 0.65, depth + 2, pearl);
}
// Screened automatic doors and a bilingual board at each entrance.
function doors(w: Workshop, x: number, y: number, z: number, sign: number) {
  const { box } = w;
  box(x, y + 1.78, z + 0.3, 7.8, 3.56, 0.6, night);
  for (let i = -3; i < 4; i++) {
    box(x + i * 1.06, y + 1.53, z + 0.65, 1.01, 2.9, 0.085, glass, GLASS);
    box(x + i * 1.06, y + 1.32, z + 0.7, 1, 0.13, 0.035, gold);
  }
  box(x, y + 3.37, z + 0.86, 8.4, 0.19, 1.84, pearl);
  box(x, y + 3.24, z + 1.7, 8.15, 0.07, 0.075, warm, LAMP);
  props(w).board(sign, x, y + 4.45, z + 0.5, 6.35);
}
// Telescopic glazed aerobridge from the concourse to the aircraft door.
function bridge(
  w: Workshop,
  { x, z, u, v, h: height, dx, dz }: (typeof bridges.terminal1)[number],
) {
  const { box, ring } = w,
    angle = Math.atan2(u - x, v - z),
    length = Math.hypot(x - u, z - v);
  const part = (
    s: number,
    y: number,
    b: number,
    h: number,
    d: number,
    col: number,
    finish = 0,
  ) =>
    box(
      x + s * Math.sin(angle),
      y,
      z + s * Math.cos(angle),
      b,
      h,
      d,
      col,
      finish,
      angle,
    );
  // The outer sleeve steps down to a narrower glazed section.
  for (const [mid, len, width] of [
    [0.27, 0.54, 3.72],
    [0.77, 0.46, 3.36],
  ]) {
    part(length * mid, height, width, 2.81, length * len, blue, GLASS);
    for (const side of [-1, 1])
      part(
        length * mid,
        height + side * 1.43,
        width + 0.16,
        0.27,
        length * len,
        pearl,
      );
    part(length * mid, height - 0.83, width + 0.07, 0.15, length * len, gold);
    for (let i = 0; i < length * len; i += 2.35)
      part(
        length * (mid - len / 2) + i,
        height,
        width + 0.09,
        2.87,
        0.13,
        alloy,
      );
  }
  part(length * 0.54, height, 3.99, 3.22, 0.48, pearl);
  ring(u, height - 1.62, v, 2.17, 3.28, alloy, 2.17, 0, 24);
  ring(u, height - 0.48, v, 2.2, 1.46, glass, 2.2, GLASS, 24);
  ring(u, height + 1.53, v, 2.29, 0.22, pearl, 2.29, 0, 24);
  const facing = Math.atan2(dx, dz);
  for (let i = 0; i < 10; i++) {
    const d = 1.6 + i * 0.166;
    box(
      u - dx * d,
      height - 0.23,
      v - dz * d,
      2.36 - i * 0.04,
      2.5,
      0.18,
      i % 2 ? night : 0x505962,
      0,
      facing,
    );
  }
  // A connected lifting carriage on paired wheels below the rotunda.
  box(u, 0.76, v, 2.92, 0.46, 1.42, blue, 0, facing);
  for (const side of [-1, 1]) {
    const a = u + side * dz * 1.03,
      b = v - side * dx * 1.03;
    ring(a, 0.84, b, 0.23, height - 2.26, night);
    ring(a, 0.79, b, 0.32, (height - 2.1) * 0.62, alloy);
    for (const off of [-0.52, 0.52])
      w.put(
        new T.CylinderGeometry(0.42, 0.42, 0.58, 12)
          .rotateZ(Math.PI / 2)
          .rotateY(facing),
        a + dx * off,
        0.42,
        b + dz * off,
        night,
      );
  }
}
function terminal1(w: Workshop) {
  const { box, ring, put, later } = w;
  hall(w, 104, 46, 11);
  // The low domestic hall has a series of barrel vaults.
  const { y, half, rise, length, facets } = vaults;
  for (const x of vaults.x)
    later(() => {
      const vault = new T.CylinderGeometry(
        half,
        half,
        length,
        facets,
        1,
        true,
        -Math.PI / 2,
        Math.PI,
      )
        .rotateX(-Math.PI / 2)
        .scale(1, rise / half, 1);
      put(vault, x, y, 0, alloy);
      for (const side of [-1, 1])
        put(
          new T.CircleGeometry(half, facets, 0, Math.PI)
            .scale(1, rise / half, 1)
            .rotateY(side > 0 ? 0 : Math.PI),
          x,
          y,
          (side * length) / 2,
          blue,
        );
    });
  box(0, 7.94, 32, 111, 0.68, 21, pearl);
  box(0, 8.1, 42.55, 111, 0.35, 0.18, blue);
  for (let i = -5; i < 5; i++)
    later(() => {
      const x = i * 10 + 5;
      ring(x, 0, 36, 0.38, 6.1, alloy, 0.31, 0, 10);
      for (const side of [-1, 1])
        props(w).bar([x, 5.3, 36], [x + side * 3.7, 7.75, 36], 0.32, pearl);
      box(x, 7.58, 40, 6, 0.065, 0.15, warm, LAMP);
    });
  for (const x of [-36, -12, 12, 36])
    later(() => doors(w, x, 0, 23, x > 0 ? 30 : 31));
  const { board } = props(w);
  board(28, 0, 10.2, 25.2, 13);
  board(28, 0, 5.31, 23.4, 9);
  for (const i of [-1, 1]) board(28, 43 * i, 7.98, 42.74, 7);
  for (const link of bridges.terminal1) later(() => bridge(w, link));
}

// T2's broad white roof grows out of fluted, branching columns. Hexagonal
// coffers and coloured lenses continue beneath the cantilever over the road.
function terminal2(w: Workshop) {
  const { box, ring, later, fine, put } = w,
    { bar, board } = props(w);
  hall(w, 144, 64, 20);
  box(0, 20.68, 21, 152, 1.57, 110, pearl);
  box(0, 20.31, 76.05, 151, 0.36, 0.23, gold);
  box(0, 6.39, 45.15, 144, 0.79, 26.35, pearl);
  box(0, 6.09, 58.32, 143, 0.08, 0.12, warm, LAMP);
  for (const p of piers)
    later(() => {
      const { x, z, yaw, length } = p;
      box(x, 6, z, length, 12, 20, glass, GLASS, yaw);
      box(x, 2, z, length + 0.3, 4, 20.4, alloy, 0, yaw);
      box(x, 12.3, z, length + 3, 1.42, 23, pearl, 0, yaw);
      for (let i = -length / 2; i < length / 2; i += 4) {
        const a = x + i * Math.cos(yaw),
          b = z - i * Math.sin(yaw);
        box(a, 7.5, b, 0.19, 8.6, 20.29, pearl, 0, yaw);
        box(a, 13.06, b, 0.15, 0.16, 21.7, alloy, 0, yaw);
      }
    });
  // The outward sweep of each trumpet is made of curved flutes.
  const ribs = new T.LatheGeometry(
    [
      [0.72, 0],
      [0.69, 7],
      [0.86, 12],
      [1.25, 15],
      [2.14, 17],
      [3.7, 18.42],
      [6.55, 19.6],
      [8.3, 20.04],
    ].map(([r, y]) => new T.Vector2(r, y)),
    fine ? 32 : 12,
  );
  for (const x of columns)
    later(() => {
      put(ribs, x, 0, 43, pearl);
      ring(x, 0.08, 43, 0.95, 0.54, alloy, 0.9, 0, 12);
      ring(x, 6.84, 43, 0.89, 0.32, gold, 0.89, 0, 12);
      if (!fine) return;
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6,
          s = Math.sin(a),
          c = Math.cos(a);
        bar(
          [x + 0.85 * s, 11.9, 43 + 0.85 * c],
          [x + 1.99 * s, 17.15, 43 + 1.99 * c],
          0.14,
          alloy,
        );
        bar(
          [x + 1.99 * s, 17.15, 43 + 1.99 * c],
          [x + 6.9 * s, 19.9, 43 + 6.9 * c],
          0.19,
          alloy,
        );
      }
    });
  if (fine) {
    const rim = new T.RingGeometry(2.52, 3.15, 6).rotateX(Math.PI / 2);
    // The ceiling is seen from inside the flared cells.
    const cell = new T.CylinderGeometry(
      1.71,
      2.56,
      0.78,
      6,
      1,
      true,
      Math.PI / 6,
    );
    const index = cell.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      index.setX(i, index.getX(i + 1));
      index.setX(i + 1, a);
    }
    cell.computeVertexNormals();
    for (let j = 0; j < 9; j++)
      later(() => {
        for (let k = -13; k <= 13; k++) {
          const x = k * 5.53 + (j % 2) * 2.76,
            z = 34 + j * 4.8;
          put(rim, x, 19.14, z, pearl);
          put(cell, x, 19.53, z, 0xb8b7aa);
          const lens = [0x729d99, 0xeac273, 0x8195aa, warm][(j + k + 16) % 4];
          ring(x, 19.75, z, 0.74, 0.17, lens, 0.74, LAMP, 6);
        }
      });
  }
  for (let j = -3; j <= 3; j++)
    later(() => {
      const x = j * 18;
      doors(w, x, 0, 32, 30);
      doors(w, x, 6.8, 32, 31);
      for (const level of [0, 6.8]) {
        box(x, level + 5.84, 43, 10, 0.13, 0.18, warm, LAMP);
        for (const side of [-1, 1]) {
          const u = x + side * 5;
          box(u, level + 5.93, 43, 0.035, 0.24, 0.035, night);
          ring(u, level, 47, 0.12, 0.9, alloy, 0.12, 0, 8);
          ring(u, level + 0.73, 47, 0.13, 0.11, gold, 0.13, 0, 8);
        }
      }
    });
  for (const x of [-48, 0, 48]) {
    board(29, x, 15.36, 32.43, 14);
    board(29, x, 19.65, 76.31, 12);
    board(30, x, 5.24, 58.49, 6.2);
    box(x, 5.9, 58.27, 6.25, 0.28, 0.4, alloy);
    board(31, x, 9.12, 57.4, 6.5);
    for (const side of [-1, 1])
      box(x + side * 2.86, 8, 57.28, 0.08, 2.43, 0.13, night);
  }
  for (const link of bridges.terminal2) later(() => bridge(w, link));
}
function hangar({ box, later }: Workshop) {
  box(0, 6.8, 0, 55, 13.6, 38, 0x9ca6a6, 9);
  for (const side of [-1, 1]) {
    box(side * 14, 14.12, 0, 28, 1.7, 39, blue);
    box(side * 13, 5.68, 19.12, 25, 11.36, 0.24, alloy);
  }
  box(0, 12.5, 19.15, 54, 1.26, 0.2, blue, GLASS);
  later(() => {
    for (let i = -26; i <= 26; i += 2)
      box(i, 6.5, 19.28, 0.14, 13, 0.11, night);
    for (let i = -25; i < 26; i += 5)
      box(i, 13.3, 19.37, 1, 0.14, 0.18, warm, LAMP);
  });
}
function parking({ box, later }: Workshop) {
  box(0, 7, 0, 127, 14, 46, night);
  for (let i = 0; i < 5; i++)
    later(() => {
      box(0, 3 * i + 1, 0, 128, 1.34, 48, alloy);
      for (let x = -62; x < 64; x += 7)
        box(x, 3 * i + 2, 0, 0.45, 3, 47, pearl);
      for (let x = -60; x <= 60; x += 14)
        box(x, 3 * i + 2.95, 0, 4, 0.1, 46.2, warm, LAMP);
    });
  box(0, 14.6, 0, 128, 0.8, 48, pearl);
}
function gantry(w: Workshop, international: boolean) {
  const { box, ring } = w,
    { board } = props(w);
  const half = international ? 15 : 11.5;
  for (const side of [-1, 1]) {
    ring(side * half, -1, 0, 0.22, 9.35, alloy, 0.19, 0, 8);
    ring(side * half, -1, 0, 0.44, 1.84, night, 0.4, 0, 8);
  }
  for (const h of [6.19, 7.66]) box(0, h, 0, 2 * half, 0.19, 0.24, alloy);
  if (international) {
    board(31, -2.2, 6.95, 0.23, 6.7);
    board(30, -9.1, 6.95, 0.23, 6.3);
  } else board(28, -3.7, 6.95, 0.23, 7);
}
// Electric tow tractor and three coupled baggage dollies.
function baggage({ box, put, fine }: Workshop) {
  const tire = new T.CylinderGeometry(0.29, 0.29, 0.19, 10).rotateZ(
    Math.PI / 2,
  );
  for (let i = 0; i < 4; i++) {
    const z = 4.65 - i * 3.1;
    box(0, 0.47, z, 1.74, 0.33, 2.75, night);
    if (i) box(0, 0.4, z + 1.5, 0.14, 0.12, 0.7, alloy);
    for (const side of [-1, 1])
      for (const axle of [-1, 1])
        put(tire, side * 0.85, 0.32, z + 0.87 * axle, 0x212122);
    if (i === 0) {
      box(0, 0.89, z, 1.78, 0.67, 2.8, 0xeeba31);
      box(0, 1.5, z + 0.36, 1.66, 0.78, 1.61, blue, GLASS);
      box(0, 1.96, z + 0.36, 1.86, 0.15, 1.8, pearl);
      box(0, 2.1, z, 0.15, 0.19, 0.15, 0xff7317, LAMP);
      for (const side of [-1, 1])
        box(side * 0.6, 0.94, z + 1.42, 0.24, 0.17, 0.06, warm, LAMP);
    } else {
      box(0, 0.75, z, 1.79, 0.3, 2.72, alloy);
      box(0, 1.65, z, 1.77, 0.15, 2.75, blue);
      for (const side of [-1, 1])
        box(0, 1.17, z + side * 1.28, 1.72, 0.82, 0.12, alloy);
      if (fine)
        for (let j = 0; j < 4; j++)
          box(
            0,
            1.2,
            z + 0.87 - 0.58 * j,
            1.48,
            0.52,
            0.49,
            [0x8b3433, night, 0x736352, blue][(i + j) % 4],
          );
    }
  }
}
export const airportBuilders = {
  baggage,
  terminal1,
  terminal2,
  parking,
  hangar,
  saharSigns: (w: Workshop) => gantry(w, true),
  domesticSign: (w: Workshop) => gantry(w, false),
};
