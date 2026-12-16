// The boardwalk spans the sloping bank. Keep the open view down the
// channel between its two end posts.
import * as T from "three";
import { props, timber } from "./district-props.ts";
import type { Workshop } from "./heritage.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";

export function lookout(w: Workshop, y: number) {
  const { box, put, ring } = w,
    { bar } = props(w);
  const oak = 0x896848,
    dark = 0x573c2c;
  for (let k = -37; k <= 19; k++)
    box(0.25 * k, y - 0.049, 15.49, 0.244, 0.119, 4.83, k % 3 ? oak : 0x977657);
  for (const s of [-1, 1]) {
    for (const x of [1.6, 4.66]) {
      ring(s * x, y - 1.63, 13.12, 0.107, 2.75, dark, 0.093, 0, 8);
      for (const h of [0.41, 0.92])
        for (const d of [-1, 0, 1])
          ring(
            s * x,
            y + h + d * 0.033,
            13.12,
            0.116,
            0.031,
            0xbaa078,
            0.116,
            0,
            10,
          );
    }
    for (const h of [0.41, 0.92])
      box(s * 3.12, y + h, 13.12, 3.19, 0.115, 0.124, oak);
  }
  box(-6.93, y + 0.92, 13.12, 4.61, 0.115, 0.124, oak);
  for (let k = 0; k < 8; k++) {
    const v = 11.82 - 2.5 * k;
    box(-8.35, y - 0.132, v, 1.7, 0.224, 2.51, dark);
    for (const u of [-9.09, -7.61]) {
      box(u, y - 1.26, v + 1.25, 0.142, 4.58, 0.146, timber);
      for (const h of [0.41, 0.92]) box(u, y + h, v, 0.099, 0.103, 2.51, oak);
      bar([u, y - 2.41, v + 1.25], [u, y - 0.21, v - 1.25], 0.115, oak);
    }
  }
  for (const [x, z] of [
    [-9.8, 3.7],
    [-9.8, -7.98],
  ]) {
    box(x, y - 0.14, z, 4.61, 0.29, 3.28, dark);
    put(
      new T.BoxGeometry(5.24, 0.154, 3.95).rotateX(-0.105),
      x,
      y + 2.54,
      z,
      dark,
    );
    for (const side of [-1, 1]) {
      for (const end of [-1, 1])
        box(
          x + side * 2.19,
          y - 0.54,
          z + end * 1.52,
          0.169,
          6.23,
          0.162,
          dark,
        );
      bar(
        [x + side * 2.14, y - 2.83, z + 1.49],
        [x - side * 2.14, y - 0.22, z + 1.49],
        0.15,
        timber,
      );
      for (let k = -10; k <= 10; k++) {
        const tone = k % 3 ? oak : 0x9c7b57;
        box(x + 0.21 * k, y + 0.54, z + side * 1.53, 0.198, 1.09, 0.091, tone);
        box(x + 0.21 * k, y + 2.11, z + side * 1.53, 0.198, 0.52, 0.092, tone);
      }
      box(x - 2.19, y + 0.49, z + side * 0.72, 0.11, 0.99, 1.48, oak);
    }
  }
  // Low mud shelves and clumps of exposed roots at the water line.
  for (const side of [-1, 1])
    for (let i = 0; i < 13; i++) {
      const z = 9.6 - i * 2.18,
        x = side * (17 + 2 * Math.cos(4 * i));
      put(
        new T.DodecahedronGeometry(1).rotateY(i).scale(4.35, 0.344, 3.11),
        x,
        SEA_LEVEL - 0.158,
        z,
        0x79614d,
        35,
      );
      for (let j = 0; j < 16; j++) {
        const a = x + 1.43 * Math.sin(j * 3),
          b = z + 1.63 * Math.cos(j * 5);
        const h = 0.48 + 0.28 * Math.sin(j + z);
        bar(
          [a, SEA_LEVEL, b],
          [a + 0.118 * Math.cos(j), SEA_LEVEL + h, b + 0.15],
          0.035,
          j % 3 ? 0x867535 : 0x4f5c26,
        );
      }
    }
}
