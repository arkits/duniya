import * as T from "three";
import { LAMP, type Workshop } from "./heritage.ts";
export const iron = 0x2e3839,
  cream = 0xffedc0,
  timber = 0x835232,
  tin = 9;
export type Point = [number, number, number];

export function props({ box, put, ring, stall, ware, shine, fine }: Workshop) {
  function bar(a: Point, b: Point, width: number, color: number, finish = 0) {
    const vec = new T.Vector3(...b).sub(new T.Vector3(...a));
    const g = new T.BoxGeometry(width, vec.length(), width);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        vec.normalize(),
      ),
    );
    put(
      g,
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2,
      color,
      finish,
    );
  }
  function board(
    id: number,
    x: number,
    y: number,
    z: number,
    w: number,
    angle = 0,
  ) {
    box(x, y, z, w + 0.09, w * 0.3 + 0.09, 0.09, iron, 0, angle);
    put(
      new T.PlaneGeometry(w, w * 0.3).rotateY(angle),
      x + 0.05 * Math.sin(angle),
      y,
      z + 0.05 * Math.cos(angle),
      0xffffff,
      // The last four rows share the finish space with masonry and paving.
      id < 16 ? 10 + id : id < 20 ? 24 + id : 28 + id,
    );
  }
  function lantern(x: number, y: number, z: number, h: number, lit = false) {
    if (lit) shine(x, y + h + 0.23, z);
    ring(x, y, z, 0.08, h, iron, 0.05, 0, 8);
    ring(x, y, z, 0.2, h * 0.16, iron, 0.11, 0, 8);
    ring(
      x,
      y + h,
      z,
      0.135,
      0.46,
      lit ? 0xffb45c : cream,
      0.235,
      lit ? LAMP : 0,
      6,
    );
    ring(x, y + h + 0.46, z, 0.33, 0.27, iron, 0.032, 0, 6);
    if (fine) {
      ring(x, y + h - 0.07, z, 0.21, 0.07, iron, 0.21, 0, 6);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * i) / 3,
          c = Math.sin(a),
          s = Math.cos(a);
        bar(
          [x + c * 0.14, y + h, z + s * 0.14],
          [x + c * 0.24, y + h + 0.46, z + s * 0.24],
          0.022,
          iron,
        );
      }
    }
  }
  function cable(
    a: Point,
    b: Point,
    sag: number,
    color = iron,
    finish = 0,
    radius = 0.023,
  ) {
    const pts = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return new T.Vector3(
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t),
        a[2] + (b[2] - a[2]) * t,
      );
    });
    put(
      new T.TubeGeometry(new T.CatmullRomCurve3(pts), 10, radius, 4, false),
      0,
      0,
      0,
      color,
      finish,
    );
  }
  const cart = (
    x: number,
    y: number,
    z: number,
    i: number,
    parasols: boolean,
  ) => stall(() => handcart(x, y, z, i, parasols));
  function handcart(
    x: number,
    y: number,
    z: number,
    i: number,
    parasols: boolean,
  ) {
    const colors = [0xc84132, 0xf7c441, 0x347e82, 0x335d97];
    const paint = colors[i % 4];
    box(x, y + 0.91, z, 1.24, 0.18, 2.4, paint, 30);
    box(x, y + 0.62, z, 0.85, 0.46, 1.84, timber);
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        const u = x + side * 0.54,
          v = z + end * 0.77;
        put(
          new T.TorusGeometry(0.365, 0.046, 5, 16).rotateY(Math.PI / 2),
          u,
          y + 0.394,
          v,
          iron,
        );
        if (fine) {
          put(
            new T.CylinderGeometry(0.071, 0.071, 0.16, 8).rotateZ(Math.PI / 2),
            u,
            y + 0.394,
            v,
            0xb69b72,
          );
          for (let j = 0; j < 8; j++)
            put(
              new T.BoxGeometry(0.017, 0.017, 0.703).rotateX((j * Math.PI) / 8),
              u,
              y + 0.394,
              v,
              0xa98661,
            );
        }
      }
    if (parasols) {
      ring(x, y + 1, z, 0.035, 1.93, iron, 0.035, 0, 6);
      // The valance shares the last row of the canopy, so a gust can
      // lift the lip without opening a gap between the two fabrics.
      const bolt = [
        [0xd1392a, 0xf7ae23, 0x206775, 0x3c5593],
        [0xf1cd7c, 0x226b76],
        [0xd43b28, 0xe79226, 0x344678],
      ][i % 3];
      const cols = fine ? 6 : 2,
        rows = fine ? 4 : 1;
      for (let j = 0; j < 12; j++) {
        const g = new T.PlaneGeometry(1, 1, cols, rows + 1);
        const { position, uv } = g.attributes;
        for (let n = 0; n < position.count; n++) {
          const u = uv.getX(n),
            a = ((j + u) * Math.PI) / 6;
          const row = Math.floor(n / (cols + 1)),
            t = Math.min(row / rows, 1);
          const scallop = Math.sin(Math.PI * u),
            r = 0.052 + 1.588 * t;
          const height =
            2.92 -
            0.59 * t ** 1.52 -
            0.047 * t * scallop -
            (row > rows ? 0.085 + 0.094 * scallop : 0);
          position.setXYZ(n, r * Math.sin(a), height, r * Math.cos(a));
          uv.setY(n, row > rows ? 0 : 1 - 0.75 * t);
        }
        g.computeVertexNormals();
        put(g, x, y, z, bolt[j % bolt.length], 28);
      }
      ring(x, y + 2.91, z, 0.083, 0.115, cream, 0.034, 0, 8);
      board(
        i % 3 === 0 ? 10 : 11 + (i % 2),
        x - 0.637,
        y + 0.727,
        z,
        1.76,
        -Math.PI / 2,
      );
    }
    const end = i % 2 ? 1 : -1;
    if (!parasols) {
      // Hinged preparation board on the seller's end of the narrow cart.
      box(x, y + 0.964, z + 1.525 * end, 1.14, 0.072, 0.65, 0xb08253);
      box(x, y + 0.615, z, 1.045, 0.49, 2.04, paint, 30);
      for (const side of [-1, 1])
        bar(
          [x + side * 0.42, y + 0.57, z + end],
          [x + side * 0.42, y + 0.94, z + 1.7 * end],
          0.048,
          timber,
        );
    }
    if (!fine) return;
    for (const side of [-1, 1]) {
      box(x + side * 0.603, y + 1.033, z, 0.047, 0.066, 2.4, 0xd79b54);
      box(x + side * 0.624, y + 0.859, z, 0.013, 0.021, 2.35, cream);
    }
    // Slatted end boards and corner straps cover the axle box.
    for (const side of [-1, 1]) {
      const face = z + 1.055 * side;
      for (let j = 0; j < 4; j++)
        box(x, y + 0.444 + 0.11 * j, face, 0.92, 0.101, 0.058, paint, 30);
      for (const edge of [-1, 1])
        box(
          x + edge * 0.37,
          y + 0.609,
          face + side * 0.038,
          0.054,
          0.46,
          0.026,
          iron,
        );
      if (!parasols || (i % 2 === 0 && side < 0)) continue;
      // Packets hang from the umbrella rib at each end of the counter.
      const u = x + side * 0.6,
        v = z + side * 1.039;
      bar([u, y + 2.54, v], [u, y + 1.65, v], 0.013, timber);
      for (let n = 0; n < 4; n++)
        ware(
          "plastic",
          () =>
            box(
              u,
              y + 2.185 - n * 0.168,
              v,
              0.14,
              0.19,
              0.068,
              colors[(i + n) % 4],
              31,
              side * 0.71,
            ),
          side,
        );
    }
    const prepX = parasols ? x + 0.48 : x - 0.19 * Math.sign(x);
    const prepZ = z + (parasols ? 0.38 : 1.56) * end;
    ware("metal", () => {
      ring(prepX, y + 1, prepZ, 0.107, 0.135, 0xb6b2a2, 0.178, 0, 12);
      ring(prepX, y + 1.13, prepZ, 0.184, 0.019, 0xe1ddce, 0.184, 0, 12);
      ring(prepX, y + 1.147, prepZ, 0.155, 0.009, 0xc37823, 0.155, 0, 12);
    });
    for (let n = 0; n < 3; n++) {
      const u = parasols ? x - 0.5 : x + Math.sign(x) * 0.335,
        v = z + end * ((parasols ? 0.23 : 1.34) + n * 0.156);
      const sauce = [0xa62e16, 0x658234, 0xe9a432][n];
      ware("plastic", () => {
        ring(u, y + 1, v, 0.061, 0.225, sauce, 0.056, 0, 7);
        ring(u, y + 1.08, v, 0.063, 0.063, cream, 0.063, 0, 7);
        ring(u, y + 1.225, v, 0.048, 0.086, sauce, 0.016, 0, 7);
      });
    }
    for (let j = 0; j < 3; j++) {
      const v = z + 0.74 * (j - 1);
      if ((i + j) % 3 === 0 && !(parasols && j === 1)) {
        ware("metal", () => {
          ring(x, y + 1, v, 0.24, 0.38, 0xbebeb3, 0.29, 0, 10);
          ring(x, y + 1.38, v, 0.31, 0.09, 0xe0ded4, 0.09, 0, 10);
          ring(x, y + 1.47, v, 0.05, 0.052, iron, 0.05, 0, 8);
        });
      } else {
        // The pole of the parasol goes through the middle crate.
        const crate = () => {
          box(x, y + 1.046, v, 0.816, 0.092, 0.65, 0x684526);
          for (const side of [-1, 1])
            box(x + side * 0.406, y + 1.1, v, 0.032, 0.134, 0.67, 0xc2915a);
        };
        if (parasols && j === 1) crate();
        else ware("wood", crate);
        const color = [0xf2b936, 0x89a82c, 0xd9522f, 0xd28d44][(i + j) % 4];
        for (let layer = 0; layer < 2; layer++)
          for (let row = 0; row < 3 - layer; row++)
            for (let f = 0; f < 4 - layer; f++) {
              const u = (f - 1.5 + layer * 0.5) * 0.18,
                d = (row - 1 + layer * 0.5) * 0.184;
              if (parasols && j === 1 && Math.abs(u) + Math.abs(d) < 0.16)
                continue;
              ware("fruit", () =>
                put(
                  new T.IcosahedronGeometry(0.101).rotateY(f + row),
                  x + u,
                  y + 1.166 + layer * 0.134,
                  v + d,
                  color,
                ),
              );
            }
      }
    }
  }
  return { bar, board, lantern, cable, cart };
}
