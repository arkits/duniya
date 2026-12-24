// node web/scripts/mumbai/relief.mjs
// Turns the openings listed in src/world/open/facade-relief.ts into
// public/facade-relief.png: the first sheet of photographs above the second,
// the four old ones, the tower and the shacks, eight to a row.
// Red is the depth behind the wall, green how far the edge of the opening is,
// for the shader to step by, and blue how much of the sky's light gets in.
import { writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import {
  ATLAS,
  DEEPEST,
  PANEL,
  RELIEF,
  ROOM,
} from "../../src/world/open/facade-relief.ts";

const cell = 256,
  gutter = 4,
  inner = cell - 2 * gutter;
let X, Y; // metres to a pixel

/** Metres behind the wall, for one photograph. */
function depths({ openings }) {
  const d = new Float32Array(inner * inner);
  for (const { depth, rects, arch = 0, top } of openings)
    for (const [x0, x1, y0, y1] of rects)
      for (let j = 0; j < inner; j++)
        for (let i = 0; i < inner; i++) {
          const x = (1000 * (i + 0.5)) / inner,
            y = (1000 * (j + 0.5)) / inner;
          if (x < x0 || x > x1 || y > y1) continue;
          const t = (x - x0) / (x1 - x0),
            s = 2 * t - 1;
          let from = y0 + arch * (1 - Math.sqrt(1 - s * s));
          if (top) {
            const k = t * (top.length - 1),
              n = Math.min(top.length - 2, Math.floor(k));
            from += top[n] + (top[n + 1] - top[n]) * (k - n);
          }
          if (y >= from) d[j * inner + i] = Math.max(d[j * inner + i], depth);
        }
  return d;
}

/** The photographs repeat, so look around the edges. */
const at = (d, i, j) =>
  d[((j + inner) % inner) * inner + ((i + inner) % inner)];

/** Metres from (i, j) to the nearest part of the wall that stands further out. */
function room(d, i, j) {
  const own = at(d, i, j);
  if (!own) return 0;
  let best = ROOM;
  const across = Math.ceil(ROOM / X),
    up = Math.ceil(ROOM / Y);
  for (let b = -up; b <= up; b++)
    for (let a = -across; a <= across; a++) {
      const near = Math.hypot(a * X, b * Y);
      if (near < best && at(d, i + a, j + b) < own) best = near;
    }
  // From one centre to the other: the edge is halfway to the next one.
  return Math.max(0, best - Math.min(X, Y) / 2);
}

/** The share of rays from (i, j) that get out past the edges. */
function open(d, i, j) {
  const own = at(d, i, j);
  if (!own) return 1;
  let free = 0,
    all = 0;
  for (let k = 0; k < 16; k++)
    for (const slope of [0.35, 0.8, 1.6]) {
      const a = ((k + 0.5) * Math.PI) / 8,
        weight = 1 / (1 + slope);
      let out = true;
      for (let t = 0.15; t < 1 && out; t += 0.15) {
        const r = own * t * slope;
        out =
          at(
            d,
            Math.round(i + (Math.cos(a) * r) / X),
            Math.round(j + (Math.sin(a) * r) / Y),
          ) >
          own * (1 - t) - 0.01;
      }
      all += weight;
      if (out) free += weight;
    }
  return free / all;
}

const { columns, rows } = ATLAS;
const canvas = createCanvas(columns * cell, rows * cell);
const ctx = canvas.getContext("2d");
const image = ctx.createImageData(columns * cell, rows * cell);
image.data.fill(255);
for (const [id, relief] of Object.entries(RELIEF)) {
  const { wide, high } = relief.size ?? PANEL;
  X = wide / inner;
  Y = high / inner;
  const d = depths(relief),
    edges = d.map((_, k) => room(d, k % inner, Math.floor(k / inner))),
    light = d.map((_, k) => open(d, k % inner, Math.floor(k / inner)));
  for (let y = 0; y < cell; y++)
    for (let x = 0; x < cell; x++) {
      const i = x - gutter,
        j = y - gutter,
        o =
          4 *
          ((Math.floor(id / columns) * cell + y) * columns * cell +
            (id % columns) * cell +
            x);
      image.data[o] = Math.round((255 * at(d, i, j)) / DEEPEST);
      image.data[o + 1] = Math.round((255 * at(edges, i, j)) / ROOM);
      image.data[o + 2] = Math.round(255 * at(light, i, j));
    }
}
ctx.putImageData(image, 0, 0);
writeFileSync(
  new URL("../../public/facade-relief.png", import.meta.url),
  canvas.toBuffer("image/png"),
);
