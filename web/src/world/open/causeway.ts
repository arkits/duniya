import * as T from "three";
import { CAUSEWAY } from "./landmarks.ts";
import { flowerSeats } from "./approaches.ts";
import { basket } from "./forecourts.ts";
import { iron, timber } from "./district-props.ts";
import { STONE, type Workshop } from "./heritage.ts";

export function seaWalls(w: Workshop) {
  const { put, box, ring, fine } = w;
  const { start, end, rise, width } = CAUSEWAY;
  const grade = rise / (end - start);
  const height = (z: number) => (z - start) * grade;
  const edge = width / 2;
  for (const side of [-1, 1]) {
    const x = side * (edge - 0.19);
    for (let i = 0; i < 14; i++) {
      const z = start + ((i + 0.5) * (end - start)) / 14;
      put(
        new T.BoxGeometry(0.38, 0.49, (end - start) / 14).rotateX(
          -Math.atan(grade),
        ),
        x,
        height(z) + 0.23,
        z,
        0xb5a080,
        STONE,
      );
      put(
        new T.BoxGeometry(0.42, 0.093, (end - start) / 14 - 0.018).rotateX(
          -Math.atan(grade),
        ),
        x,
        height(z) + 0.505,
        z,
        0xcdba9a,
        34,
      );
    }
    if (!fine) continue;
    // The revetment falls away to a fixed sea level as the deck rises.
    const rock = (row: number, j: number) => {
      const k = j * 71 + row * 17 + side;
      const r = 1.03 + 0.37 * Math.sin(k * 27) ** 2;
      // Even the longest rotated corner must stop inside the parapet,
      // clear of both the walk and the courtyard at its foot.
      const stretch = 1.28,
        reach = stretch * r;
      const z =
        start +
        Math.max(
          reach,
          0.81 + j * 1.78 + 0.83 * (row % 2) + 0.27 * Math.sin(k * 17),
        );
      const offset = Math.max(
        reach - 0.32,
        0.81 + row * 1.42 + 0.28 * Math.cos(k * 21),
      );
      put(
        new T.DodecahedronGeometry(r)
          .scale(1.12, 0.91, stretch)
          .rotateY(k)
          .rotateX(0.45 * Math.sin(k * 38)),
        side * (edge + offset),
        height(z) * (1 - row * 0.32) -
          1.02 -
          row * 0.37 +
          0.35 * Math.sin(k * 4),
        z,
        [0x706256, 0x524941, 0x403938, 0x514f49][j % 4],
        35,
      );
    };
    for (let row = 0; row < 3; row++)
      for (let from = 0; from < 66; from += 11)
        w.later(() => {
          for (let j = from; j < from + 11; j++) rock(row, j);
        });
    for (let z = side > 0 ? 33 : 23; z < end; z += 24) {
      const y = height(z);
      ring(x, y + 0.53, z, 0.06, 4.51, iron, 0.042, 0, 8);
      box(x - side * 0.52, y + 5, z, 1.12, 0.071, 0.073, iron);
      box(x - side * 1.12, y + 4.97, z, 0.52, 0.121, 0.219, iron);
      box(x - side * 1.12, y + 4.89, z, 0.46, 0.055, 0.175, 0xeee7cf);
    }
  }
  if (!fine) return;
  for (const [i, { side, v }] of flowerSeats.entries()) {
    const x = side * 1.96,
      z = v - 0.47,
      y = height(z);
    const paint = i % 2 ? 0x823e2b : 0x246462;
    w.stall(() => {
      box(x, y + 0.225, z, 0.48, 0.44, 1.51, paint);
      for (let j = 0; j < 8; j++)
        box(
          x - side * 0.247,
          y + 0.24,
          z - 0.65 + j * 0.18,
          0.026,
          0.29,
          0.045,
          0x28312c,
        );
      box(x, y + 0.454, z, 0.56, 0.067, 1.61, timber);
      for (let j = 0; j < 3; j++)
        basket(w, x, y + 0.49, z - 0.51 + j * 0.51, i + j);
      basket(w, side * 2.59, height(v + 0.7) + 0.55, v + 0.7, i + 2);
      basket(w, x, y, v - 1.64, i + 1);
    });
    for (let j = 0; j < 16; j++) {
      const u = side * (1.57 + 0.44 * Math.sin(74 * j)),
        d = v - 1.6 + 0.49 * Math.cos(37 * j);
      box(
        u,
        height(d) + 0.009,
        d,
        0.034,
        0.012,
        0.052,
        j % 3 ? 0xf99019 : 0xd63a55,
        0,
        j,
      );
    }
  }
}
