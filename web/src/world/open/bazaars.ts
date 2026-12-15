import * as T from "three";
import { GLASS, STONE, PAVING, type Workshop } from "./heritage.ts";
import { props, iron, timber, tin, cream } from "./district-props.ts";
import { stalls, windows, cartStops } from "./district-layout.ts";

export function dharavi(w: Workshop) {
  const { box, put, fine } = w,
    { board, bar, cart, cable } = props(w);
  box(0, -0.112, 0, 8.96, 0.221, 49, 0x9a8d7e, PAVING);
  for (const side of [-1, 1]) {
    box(side * 2.41, 0.012, 0, 0.185, 0.024, 48, 0x5f574f);
    if (fine)
      for (let i = 0; i < 53; i++) {
        const v = ((i * 13) % 47) - 23;
        put(
          new T.BoxGeometry(0.125, 0.008, 0.17).rotateY(i),
          side * (1.56 + 0.63 * Math.sin(i * 5)),
          0.012,
          v + 0.28 * Math.sin(i),
          [0xaba798, 0x927e63, 0x917b55, 0xd1bf98][i % 4],
        );
      }
  }
  const walls = [0xcba87f, 0xa26249, 0xad9685, 0xd3c6ab, 0x888482];
  const cloth = [0xc2784c, 0xf2c877, 0x4b8791, 0xad4d44, 0x5874a8, 0xe0cebd];
  for (const s of [-1, 1]) {
    for (const [i, z] of windows.entries()) {
      const k = i + (s + 1) * 2,
        h = 6.8 + ((k * 7) % 4) * 1.28;
      box(
        8.4 * s,
        h / 2 - 0.28,
        z,
        8,
        h + 0.56,
        7.98,
        walls[k % 5],
        k % 3 === 1 ? STONE : 0,
      );
      box(8.04 * s, h, z, 8.9, 0.18, 8, 0x736f64);
      box(4.34 * s, 1.47, z, 0.18, 3.04, 6.8, 0x292a28);
      box(
        4.19 * s,
        1.43,
        z + 1.68,
        0.14,
        2.86,
        3.12,
        k % 2 ? 0x557475 : 0x876f57,
        tin,
      );
      put(
        new T.BoxGeometry(2.03, 0.102, 7.88).rotateZ(s * 0.23),
        3.54 * s,
        3.13,
        z,
        cloth[k % 6],
        tin,
      );
      for (const end of [-1, 1]) {
        bar(
          [4.39 * s, 2.13, z + end * 3.64],
          [2.66 * s, 2.9, z + end * 3.64],
          0.081,
          timber,
        );
        for (let y = 4.95; y < h - 0.8; y += 3.12) {
          const v = z + end * 1.84;
          box(4.34 * s, y, v, 0.22, 1.91, 1.73, timber);
          box(4.2 * s, y, v, 0.08, 1.65, 1.47, 0x28383b, GLASS);
          if (fine) {
            for (let r = -3; r <= 3; r++)
              box(4.11 * s, y, v + 0.21 * r, 0.045, 1.72, 0.028, iron);
            box(4.06 * s, y + 0.99, v, 0.95, 0.085, 2.2, 0x6c7477, tin);
          }
        }
      }
      if (!fine) continue;
      board(5 + (k % 5), 4.18 * s, 3.96, z, 2.63, (-s * Math.PI) / 2);
      box(4.05 * s, 5.58, z, 0.58, 0.61, 0.95, 0xd6cfc2);
      put(
        new T.CylinderGeometry(0.239, 0.239, 0.1, 10).rotateZ(Math.PI / 2),
        3.73 * s,
        5.58,
        z,
        0x464743,
      );
      for (let j = 0; j < 5; j++)
        for (let l = 0; l < 4; l++)
          box(
            3.83 * s,
            2.6 - l * 0.227,
            z - 2.91 + j * 0.198,
            0.091,
            0.202,
            0.17,
            cloth[(k + j * 3 + l) % 6],
          );
      cable([3.84 * s, 5.28, z - 4], [3.84 * s, 5.28, z + 4], 0.77);
      box(4.03 * s, 3.04, z - 3.82, 0.109, 6.24, 0.12, iron);
    }
    for (const [i, z] of stalls.entries())
      cart(s * 3.53, 0, z, i + (s + 1), false);
  }
  if (!fine) return;
  for (const [i, z] of [-19, -9, 1, 11, 19].entries()) {
    cable([-4.33, 6.1, z], [4.33, 6.1, z + 1], 0.67);
    cable([-4.33, 6.64, z + 1], [4.33, 6.2, z - 2], 1.42);
    for (let j = 0; j < 9; j++) {
      const t = (j + 1) / 10,
        h = 0.63 + (0.41 * ((i * 13 + j) % 5)) / 4;
      const x = (t - 0.5) * 8.66,
        y = 6.11 - 2.68 * t * (1 - t);
      const col = cloth[(i * 3 + j) % 6];
      put(
        new T.BoxGeometry(0.59, h, 0.03)
          .rotateX(0.15 * Math.sin(j))
          .rotateY(-0.15),
        x,
        y - h / 2,
        z + t,
        col,
        27,
      );
      if (j % 3 === 1) box(x, y - 0.16, z + t, 0.805, 0.26, 0.036, col, 27);
    }
  }
}

export function juhu(w: Workshop) {
  const { put, box, fine } = w,
    { cart, cable, bar } = props(w);
  for (const [i, z] of cartStops.entries())
    cart(5 + (i % 3), i === 5 ? -0.08 : 0, z, i, true);
  // Four triangular panels meet at a bowed spine. Tails and tethers follow
  // the same cross-shore wind.
  for (const [i, [x, y, z]] of [
    [-6, 11, -13],
    [-13, 15, -23],
    [-16, 9, -2],
    [1, 13, -34],
  ].entries()) {
    const col = [0xf8ae15, 0xd93525, 0x188c9b, 0xa9326e];
    const corners = [
      [0, 1.06],
      [-0.96, 0.23],
      [0, -1.28],
      [0.96, 0.23],
      [0, 1.06],
    ];
    for (let j = 0; j < 4; j++) {
      const cut = new T.Shape([
        new T.Vector2(),
        new T.Vector2(...corners[j]),
        new T.Vector2(...corners[j + 1]),
      ]);
      put(
        new T.ShapeGeometry(cut).rotateZ(-0.52).rotateY(0.42),
        x,
        y,
        z,
        col[(i + j) % 4],
        26,
      );
    }
    if (fine) {
      cable([5 + (i % 3), 2.91, cartStops[i]], [x, y, z], 1.24, timber, 26);
      for (let r = 0; r < 7; r++)
        bar(
          [
            x - 0.58 - r * 0.44,
            y - 1.12 - 0.33 * r + 0.23 * Math.sin(r * 2),
            z + 0.26,
          ],
          [
            x - 1.02 - r * 0.44,
            y - 1.45 - 0.33 * r + 0.23 * Math.sin((r + 1) * 2),
            z + 0.26,
          ],
          0.064,
          col[(i + r) % 4],
          26,
        );
      for (let j = 0; j < 3; j++)
        box(
          x - 1.15 - j * 0.88,
          y - 1.49 - j * 0.66,
          z + 0.26,
          0.14,
          0.36,
          0.064,
          col[(j + i) % 4],
          26,
        );
    }
  }
}

export function borivali(w: Workshop) {
  const { box, put, fine } = w,
    { bar, board } = props(w);
  const blue = 0x46758c,
    steel = 0x56626a,
    stone = 0xb3a491;
  box(0, 6.44, 0, 39, 0.84, 3.86, steel);
  for (const s of [-1, 1]) {
    const x = 17.4 * s;
    box(x, 2.89, 0, 1.3, 7.5, 2.6, stone);
    box(x, 5.68, 0, 3.66, 0.77, 3.64, stone);
    box(0, 7.49, 1.83 * s, 39, 0.09, 0.08, cream);
    box(0, 8.03, 1.83 * s, 39, 0.1, 0.13, steel);
    put(
      new T.BoxGeometry(40, 0.15, 2.34).rotateX(0.2 * s),
      0,
      9.73,
      s * 1.125,
      blue,
      tin,
    );
    for (let i = -6; i <= 6; i++)
      box(i * 3.18, 8.17, s * 1.77, 0.11, 2.95, 0.11, steel);
    if (fine)
      for (let i = -64; i <= 64; i++)
        box(i * 0.3, 7.44, 1.83 * s, 0.048, 1.14, 0.05, steel);
    for (let i = 0; i < 36; i++) {
      const z = 2 + i * 0.38,
        h = 6.88 - i * 0.187;
      box(x, h - 0.14, z, 3.59, 0.28, 0.385, stone);
      if (fine) box(x, h, z + 0.153, 3.61, 0.033, 0.06, cream);
      for (const side of [-1, 1]) {
        const u = x + side * 1.76;
        if (i % 7 === 0) box(u, h + 1.15, z, 0.11, 2.81, 0.11, steel);
        if (fine) box(u, h + 0.38, z, 0.05, 1.41, 0.05, steel);
      }
    }
    const slope = Math.atan(0.187 / 0.38);
    for (const side of [-1, 1]) {
      const u = x + side * 1.76;
      bar([u, 7.98, 2], [u, 1.43, 15.3], 0.101, steel);
      put(
        new T.BoxGeometry(0.23, 0.51, 15.5).rotateX(slope),
        u,
        3.32,
        8.61,
        steel,
      );
    }
    put(
      new T.BoxGeometry(4.13, 0.157, 15.59).rotateX(slope),
      x,
      6.21,
      8.64,
      blue,
      tin,
    );
    box(x, 0.76, 15.78, 3.65, 1.22, 0.11, blue);
    board(s === 1 ? 1 : 0, x, 0.78, 15.89, 3.34);
  }
  for (const side of [-1, 1])
    for (const i of [-1, 0, 1])
      board(i + 1, i * 8, 7.4, side * 2, 6.74, side < 0 ? Math.PI : 0);
}
