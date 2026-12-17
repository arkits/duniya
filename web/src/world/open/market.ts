// Shop fittings share the existing box, cylinder and fruit batches. All
// distances are from the centre of the stall, with +Z facing the customer.
import type { WareOf } from "../../physics/shelves.ts";

type Part = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  paint: number,
  finish?: number,
  pitch?: number,
  roll?: number,
  spin?: number,
) => void;
export type Stock = {
  kind: string;
  variant: number;
  w: number;
  z: number;
  district?: number;
};
const wood = 0x935b39,
  iron = 0x343b3c,
  cream = 0xffeab8;
const covers = [
  0xc64033, 0x37596a, 0xe39838, 0x27745b, 0xcfc499, 0x624062, 0x2b3444,
  0xe59c8a,
];
const clay = [0x9a4629, 0xbc582d, 0xbb6842, 0x873b27, 0xd58b55];
const paint = (palette: number[], seed: number) =>
  palette[Math.floor((seed % 1) * palette.length)];

export function marketStall(
  p: Stock,
  box: Part,
  drum: Part,
  oval: Part,
  stripes: number,
  terracotta: number,
  spine: number,
  ware: WareOf,
) {
  const { variant: t, w, kind } = p;
  const books = kind === "books",
    fish = kind === "fish";
  const canvas = fish ? 0x16738b : books ? paint(covers, t) : 0x984734;
  for (const side of [-1, 1]) {
    box(side * (w / 2 - 0.06), 1.12, -0.36, 0.082, 2.29, 0.088, wood);
    box(side * (w / 2 - 0.06), 0.38, 0.35, 0.08, 0.82, 0.08, wood);
    box(side * (w / 2 - 0.06), 2.22, 0.02, 0.073, 0.064, 0.97, wood, 0, 0.13);
  }
  box(0, 2.31, 0.06, w + 0.13, 0.077, 1.19, canvas, stripes, 0.13);
  box(0, 2.14, 0.64, w + 0.13, 0.19, 0.043, canvas, stripes);
  box(0, 0.73, 0, w, 0.105, 0.96, wood);
  if (books) {
    // Upright spines, leaning ends and stacks of worn paperbacks.
    box(0, 1.42, -0.35, w - 0.14, 1.43, 0.11, 0x573525);
    for (let j = 0; j < 3; j++) {
      const y = 0.804 + j * 0.41;
      box(0, y, -0.14, w - 0.1, 0.043, 0.46, wood);
      for (let k = 0; k < 22; k++) {
        const a = t + j * 0.311 + k * 0.618;
        const h = 0.232 + 0.122 * ((a * 3.13) % 1);
        ware("wood", () =>
          box(
            -0.885 + k * 0.078 + (k > 17 ? 0.063 : 0),
            y + 0.018 + h / 2,
            -0.095,
            0.071,
            h,
            0.257,
            paint(covers, a),
            spine,
            0,
            k > 17 ? -0.22 : 0,
          ),
        );
      }
    }
    for (let j = -2; j <= 2; j++) {
      for (let k = 0; k < 3 + Math.floor(((t + 0.27 * (j + 2)) % 1) * 4); k++) {
        const x = j * 0.38,
          y = 0.804 + k * 0.054;
        const a = 0.12 * Math.sin(j + k + t * 12);
        ware("wood", () => {
          box(
            x,
            y,
            0.304,
            0.309,
            0.049,
            0.274,
            paint(covers, t + 0.19 * (j + 2) + k * 0.43),
            0,
            0,
            0,
            a,
          );
          box(x, y, 0.304, 0.297, 0.034, 0.28, cream, 0, 0, 0, a);
        });
      }
    }
    box(0, 0.5, 0.406, w - 0.14, 0.37, 0.047, canvas);
    box(0, 0.46, 0.439, w - 0.16, 0.044, 0.02, cream);
    return;
  }
  if (!fish) {
    // Wide-bellied water pots, each with a painted shoulder and a dark mouth.
    const pot = (x: number, y: number, z: number, r: number, k: number) => {
      const colour = paint(clay, t + k * 0.341);
      ware("stone", () => {
        oval(x, y + 0.48 * r, z, r, r, 0.98 * r, colour, terracotta);
        drum(x, y + 0.96 * r, z, r * 0.44, r * 0.31, 0.44 * r, colour);
        drum(x, y + 1.12 * r, z, r * 0.61, r * 0.092, 0.61 * r, colour);
        drum(x, y + 1.171 * r, z, r * 0.47, 0.012, 0.47 * r, 0x4b211b);
      });
    };
    box(0, 1.25, -0.219, w, 0.071, 0.44, wood);
    for (let j = 0; j < 6; j++) pot((j - 2.5) * 0.347, 1.29, -0.205, 0.318, j);
    for (let j = 0; j < 5; j++) pot((j - 2) * 0.418, 0.79, 0.193, 0.395, j + 6);
    box(0, 0.08, 0.096, w, 0.19, 0.65, wood);
    for (let j = 0; j < 4; j++)
      pot((j - 1.5) * 0.522, 0.184, 0.107, 0.477, j + 8);
    // Strings of small terracotta bells hang from the awning.
    for (const side of [-1, 1]) {
      box(side * 0.89, 1.926, 0.396, 0.017, 0.561, 0.017, iron);
      for (let i = 0; i < 3; i++) {
        const y = 2.08 - i * 0.195;
        ware(
          "stone",
          () => {
            oval(side * 0.89, y, 0.396, 0.131, 0.168, 0.131, 0xe98539);
            drum(side * 0.89, y - 0.061, 0.396, 0.16, 0.048, 0.16, 0xb95925);
            oval(side * 0.89, y - 0.105, 0.396, 0.044, 0.048, 0.044, cream);
          },
          side,
        );
      }
    }
    return;
  }
  // Insulated boxes packed with ice, silver fish and a hanging pan scale.
  for (const side of [-1, 1]) {
    const x = side * 0.52;
    box(x, 0.41, 0.041, 0.92, 0.56, 0.73, side > 0 ? 0xea7a32 : 0x077a9b);
    for (const y of [0.23, 0.56, 0.701])
      box(x, y, 0.04, 0.95, 0.052, 0.76, cream);
    box(x, 0.874, 0, 0.97, 0.19, 0.94, canvas);
    box(x, 0.977, 0.001, 0.907, 0.05, 0.868, 0xc7e3e3);
    for (let j = -1; j <= 1; j++) {
      const u = x + j * 0.273;
      ware("fruit", () => {
        oval(
          u,
          1.055,
          0.04,
          0.212,
          0.145,
          0.489,
          side > 0 ? 0xa7b9c1 : 0x84a5ae,
        );
        oval(u, 1.108, 0.036, 0.15, 0.071, 0.429, 0x3f6673);
        for (const dir of [-1, 1]) {
          oval(
            u + 0.053 * dir,
            1.045,
            -0.251,
            0.09,
            0.064,
            0.19,
            0x557887,
            0,
            0,
            0,
            -0.59 * dir,
          );
          oval(u + 0.058 * dir, 1.084, 0.21, 0.029, 0.029, 0.029, iron);
        }
      });
    }
  }
  const x = 0.66;
  ware(
    "metal",
    () => {
      box(x, 2.012, -0.046, 0.024, 0.43, 0.025, iron);
      drum(x, 1.822, -0.046, 0.314, 0.091, 0.314, iron, 0, Math.PI / 2);
      drum(x, 1.822, 0.007, 0.266, 0.022, 0.266, cream, 0, Math.PI / 2);
      box(x - 0.024, 1.86, 0.024, 0.018, 0.121, 0.016, 0xc92a26, 0, 0, 0.55);
      for (const side of [-1, 1])
        box(
          x + side * 0.118,
          1.476,
          -0.046,
          0.014,
          0.551,
          0.015,
          iron,
          0,
          0,
          side * 0.45,
        );
      drum(x, 1.232, -0.046, 0.543, 0.064, 0.543, 0x9aaca9);
    },
    2,
  );
  ware("plastic", () => {
    drum(-0.745, 1.335, -0.339, 0.36, 0.87, 0.36, 0xda4e28);
    drum(-0.745, 1.783, -0.339, 0.39, 0.074, 0.39, cream);
  });
}
