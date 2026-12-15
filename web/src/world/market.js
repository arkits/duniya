import * as T from "three";
import { treeGeometry, treeMaterials } from "./trees.js";
const V = T.Vector3,
  pi = Math.PI;
export async function marketMaterials(loader, atlas) {
  const [fort, market, stone, poster] = await Promise.all(
    ["fort.jpg", "market.jpg", "stone.jpg", "poster.jpg"].map(async (f) => {
      const t = await loader.loadAsync("/" + f);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    }),
  );
  stone.wrapS = stone.wrapT = T.RepeatWrapping;
  stone.repeat.set(14, 17);
  return {
    fort: atlas(fort, 0, 0, 1, 1),
    market: atlas(market, 0, 0, 1, 1),
    pavement: new T.MeshStandardMaterial({
      map: stone,
      bumpMap: stone,
      bumpScale: 0.024,
    }),
    posters: Array.from({ length: 4 }, (_, i) =>
      atlas(poster, (i % 2) * 0.5, (i >> 1) * 0.5, 0.5, 0.5),
    ),
  };
}

// Reuse one pair of meshes per species on the narrower market pavements.
export async function plantMarketTrees(sites, put) {
  const mat = await treeMaterials();
  const models = new Map();
  for (const { x, z, kind, size, yaw, height } of sites) {
    if (!models.has(kind))
      models.set(kind, treeGeometry(kind, 4513 + models.size * 712));
    const width = size / (kind === "rain" ? 12.8 : 11.5);
    for (const [part, geometry] of Object.entries(models.get(kind)))
      put(geometry, mat[part], 0xffffff, x, 0.11, z, width, height, width, yaw);
  }
}

export function marketStreet({ box, beam, put, base, plane, posts, art }) {
  const trees = [];
  const fruit = new T.IcosahedronGeometry(0.5, 1),
    wheel = new T.TorusGeometry(0.294, 0.026, 6, 24),
    segment = new T.CylinderGeometry(0.024, 1, 0.39, 2, 1, true, 0, pi / 6);
  let seed = 788;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  // Fruit can be shot off the carts (gameplay/props.js): tag the batch and
  // record each cart bed (centre, half extents, top) for the loose fruit.
  fruit.userData.prop = "fruit";
  fruit.userData.beds = [];
  function cart(x, z, index) {
    fruit.userData.beds.push({ x, z, hx: 0.47, hz: 0.93, top: 0.883 });
    const ink = 0x282829,
      wood = 0xb18251,
      accent = [0x396b69, 0x80372c, 0x445c71][index % 3];
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1]) posts.push([x + s * 0.29, z + i * 0.4]);
    box(x, 0.83, z, 1, 0.106, 1.94, accent);
    for (const s of [-1, 1]) {
      box(x + s * 0.49, 0.915, z, 0.045, 0.13, 1.97, wood);
      box(x, 0.918, z + s * 0.951, 1, 0.14, 0.053, wood);
      for (const j of [-1, 1]) {
        const a = x + s * 0.434,
          b = z + j * 0.622;
        put(wheel, base, ink, a, 0.431, b, 1, 1, 1, pi / 2);
        for (let k = 0; k < 8; k++) {
          const dy = 0.29 * Math.cos((k * pi) / 8),
            dz = 0.29 * Math.sin((k * pi) / 8);
          beam(
            new V(a, 0.431 - dy, b - dz),
            new V(a, 0.431 + dy, b + dz),
            0.009,
            0x918982,
          );
        }
        beam(new V(a, 0.431, b), new V(x, 0.82, b), 0.04, ink);
      }
    }
    for (let it = 0; it < 3; it++)
      for (let r = 0; r < 3; r++)
        for (let i = 0; i < 7 - r; i++)
          for (let j = 0; j < 5 - r; j++) {
            const c = [0xa9b449, 0xe49425, 0xb63b23, 0x77913d][
              (index + it) % 4
            ];
            put(
              fruit,
              base,
              new T.Color(c).multiplyScalar(0.63 + rand() * 0.54),
              x + (i - 3 + r * 0.5) * 0.123,
              0.94 + r * 0.098 + rand() * 0.026,
              z + (it - 1) * 0.61 + (j - 2 + r * 0.5) * 0.115,
              0.121,
              0.115,
              0.118,
            );
          }
    beam(new V(x, 0.12, z), new V(x, 2.74, z), 0.043, ink);
    for (let k = 0; k < 12; k++) {
      const angle = (k * pi) / 6,
        c = k % 2 ? 0xdcb369 : [0xa13b2b, 0x27657c, 0x9e4525][index % 3];
      put(segment, base, c, x, 2.46, z, 1.27, 1, 1.27, angle);
      const tip = new V(
        x + Math.sin(angle) * 1.27,
        2.26,
        z + Math.cos(angle) * 1.27,
      );
      beam(new V(x, 2.638, z), tip, 0.018, ink);
      beam(
        tip,
        new V(
          x + Math.sin(angle + pi / 6) * 1.27,
          2.26,
          z + Math.cos(angle + pi / 6) * 1.27,
        ),
        0.045,
        c,
      );
    }
  }
  for (let j = -2; j <= 1; j++)
    for (const s of [-1, 1]) {
      const x = 72 + s * 8.94,
        start = 84 * j,
        angle = (-s * pi) / 2;
      for (const dz of [14, 38, 62]) {
        const z = start + dz;
        posts.push([x, z]);
        beam(new V(x, 0.1, z), new V(x, 7.23, z), 0.156, 0x524a40);
        box(x, 7, z, 1.18, 0.1, 0.093, 0x47423e);
        for (let n = 0; n < 3; n++) {
          const end = dz === 62 ? 36 : 24;
          const point = (t) =>
            new V(
              x - 0.45 + n * 0.44,
              7.11 - (0.83 + n * 0.31) * Math.sin(t * pi),
              z + t * end,
            );
          for (let k = 0; k < 12; k++)
            beam(point(k / 12), point((k + 1) / 12), 0.028, 0x242020);
          if (dz === 14 && s === 1) {
            const cross = (t) =>
              new V(
                x - 17.88 * t,
                7.1 - (1.09 + n * 0.39) * Math.sin(t * pi),
                z + n * t * 2,
              );
            for (let k = 0; k < 14; k++)
              beam(cross(k / 14), cross((k + 1) / 14), 0.032, 0x262324);
          }
        }
      }
      for (const dz of [22, 47, 69]) {
        // Keep the shopfronts in view at the Fort start point.
        if (j === 0 && s === 1 && dz === 22) continue;
        const z = start + dz + (s < 0 ? -3 : 0),
          size = 6.8 + rand() * 3;
        posts.push([x, z, 0.2]);
        trees.push({
          x,
          z,
          size,
          kind: ["rain", "badam", "gulmohar", "copperpod"][
            Math.floor(rand() * 4)
          ],
          yaw: rand() * pi * 2,
          height: 1.04 + rand() * 0.18,
        });
      }
      for (const dz of [17, 29, 42, 55, 64]) {
        const z = start + dz,
          px = 72 + s * 11.06;
        box(px, 4.98, z, 0.16, 2.38, 2.48, 0x473b31);
        put(
          plane,
          art.posters[Math.floor(rand() * 4)],
          0xffffff,
          px - s * 0.09,
          4.98,
          z,
          2.36,
          2.28,
          1,
          angle,
        );
      }
      for (const dz of [21, 26, 51])
        cart(
          x,
          start + dz + (dz === 21 ? (s < 0 ? 2 : -3) : s < 0 ? 3 : 0),
          Math.floor(rand() * 3),
        );
    }
  // The monsoon leaves small windrows of curled leaves and scraps in the
  // gutters. Two shared silhouettes break up the otherwise straight kerb.
  function folded(points) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 1]);
    g.computeVertexNormals();
    return g;
  }
  const leaf = folded([
    0, 0.28, 0, 0, 0, -0.55, -0.39, 0.4, -0.18, -0.45, 0.03, 0.22, 0, 0.46,
    0.55, 0.41, 0.67, 0.17, 0.33, 0.05, -0.24,
  ]);
  const scrap = folded([
    0, 0.45, 0, -0.49, 0, -0.5, -0.48, 0.6, 0.27, -0.42, 0.19, 0.46, 0.39, 0.03,
    0.5, 0.51, 0.9, 0.16, 0.47, 0.13, -0.5,
  ]);
  const litter = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.96,
  });
  const ink = [0xd2be9a, 0x918570, 0x85613d, 0x997244, 0x82733c, 0x65513d];
  for (let j = -2; j <= 1; j++)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 40; i++) {
        const at = 84 * j + 10 + rand() * 63;
        const gutter = rand() > 0.31;
        for (let k = 0; k < 4; k++) {
          const paper = rand() < 0.22;
          const scale = 0.053 + rand() * 0.101;
          const x =
            72 +
            s * (gutter ? 7.76 - rand() ** 3 * 2.98 : 8.27 + rand() * 2.63);
          const z = at + rand() * 1.5 - 0.75;
          put(
            paper ? scrap : leaf,
            litter,
            ink[(paper ? 0 : 2) + Math.floor(rand() * (paper ? 2 : 4))],
            x,
            gutter ? 0.024 : 0.113,
            z,
            scale * 0.67,
            scale * 0.18,
            scale,
            rand() * 2 * pi,
          );
        }
      }
    }
  return trees;
}
