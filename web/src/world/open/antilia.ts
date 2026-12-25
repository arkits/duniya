// Antilia, seen from the short end of the pool. Keep the gaps between the
// occupied floors open at both distances, including under the roof trellis.
import * as T from "three";
import { GLASS, LAMP, STONE, type Workshop } from "./heritage.ts";
import { helideck } from "./landmarks.ts";

const steel = 0x35373c,
  deck = 0x4c5254,
  white = 0xe9e6dc,
  amber = 0xffc36b,
  trim = 0x787778,
  stone = 0xd6c5b8,
  glass = 0x375261,
  brass = 0xb88b58,
  light = 0xffc274;

export function antilia({ box, put, fine, later }: Workshop) {
  // The parking floors sit behind a screen of pale stone. Alternate the
  // narrow slots and trailing plants across the joints in the cladding.
  box(0, 0.35, 0, 21.8, 8.7, 22.8, steel);
  box(0, 12.35, 0, 21.8, 15.3, 22.8, stone, STONE);
  for (const side of [-1, 1]) {
    box(side * 10.82, 8, 0, 0.36, 24, 23, steel);
    for (let j = 0; j < 6; j++)
      later(() => {
        const y = 6 + j * 2.45;
        for (let i = -3; i <= 3; i++) {
          if ((i + j) % 2 !== 0) continue;
          const x = i * 2.87;
          box(x, y, side * 11.43, 2.64, 0.43, 0.12, steel);
          box(side * 10.94, y, x, 0.18, 0.43, 2.64, steel);
          if (!fine || (i + 2 * j) % 3 === 0) continue;
          box(x, y - 0.23, side * 11.57, 2.76, 0.18, 0.4, trim);
          for (let k = -2; k <= 2; k++) {
            const h = 0.39 + 0.24 * Math.sin(17 * j + 5 * i + 9 * k);
            box(
              x + k * 0.49,
              y - h / 2,
              side * 11.78,
              0.5,
              h,
              0.29,
              k % 2 ? 0x496138 : 0x345138,
            );
          }
        }
      });
  }
  // Bronze gates and a lit soffit over the entrance on the sloping street.
  box(0, 0.5, 11.44, 8, 7, 0.1, 0x503327);
  box(0, 4.32, 12.8, 10, 0.64, 2.6, steel);
  box(0, 4.29, 14.11, 9.8, 0.1, 0.04, brass);
  if (fine) {
    for (let i = -15; i <= 15; i++)
      box(i * 0.25, 0.5, 11.52, 0.068, 7, 0.13, brass);
    for (const side of [-1, 1]) {
      box(side * 4.22, 0, 11.51, 0.45, 8, 0.22, stone);
      box(side * 4.22, 1.3, 11.64, 0.09, 3.9, 0.07, light, LAMP);
      for (let i = 0; i < 5; i++)
        box(side * (5 + 1.17 * i), 0.1, 11.43, 1.08, 8.8, 0.13, glass, GLASS);
    }
    box(0, 3.98, 13.63, 9.4, 0.05, 0.11, light, LAMP);
  }

  // A projecting dark frame wraps each stack. Glazed floors stop short
  // of its edges. Individual rooms catch warm light behind the mullions.
  // Each bit of a floor mask lights one bay, from left to right.
  function stack(
    x: number,
    z: number,
    width: number,
    depth: number,
    base: number,
    height: number,
    rooms: number[],
  ) {
    const floor = height / rooms.length;
    const front = z + depth / 2,
      right = x + width / 2;
    box(x, base + 0.33, z, width, 0.66, depth, steel);
    box(x, base + height - 0.33, z, width, 0.66, depth, steel);
    box(
      x - width / 2 + 0.28,
      base + height / 2,
      z,
      0.56,
      height - 1.32,
      depth,
      trim,
    );
    rooms.forEach((lit, i) =>
      later(() => {
        const y = base + (i + 0.5) * floor;
        const h = floor - 0.28;
        box(x, y, z, width - 0.96, h, depth - 1, glass, GLASS);
        if (i)
          box(x, y - floor / 2, z, width - 0.12, 0.32, depth - 0.18, steel);
        for (let bay = 0; bay < 4; bay++) {
          const u = (bay - 1.5) / 4;
          const warm = (lit & (1 << bay)) !== 0;
          if (warm) {
            box(
              x + (width - 1.2) * u,
              y,
              front - 0.48,
              (width - 1.2) / 4,
              h - 0.1,
              0.06,
              (bay + i) % 2 ? 0xaf672d : 0xe59641,
              LAMP,
            );
            box(
              right - 0.48,
              y,
              z + (depth - 1.2) * u,
              0.06,
              h - 0.1,
              (depth - 1.2) / 4,
              0xa26938,
              LAMP,
            );
          }
        }
        if (!fine) return;
        for (const side of [-1, 1]) {
          for (let k = -6; k <= 6; k++)
            box(
              x + ((width - 1.2) * k) / 12,
              y,
              z + side * (depth / 2 - 0.42),
              0.084,
              h,
              0.15,
              steel,
            );
          for (let k = -8; k <= 8; k++)
            box(
              x + side * (width / 2 - 0.42),
              y,
              z + ((depth - 1.2) * k) / 16,
              0.15,
              h,
              0.082,
              steel,
            );
        }
        box(x, y + h * 0.24, z, width - 0.74, 0.08, depth - 0.72, trim);
        // A blind partly lowered behind each group of panes.
        for (let bay = 0; bay < 4; bay++) {
          const shade = h * (0.09 + 0.055 * ((bay + i) % 4));
          box(
            x + ((width - 1.2) * (bay - 1.5)) / 4,
            y + (h - shade) / 2,
            front - 0.44,
            (width - 1.2) / 4,
            shade,
            0.03,
            lit & (1 << bay) ? 0xaf875b : 0x475865,
          );
        }
      }),
    );
  }

  stack(0, 0, 22, 23, 20, 6, [15]);
  // The pool runs down the open side of the double-height garden.
  box(-6, 31, -2, 9, 10, 17, stone, STONE);
  box(-1.5, 31, -8.6, 14.6, 10, 4.6, glass, GLASS);
  box(-4.7, 30.9, 6.54, 5.4, 8.7, 0.13, 0xb06932, LAMP);
  if (fine) {
    for (let i = 0; i < 6; i++)
      box(-7.2 + i, 30.9, 6.63, 0.095, 9, 0.11, brass);
    for (const y of [28, 31, 34]) box(-4.7, y, 6.66, 5.4, 0.15, 0.12, brass);
    for (let i = 0; i < 6; i++)
      box(-1.7, 35.96, 9.7 - 2.75 * i, 13.4, 0.1, 0.19, light, LAMP);
  }
  box(7.95, 26.08, 0, 3.3, 0.16, 19.4, stone);
  box(7.95, 26.17, 0, 2.92, 0.035, 19, 0x3d9a9b, GLASS);
  for (const z of [8.9, -5.2]) {
    for (let i = 0; i < 4; i++) {
      const dx = i % 2 ? -3.65 : 3.65;
      put(
        new T.BoxGeometry(0.68, Math.hypot(10, dx), 0.82).rotateZ(
          Math.atan2(dx, 10),
        ),
        -7.05 + i * 3.65,
        31,
        z,
        0xf1dfc7,
      );
    }
  }

  function garden(
    x: number,
    y: number,
    z: number,
    length: number,
    alongZ = false,
  ) {
    const angle = alongZ ? Math.PI / 2 : 0;
    box(x, y + 0.26, z, length, 0.52, 0.86, trim, 0, angle);
    const n = fine ? Math.ceil(length / 0.85) : 3;
    for (let i = 0; i < n; i++) {
      const u = length * ((i + 0.5) / n - 0.5);
      const h = 0.82 + 0.33 * Math.sin(12.3 * i + y);
      box(
        x + (alongZ ? 0 : u),
        y + 0.47 + h / 2,
        z + (alongZ ? u : 0),
        length / n,
        h,
        0.96,
        i % 2 ? 0x405c38 : 0x597944,
        0,
        angle,
      );
    }
  }
  garden(-2.5, 26, 10.8, 15.8);
  garden(10.35, 26, 0, 22, true);
  stack(-2.5, -0.5, 17, 22, 36, 9, [6, 8, 12]);
  stack(-4.5, -1.5, 13, 19, 45, 12, [3, 4, 0, 6]);
  box(-2.5, 45.05, -0.5, 17, 0.74, 22, trim);
  garden(5.3, 45.42, -0.5, 20, true);
  for (const z of [-10, -4, 2, 8]) box(4.23, 51, z, 0.53, 12, 0.53, stone);
  // A deep transfer beam projects beyond both the garden and the penthouse.
  box(0, 59, -0.5, 22, 4, 23, trim);
  box(0.3, 59, -0.5, 21.5, 2.74, 23.08, steel);
  stack(-2, -1, 18, 21, 61, 14, [7, 15, 0, 3, 1]);
  box(-2.2, 76.5, -1, 16.7, 3, 20, steel);
  box(-2, 78.35, -1, 18, 0.7, 21, trim);

  // Half enclosed, half open to the sky under an overhanging steel grille.
  box(-6.9, 82.4, -1, 7.8, 7.4, 20.6, steel);
  box(0.9, 81.24, 0, 7.8, 5.08, 15, glass, GLASS);
  box(0.9, 81.2, 7.54, 7.5, 4.9, 0.1, 0xd2883f, LAMP);
  for (const z of [-11.3, 9.3]) {
    box(-2, 86.2, z, 18, 0.6, 0.4, steel);
    for (const x of [-2.8, 6.6]) box(x, 82.4, z, 0.3, 7.4, 0.31, trim);
  }
  for (let i = 0; i <= 10; i++)
    box(-2, 86.1, -11 + 2 * i, 18, 0.4, 0.23, steel);
  for (let i = 0; i <= 8; i++)
    box(-3 + i * 1.23, 86.3, -1, 0.19, 0.36, 20.6, trim);
  if (fine) {
    for (let i = 0; i < 15; i++)
      box(-10.64 + i * 0.52, 82.4, 9.37, 0.13, 7.4, 0.21, trim);
    for (let i = 0; i < 5; i++)
      box(-2.7 + i * 1.8, 81.2, 7.63, 0.13, 5, 0.16, steel);
    box(-7, 79.34, 9.51, 6.2, 0.88, 0.08, 0xc98533, LAMP);
    for (const z of [-9, -3, 3, 9])
      box(6.5, 56.96, z, 7.2, 0.1, 0.13, light, LAMP);
  }

  // A helideck covers the grille, marked out and lit round the edge.
  box(-2, helideck - 0.22, -1, 18.4, 0.44, 21.4, deck);
  for (const side of [-1, 1]) {
    box(-2 + side * 1.35, helideck, -1, 0.55, 0.03, 4.6, white);
    box(-2 + side * 8.75, helideck, -1, 0.22, 0.03, 20.7, white);
    box(-2, helideck, -1 + side * 10.24, 17.28, 0.03, 0.22, white);
    if (fine)
      for (let i = 0; i <= 4; i++) {
        box(
          -2 + side * 9.05,
          helideck,
          -11 + i * 5,
          0.16,
          0.16,
          0.16,
          amber,
          LAMP,
        );
        if (i < 4)
          box(
            -9.2 + i * 4.8,
            helideck,
            -1 + side * 10.55,
            0.16,
            0.16,
            0.16,
            amber,
            LAMP,
          );
      }
  }
  box(-2, helideck, -1, 2.15, 0.03, 0.55, white);
  put(
    new T.RingGeometry(5.6, 6, fine ? 48 : 24).rotateX(-Math.PI / 2),
    -2,
    helideck + 0.015,
    -1,
    white,
  );
}
