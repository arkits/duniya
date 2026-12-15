import * as T from "three";
import {
  armSkin,
  bendArm,
  ball,
  batch,
  mesh,
  patch,
  ring,
  sweep,
} from "./sculpt.ts";
import type { metalwork } from "./sculpt.ts";

/** Named points the effects hang from. */
export type Sockets = Record<string, T.Object3D>;

const { sin, cos, PI } = Math;
const V = T.Vector3;

function cuff(
  group: T.Group,
  {
    bronze,
    gold,
  }: { bronze: T.MeshStandardMaterial; gold: T.MeshStandardMaterial },
  a: T.Vector3,
  b: T.Vector3,
  r: number,
) {
  const h = a.distanceTo(b);
  const band = new T.Group();
  band.position.copy(a).lerp(b, 0.5);
  band.quaternion.setFromUnitVectors(
    new V(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  group.add(band);
  mesh(band, bronze, new T.CylinderGeometry(r, r * 1.09, h, 28));
  for (const f of [-0.5, -0.32, 0.29, 0.5])
    ring(band, gold, 0, h * f, 0, r * (1.05 - f * 0.09), 0.004);
  for (let i = 0; i < 10; i++) {
    const t = (i * PI) / 5;
    ball(
      band,
      gold,
      sin(t) * r * 1.05,
      0,
      cos(t) * r * 1.05,
      0.006,
      h * 0.19,
      0.006,
    );
  }
  batch(band);
}

function blade(
  parent: T.Group,
  {
    chased,
    steel,
    gold,
    gem,
  }: {
    chased: T.MeshStandardMaterial;
    steel: T.MeshStandardMaterial;
    gold: T.MeshStandardMaterial;
    gem: T.MeshStandardMaterial;
  },
  s: number,
) {
  const grip = new T.Group();
  parent.add(grip);
  grip.rotation.z = -s * 0.64;
  mesh(grip, chased, new T.CylinderGeometry(0.015, 0.017, 0.33, 16));
  for (let i = -5; i < 6; i++) ring(grip, gold, 0, i * 0.025, 0, 0.016, 0.0024);
  for (const y of [-0.16, 0.12]) {
    ball(grip, gold, 0, y, 0, 0.033, 0.036, 0.023);
    ball(grip, gem, 0, y, 0.022, 0.014);
  }
  sweep(
    grip,
    gold,
    [
      [-0.103, 0.16, 0],
      [-0.065, 0.113, 0],
      [0, 0.124, 0],
      [0.065, 0.113, 0],
      [0.103, 0.16, 0],
    ],
    (t) => 0.019 * sin(PI * t),
    24,
  );
  // Hollow ground crescent with a raised spine and a polished cutting bevel.
  const shell = (u: number, v: number) => {
    const t = 1 - v,
      w =
        (0.029 + 0.122 * t) * Math.sqrt(1 - t) +
        0.041 * Math.exp(-((t - 0.39) ** 2) / 0.0009);
    const x = 0.018 + 0.137 * sin(PI * t) - 0.263 * t * t + w * (2 * u - 1);
    return [
      s * x,
      0.114 + 0.737 * t + 0.064 * u * Math.sin(t * PI * 2),
      0.024 * sin(PI * u) * (1 - t),
    ];
  };
  for (const side of [-1, 1]) {
    for (const [mat, from, to] of [
      [chased, 0, 0.77],
      [steel, 0.77, 1],
    ] as const) {
      const g = patch(10, 48, (u, v) => {
        const [x, y, z] = shell(from + u * (to - from), v);
        return [x, y, z * side];
      });
      g.attributes.uv.array.forEach((n, i, a) => {
        if (i % 2) a[i] = n * 2.8;
      });
      mesh(grip, mat, g);
    }
  }
  batch(grip);
}

function staff(m: ReturnType<typeof metalwork>) {
  const g = new T.Group();
  const { bronze, gold, steel, chased, gem } = m;
  mesh(g, chased, new T.CylinderGeometry(0.019, 0.024, 1.64, 20), 0, -0.095, 0);
  for (let i = -5; i <= 4; i++) {
    const y = i * 0.161;
    ring(g, bronze, 0, y, 0, 0.024, 0.007);
    ring(g, steel, 0, y + 0.016, 0, 0.022, 0.003);
  }
  for (const s of [-1, 1]) {
    const curve = [
      [0, -0.802, 0],
      [s * 0.096, -0.885, 0],
      [s * 0.18, -0.848, 0],
      [s * 0.158, -1.023, 0],
      [s * 0.213, -1.213, 0],
    ];
    sweep(g, chased, curve, (t) => 0.046 * (1 - t ** 3), 44, 8);
    sweep(
      g,
      steel,
      curve.map(([x, y]) => [x, y, 0.033]),
      (t) => 0.009 * (1 - t),
      32,
    );
    sweep(
      g,
      steel,
      [
        [s * 0.149, -0.942, 0],
        [s * 0.19, -0.868, 0],
        [s * 0.248, -0.843, 0],
      ],
      (t) => 0.034 * (1 - t),
    );
  }
  sweep(
    g,
    chased,
    [
      [0, -0.831, 0],
      [0, -1.061, 0],
      [0, -1.335, 0],
    ],
    (t) => 0.058 * (1 - t ** 1.8),
    24,
    8,
  );
  sweep(
    g,
    steel,
    [
      [0, -0.871, 0.051],
      [0, -1.061, 0.044],
      [0, -1.335, 0],
    ],
    (t) => 0.014 * (1 - t),
  );
  ball(g, gold, 0, -0.903, 0.05, 0.043, 0.068, 0.012);
  ball(g, gem, 0, -0.903, 0.064, 0.027, 0.042, 0.009);
  ball(g, gold, 0, 0.73, 0, 0.031, 0.048, 0.031);
  batch(g);
  const tip = new T.Object3D();
  tip.position.y = -1.335;
  g.add(tip);
  return { g, tip };
}

function fingers(
  group: T.Group,
  skin: T.MeshStandardMaterial,
  s: number,
  open: boolean,
) {
  ball(group, skin, 0, 0, 0, 0.046, 0.048, 0.031);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.023;
    const arc = open
      ? [
          [x, 0.017, 0],
          [x * 1.4, 0.059, 0.014],
          [x * 1.73, 0.103 - 0.006 * i, 0.041],
          [x * 1.45, 0.134 - 0.007 * i, 0.073],
        ]
      : [
          [0.012, x, -0.014],
          [0.039, x, 0.017],
          [0.019, x, 0.047],
          [-0.019, x, 0.042],
        ];
    sweep(
      group,
      skin,
      arc.map(([x, y, z]) => [x * s, y, z]),
      (t) => 0.012 * (1 - 0.41 * t),
      12,
      7,
    );
  }
  sweep(
    group,
    skin,
    [
      [0, 0, 0],
      [-s * 0.04, 0.01, 0.024],
      [-s * 0.053, 0.043, 0.043],
    ],
    (t) => 0.018 - 0.009 * t,
    10,
    7,
  );
  batch(group);
}

// Third pair of arms grows behind the blade arms. The staff has its own
// arc, constrained against the surface while the water impact plays.
function lowerArms(
  model: T.Group,
  skin: T.MeshStandardMaterial,
  metals: ReturnType<typeof metalwork>,
  sockets: Sockets,
) {
  const { g, tip } = staff(metals);
  model.add(g);
  g.scale.setScalar(0.69);
  sockets.trident_tip = tip;
  const chains = [-1, 1].map((s) => {
    const upper = new T.Group(),
      lower = new T.Group(),
      palm = new T.Group();
    model.add(upper, lower, palm);
    armSkin(model, skin, upper, lower, 0.05, 0.319, 0.319);
    cuff(lower, metals, new V(0, 0.15, 0), new V(0, 0.288, 0), 0.05);
    cuff(upper, metals, new V(0, 0.163, 0), new V(0, 0.226, 0), 0.058);
    fingers(palm, skin, s, s < 0);
    return { s, upper, lower, palm };
  });
  const shoulder = new V(),
    elbow = new V(),
    dir = new V(),
    bend = new V();
  const joint = model.getObjectByName("chest_fx")!;
  return (t: number, lift: number, slam: number, fall: number) => {
    model.worldToLocal(joint.getWorldPosition(shoulder));
    shoulder.y -= 0.015;
    shoulder.z -= 0.168;
    for (const { s, upper, lower, palm } of chains) {
      shoulder.x += s * 0.148;
      const p = palm.position;
      p.set(
        s * (0.437 + 0.032 * sin(t * 2 + s) + 0.137 * lift),
        0.846 +
          0.012 * sin(t * 2.7 + s) +
          0.68 * lift -
          0.105 * slam -
          0.58 * fall,
        0.202 + 0.115 * slam,
      );
      if (s === 1) {
        g.position.copy(p);
        g.rotation.z = 0.598 - 0.4 * lift - 0.049 * slam;
        g.rotation.x = -0.165 - 0.18 * lift;
        palm.quaternion.copy(g.quaternion);
      } else {
        p.z -= 0.23;
        p.x += 0.102;
        p.y += 0.105;
        palm.rotation.z = 1.02;
      }
      // Bend outwards at the elbow, solving the two equal length links.
      dir.subVectors(p, shoulder);
      const h = Math.sqrt(Math.max(0.0004, 0.319 ** 2 - dir.lengthSq() * 0.25));
      bend
        .set(0.73 * s, 0, -0.9)
        .projectOnPlane(dir)
        .normalize();
      elbow.copy(shoulder).lerp(p, 0.5).addScaledVector(bend, h);
      bendArm(upper, lower, shoulder, elbow, p, 0.319);
      shoulder.x -= s * 0.148;
    }
  };
}

export function armMatriarch(
  model: T.Group,
  bind: (name: string) => T.Group,
  skin: T.MeshStandardMaterial,
  metals: ReturnType<typeof metalwork>,
  sockets: Sockets,
) {
  for (const mat of [metals.steel, metals.chased]) mat.side = T.DoubleSide;
  for (const s of [-1, 1]) {
    const suffix = s === 1 ? "L" : "R";
    for (const level of ["u", "l"]) {
      const open = level === "u",
        name = level + suffix;
      const hand = bind("hand_" + name);
      const center = open
        ? new V(s * 0.599, 1.909, 0.045)
        : new V(s * 0.591, 0.994, 0.204);
      const palm = new T.Group();
      hand.add(palm);
      palm.position.copy(center);
      fingers(palm, skin, s, open);
      if (!open) blade(palm, metals, s);
      else {
        palm.rotation.z = -s * 0.46;
        const orb = new T.Object3D();
        orb.position.set(0, 0.098, 0.041);
        palm.add(orb);
        sockets["orb_u." + suffix] = orb;
      }
      const a = open ? new V(s * 0.16, 1.47, -0.015) : new V(s * 0.15, 1.38, 0);
      const b = open
        ? new V(s * 0.42, 1.58, -0.04)
        : new V(s * 0.37, 1.16, 0.02);
      const c = open
        ? new V(s * 0.56, 1.83, 0.02)
        : new V(s * 0.54, 1.02, 0.15);
      cuff(
        bind("upperarm_" + name),
        metals,
        a.clone().lerp(b, 0.37),
        a.clone().lerp(b, 0.53),
        0.062,
      );
      cuff(
        bind("forearm_" + name),
        metals,
        b.clone().lerp(c, 0.48),
        b.clone().lerp(c, 0.99),
        0.046,
      );
    }
  }
  return lowerArms(model, skin, metals, sockets);
}
