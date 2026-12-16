import * as T from "three";
import { body, sides, pi, steel, cream, gold } from "./body.mjs";
import { bullock } from "./bullocks.mjs";

const teak = [0x92502c, 0.025, 0.81],
  oak = [0xba773e, 0.02, 0.85],
  iron = [0x373537, 0.59, 0.54],
  jade = [0x117671, 0.09, 0.48],
  red = [0xbb3620, 0.12, 0.51],
  jute = [0xc19b60, 0, 0.97];

export function bullockCart() {
  const kit = body("BullockCart", 0x157869, {
    model: "BullockCart",
    riderPose: "cart",
    mass: 1230,
    wheelbase: 3.22,
    halfWidth: 1.065,
    doorZ: 0.287,
  });
  const { part, add, box, rod, line, disc, root, finish } = kit;
  const wheel = part("cartwheel", () => {
    function lathe(mat, profile) {
      add(
        mat,
        new T.LatheGeometry(
          profile.map(([r, x]) => new T.Vector2(r, x)),
          48,
        ).rotateZ(-pi / 2),
      );
    }
    lathe(iron, [
      [0.748, -0.061],
      [0.77, -0.061],
      [0.77, 0.061],
      [0.748, 0.061],
    ]);
    lathe(jade, [
      [0.749, -0.057],
      [0.666, -0.057],
      [0.666, 0.057],
      [0.749, 0.057],
    ]);
    lathe(gold, [
      [0.675, 0.058],
      [0.689, 0.058],
    ]);
    lathe(red, [
      [0.726, 0.058],
      [0.741, 0.058],
    ]);
    lathe(teak, [
      [0, -0.137],
      [0.112, -0.137],
      [0.143, -0.081],
      [0.143, 0.08],
      [0.099, 0.141],
      [0, 0.141],
    ]);
    lathe(red, [
      [0.139, 0.079],
      [0.139, 0.094],
      [0.087, 0.137],
      [0.086, 0.15],
      [0, 0.15],
    ]);
    lathe(steel, [
      [0.057, 0.15],
      [0.052, 0.176],
      [0, 0.176],
    ]);
    for (let j = 0; j < 14; j++) {
      const angle = (j * pi) / 7;
      add(
        j % 2 ? oak : teak,
        new T.CylinderGeometry(0.023, 0.045, 0.574, 8)
          .translate(0, 0.394, 0)
          .rotateX(angle),
      );
      for (const r of [0.177, 0.607])
        add(
          red,
          new T.CylinderGeometry(
            r > 0.5 ? 0.028 : 0.046,
            r > 0.5 ? 0.03 : 0.048,
            0.042,
            8,
          )
            .translate(0, r, 0)
            .rotateX(angle),
        );
      add(
        cream,
        new T.CircleGeometry(0.013, 8)
          .rotateY(pi / 2)
          .translate(0.06, 0.708, 0)
          .rotateX(angle),
      );
    }
  });
  rod(iron, [-0.953, 0.77, 1.432], [0.953, 0.77, 1.432], 0.061, 12);
  for (const s of sides) {
    const m = wheel.clone();
    m.name = "WheelR" + (s < 0 ? "L" : "R") + "_BullockCart";
    m.position.set(s * 0.893, 0.77, 1.432);
    m.scale.x = s;
    root.add(m);
    bullock(kit, s);
  }
  // Through-beams, deck planks and a footrest under the driver's bench.
  for (let j = -5; j <= 5; j++)
    box(
      j % 2 ? oak : teak,
      j * 0.139,
      0.962,
      1.389,
      0.136,
      0.069,
      2.436,
      0.006,
    );
  box(jade, 0, 0.663, -0.096, 1.201, 0.062, 0.255, 0.013);
  for (const s of sides) {
    box(teak, s * 0.463, 0.859, 1.361, 0.136, 0.161, 2.631, 0.014);
    rod(iron, [s * 0.554, 0.66, -0.1], [s * 0.554, 0.931, 0.328], 0.026);
    box(jade, s * 0.726, 1.084, 1.391, 0.067, 0.186, 2.493, 0.013);
    box(gold, s * 0.761, 1.098, 1.391, 0.009, 0.039, 2.446);
    for (let j = 0; j < 5; j++) {
      const z = 0.308 + 0.541 * j;
      box(teak, s * 0.737, 1.295, z, 0.071, 0.737, 0.071, 0.007);
      box(red, s * 0.737, 1.627, z, 0.081, 0.068, 0.081, 0.007);
      for (const y of [1.065, 1.288, 1.51])
        rod(steel, [s * 0.752, y, z], [s * 0.791, y, z], 0.018);
    }
    for (const y of [1.292, 1.508])
      box(
        y > 1.4 ? jade : oak,
        s * 0.697,
        y,
        1.388,
        0.057,
        0.086,
        2.482,
        0.012,
      );
    for (const z of [0.189, 2.588]) {
      box(red, s * 0.705, 1.152, z, 0.151, 0.084, 0.089, 0.007);
    }
  }
  box(teak, 0, 1.038, 0.339, 1.347, 0.083, 0.381, 0.014);
  box(red, 0, 1.095, 0.331, 1.282, 0.044, 0.345, 0.017);
  for (const y of [1.057, 1.288, 1.511]) {
    box(jade, 0, y, 2.564, 1.471, 0.109, 0.069, 0.011);
    box(gold, 0, y, 2.601, 1.418, 0.017, 0.009);
  }
  for (const x of [-0.52, 0, 0.52]) {
    box(red, x, 1.29, 2.617, 0.09, 0.617, 0.042, 0.006);
    for (const y of [1.057, 1.288, 1.511])
      disc(cream, x, y, 2.641, 0.024, 0.012);
  }
  // Sloping pole lashed to the cross yoke just ahead of the humps.
  box(teak, 0, 1.139, -0.566, 0.121, 0.139, 2.91, 0.023, 0.259);
  box(oak, 0, 1.521, -1.788, 2.013, 0.107, 0.134, 0.029);
  for (let i = -3; i <= 3; i++)
    box(jute, 0, 1.512, -1.788 + i * 0.022, 0.162, 0.152, 0.024, 0.011);
  for (const s of sides) {
    for (const x of [0.212, 0.811]) {
      box(teak, s * x, 1.334, -1.788, 0.057, 0.548, 0.07, 0.022);
      for (let i = -2; i <= 2; i++)
        box(red, s * (x + 0.019 * i), 1.522, -1.788, 0.022, 0.127, 0.154, 0.01);
    }
    line(
      jute,
      [
        [s * 0.212, 1.144, -1.788],
        [s * 0.508, 0.903, -1.788],
        [s * 0.811, 1.144, -1.788],
      ],
      0.015,
    );
    line(
      red,
      [
        [s * 0.265, 1.527, -1.857],
        [s * 0.19, 1.35, -1.089],
        [s * 0.141, 1.39, -0.071],
        [s * 0.128, 1.381, -0.022],
        [s * 0.12, 1.1, 0.225],
      ],
      0.01,
    );
    box(jade, s * 0.963, 1.521, -1.788, 0.091, 0.112, 0.14, 0.015);
  }
  // Filled gunny sacks with pinched necks, bindings and woven bands.
  for (const [x, y, z, roll] of [
    [-0.34, 1, 1.321, 0.101],
    [0.311, 1, 1.419, -0.068],
    [-0.292, 1, 2.112, -0.071],
    [0.335, 1, 2.112, 0.072],
    [0.009, 1.464, 1.824, -0.192],
  ]) {
    const shape = [
      [0, 0],
      [0.236, 0.01],
      [0.31, 0.088],
      [0.333, 0.325],
      [0.312, 0.454],
      [0.185, 0.567],
      [0.055, 0.611],
      [0.061, 0.653],
      [0.112, 0.732],
      [0.044, 0.706],
      [0, 0.644],
    ];
    for (const [mat, points] of [
      [jute, shape],
      [
        red,
        [
          [0.332, 0.338],
          [0.33, 0.368],
        ],
      ],
      [
        jade,
        [
          [0.33, 0.385],
          [0.326, 0.411],
        ],
      ],
      [
        teak,
        [
          [0.062, 0.613],
          [0.068, 0.648],
        ],
      ],
    ]) {
      add(
        mat,
        new T.LatheGeometry(
          points.map((p) => new T.Vector2(...p)),
          16,
        )
          .scale(0.938, 1, 0.978)
          .rotateZ(roll)
          .translate(x, y, z),
      );
    }
  }
  return finish();
}
