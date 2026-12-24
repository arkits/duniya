import * as T from "three";
import {
  body,
  sides,
  pi,
  rubber,
  steel,
  vinyl,
  chrome,
  lens,
  gold,
  amber,
  cream,
} from "./body.mjs";

const cast = [0x393736, 0.48, 0.66],
  enamel = [0xbe241c, 0.33, 0.29],
  ivory = [0xe4dcc3, 0.36, 0.37];
/** A pair of lugged wheels on their beam. `rim` and `boss` colour the hub. */
export function axle(
  kit,
  front,
  {
    r = front ? 0.39 : 0.72,
    track = front ? 0.687 : 0.753,
    z = front ? -1.08 : 0.97,
    w = front ? 0.094 : 0.176,
    lip = front ? 0.22 : 0.393,
    rim = ivory,
    boss = enamel,
  } = {},
) {
  const { part, add, root, rod } = kit;
  const hub = part("wheel", () => {
    function revolve(mat, points) {
      add(
        mat,
        new T.LatheGeometry(
          points.map(([r, x]) => new T.Vector2(r, x)),
          40,
        ).rotateZ(-pi / 2),
      );
    }
    const tyre = front ? r - 0.011 : r - 0.046;
    revolve(
      [0x222225, 0.015, 0.87],
      [
        [0, -w * 0.78],
        [lip, -w * 0.78],
        [lip + 0.04, -w],
        [tyre - 0.05, -w],
        [tyre, -w * 0.75],
        [tyre, w * 0.75],
        [tyre - 0.05, w],
        [lip + 0.04, w],
        [lip, w * 0.82],
      ],
    );
    if (front) {
      for (const x of [-0.05, 0, 0.05])
        revolve(rubber, [
          [tyre - 0.005, x - 0.017],
          [r, x - 0.013],
          [r, x + 0.013],
          [tyre - 0.005, x + 0.017],
        ]);
    } else {
      for (let j = 0; j < 20; j++)
        for (const s of sides)
          add(
            rubber,
            new T.BoxGeometry(w * 1.26, 0.059, 0.079)
              .rotateY(-s * 0.55)
              .translate(s * w * 0.483, r - 0.031 - (w - 0.176) / 2, 0)
              .rotateX(((j + (s > 0 ? 0.48 : 0)) * pi) / 10),
          );
    }
    revolve(rim, [
      [lip, w * 0.8],
      [lip, w + 0.014],
      [lip - 0.021, w + 0.014],
      [lip - 0.031, w * 0.39],
      [lip * 0.83, w * 0.38],
      [lip * 0.69, w * 0.7],
      [0, w * 0.71],
    ]);
    revolve(boss, [
      [lip * 0.47, w * 0.69],
      [lip * 0.45, w * 0.83],
      [lip * 0.28, w * 0.86],
      [lip * 0.23, w + 0.024],
      [0, w + 0.024],
    ]);
    for (let j = 0; j < 8; j++) {
      const a = (j * pi) / 4;
      add(
        steel,
        new T.CylinderGeometry(0.016, 0.016, 0.028, 6)
          .rotateZ(pi / 2)
          .translate(w * 0.86, lip * 0.366, 0)
          .rotateX(a),
      );
      add(
        cast,
        new T.CircleGeometry(lip * 0.087, 10)
          .rotateY(pi / 2)
          .translate(w * 0.716, lip * 0.57, 0)
          .rotateX(a),
      );
    }
  });
  rod(cast, [-track, r, z], [track, r, z], front ? 0.061 : 0.142, 12);
  for (const s of sides) {
    const m = hub.clone();
    m.name =
      "Wheel" + (front ? "F" : "R") + (s < 0 ? "L" : "R") + "_" + root.name;
    m.position.set(track * s, r, z);
    m.scale.x = s;
    root.add(m);
  }
}

export function tractor() {
  const kit = body("Tractor", 0xc8261c, {
    model: "Tractor",
    riderPose: "tractor",
    mass: 1950,
    wheelbase: 2.05,
    halfWidth: 0.96,
    doorZ: 0.39,
  });
  const { box, add, disc, rod, ring, line, sign, surface, finish } = kit;
  axle(kit, true);
  axle(kit, false);
  // Engine block, gearbox, radiator and the stack of front suitcase weights.
  box(cast, 0, 0.55, -0.42, 0.442, 0.304, 1.93, 0.055);
  box(cast, 0, 0.703, 0.742, 0.45, 0.42, 1.152, 0.09);
  box(vinyl, 0, 0.832, -0.684, 0.497, 0.343, 1.115, 0.034);
  box("paint", 0, 1.19, -0.72, 0.698, 0.399, 1.552, 0.092);
  box("paint", 0, 0.889, -1.355, 0.673, 0.58, 0.277, 0.04);
  box(vinyl, 0, 1, -1.492, 0.566, 0.58, 0.058, 0.028);
  box(rubber, 0, 1, -1.524, 0.502, 0.512, 0.015);
  for (let j = -7; j <= 7; j++)
    box(cast, j * 0.032, 1, -1.536, 0.012, 0.491, 0.015);
  box(steel, 0, 1.146, -1.553, 0.543, 0.029, 0.026);
  disc(chrome, 0, 1.146, -1.574, 0.062, 0.024);
  disc(enamel, 0, 1.146, -1.59, 0.05, 0.018);
  box(cast, 0, 0.499, -1.54, 1.206, 0.139, 0.204, 0.016);
  for (let j = -4; j <= 4; j++)
    box(vinyl, j * 0.072, 0.477, -1.646, 0.067, 0.276, 0.243, 0.017);
  sign("plate11", 0, 0.467, -1.77, 0.427, 0.128, pi);
  for (const s of sides) {
    const x = s * 0.351;
    box(cream, x, 1.235, -0.72, 0.006, 0.094, 1.352);
    box(gold, x, 1.163, -0.72, 0.006, 0.021, 1.352);
    sign("575 DI", s * 0.356, 1.243, -0.5, 0.346, 0.094, (s * pi) / 2);
    for (let i = 0; i < 7; i++)
      box(
        vinyl,
        x,
        1.076,
        -1.32 + i * 0.055,
        0.012,
        0.098,
        0.027,
        0.004,
        -0.25,
      );
    rod(cast, [s * 0.3, 1.014, -1.341], [s * 0.44, 1.014, -1.341], 0.035);
    disc(vinyl, s * 0.431, 1.025, -1.39, 0.107, 0.18);
    ring(chrome, s * 0.431, 1.025, -1.48, 0.093, 0.014);
    disc(lens, s * 0.431, 1.025, -1.488, 0.085, 0.02);
    for (let j = 0; j < 4; j++) {
      const z = -1.059 + j * 0.192;
      box(cast, s * 0.25, 0.807, z, 0.093, 0.281, 0.158, 0.019);
      line(
        steel,
        [
          [s * 0.226, 0.962, z],
          [s * 0.312, 0.935, z],
          [s * 0.312, 0.808, z + 0.045],
          [s * 0.277, 0.755, z + 0.045],
        ],
        0.012,
      );
    }
    disc(cast, s * 0.28, 0.641, -0.575, 0.077, 0.5);
    rod(steel, [s * 0.62, 0.405, -0.98], [s * 0.276, 0.602, -0.015], 0.018);
    // Footplates, steps and rolled mudguards around the rear axle.
    box(cast, s * 0.405, 0.701, 0.422, 0.333, 0.056, 0.91, 0.009);
    for (let i = 0; i < 5; i++)
      box(rubber, s * 0.402, 0.735, 0.078 + i * 0.066, 0.269, 0.014, 0.032);
    line(
      cast,
      [
        [s * 0.487, 0.708, 0.018],
        [s * 0.568, 0.424, 0.018],
        [s * 0.568, 0.424, 0.321],
        [s * 0.487, 0.708, 0.321],
      ],
      0.019,
    );
    box(steel, s * 0.566, 0.42, 0.154, 0.22, 0.033, 0.313, 0.009);
    box("paint", s * 0.53, 1.121, 1.031, 0.059, 0.745, 1.118, 0.028);
    for (const [a, b] of [
      [-0.95, -0.65],
      [-0.65, 0.72],
      [0.72, 0.98],
    ]) {
      surface(
        "paint",
        12,
        1,
        (u, v) => {
          const angle = a + (b - a) * u;
          return [
            s * (0.478 + 0.482 * v),
            0.72 + 0.812 * Math.cos(angle),
            0.97 + 0.812 * Math.sin(angle),
          ];
        },
        s < 0,
      );
    }
    surface(
      "paint",
      22,
      1,
      (u, v) => {
        const angle = -0.95 + 1.93 * u;
        return [
          s * 0.96,
          0.72 + (0.812 - v * 0.06) * Math.cos(angle),
          0.97 + (0.812 - v * 0.06) * Math.sin(angle),
        ];
      },
      s < 0,
    );
    box(vinyl, s * 0.737, 1.328, 1.564, 0.24, 0.123, 0.126, 0.017);
    box("brake", s * 0.691, 1.328, 1.632, 0.124, 0.09, 0.022, 0.009);
    box(amber, s * 0.801, 1.328, 1.632, 0.077, 0.09, 0.022, 0.009);
    line(
      cast,
      [
        [s * 0.485, 1.067, 0.437],
        [s * 0.538, 1.633, 0.403],
        [s * 0.538, 1.633, 0.859],
        [s * 0.538, 1.48, 0.914],
      ],
      0.019,
    );
    rod(cast, [s * 0.189, 0.502, 0.911], [s * 0.372, 0.445, 1.729], 0.039);
    rod(steel, [s * 0.259, 0.5, 1.377], [s * 0.276, 0.967, 1.209], 0.024);
    ring(steel, s * 0.372, 0.445, 1.729, 0.042, 0.014, pi / 2);
  }
  // Vertical silencer and pre-cleaner.
  line(
    cast,
    [
      [0.238, 0.773, -0.77],
      [0.402, 0.821, -0.77],
      [0.402, 1.589, -0.77],
    ],
    0.042,
  );
  rod(vinyl, [0.402, 1.236, -0.77], [0.402, 1.868, -0.77], 0.076, 12);
  line(
    cast,
    [
      [0.402, 1.85, -0.77],
      [0.402, 2.085, -0.77],
      [0.402, 2.156, -0.833],
      [0.402, 2.17, -0.925],
    ],
    0.041,
  );
  disc(rubber, 0.402, 2.17, -0.925, 0.04, 0.012);
  rod(cast, [-0.22, 1.37, -1.185], [-0.22, 1.63, -1.185], 0.051);
  add(
    vinyl,
    new T.CylinderGeometry(0.099, 0.082, 0.098, 16).translate(
      -0.22,
      1.635,
      -1.185,
    ),
  );
  add(
    steel,
    new T.CylinderGeometry(0.04, 0.11, 0.039, 16).translate(
      -0.22,
      1.706,
      -1.185,
    ),
  );
  // Suspension seat, ribbed back, steering column and dials.
  box(cast, 0, 1.003, 0.771, 0.337, 0.206, 0.36, 0.031);
  box(rubber, 0, 1.151, 0.745, 0.535, 0.132, 0.477, 0.06);
  box(rubber, 0, 1.375, 0.948, 0.513, 0.438, 0.13, 0.052, 0.19);
  for (let j = -3; j <= 3; j++)
    box(vinyl, j * 0.059, 1.391, 0.879, 0.05, 0.332, 0.033, 0.012, 0.19);
  box("paint", 0, 1.135, 0.055, 0.538, 0.363, 0.204, 0.045);
  for (const x of [-0.147, 0, 0.147]) {
    disc(chrome, x, 1.225, 0.158, 0.062, 0.016);
    disc(rubber, x, 1.225, 0.17, 0.052, 0.013);
    for (let j = -5; j <= 5; j++) {
      const a = j * 0.455;
      const mark = (r) => [x + r * Math.sin(a), 1.225 + r * Math.cos(a), 0.178];
      rod(j >= 4 ? enamel : cream, mark(0.035), mark(0.047), 0.002);
    }
    if (x >= 0)
      rod(
        gold,
        [x, 1.225, 0.179],
        [x + (x > 0 ? 0.024 : -0.026), 1.252, 0.179],
        0.003,
      );
    disc(steel, x, 1.225, 0.181, 0.009, 0.006);
  }
  // The left one is the speedometer, clear of the steering wheel's hub.
  const needle = kit.part("TractorNeedle", () =>
    rod(gold, [0, 0, 0], [0, 0.037, 0], 0.003),
  );
  needle.position.set(-0.147, 1.225, 0.179);
  needle.rotation.z = 2.275;
  kit.root.add(needle);
  rod(cast, [0, 1.117, 0.084], [0, 1.464, 0.283], 0.033);
  const steering = kit.part("TractorSteering", () => {
    ring(rubber, 0, 0, 0, 0.201, 0.017);
    for (let j = 0; j < 3; j++) {
      const a = (j * 2 * pi) / 3;
      rod(
        vinyl,
        [0, 0, 0],
        [0.201 * Math.cos(a), 0.201 * Math.sin(a), 0],
        0.015,
      );
    }
    disc(vinyl, 0, 0, 0, 0.049, 0.052);
    ring(chrome, 0, 0, 0.028, 0.039, 0.004);
    disc(enamel, 0, 0, 0.029, 0.031, 0.009);
  });
  steering.position.set(0, 1.464, 0.283);
  steering.rotation.x = -1.04;
  kit.root.add(steering);
  for (const s of sides) {
    rod(steel, [s * 0.2, 0.782, 0.47], [s * 0.326, 1.159, 0.436], 0.012);
    add(
      rubber,
      new T.SphereGeometry(0.041, 10, 6).translate(s * 0.326, 1.159, 0.436),
    );
    line(
      cast,
      [
        [s * 0.422, 0.808, 1.159],
        [s * 0.479, 2.399, 1.159],
        [s * 0.479, 2.399, -0.196],
        [s * 0.326, 1.257, -0.052],
      ],
      0.028,
    );
    rod(steel, [s * 0.47, 2.02, 1.159], [s * 0.479, 2.399, 0.797], 0.013);
  }
  sign("plate11", 0, 1.025, 1.342, 0.428, 0.131);
  box(cast, 0, 1.025, 1.316, 0.47, 0.151, 0.047);
  // Stretched canvas roof with sewn hems and a shallow bow over each hoop.
  const cloth = [0xd6b67b, 0.015, 0.91];
  const roof = (u, v) => [
    (u - 0.5) * 1.578,
    2.483 - 0.121 * (2 * u - 1) ** 2 - 0.028 * Math.sin(3 * pi * v) ** 2,
    -0.375 + 1.89 * v,
  ];
  surface(cloth, 16, 24, roof, true);
  for (const edge of [0, 1])
    for (const side of [true, false]) {
      const hem = (t) => (side ? roof(edge, t) : roof(t, edge));
      surface(cloth, 24, 1, (u, v) => {
        const [x, y, z] = hem(u);
        return [x, y - v * (0.095 + 0.013 * Math.sin(10 * pi * u)), z];
      });
      line(
        enamel,
        Array.from({ length: 25 }, (_, j) => hem(j / 24)),
        0.012,
      );
    }
  return finish();
}
