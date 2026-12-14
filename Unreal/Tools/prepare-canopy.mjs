// Build broad, asymmetric rain-tree crowns in metres. Each branch grows from
// a point on its parent. UV2 contains the leaf mask and flex, UV3 the tint.
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mkdirSync, writeFileSync } from "node:fs";

const out = new URL("../Saved/Canopy/", import.meta.url);
mkdirSync(out, { recursive: true });
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const V = T.Vector3,
  up = new V(0, 1, 0),
  tau = 2 * Math.PI;
for (let tree = 0; tree < 3; tree++) {
  let seed = 4829 + tree * 317;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const range = (a, b) => a + (b - a) * rnd();
  const offset = (a, r, y) => new V(Math.cos(a) * r, y, Math.sin(a) * r);
  const xyz = [],
    uv = [],
    mask = [],
    tint = [],
    ids = [];
  function vertex(p, u, v, leaf, flex, lum, hue) {
    xyz.push(...p);
    uv.push(u, v);
    mask.push(leaf, flex);
    tint.push(lum, hue);
  }
  function limb(points, radii, sides) {
    let d = 0,
      ref = new V(1, 0, 0);
    for (let k = 0; k < points.length; k++) {
      const p = points[k],
        r = radii[k];
      const dir = points[Math.min(k + 1, points.length - 1)]
        .clone()
        .sub(points[Math.max(0, k - 1)])
        .normalize();
      if (k) d += p.distanceTo(points[k - 1]);
      const right = new V().crossVectors(dir, ref).normalize();
      ref = new V().crossVectors(right, dir).normalize();
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * tau;
        const w =
          r *
          (1 +
            0.096 * Math.sin(5 * a + 0.45 * k) +
            0.041 * Math.sin(8 * a + 0.1 * k));
        const q = p
          .clone()
          .addScaledVector(ref, Math.cos(a) * w)
          .addScaledVector(right, Math.sin(a) * w);
        const j = xyz.length / 3;
        vertex(
          q,
          (i / sides) * Math.max(0.2, 4 * radii[0]),
          -d * 0.58,
          0,
          Math.max(0, (q.y - 2) * 0.075),
          0.86 + 0.13 * Math.cos(a * 5),
          0,
        );
        if (i && k)
          ids.push(j - sides - 2, j - sides - 1, j, j - sides - 2, j, j - 1);
      }
    }
  }
  function twig(a, b, r) {
    const mid = a
      .clone()
      .lerp(b, 0.52)
      .add(offset(range(0, tau), r * 0.88, range(-0.14, 0.15)));
    limb([a, mid, b], [r, 0.74 * r, 0.27 * r], r > 0.07 ? 8 : 5);
  }
  function spray(base, az, light) {
    const d = offset(az, range(0.37, 0.7), range(-0.28, 0.39));
    const tip = base.clone().add(d);
    limb([base, tip], [0.012, 0.002], 4);
    const hue = rnd();
    for (let j = 0; j < 16; j++) {
      const t = 0.07 + j * 0.06;
      const theta = az + (j % 2 ? 1 : -1) * range(0.57, 1.42);
      const start = base.clone().addScaledVector(d, t);
      const axis = offset(theta, range(0.14, 0.24), range(-0.15, 0.1));
      const width = offset(
        theta + Math.PI / 2,
        range(0.033, 0.071),
        range(-0.028, 0.028),
      );
      const middle = start.clone().addScaledVector(axis, 0.49);
      middle.y += 0.032;
      const tone = light * range(0.56, 1.32);
      const i = xyz.length / 3;
      const leaf = (p, u, v, c) =>
        vertex(p, u, v, 1, 0.46 + 0.27 * t + 0.25 * v, tone * c, hue);
      leaf(start, 0.5, 0, 0.62);
      leaf(middle.clone().sub(width), 0, 0.45, 0.83);
      leaf(middle.clone().addScaledVector(up, 0.018), 0.5, 0.52, 1.1);
      leaf(middle.clone().add(width), 1, 0.45, 0.9);
      leaf(start.clone().add(axis), 0.5, 1, 1.05);
      ids.push(
        i,
        i + 1,
        i + 2,
        i,
        i + 2,
        i + 3,
        i + 1,
        i + 4,
        i + 2,
        i + 2,
        i + 4,
        i + 3,
      );
    }
  }
  const fork = new V(range(-0.33, 0.31), range(2.15, 2.75), range(-0.28, 0.28));
  limb(
    [
      new V(0, -0.09, 0),
      new V(0, 0.32, 0),
      fork.clone().multiplyScalar(0.5),
      fork,
      fork.clone().add(new V(0.07, 0.52, 0)),
    ],
    [0.53, 0.36, 0.29, 0.34, 0.12],
    18,
  );
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8;
    limb(
      [
        offset(a, 0.17, 0.51),
        offset(a, 0.39, 0.13),
        offset(a, range(0.62, 0.86), -0.025),
      ],
      [0.13, 0.102, 0.03],
      7,
    );
  }
  for (let b = 0; b < 10; b++) {
    const a = b * 2.4 + range(-0.29, 0.27);
    const radius = b < 7 ? range(2.44, 3.55) : range(0.69, 1.8);
    const top = b < 7 ? range(4.36, 6.21) : range(6.6, 7.42);
    const shoulder = fork
      .clone()
      .add(offset(a, radius * 0.44, range(0.83, 1.35)));
    const elbow = offset(a + 0.13, radius * 0.73, top - 0.83);
    const end = offset(a, radius, top);
    limb(
      [
        fork.clone().addScaledVector(up, range(-0.2, 0.3)),
        shoulder,
        elbow,
        end,
      ],
      [0.148, 0.108, 0.069, 0.035],
      9,
    );
    for (let i = 0; i < 5; i++) {
      const az = a + i * 2.4;
      const origin = i === 0 ? shoulder : i === 1 ? elbow : end;
      const reach = origin
        .clone()
        .add(offset(az, range(0.54, 1.15), range(0.33, 1.18)));
      twig(origin, reach, 0.048);
      for (let j = 0; j < 4; j++) {
        const sub = az + j * 2.4;
        const bud = reach
          .clone()
          .add(offset(sub, range(0.31, 0.86), range(-0.12, 0.58)));
        twig(reach, bud, 0.025);
        for (let k = 0; k < 9; k++)
          spray(bud, sub + k * 2.4, 0.59 + 0.1 * (bud.y - 3.2));
      }
    }
  }
  const geo = new T.BufferGeometry();
  for (const [name, values, n] of [
    ["position", xyz, 3],
    ["uv", uv, 2],
    ["uv1", uv, 2],
    ["uv2", mask, 2],
    ["uv3", tint, 2],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(values, n));
  geo.setIndex(ids);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ side: T.DoubleSide }),
  );
  mesh.name = "RainTree" + tree;
  const bytes = await new GLTFExporter().parseAsync(mesh, { binary: true });
  writeFileSync(new URL(mesh.name + ".glb", out), new Uint8Array(bytes));
  console.log(mesh.name, ids.length / 3, "triangles");
}
