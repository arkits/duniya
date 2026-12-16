import * as T from "three";
import { pi, sides, gold, chrome, rubber } from "./body.mjs";

const vermilion = [0xd63520, 0.05, 0.5],
  turquoise = [0x138c90, 0.1, 0.48],
  rope = [0x9e4823, 0, 0.92];
const charcoal = [0x3f322d, 0.02, 0.7],
  muzzle = [0x64504a, 0.01, 0.77],
  pink = [0xba8574, 0, 0.82];

// Each animal has its own coat and independent pivots. Local -Z is the nose.
export function bullock(kit, side) {
  const { add, part, line, surface } = kit;
  const id = side < 0 ? "L" : "R";
  const coat = [side < 0 ? 0xc5b59f : 0xede5d8, 0, 0.93],
    shade = [side < 0 ? 0x877769 : 0x989891, 0, 0.91];
  const team = new T.Group();
  team.name = "Bullock" + id;
  team.position.set(side * 0.508, 0, -1.106);
  team.userData.bullock = true;
  kit.root.add(team);
  function joint(parent, name, x, y, z, draw) {
    const mesh = part(name + id, draw);
    mesh.userData.bullock = true;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function oval(mat, x, y, z, w, h, d, roll = 0, tilt = 0) {
    add(
      mat,
      new T.SphereGeometry(1, 12, 9)
        .scale(w, h, d)
        .rotateZ(roll)
        .rotateX(tilt)
        .translate(x, y, z),
    );
  }
  // Control sections run from muzzle to tail or from hip down to hoof.
  // Coordinates are [z, y, horizontal radius, depth in the section plane].
  function loft(mat, sections, vertical = false) {
    const path = new T.CatmullRomCurve3(
      sections.map(([z, y]) => new T.Vector3(z, y, 0)),
      false,
      "catmullrom",
    );
    const radii = new T.CatmullRomCurve3(
      sections.map(([, , w, h]) => new T.Vector3(w, h, 0)),
      false,
      "catmullrom",
    );
    surface(mat, vertical ? 10 : 20, sections.length * 2, (u, v) => {
      const { x: z, y } = path.getPoint(v),
        { x: w, y: h } = radii.getPoint(v);
      const a = 2 * pi * u;
      return [
        Math.cos(a) * w,
        y + (vertical ? 0 : h * Math.sin(a)),
        z + (vertical ? h * Math.sin(a) : 0),
      ];
    });
  }
  joint(team, "Withers", 0, 0, 0, () => {
    loft(coat, [
      [-0.84, 1.307, 0.117, 0.124],
      [-0.687, 1.165, 0.238, 0.273],
      [-0.53, 1.083, 0.304, 0.367],
      [-0.261, 1.037, 0.34, 0.404],
      [0.076, 1.013, 0.333, 0.371],
      [0.386, 1.045, 0.285, 0.298],
      [0.607, 1.091, 0.309, 0.337],
      [0.749, 1.099, 0.258, 0.286],
      [0.841, 1.103, 0.133, 0.17],
      [0.863, 1.12, 0.0005, 0.0005],
    ]);
    loft(shade, [
      [-1.03, 1.41, 0.114, 0.134],
      [-0.886, 1.354, 0.168, 0.193],
      [-0.724, 1.284, 0.214, 0.228],
      [-0.542, 1.228, 0.255, 0.221],
      [-0.314, 1.144, 0.27, 0.214],
    ]);
    // Prominent zebu hump, throat folds and shoulder blades.
    oval(shade, 0, 1.392, -0.406, 0.239, 0.243, 0.244, 0, 0.29);
    oval(coat, 0, 1.021, -0.747, 0.075, 0.301, 0.163, 0, -0.452);
    for (const s of sides) {
      oval(coat, s * 0.219, 1.045, -0.466, 0.119, 0.306, 0.212, 0, 0.242);
      oval(coat, s * 0.201, 1.041, 0.562, 0.123, 0.326, 0.229, 0, -0.24);
      line(
        rope,
        [
          [s * 0.151, 1.468, -0.837],
          [s * 0.217, 1.295, -0.803],
          [s * 0.194, 1.115, -0.842],
          [0, 0.968, -0.906],
        ],
        0.021,
      );
      for (let k = 0; k < 5; k++)
        oval(
          k % 2 ? vermilion : gold,
          s * (0.194 - 0.036 * k),
          1.119 - 0.03 * k,
          -0.849 - 0.012 * k,
          0.031,
          0.034,
          0.032,
        );
    }
    add(
      gold,
      new T.CylinderGeometry(0.033, 0.068, 0.103, 12).translate(
        0,
        0.921,
        -0.913,
      ),
    );
    oval(charcoal, 0, 0.862, -0.913, 0.021, 0.023, 0.023);
  });
  joint(team, "Head", 0, 1.413, -0.937, () => {
    loft(coat, [
      [-0.492, -0.268, 0.044, 0.048],
      [-0.435, -0.238, 0.109, 0.101],
      [-0.331, -0.154, 0.118, 0.134],
      [-0.227, -0.069, 0.142, 0.177],
      [-0.122, -0.023, 0.168, 0.195],
      [-0.029, 0.002, 0.145, 0.171],
      [0.081, 0.009, 0.116, 0.13],
      [0.142, 0, 0.0005, 0.0005],
    ]);
    oval(muzzle, 0, -0.242, -0.463, 0.129, 0.094, 0.093, 0, -0.544);
    oval(charcoal, 0, -0.311, -0.446, 0.094, 0.021, 0.064);
    oval(coat, 0, -0.333, -0.418, 0.09, 0.035, 0.073);
    for (const s of sides) {
      oval(rubber, s * 0.068, -0.217, -0.53, 0.024, 0.019, 0.013, s * 0.44);
      oval(shade, s * 0.132, 0.014, -0.22, 0.039, 0.054, 0.066);
      oval(charcoal, s * 0.149, 0.019, -0.23, 0.03, 0.033, 0.044);
      oval(rubber, s * 0.165, 0.018, -0.246, 0.021, 0.023, 0.025);
      oval(chrome, s * 0.181, 0.026, -0.253, 0.006, 0.007, 0.006);
      oval(shade, s * 0.254, 0.039, -0.006, 0.144, 0.054, 0.055, -s * 0.269);
      oval(pink, s * 0.267, 0.038, -0.028, 0.116, 0.035, 0.038, -s * 0.269);
      // Tapered horns with a painted tip and brass ferrule.
      const horn = new T.CatmullRomCurve3(
        [
          [0.095, 0.111, -0.074],
          [0.176, 0.228, -0.068],
          [0.261, 0.39, -0.036],
          [0.285, 0.532, -0.061],
          [0.243, 0.661, -0.147],
        ].map(([x, y, z]) => new T.Vector3(x * s, y, z)),
      );
      for (const [from, to, mat] of [
        [0, 0.181, charcoal],
        [0.181, 0.249, gold],
        [0.249, 0.48, vermilion],
        [0.48, 0.55, gold],
        [0.55, 0.798, turquoise],
        [0.798, 1, charcoal],
      ]) {
        surface(mat, 10, 4, (u, v) => {
          const t = from + (to - from) * v,
            p = horn.getPoint(t),
            r = 0.0005 + 0.064 * (1 - t) ** 0.72;
          const d = horn.getTangent(t);
          return [
            p.x + d.y * r * Math.cos(2 * pi * u),
            p.y - d.x * r * Math.cos(2 * pi * u),
            p.z - r * Math.sin(2 * pi * u),
          ];
        });
      }
      line(
        vermilion,
        [
          [s * 0.074, 0.129, -0.074],
          [s * 0.172, -0.016, -0.131],
          [s * 0.148, -0.139, -0.304],
          [s * 0.106, -0.25, -0.402],
          [0, -0.313, -0.382],
        ],
        0.015,
      );
      line(
        rope,
        [
          [s * 0.121, -0.228, -0.383],
          [s * 0.167, -0.162, -0.17],
          [s * 0.145, -0.039, 0.066],
        ],
        0.01,
      );
      oval(gold, s * 0.157, -0.131, -0.291, 0.023, 0.024, 0.026);
    }
    line(
      vermilion,
      [
        [-0.127, -0.208, -0.37],
        [0, -0.126, -0.427],
        [0.127, -0.208, -0.37],
      ],
      0.014,
    );
    line(
      turquoise,
      [
        [-0.136, 0.087, -0.165],
        [0, 0.063, -0.294],
        [0.136, 0.087, -0.165],
      ],
      0.016,
    );
    oval(gold, 0, 0.057, -0.298, 0.039, 0.04, 0.012);
    oval(vermilion, 0, 0.056, -0.31, 0.023, 0.024, 0.011);
  });
  joint(team, "Tail", 0, 1.296, 0.76, () => {
    line(
      shade,
      [
        [0, 0, 0],
        [0, -0.133, 0.114],
        [0, -0.427, 0.144],
        [0.029, -0.722, 0.161],
      ],
      0.021,
    );
    oval(charcoal, 0.032, -0.79, 0.161, 0.042, 0.135, 0.04);
  });
  for (const front of [false, true])
    for (const s of sides) {
      const leg = (front ? "Front" : "Hind") + (s < 0 ? "L" : "R");
      const thigh = joint(
        team,
        leg,
        s * 0.197,
        1.018,
        front ? -0.502 : 0.571,
        () => {
          loft(
            coat,
            [
              [0, 0.177, 0.064, 0.079],
              [0, 0.029, 0.129, 0.164],
              [front ? 0.021 : -0.048, -0.164, 0.104, 0.13],
              [front ? 0.023 : -0.011, -0.32, 0.064, 0.084],
              [0, -0.468, 0.058, 0.061],
              [0, -0.505, 0.033, 0.042],
            ],
            true,
          );
        },
      );
      const shin = joint(thigh, "Shin" + leg, 0, -0.468, 0, () => {
        loft(
          coat,
          [
            [0, 0.052, 0.039, 0.034],
            [0, 0, 0.069, 0.069],
            [0.013, -0.071, 0.051, 0.048],
            [0.009, -0.291, 0.039, 0.042],
            [0.012, -0.376, 0.052, 0.05],
            [-0.014, -0.454, 0.043, 0.056],
            [-0.015, -0.476, 0, 0],
          ],
          true,
        );
      });
      joint(shin, "Hoof" + leg, 0, -0.495, 0, () => {
        for (const d of sides)
          oval(charcoal, d * 0.029, 0, -0.035, 0.028, 0.055, 0.095);
      });
    }
}
