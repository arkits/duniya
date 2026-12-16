import * as T from "three";
import { LAMP, TILE_ROOF, type Workshop } from "./heritage.ts";
import { props, tin } from "./district-props.ts";
import { lakeside } from "./lakeside.ts";
import { lakeWalk, pier, posts, rows } from "./pier-layout.ts";

export function powai(workshop: Workshop) {
  const { put, box, ring, fine } = workshop;
  lakeside(workshop);
  const { board } = props({ box, put, ring, fine });
  // Timber launch shed on piles beyond the left rail. The main pier
  // remains open along its full length.
  box(-18, -1.1, -31, 13, 0.4, 9, 0x855435);
  for (const x of [-24, -20, -16, -12])
    for (const z of [-35, -27]) {
      box(x, -1.88, z, 0.27, 6.22, 0.27, 0x375654);
    }
  box(-20.3, 0.57, -31, 7.7, 3.03, 7.4, 0xe1c79f, tin);
  for (const side of [-1, 1]) {
    put(
      new T.BoxGeometry(14, 0.22, 5.41).rotateX(0.34 * side),
      -18,
      2.96,
      -31 + side * 2.48,
      0xab4e33,
      TILE_ROOF,
    );
    for (const x of [-22.4, -18.6]) {
      box(x, 0.68, -31 + side * 3.73, 1.82, 1.36, 0.12, 0x1b3e47);
      box(x, 0.68, -31 + side * 3.82, 0.09, 1.38, 0.066, 0xf1ddb9);
    }
  }
  board(13, -18, 1.86, -26.82, 4);
  board(13, -11.84, 1.65, -31, 3.85, Math.PI / 2);
  for (const z of [-35, -27]) box(-18, 2.18, z, 12.5, 0.24, 0.22, 0x2e504b);
  const { walk, tip, half, wing } = pier;
  const wood = 0x855435,
    cream = 0xffdfa4,
    teal = 0x165755,
    iron = 0x243334;
  const boards = [0xac8055, 0x94613f, 0xae7451, 0x996c47, 0x946646];
  box(0, -0.21, -walk / 2, 2 * half, 0.27, walk, wood);
  box(0, -0.21, -(walk + tip) / 2, 2 * wing, 0.27, tip - walk, wood);
  const step = fine ? 0.25 : 1;
  for (let i = 0; i < tip / step; i++)
    box(
      0,
      -0.045,
      -(i + 0.5) * step,
      2 * (i * step < walk ? half : wing),
      0.09,
      step - 0.008,
      boards[(i * 17 + Math.floor(i / 7)) % 5],
    );
  // Lower the piles into the lake bed. A pair of rails runs all the way
  // around the perimeter, leaving a single, flush entrance at the bank.
  function railing(x: number, z: number, u: number, v: number) {
    const span = Math.hypot(u - x, v - z),
      n = Math.ceil(span / 2.3);
    for (let i = 0; i < n; i++) {
      const a = x + ((u - x) * i) / n,
        b = z + ((v - z) * i) / n;
      box(a, -1.63, b, 0.18, 5.48, 0.18, teal);
      box(a, 1.14, b, 0.225, 0.083, 0.225, cream);
      if (fine) box(a, 0.2, b, 0.2, 0.36, 0.2, iron);
    }
    for (const y of [0.49, 1.02])
      box(
        (x + u) / 2,
        y,
        (z + v) / 2,
        Math.abs(x - u) + 0.09,
        0.093,
        Math.abs(z - v) + 0.09,
        y === 0.49 ? teal : wood,
      );
  }
  railing(-half, -lakeWalk.depth, -half, -walk);
  railing(-half, -walk, -wing, -walk);
  railing(-wing, -walk, -wing, -tip);
  railing(-wing, -tip, wing, -tip);
  railing(wing, -tip, wing, -walk);
  railing(wing, -walk, half, -walk);
  railing(half, -walk, half, -lakeWalk.depth);
  for (const side of [-1, 1]) {
    const x = side * half;
    box(x, -0.11, 0, 0.2, 2.44, 0.2, teal);
    for (const z of [0, -11, -walk]) {
      ring(x, 1, z, 0.052, 1.78, iron, 0.052, 0, 8);
      ring(x, 2.69, z, 0.139, 0.36, 0xffb45c, 0.193, LAMP, 8);
      ring(x, 3.05, z, 0.25, 0.19, teal, 0.035, 0, 8);
    }
    // Slatted seats beneath the pavilion.
    const bx = side * 3.52;
    for (let k = -1; k <= 1; k++) {
      box(bx + k * 0.19, 0.51, -27, 0.17, 0.08, 3, wood);
      box(bx + side * 0.3, 0.87 + k * 0.16, -27, 0.08, 0.12, 3, wood);
    }
    for (const z of [-28.1, -25.9]) {
      box(bx, 0.25, z, 0.55, 0.51, 0.12, iron);
      box(bx + side * 0.32, 0.65, z, 0.09, 0.76, 0.11, iron);
    }
    if (fine) {
      const x = side * 5.34;
      put(new T.TorusGeometry(0.37, 0.086, 8, 24), x, 0.68, -21.89, 0xea5224);
      for (let i = 0; i < 4; i++)
        put(
          new T.TorusGeometry(0.37, 0.089, 6, 4, 0.38).rotateZ(
            (Math.PI * i) / 2 - 0.19,
          ),
          x,
          0.68,
          -21.89,
          cream,
        );
    }
  }
  for (const x of posts)
    for (const z of rows) {
      box(x, 1.65, z, 0.24, 3.3, 0.24, teal);
      for (const y of [0.29, 3.05]) box(x, y, z, 0.36, 0.56, 0.36, cream);
      put(
        new T.BoxGeometry(1.46, 0.12, 0.15).rotateZ(Math.sign(x) * 0.78),
        x - Math.sign(x) * 0.52,
        2.81,
        z,
        teal,
      );
    }
  for (const x of posts) box(x, 3.27, -27, 0.27, 0.21, 5.68, teal);
  for (const z of rows) box(0, 3.31, z, 8.68, 0.25, 0.25, teal);
  box(0, 3.51, -27, 8.96, 0.19, 6.23, cream);
  put(
    new T.ConeGeometry(Math.SQRT2, 1.88, 4)
      .rotateY(Math.PI / 4)
      .scale(4.65, 1, 3.26),
    0,
    4.52,
    -27,
    0xbb4727,
    TILE_ROOF,
  );
  ring(0, 5.38, -27, 0.12, 0.8, 0xebae52, 0.017, 0, 8);
}
