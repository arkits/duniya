// The boardwalk spans the sloping bank. Keep the open view down the
// channel between its two end posts.
import * as T from "three";
import { props, timber } from "./district-props.ts";
import type { Workshop } from "./heritage.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import { FRONT, HIDE, hides, pier, rails, screens } from "./boardwalk.ts";

export function lookout(w: Workshop, y: number) {
  const { box, put, ring } = w,
    { bar } = props(w);
  const oak = 0x896848,
    dark = 0x573c2c;
  for (let k = -37; k <= 19; k++)
    box(0.25 * k, y - 0.049, 15.49, 0.244, 0.119, 4.83, k % 3 ? oak : 0x977657);
  for (const s of [-1, 1])
    for (const x of [1.6, 4.66]) {
      ring(s * x, y - 1.63, FRONT, 0.107, 2.75, dark, 0.093, 0, 8);
      for (const h of [0.41, 0.92])
        for (const d of [-1, 0, 1])
          ring(
            s * x,
            y + h + d * 0.033,
            FRONT,
            0.116,
            0.031,
            0xbaa078,
            0.116,
            0,
            10,
          );
    }
  for (const [u0, v0, u1, v1] of rails)
    for (const h of [0.41, 0.92])
      box(
        (u0 + u1) / 2,
        y + h,
        (v0 + v1) / 2,
        Math.abs(u1 - u0) + 0.1,
        0.11,
        Math.abs(v1 - v0) + 0.1,
        oak,
      );
  for (let k = 0; k < 8; k++) {
    const v = 11.82 - 2.5 * k,
      at = v + 1.25;
    box(pier.u, y - 0.132, v, 1.7, 0.224, 2.51, dark);
    for (const u of [pier.west, pier.east]) {
      // The way into a hide is clear above the boards.
      const open =
        u === pier.west && hides.some((h) => Math.abs(at - h) < HIDE.deep);
      const top = open ? -0.1 : 1.03;
      box(u, y + (top - 3.55) / 2, at, 0.142, top + 3.55, 0.146, timber);
      bar([u, y - 2.41, at], [u, y - 0.21, v - 1.25], 0.115, oak);
    }
  }
  for (const z of hides) {
    const x = HIDE.u;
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
          x + side * HIDE.side,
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
      box(
        x - HIDE.side,
        y + HIDE.sill / 2 - 0.05,
        z + side * 0.72,
        0.11,
        HIDE.sill - 0.1,
        1.48,
        oak,
      );
    }
  }
  for (const { u0, v0, u1, top } of screens) {
    if (top === HIDE.sill) continue;
    for (let u = u0 + 0.09, k = 0; u < u1; u += 0.21, k++) {
      const tone = k % 3 ? oak : 0x9c7b57;
      box(u, y + HIDE.sill / 2, v0, 0.198, HIDE.sill, 0.091, tone);
      box(u, y + top - 0.26, v0, 0.198, 0.52, 0.092, tone);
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
