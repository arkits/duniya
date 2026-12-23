import * as T from "three";
import { windDepth } from "../render/breeze.ts";
import { canvasMaterial, hangingCloth } from "./shop-fabric.ts";

// Choose details in each existing facade's local frame. The placements don't
// depend on traversal order, and no new part extends down onto the sidewalk.
export function dressFort(scene: T.Scene, sources?: Map<unknown, string>) {
  const batches = new Map<
    string,
    { geo: T.BufferGeometry; mat: T.Material; items: [T.Matrix4, T.Color][] }
  >();
  const cube = new T.BoxGeometry();
  const towel = hangingCloth(),
    fabric = canvasMaterial();
  const pipe = new T.CylinderGeometry(1, 1, 1, 8);
  const pot = new T.CylinderGeometry(0.16, 0.11, 0.25, 10);
  const leaf = new T.IcosahedronGeometry(0.17, 0);
  const metal = new T.MeshStandardMaterial({
    metalness: 0.39,
    roughness: 0.51,
  });
  const paint = new T.MeshStandardMaterial({ roughness: 0.81 });
  const V = T.Vector3;
  const windows = [0x345951, 0x525e65, 0x426875, 0x824d33, 0x5e6357, 0xa57b55];
  const linen = [
    0x8f5a4c, 0x3b4c61, 0xd8ccb2, 0x9a7650, 0x5b7270, 0x85596a, 0xc0b9a7,
    0xd9d6cc,
  ];
  const cast = new T.Matrix4();
  let count = 0;
  scene.traverseVisible((o) => {
    if (!o.isInstancedMesh) return;
    const image = o.material.map?.image;
    const path = sources
      ? sources.get(image)
      : image?.src && new URL(image.src, document.baseURI).pathname;
    const facadeBays = o.material.userData?.facadeBays;
    if (
      !facadeBays &&
      !["/market.jpg", "/b7d3.jpg", "/fort.jpg"].includes(path)
    )
      return;
    for (let i = 0; i < o.count!; i++) {
      (o as T.InstancedMesh).getMatrixAt(i, cast);
      const m = cast.elements;
      const x = m[12],
        y = m[13],
        z = m[14];
      if (Math.abs(m[5] - 9) > 0.05) continue;
      const yaw = Math.atan2(m[8], m[10]);
      const front = new V(Math.sin(yaw), 0, Math.cos(yaw));
      const right = new V(Math.cos(yaw), 0, -Math.sin(yaw));
      // Draw only the faces looking out at streets, not internal party walls.
      const edge = (a: number, b: number) =>
        Math.abs(a - b * Math.round(a / b));
      if (Math.abs(front.x) > 0.9 ? edge(x, 72) > 12.1 : edge(z, 84) > 12.1)
        continue;
      const near = Math.hypot(x - 72, z - 30) < 85;
      const place = (a: number, b: number, c: number) =>
        new V(x, y, z)
          .addScaledVector(right, a)
          .addScaledVector(front, c)
          .add(new V(0, b, 0));
      let seed = (4969 + Math.round(321 * x + 703 * z + 5807 * y)) >>> 0;
      const rnd = () =>
        (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const choose = (a: number[]) => a[Math.floor(rnd() * a.length)];
      /** @param rot about the vertical, or in full */
      function add(
        geo: T.BufferGeometry,
        mat: T.MeshStandardMaterial,
        color: number,
        p: T.Vector3,
        scale: number[],
        rot: number | T.Quaternion = yaw,
      ) {
        const key = geo.uuid + mat.uuid;
        if (!batches.has(key)) batches.set(key, { geo, mat, items: [] });
        const q =
          typeof rot === "number"
            ? new T.Quaternion().setFromAxisAngle(new V(0, 1, 0), rot)
            : rot;
        batches
          .get(key)!
          .items.push([
            new T.Matrix4().compose(p, q, new V(...scale)),
            new T.Color(color),
          ]);
      }
      const box = (
        u: number,
        v: number,
        d: number,
        w: number,
        h: number,
        l: number,
        col: number,
        rot = yaw,
      ) => add(cube, paint, col, place(u, v, d), [w, h, l], rot);
      function rod(a: T.Vector3, b: T.Vector3, r: number, col: number) {
        const d = b.clone().sub(a);
        add(
          pipe,
          metal,
          col,
          a.clone().lerp(b, 0.5),
          [r, d.length(), r],
          new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize()),
        );
      }
      const heritage = path === "/fort.jpg";
      const wallColor = choose([
        0xaa9a81, 0xb6a489, 0x99927e, 0xbfaa86, 0x9e917e,
      ]);
      const frame = choose(windows);
      count++;
      const edgeX = rnd() > 0.5 ? 5.69 : -5.69;
      rod(place(edgeX, -4.5, 0.19), place(edgeX, 4.5, 0.19), 0.062, 0x605e53);
      for (const h of [-3.95, -1.36, 1.21, 3.91])
        box(edgeX, h, 0.12, 0.21, 0.079, 0.34, 0x463f37);
      if (heritage) continue;
      const market = path === "/market.jpg";
      const bays = facadeBays ?? (market ? 3 : 4),
        step = 12 / bays;
      for (let row = 0; row < 3; row++) {
        const sill = -3.91 + 3 * row;
        for (let col = 0; col < bays; col++) {
          const u = (col + 0.5) * step - 6;
          const width = market ? 2.97 : 1.85;
          box(u, sill, 0.1, width + 0.28, 0.122, 0.34, wallColor);
          if (!near) continue;
          const shade = rnd();
          if (shade < 0.31) {
            const side = rnd() < 0.5 ? -1 : 1;
            const angle = yaw - side * (0.27 + rnd() * 0.81);
            const a = u + side * (width * 0.5 - 0.22);
            box(a, sill + 1.07, 0.34, 0.66, 1.94, 0.06, frame, angle);
            for (const b of [0.17, 0.93, 1.94])
              box(a, sill + b, 0.38, 0.675, 0.066, 0.053, 0x514634, angle);
          } else if (shade < 0.4) {
            const n = 1 + Math.floor(3 * rnd());
            for (let j = 0; j < n; j++) {
              const a = u + (j - n * 0.5) * 0.35;
              add(
                pot,
                paint,
                choose([0x974927, 0x75412e, 0xb1794b]),
                place(a, sill + 0.184, 0.23),
                [1, 1, 1],
              );
              for (let k = 0; k < 4; k++)
                add(
                  leaf,
                  paint,
                  choose([0x455122, 0x697537, 0x384423]),
                  place(
                    a + rnd() * 0.3 - 0.15,
                    sill + 0.34 + rnd() * 0.28,
                    0.18 + 0.12 * rnd(),
                  ),
                  [0.88, 0.8 + rnd(), 1],
                );
            }
          } else if (shade < 0.66) {
            box(
              u,
              sill + 2.13,
              0.41,
              width + 0.32,
              0.082,
              0.87,
              choose([0x35534b, 0x68736c, 0x625d50, 0x734332]),
            );
            for (const side of [-1, 1])
              rod(
                place(u + side * width * 0.42, sill + 1.69, 0.07),
                place(u + side * width * 0.42, sill + 2.13, 0.75),
                0.019,
                0x433f38,
              );
          }
        }
        if (!near || rnd() > 0.17) continue;
        const u = choose([-3.7, 0, 3.7]);
        const cable = (t: number) =>
          place(
            u + 3.65 * (t - 0.5),
            sill + 1.33 - 0.22 * Math.sin(t * Math.PI),
            0.84,
          );
        for (let part = 0; part < 8; part++)
          rod(cable(part / 8), cable((part + 1) / 8), 0.009, 0x493f37);
        for (let side of [-1, 1])
          rod(
            place(u + side * 1.825, sill + 1.33, 0.02),
            cable((side + 1) / 2),
            0.018,
            0x493f37,
          );
        for (let j = 0; j < 4; j++) {
          if (rnd() < 0.24) continue;
          const t = 0.157 + j * 0.217,
            p = cable(t),
            l = 0.46 + rnd() * 0.49;
          const col = choose(linen);
          // Both pegs follow the sag in the line. The weighted hem is
          // free to drift independently of the fixed corners.
          const left = cable(t - 0.083),
            rightPeg = cable(t + 0.083);
          const angle = Math.atan2(rightPeg.y - left.y, 0.166 * 3.65);
          const orientation = new T.Quaternion().setFromEuler(
            new T.Euler(0, yaw, angle, "YXZ"),
          );
          p.y = (rightPeg.y + left.y) * 0.5;
          add(
            towel,
            fabric,
            col,
            p,
            [left.distanceTo(rightPeg), l, 1],
            orientation,
          );
          for (const peg of [left, rightPeg])
            add(cube, paint, 0xbb8a54, peg, [0.022, 0.081, 0.028]);
        }
      }
    }
  });
  let objects = 0;
  for (const { geo, mat, items } of batches.values()) {
    const group = new T.InstancedMesh(geo, mat, items.length);
    items.forEach(([matrix, color], i) => {
      group.setMatrixAt(i, matrix);
      group.setColorAt(i, color);
    });
    group.castShadow = group.receiveShadow = true;
    if (geo.attributes.flex) group.customDepthMaterial = windDepth;
    scene.add(group);
    objects += items.length;
  }
  return { sections: count, objects };
}
