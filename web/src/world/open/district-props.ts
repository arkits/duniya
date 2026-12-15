import * as T from "three";
import type { Workshop } from "./heritage.ts";
export const iron = 0x2e3839,
  cream = 0xffedc0,
  timber = 0x835232,
  tin = 9;
export type Point = [number, number, number];

export function props({ box, put, ring, fine }: Workshop) {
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
      10 + id,
    );
  }
  function lantern(x: number, y: number, z: number, h: number) {
    ring(x, y, z, 0.08, h, iron, 0.05, 0, 8);
    ring(x, y, z, 0.2, h * 0.16, iron, 0.11, 0, 8);
    ring(x, y + h, z, 0.135, 0.46, cream, 0.235, 0, 6);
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
  function cable(a: Point, b: Point, sag: number, color = iron, finish = 0) {
    const pts = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      return new T.Vector3(
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t),
        a[2] + (b[2] - a[2]) * t,
      );
    });
    put(
      new T.TubeGeometry(new T.CatmullRomCurve3(pts), 10, 0.023, 4, false),
      0,
      0,
      0,
      color,
      finish,
    );
  }
  function cart(x: number, y: number, z: number, i: number, parasols: boolean) {
    const colors = [0xc84132, 0xf7c441, 0x347e82, 0x335d97];
    const paint = colors[i % 4];
    box(x, y + 0.91, z, 1.24, 0.18, 2.4, paint);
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
        if (fine)
          for (let j = 0; j < 5; j++)
            put(
              new T.BoxGeometry(0.028, 0.025, 0.703).rotateX((j * Math.PI) / 5),
              u,
              y + 0.394,
              v,
              timber,
            );
      }
    if (parasols) {
      ring(x, y + 1, z, 0.035, 1.93, iron, 0.035, 0, 6);
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6,
          color = colors[(j + i) % 4];
        put(
          new T.CylinderGeometry(0.075, 1.64, 0.59, 2, 1, true, a, Math.PI / 6),
          x,
          y + 2.62,
          z,
          color,
        );
        put(
          new T.CylinderGeometry(1.64, 1.64, 0.14, 2, 1, true, a, Math.PI / 6),
          x,
          y + 2.255,
          z,
          color,
        );
      }
      board(
        i % 3 === 0 ? 10 : 11 + (i % 2),
        x - 0.637,
        y + 0.727,
        z,
        1.76,
        -Math.PI / 2,
      );
    }
    if (!fine) return;
    for (let j = 0; j < 3; j++) {
      const v = z + 0.74 * (j - 1);
      if ((i + j) % 3 === 0) {
        ring(x, y + 1, v, 0.24, 0.38, 0xbebeb3, 0.29, 0, 10);
        ring(x, y + 1.38, v, 0.31, 0.09, 0xe0ded4, 0.09, 0, 10);
        ring(x, y + 1.47, v, 0.05, 0.052, iron, 0.05, 0, 8);
      } else {
        box(x, y + 1.08, v, 1.03, 0.17, 0.65, 0xb37e49);
        const color = [0xf2b936, 0x89a82c, 0xd9522f, 0xd28d44][(i + j) % 4];
        for (let k = 0; k < 9; k++)
          put(
            new T.IcosahedronGeometry(0.143),
            x + ((k % 3) - 1) * 0.26,
            y + 1.21 + (k > 5 ? 0.16 : 0),
            v + (Math.floor(k / 3) - 0.65) * 0.18,
            color,
          );
      }
    }
  }
  return { bar, board, lantern, cable, cart };
}
