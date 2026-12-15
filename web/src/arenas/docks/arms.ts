import * as T from "three";
import { ball, batch, mesh, patch, ring, sweep } from "../temple/sculpt.ts";
import { joint, point } from "./sculpt.ts";
import { crescent } from "./blade.ts";
import type { Materials } from "./blade.ts";

const { sin, cos, PI } = Math;
const V = T.Vector3;
const poses = [
  [
    [58, 380, -8],
    [136, 400, -10],
    [192, 361, 20],
    [211, 344, 27],
  ],
  [
    [55, 409, 4],
    [127, 455, 13],
    [183, 475, 47],
    [207, 482, 53],
  ],
  [
    [48, 430, -9],
    [101, 495, -8],
    [139, 537, 37],
    [150, 555, 44],
  ],
];

// Build the cross sections in bone space. The outside of the deltoid,
// biceps and wrist have different profiles from the inner arm.
function limb(
  parent: T.Group,
  m: Materials,
  start: number[],
  end: number[],
  fore: boolean,
  bracer: boolean,
) {
  const a = new V(...point(...(start as Vec3))),
    b = new V(...point(...(end as Vec3)));
  const length = a.distanceTo(b);
  const axis = new T.Quaternion().setFromUnitVectors(
    new V(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  const section = fore
    ? [11.7, 13, 13.2, 12, 10, 8.2, 8.5]
    : [18, 18.4, 16.3, 15.6, 15, 12, 11.6];
  const radius = (t: number) => {
    const k = Math.min(5, Math.floor(6 * t));
    return T.MathUtils.lerp(section[k], section[k + 1], t * 6 - k);
  };
  const sectionMesh = patch(23, 30, (u, v) => {
    const t = 1 - v,
      angle = u * PI * 2,
      r = radius(t);
    return [
      sin(angle) * r,
      length * t,
      cos(angle) * r * 0.93 + sin(PI * t) * 1.75,
    ];
  });
  const muscle = mesh(parent, m.skin, sectionMesh);
  muscle.quaternion.copy(axis);
  muscle.position.copy(a);
  ball(
    parent,
    m.skin,
    ...a.toArray(),
    section[0],
    section[0],
    section[0] * 0.94,
  );
  const lo = fore ? (bracer ? 0.12 : 0.67) : 0.44,
    hi = fore ? 0.95 : 0.592;
  const band = mesh(
    parent,
    m.bronze,
    new T.CylinderGeometry(
      radius(hi) + 1.8,
      radius(lo) + 2,
      (hi - lo) * length,
      24,
    ),
  );
  band.quaternion.copy(axis);
  band.position.copy(a).lerp(b, (lo + hi) / 2);
  for (const f of [0, 0.21, 0.83, 1]) {
    const t = lo + (hi - lo) * f;
    const c = ring(
      parent,
      m.gold,
      ...a.clone().lerp(b, t).toArray(),
      radius(t) + 2.1,
      1.45,
    );
    c.quaternion.copy(axis);
  }
}

function hand(
  parent: T.Group,
  m: Materials,
  i: number,
  end: number[],
  palm: number[],
) {
  const [x, y, z] = palm;
  const [wx, wy, wz] = end;
  const grip = joint(parent, "wrist", wx, wy, wz);
  const g = grip.parts;
  sweep(
    g,
    m.skin,
    [point(wx, wy, wz), point((x + wx) / 2, (y + wy) / 2, z), point(x, y, z)],
    (t) => 8.5 + 2.4 * t,
    12,
  );
  if (i === 0) {
    ball(g, m.skin, ...point(x, y, z), 13, 8, 11);
    for (let k = 0; k < 4; k++) {
      const dx = x - 7 + k * 5.7,
        dz = z + 7 - k * 4;
      sweep(
        g,
        m.skin,
        [
          point(dx, y, dz),
          point(dx + 7, y - 9, dz + 1),
          point(dx + 10, y - 18 + Math.abs(k - 1) * 2, dz + 1),
          point(dx + 8, y - 24 + Math.abs(k - 1) * 3, dz - 2),
        ],
        (t) => 3.45 * (1 - t ** 3),
        16,
        7,
      );
    }
    sweep(
      g,
      m.skin,
      [
        point(x - 6, y + 4, z + 3),
        point(x - 10, y - 2, z + 10),
        point(x - 11, y - 16, z + 11),
      ],
      (t) => 4.3 * (1 - t * t),
    );
    const socket = new T.Group();
    socket.name = "vortex";
    socket.position.set(...point(221, 324, 24));
    g.add(socket);
    batch(g);
    return { grip: grip.pivot, socket };
  }
  const angle = i === 1 ? 0.61 : -0.49,
    large = i === 2;
  const blade = crescent(
    m,
    large ? 265 : 175,
    large ? 1 : 0.73,
    large ? 53 : 34,
  );
  blade.name = large ? "Great crescent" : "Short crescent";
  blade.position.set(...point(x, y, z));
  blade.rotation.z = angle;
  g.add(blade);
  const fist = new T.Group();
  fist.position.copy(blade.position);
  fist.rotation.z = angle;
  g.add(fist);
  ball(fist, m.skin, 0, 0, -6, 14, 11, 7.3);
  for (let k = -1.5; k <= 1.5; k++) {
    const fx = k * 6.2;
    sweep(
      fist,
      m.skin,
      [
        [fx, -6, -6],
        [fx, -10, 1],
        [fx, -7, 8],
        [fx + 1, 2, 9],
        [fx + 1, 5, 6],
      ],
      (t) => 3.44 - 0.72 * t,
      15,
    );
  }
  sweep(
    fist,
    m.skin,
    [
      [-12, 2, -5],
      [-11, 10, 1],
      [-6, 9, 7],
      [1, 4, 9],
    ],
    (t) => 4.6 - 1.5 * t,
    15,
  );
  batch(g);
  batch(fist);
  return { grip: grip.pivot, blade };
}

export function arms(parent: T.Group, m: Materials) {
  const chains = [];
  for (const side of [-1, 1]) {
    const half = new T.Group();
    half.scale.x = side;
    parent.add(half);
    for (const [i, [a, b, c, d]] of poses.entries()) {
      const shoulder = joint(half, "shoulder", ...(a as Vec3));
      const elbow = joint(shoulder.parts, "elbow", ...(b as Vec3));
      limb(shoulder.parts, m, a, b, false, false);
      limb(elbow.parts, m, b, c, true, i === 2);
      const end = hand(elbow.parts, m, i, c, d);
      batch(shoulder.parts);
      batch(elbow.parts);
      chains.push({
        side,
        i,
        shoulder: shoulder.pivot,
        elbow: elbow.pivot,
        ...end,
      });
    }
  }
  return chains;
}
