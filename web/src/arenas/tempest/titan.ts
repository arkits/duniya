// Vritra's visible surfaces are built at the scale of the authored rig.
// The four original arm chains drive the pose. A fifth chain closes on the
// long staff, so the two grips stay registered even at the bottom of a slam.
import * as T from "three";
import {
  armSkin,
  bendArm,
  expressiveFace,
  hairSheen,
  mesh,
  ball,
  batch,
  ring,
  patch,
  sweep,
} from "../temple/sculpt.ts";
import { glowTexture } from "../temple/textures.ts";
import { rng } from "./noise.ts";
import { relief } from "./materials.ts";
import { stormBlade, thundersteel } from "./weapon.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { Uniforms } from "../../types/shaders.ts";

export /** The spell gathering in an upper hand. */
interface Seed {
  g: T.Group;
  spark: T.Group;
}
/** The storm metals and the titan's own skin. */
type Hide = ReturnType<typeof thundersteel> & { skin: T.MeshStandardMaterial };
export type Maps = Record<string, T.Texture>;

const V = T.Vector3,
  up = new V(0, 1, 0);
const { sin, cos, PI, exp, abs } = Math;
function group(parent: T.Group, name: string) {
  const g = new T.Group();
  g.name = name;
  parent.add(g);
  return g;
}
function glow(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  r: number,
  color: T.Color,
) {
  const o = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTexture(),
      color,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  );
  o.position.set(x, y, z);
  o.scale.setScalar(r);
  parent.add(o);
  return o;
}
function wind(m: T.MeshStandardMaterial, U: Uniforms, amount: number) {
  m.onBeforeCompile = (s) => {
    s.uniforms.time = U.time;
    s.vertexShader =
      "uniform float time;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `
 #include <begin_vertex>
 float weight=${amount > 0 ? "uv.x*uv.x" : "(1.-uv.y)*(1.-uv.y)"};
 transformed.x+=weight*(.6*sin(time*3.4+position.y*1.9)+.26*sin(position.z*4.+time*6.1)+.83)*${Math.abs(amount)};
 transformed.z+=weight*.16*sin(position.x*3.+time*4.); `,
      ]);
  };
  m.customProgramCacheKey = () => "storm-wind" + amount;
}

function headpiece(parent: T.Group, m: Hide, maps: Maps, U: Uniforms) {
  const rnd = rng(4399);
  const hair = relief(maps.hide, 0.09, 0.21, 0.47);
  hair.color.set(0x777981);
  hair.emissive.set(0x75848f);
  wind(hair, U, 0.39);
  hairSheen(hair, 0x50697b);
  const horn = relief(maps.hide, 0.12, 0.43, 0.36);
  horn.color.set(0x847684);
  const face = relief(maps.visage, 0.48, 0.03, 0.48);
  // Arc across the skull with raised brow, recessed sockets, a broad bridge,
  // projecting nose and hollow behind the fangs.
  const facePoint = (u: number, v: number) => {
    const x = (u - 0.5) * 2.56;
    const bulge = (cx: number, cy: number, rx: number, ry: number) =>
      exp(-(((abs(x) - cx) / rx) ** 2 + ((v - cy) / ry) ** 2));
    const crest = bulge(0, 0, 0.69, 0.13);
    const y =
      2.04 - v * 2.62 + 0.31 * crest + 0.171 * bulge(0, 0.737, 0.62, 0.114);
    const z =
      1.66 -
      0.48 * x * x -
      0.13 * y * y +
      0.34 * crest +
      0.2 * bulge(0.54, 0.09, 0.4, 0.07) -
      0.16 * bulge(0.57, 0.19, 0.34, 0.065) +
      0.44 * bulge(0, 0.358, 0.38, 0.11) +
      0.16 * bulge(0.8, 0.31, 0.27, 0.09) -
      0.34 * bulge(0, 0.64, 0.41, 0.13) +
      0.08 * bulge(0, 0.79, 0.57, 0.06);
    return [x, y, z];
  };
  ball(parent, horn, 0, 0.87, 0.05, 1.42, 1.61, 1.31);
  const expression = expressiveFace(
    parent,
    face,
    patch(80, 80, facePoint),
    (x, v) => {
      // The teeth follow their respective jaws. Open the snarl out at the
      // throat and pitch the chin down as the storm gathers.
      const jaw =
        exp(-((x / 0.289) ** 2)) *
        T.MathUtils.smoothstep(v, 0.55, 0.705) *
        (1 - T.MathUtils.smoothstep(v, 0.79, 0.99));
      const brow = exp(
        -(((x - 0.13) / 0.117) ** 2 + ((v - 0.111) / 0.068) ** 2),
      );
      const lip = exp(-((x / 0.218) ** 2 + ((v - 0.486) / 0.055) ** 2));
      return [
        -0.34 * jaw - 0.081 * brow + 0.078 * lip,
        -0.092 * jaw + 0.083 * brow + 0.043 * lip,
      ];
    },
    {
      iris: new T.Vector2(0.225, 0.196),
      mark: new T.Vector2(0.087, 0.061),
      light: new T.Color(0.053, 0.76, 1.98),
    },
  );
  const locks = (points: number[][], r: number) =>
    sweep(
      parent,
      hair,
      points,
      (t) => r * (1 - t) ** 0.78 * (1 + 0.09 * sin(t * 19)),
      19,
      7,
    );
  for (const s of [-1, 1]) {
    // Kinked keratin growth rings on the two pairs of horns.
    for (let j = 0; j < 2; j++) {
      const line = (
        j
          ? [
              [0.96, 1.45, 0.22],
              [1.68, 1.91, 0.1],
              [2.21, 2.43, -0.02],
              [2.06, 3.16, -0.24],
              [2.21, 3.66, -0.18],
            ]
          : [
              [0.57, 1.88, 0.31],
              [1.02, 2.46, 0.23],
              [1.39, 2.98, 0.07],
              [1.02, 3.88, -0.18],
              [1.16, 4.47, -0.24],
            ]
      ).map(([a, b, c]) => [s * a, b, c]);
      const radius = (t: number) => (j ? 0.398 : 0.54) * (1 - t) ** 0.78;
      sweep(
        parent,
        horn,
        line,
        (t) => radius(t) * (1 + 0.075 * cos(102 * t)),
        142,
        14,
      );
      const curve = new T.CatmullRomCurve3(line.map((p) => new V(...p)));
      for (const t of [0.09, 0.17, 0.3, 0.34]) {
        const p = curve.getPointAt(t);
        ring(
          parent,
          m.gold,
          ...p.toArray(),
          radius(t),
          0.043,
        ).quaternion.setFromUnitVectors(up, curve.getTangentAt(t));
      }
      sweep(
        parent,
        m.metal,
        [
          line[0],
          [s * (j ? 1.54 : 1.09), j ? 1.86 : 2.43, 0.64],
          [s * (j ? 2.25 : 1.61), j ? 2.44 : 3.19, 0.2],
        ],
        (t) => 0.23 * (1 - t),
        24,
        5,
      );
    }
    sweep(
      parent,
      m.skin,
      [
        [s, 1, 0.29],
        [s * 1.52, 1.39, 0.24],
        [s * 1.93, 1.86, 0.07],
      ],
      (t) => 0.4 * (1 - t),
    );
    ring(parent, m.gold, s * 1.32, 0.54, 0.73, 0.235, 0.046, true);
    // Layered swept-back mane. Vary the curl and taper per lock.
    for (let i = 0; i < 43; i++) {
      const tier = (i + rnd()) / 43;
      const h = tier * 2.12 + 0.07,
        len = 1.86 + 1.17 * rnd() + 0.33 * sin(tier * PI),
        drop = 0.92 * tier - 0.47 + 0.94 * (rnd() - 0.5),
        phase = tier * 9 + rnd() * 1.7 + s;
      const line = Array.from({ length: 14 }, (_, k) => {
        const t = k / 13;
        return [
          s * (0.6 + len * t),
          h + drop * t + (0.16 + 0.13 * t) * sin(phase + 11 * t),
          0.1 + 0.45 * cos(phase + t * 3.1) - 1.3 * t,
        ];
      });
      locks(line, 0.075 + 0.185 * rnd());
    }
    for (let i = 0; i < 16; i++) {
      const x = rnd() * 0.93,
        h = 2.5 + rnd() * 0.82;
      locks(
        [
          [s * x, 1.81, 0.6],
          [s * x, 2.47, 0.43],
          [s * (x + 0.19), h, -0.21],
          [s * (x + 0.05), h + 0.29, -0.68],
        ],
        0.125 + rnd() * 0.155,
      );
    }
    for (let i = 0; i < 24; i++) {
      const x = 0.03 + rnd() * 1.15,
        len = 2.39 + rnd() * 0.93 - x * 1.46;
      locks(
        [
          [s * x, -0.19 + 0.51 * x, 1.24 - 0.4 * x * x],
          [s * (x + 0.14), -0.62, 1.61 - 0.27 * x],
          [s * (x - 0.06), -len * 0.62, 2.02 - 0.32 * x],
          [s * (x * 0.77 + 0.17), -len * 0.81, 2.25 - 0.24 * x],
          [s * (x * 0.48 + 0.06), -len, 2.37 + rnd() * 0.32],
        ],
        0.145 + rnd() * 0.137,
      );
    }
    for (let i = 0; i < 9; i++)
      locks(
        [
          [s * 0.49, 0.78, 1.56],
          [s * 0.87, 0.59 + i * 0.025, 1.37],
          [s * 1.19, 0.1 + i * 0.05, 1.08],
          [s * (1.25 + rnd() * 0.41), -0.2 + rnd() * 0.7, 0.78],
        ],
        0.081,
      );
  }
  batch(parent);
  return expression;
}

function body(parent: T.Group, m: Hide, maps: Maps, U: Uniforms) {
  const chest = relief(maps.torso, 0.17, 0.09, 0.41);
  chest.color.setRGB(0.87, 0.77, 0.8);
  // Lathe the torso with a variable shoulder span and a projected front.
  const width = new T.CatmullRomCurve3(
    [
      [1.16, 0],
      [2.01, 0.095],
      [3.45, 0.249],
      [3.13, 0.424],
      [2.41, 0.612],
      [1.95, 0.848],
      [2.22, 1],
    ].map(([x, y]) => new V(x, y, 0)),
  );
  const surface = (u: number, v: number, back = false) => {
    const w = width.getPoint(v),
      a = (u - 0.5) * PI;
    const x = w.x * sin(a),
      y = 7.05 - w.y * 7.38;
    const pec = exp(-(((abs(x) - 1.28) / 1.2) ** 2 + ((y - 4.52) / 1.1) ** 2));
    const ab =
      exp(-(((abs(x) - 0.62) / 0.54) ** 2)) * sin((y - 0.13) * 3.24) ** 2;
    return [
      x,
      y,
      (back ? -1 : 1) *
        cos(a) *
        (1.24 + 0.42 * sin(PI * v) + 0.51 * pec + 0.14 * ab),
    ];
  };
  mesh(
    parent,
    chest,
    patch(76, 64, surface, (_u, _v, [x, y]) => [
      1254 * (0.5 + x / 7.22),
      (1254 * (7.05 - y)) / 7.38,
    ]),
  );
  mesh(
    parent,
    m.skin,
    patch(32, 32, (u, v) => surface(1 - u, v, true)),
  );
  for (const s of [-1, 1]) {
    ball(parent, m.skin, s * 2.83, 4.99, 0.25, 1.18, 1.06, 1.19);
    ball(parent, m.skin, s * 2.49, 5.52, 0, 1.23, 0.76, 1.08).rotation.z =
      -s * 0.51;
  }
  ball(parent, m.skin, 0, 6.49, 0, 1.33, 1.55, 1.19);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const plate = mesh(
        parent,
        m.metal,
        new T.CylinderGeometry(0.36, 0.37, 0.17, 6).rotateX(PI / 2),
        s * (0.49 + t * 1.15),
        4.83 + t * 1.58,
        2.01 - 0.7 * t * t,
      );
      plate.rotation.z = -s * 0.6;
      plate.rotation.y = s * 0.38;
      ball(
        parent,
        m.gold,
        plate.position.x,
        plate.position.y,
        plate.position.z + 0.11,
        0.075,
      );
      ring(
        parent,
        m.gold,
        plate.position.x,
        plate.position.y,
        plate.position.z + 0.094,
        0.16,
        0.026,
        true,
      ).rotation.y = plate.rotation.y;
    }
  }
  batch(parent);
  const skirt = relief(maps.skirt, 0.47, 0.2, 0.55);
  skirt.alphaTest = 0.48;
  wind(skirt, U, -0.23);
  // Overlapping panels follow the hips with a scalloped hem and raised seams.
  for (let i = 0; i < 3; i++) {
    mesh(
      parent,
      skirt,
      patch(68, 47, (u, v) => {
        const a = (u - 0.5) * 2.57 + (i * PI * 2) / 3;
        const r = 2.16 + v * 1.77 + 0.117 * sin(30 * u) * v;
        return [
          r * sin(a),
          0.62 - 5.9 * v + 0.51 * v * v * sin(a * 8),
          r * cos(a) * 0.76 + 0.08,
        ];
      }),
    );
  }
  mesh(
    parent,
    m.metal,
    new T.CylinderGeometry(2.13, 2.29, 0.61, 48),
    0,
    0.14,
    0,
  ).scale.z = 0.75;
  for (const y of [-0.17, 0.43])
    ring(parent, m.gold, 0, y, 0, 2.21, 0.058).scale.z = 0.756;
  return chest;
}

function armChain(parent: T.Group, m: Hide, r: number) {
  const arm = group(parent, "Biceps");
  const g = group(parent, "Vambrace");
  armSkin(parent, m.skin, arm, g, 0.941, 3.25, 1);
  // Tapered hammered bronze with a flared wrist and a chased diamond
  // lattice. Build in arm space so the cuff follows the animated elbow.
  const radius = (t: number) => r * (1.1 - 0.32 * t + 0.067 * cos(2 * PI * t));
  const shell = (a: number, t: number, raise = 0) => {
    const width = radius(t) + raise;
    return [sin(a) * width, 0.445 + 0.469 * t, cos(a) * width];
  };
  mesh(
    g,
    m.metal,
    patch(40, 14, (u, v) => shell(2 * PI * u, 1 - v)),
  );
  for (const t of [0, 0.075, 0.89, 1]) {
    ring(g, m.gold, 0, 0.445 + 0.469 * t, 0, radius(t), 0.049).scale.y = 0.39;
  }
  for (let i = 0; i < 10; i++) {
    const a = (2 * PI * i) / 10;
    for (const side of [-1, 1]) {
      const ridge = patch(1, 10, (u, v) => {
        const offset = ((1 - 2 * abs(0.5 - v)) * PI) / 10;
        return shell(
          a + side * offset + (u - 0.5) * 0.039,
          0.85 - v * 0.724,
          0.021,
        );
      });
      mesh(g, m.gold, ridge);
    }
    const rivet = new T.OctahedronGeometry(0.113)
      .scale(0.9, 0.34, 0.61)
      .rotateY(a);
    mesh(g, m.gold, rivet, ...shell(a, 0.5, 0.039));
  }
  batch(g);
  return { arm, fore: g };
}

function grip(parent: T.Group, m: Hide, y = 0) {
  const g = group(parent, "Grip");
  g.position.y = y;
  ball(g, m.skin, 0, 0, -0.18, 0.69, 0.75, 0.524);
  for (let i = 0; i < 4; i++) {
    const k = (i - 1.5) * 0.326;
    sweep(
      g,
      m.skin,
      [
        [-0.31, k, -0.43],
        [-0.55, k, 0.09],
        [-0.36, k, 0.38],
        [0.14, k, 0.38],
        [0.341, k, 0.19],
      ],
      (t) => 0.186 - 0.037 * t,
      13,
      10,
    );
  }
  sweep(
    g,
    m.skin,
    [
      [0.18, 0.26, -0.31],
      [0.61, 0.4, 0.06],
      [0.49, 0.52, 0.36],
      [0.31, 0.28, 0.44],
    ],
    (t) => 0.265 - 0.12 * t,
  );
  batch(g);
  return g;
}

function summoner(parent: T.Group, m: Hide, s: number) {
  const g = group(parent, "Invocation");
  ball(g, m.skin, 0, 0.27, 0, 0.57, 0.67, 0.32);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.29,
      h = 1.64 - abs(x) * 0.71;
    const line = [
      [x, 0.45, 0],
      [x * 1.6, 0.87, 0.025],
      [x * 1.94, h, 0.31],
      [x * 1.7, h + 0.18, 0.56],
    ];
    sweep(g, m.skin, line, (t) => 0.176 - 0.074 * t, 18, 8);
    sweep(
      g,
      m.steel,
      [line[2], line[3], [x * 1.41, h + 0.24, 0.78]],
      (t) => 0.105 * (1 - t),
    );
  }
  sweep(
    g,
    m.skin,
    [
      [-s * 0.25, 0.1, 0],
      [-s * 0.76, 0.52, 0.2],
      [-s * 0.84, 0.94, 0.38],
      [-s * 0.79, 1.23, 0.49],
    ],
    (t) => 0.216 - 0.125 * t,
  );
  batch(g);
  const spark = group(g, "StormSeed");
  spark.position.set(0, 1.19, 0.025);
  ball(spark, m.core, 0, 0, 0, 0.114);
  glow(spark, 0, 0, -0.09, 2.01, new T.Color(0.36, 0.78, 1.23));
  glow(spark, 0, 0, -0.14, 4.56, new T.Color(0.056, 0.117, 0.21));
  return { g, spark };
}

interface Arm {
  arm: T.Group;
  fore: T.Group;
  s: number;
  upper: boolean;
  summon: false | Seed;
  id: string;
}

export function sculptTitan(
  root: T.Group,
  maps: Maps,
  U: Uniforms,
  chargeSkin: (material: T.MeshStandardMaterial, U: Uniforms) => void,
) {
  const m = thundersteel(maps) as Hide;
  m.skin = relief(maps.hide, 0.063, 0.08, 0.51);
  chargeSkin(m.skin, U);
  const trunk = group(root, "Cuirass"),
    head = group(root, "Visage");
  const expression = headpiece(head, m, maps, U);
  const chestMaterial = body(trunk, m, maps, U);
  const arms: Arm[] = [];
  for (const s of [-1, 1]) {
    const leg = group(trunk, "Thigh");
    sweep(
      leg,
      m.skin,
      [
        [1.19 * s, -0.6, 0],
        [2.05 * s, -1.73, 0.68],
        [3.07 * s, -3.47, 1.25],
        [2.63 * s, -6.94, 0.08],
      ],
      (t) => 0.87 + 0.46 * sin(PI * (t + 0.23)),
      32,
      24,
    );
    ball(leg, m.skin, 2.51 * s, -2.52, 1.24, 1.05, 1.49, 0.951).rotation.z =
      s * 0.53;
    batch(leg);
    for (const upper of [true, false]) {
      const id = (upper ? "U" : "D") + (s > 0 ? "L" : "R");
      const summon = upper && summoner(root, m, s);
      arms.push({
        s,
        upper,
        summon,
        id,
        ...armChain(root, m, 0.793),
      });
    }
  }
  const trident = stormBlade(m, true),
    spear = stormBlade(m);
  trident.name = "StormTrident";
  spear.name = "StormSword";
  root.add(trident, spear);
  grip(spear, m);
  grip(trident, m);
  const second = grip(trident, m, -8.7);
  second.rotation.z = PI;
  const { arm: aid, fore: wrist } = armChain(root, m, 0.81);
  wrist.name = "SupportWrist";
  const bones: Record<string, T.Object3D> = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
  });
  const p = (name: string) =>
    root.worldToLocal(bones[name].getWorldPosition(new V()));
  const seeds = arms
    .filter((a) => a.upper)
    .map((a) => (a.summon as Seed).spark);
  return {
    trident,
    spear,
    seeds,
    arms,
    chestMaterial,
    update(exertion: number, alive: number) {
      const hip = p("spine"),
        neck = p("neck"),
        skull = p("head");
      const axis = neck.clone().sub(hip).normalize();
      trunk.position.copy(hip);
      const breath = 0.017 * sin(U.time.value * 2.95);
      trunk.scale.set(1.086 + breath * 0.34, 0.995, 1 + breath);
      trunk.quaternion.setFromUnitVectors(up, axis);
      head.position.copy(skull);
      head.quaternion.setFromUnitVectors(
        up,
        skull.clone().sub(neck).normalize(),
      );
      head.rotateX(-0.045);
      expression(
        (0.17 + 0.126 * sin(U.time.value * 2.95) + exertion) * alive,
        (1.04 + 0.65 * exertion) * alive,
      );
      m.edge.emissiveIntensity =
        1.07 + U.charge.value * 1.3 + 0.26 * sin(U.time.value * 4);
      for (const { arm, fore, id, s, upper, summon } of arms) {
        const shoulder = p("arm_" + id),
          elbow = p("forearm_" + id),
          hand = p("hand_" + id);
        if (upper) {
          shoulder.y -= 0.15;
          elbow.x += s * 0.64;
          elbow.y -= 0.39;
          hand.x += s * 1.075;
          const { g, spark } = summon as Seed;
          g.position.copy(hand);
          g.quaternion.setFromUnitVectors(
            up,
            hand.clone().sub(elbow).normalize(),
          );
          g.rotateX(0.115 * sin(U.time.value * 2 + s) + U.charge.value * 0.15);
          spark.visible = hip.y > -5;
          spark.scale.setScalar(
            0.91 + 0.17 * sin(U.time.value * 13 + s) + U.charge.value * 0.62,
          );
        } else if (s < 0) {
          shoulder.y += 0.87;
          elbow.add(new V(-0.32, 1.03, 0.18));
          hand.add(new V(-1.94, 1.37, 0.26));
          // In the raised pose the original single-grip animation takes
          // the shaft behind the chest. Carry it forward with both arms.
          const sternum = new V(0, 4.8, 2.1)
            .applyQuaternion(trunk.quaternion)
            .add(hip);
          const reach = Math.max(0, sternum.z + 1.04 - hand.z);
          hand.z += reach;
          elbow.z += 0.52 * reach;
          trident.position.copy(hand);
          const lift = T.MathUtils.clamp((hand.y - 3.24) * 0.135, -0.21, 0.8);
          trident.rotation.set(
            0,
            -0.04,
            1.143 - lift * 0.36 + 0.036 * sin(U.time.value * 2.75),
            "YXZ",
          );
          const other = second.position
            .clone()
            .applyQuaternion(trident.quaternion)
            .add(hand);
          const a = p("arm_DL").add(new V(0.42, 1.07, 0.98));
          const line = other.clone().sub(a);
          const bend = new V(1, -0.48, 0.67).projectOnPlane(line).normalize();
          const height = Math.sqrt(
            Math.max(0.24, 3.37 ** 2 - 0.25 * line.lengthSq()),
          );
          const b = a.clone().lerp(other, 0.5).addScaledVector(bend, height);
          bendArm(aid, wrist, a, b, other, 1);
        } else {
          shoulder.y += 0.52;
          elbow.add(new V(1.18, 2.09, -0.4));
          hand.add(new V(3.47, -0.98, -0.17));
          spear.position.copy(hand);
          spear.rotation.z =
            -0.49 + 0.085 * sin(U.time.value * 2.54) + 0.075 * (hand.y - 2.79);
        }
        bendArm(arm, fore, shoulder, elbow, hand, 1);
      }
    },
  };
}
