import { ball, mesh, patch, ring, sweep, batch } from "../temple/sculpt.ts";
import { joint, loft, overlay, point } from "./sculpt.ts";
import type { Group } from "three";
import type { Materials } from "./blade.ts";
const { sin, cos, PI, abs, exp } = Math;

export function bodice(g: Group, m: Materials) {
  loft(
    g,
    m.skin,
    [
      [326, 0, 0, 16, 18],
      [350, 0, -1, 19, 21],
      [365, 0, -4, 51, 25],
      [388, 0, -4, 60, 34],
      [420, 0, -2, 54, 36],
      [451, 0, 0, 44, 30],
      [482, 0, 0, 37, 27],
      [507, 0, 0, 44, 33],
      [534, 0, 0, 54, 39],
    ],
    (x, y, z, a) => [
      x,
      y,
      z +
        Math.max(0, cos(a)) *
          (2.8 * sin((y - 460) * 0.064) -
            3 * exp(-((x / 3) ** 2 + ((y - 493) / 5) ** 2))),
    ],
  );
  ball(g, m.shadow, 0, 457, 28, 1.6, 3, 1.6);
  loft(g, m.velvet, [
    [361, 0, 0, 27, 23],
    [378, 0, 0, 62, 31],
    [404, 0, 0, 59, 44],
    [430, 0, 0, 54, 41],
    [455, 0, 0, 46, 32],
  ]);
  // Convex embroidered front follows the ribcage. Its sides turn back
  // under the arms. A second strip forms the raised collar.
  overlay(g, m.ornament, [220, 25, 100, 102], (u, v) => {
    const a = (u - 0.5) * 2.95;
    return [
      sin(a) * (59 - 12 * v ** 3),
      369 + 98 * v - 14 * abs(sin(a)) * v,
      cos(a) * (32 + 17 * sin(PI * v)) + 4 + 3 * sin(a * 4) ** 2,
    ];
  });
  overlay(g, m.ornament, [218, 0, 104, 54], (u, v) => {
    const a = (u - 0.5) * 2.75;
    return [sin(a) * (51 + 8 * v), 345 + 55 * v, (33 + 19 * v) * cos(a) + 3];
  });
  for (let j = 0; j < 4; j++)
    ring(g, j % 2 ? m.gold : m.bronze, 0, 602 - j * 5, 0, 21 + j * 2, 2.4);
  for (const s of [-1, 1]) {
    ball(g, m.bronze, ...point(60 * s, 372, 0), 27, 17, 32);
    overlay(g, m.ornament, [181, 182, 178, 176], (u, v) => [
      s * (33 + 65 * u),
      333 + 64 * v + 5 * sin(u * PI),
      18 + 20 * sin(u * PI) + 7 * sin(v * PI),
    ]);
    for (let j = 0; j < 16; j++) {
      const f = j / 15;
      ball(
        g,
        m.gold,
        ...point(
          s * 29 * (1 - f * f),
          403 + 55 * f,
          51 - 12 * f + 6 * sin(f * PI),
        ),
        j % 3 === 0 ? 3.3 : 1.75,
      );
    }
    for (let k = 0; k < 2; k++) {
      sweep(
        g,
        m.gold,
        Array.from({ length: 15 }, (_, j) => {
          const t = j / 14;
          return point(s * 31 * t, 439 - 29 * t * t - 7 * k, 59 - 15 * t * t);
        }),
        () => 0.83,
        22,
        5,
      );
    }
    const sash = (u: number, v: number) =>
      point(
        s * (48 + 18 * sin(v * 3.6) + v ** 3 * 89 + u * 14),
        375 + v * 301 + v ** 5 * 16 * sin(u * 20),
        31 + sin(v * 4) * 12 - 92 * v * v + sin(PI * u) * 4,
      );
    mesh(g, m.silk, patch(20, 48, sash));
    mesh(
      g,
      m.trim,
      patch(2, 48, (u, v) => sash(u * 0.12, v)),
    );
  }
  ball(g, m.bronze, ...point(0, 460, 42), 7, 12, 4);
  ball(g, m.gem, ...point(0, 459, 46), 3.4, 5, 2);
  batch(g);
}

function leg(parent: Group, m: Materials, s: number) {
  const { pivot, parts: g } = joint(parent, "hip", s * 29, 550, 0);
  const lift = s < 0 ? 44 : 0;
  const curve = (x: number, y: number, z: number, w: number, d: number) => [
    y - lift * Math.min(1, (y - 525) / 170),
    x * s,
    z + (s < 0 ? 15 : -10),
    w,
    d,
  ];
  loft(g, m.skin, [
    curve(27, 532, 0, 25, 30),
    curve(32, 588, 6, 31, 36),
    curve(35, 627, 14, 26, 29),
    curve(32, 673, 28, 19, 20),
    curve(31, 706, 31, 17.5, 19),
    curve(30, 719, 29, 16, 16),
    curve(27, 763, 10, 18, 20),
    curve(23, 807, 0, 12, 14),
    curve(21, 841, -3, 9, 11),
    curve(19, 856, -1, 10, 13),
    curve(17, 876, 5, 12, 12),
    curve(16, 893, 13, 14, 7),
    curve(16, 896, 14, 11, 5),
  ]);
  for (let j = 0; j < 5; j++) {
    ball(
      g,
      m.skin,
      ...point(s * (6 + 5 * j), 896 - lift - 0.96 * j, 15 + (s < 0 ? 15 : -10)),
      3.65 - 0.21 * j,
      8.4 - 0.75 * j,
      5,
    );
  }
  for (const y of [819, 824, 835])
    ring(g, m.gold, ...point(22 * s, y - lift, s < 0 ? 13 : -12), 13, 1.95);
  batch(g);
  return pivot;
}

export function skirt(g: Group, m: Materials) {
  const legs = [-1, 1].map((s) => leg(g, m, s));
  ball(g, m.velvet, 0, 402, -3, 61, 45, 42);
  ring(g, m.bronze, 0, 425, 0, 57, 9).scale.z = 0.74;
  overlay(g, m.ornament, [0, 180, 180, 180], (u, v) => {
    const a = (u - 0.5) * 2.57;
    return [
      72 * sin(a),
      504 + 137 * v - 10 * abs(sin(a)),
      cos(a) * 54 + 10 + v * 15,
    ];
  });
  // Overlapping pleated gores split at both thighs. Vary the cut at the
  // hem in geometry so the torn edges also read in the reflection.
  for (let i = 0; i < 3; i++) {
    const gore = (u: number, v: number) => {
      const a = (u - 0.5) * (4.8 - 0.28 * i);
      const radius =
        61 +
        i * 3 +
        v * (29 + i * 14) +
        v * v * 48 +
        (4 + v * 8) * sin(13 * a + v * 6 + i);
      const hem =
        302 -
        31 * i +
        31 * sin(7 * a + i) +
        16 * cos(a * 33) +
        8 * sin(a * 137);
      return point(
        radius * sin(a) + 38 * v ** 3,
        514 + hem * v,
        -radius * 0.75 * cos(a) - 63 * v * v - 8 * i,
      );
    };
    mesh(g, m.silk, patch(184, 42, gore));
    for (const s of [0, 1])
      mesh(
        g,
        m.trim,
        patch(2, 42, (u, v) => gore(s ? 1 - u * 0.005 : u * 0.005, v)),
      );
  }
  const front = (u: number, v: number) => {
    const w = u - 0.5;
    return point(
      w * (45 + 37 * v) + 63 * v * v,
      532 + v * (301 - 18 * cos(u * 18) * v ** 4) + sin(68 * u) * v ** 6 * 11,
      54 + 15 * v + 15 * sin(v * 3) + 6 * sin(w * 12 + v * 5),
    );
  };
  mesh(g, m.plum, patch(66, 48, front));
  for (const s of [0, 1])
    mesh(
      g,
      m.trim,
      patch(3, 48, (u, v) => front(s ? 1 - u * 0.058 : u * 0.058, v)),
    );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const strand = Array.from({ length: 20 }, (_, k) => {
        const f = k / 19,
          a = f * 1.48 + 0.24;
        return point(
          s * (66 + 16 * f) * sin(a),
          535 + f * (37 + i * 19) + 14 * sin(PI * f),
          cos(a) * 57 + 7,
        );
      });
      sweep(g, m.bronze, strand, () => 1.35);
      for (let k = 1; k < 20; k += 2) ball(g, m.gold, ...strand[k], 2.25);
    }
  }
  batch(g);
  return legs;
}
