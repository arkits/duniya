import * as T from "three";
import { crate, cratePlastic } from "./produce-crate.ts";
import { cartCanopy, canvasDye } from "./cart-canopy.ts";
import { treeGeometry, treeMaterials } from "./trees.ts";
import { unbreakable } from "../physics/props.ts";
import type { Declare, Post } from "../physics/props.ts";
import type { Dressing, Put } from "../types/dressing.ts";
const V = T.Vector3,
  pi = Math.PI;

// Painted route flag bolted to the existing cable pole at the stop.
function stopBoard() {
  const plate = document.createElement("canvas");
  plate.width = 512;
  plate.height = 432;
  const c = plate.getContext("2d")!;
  c.fillStyle = "#efe0ba";
  c.fillRect(0, 0, 512, 432);
  c.fillStyle = "#9d261c";
  c.fillRect(7, 7, 498, 132);
  c.textAlign = "center";
  c.fillStyle = "#fff1cd";
  c.font = 'bold 74px "Mukta", sans-serif';
  c.fillText("बेस्ट", 111, 99, 162);
  c.font = "bold 67px sans-serif";
  c.fillText("B.E.S.T.", 351, 98, 249);
  c.fillStyle = "#272523";
  c.font = "900 170px sans-serif";
  c.fillText("124", 256, 289);
  c.font = "bold 48px sans-serif";
  c.fillText("COLABA DEPOT", 256, 365, 434);
  c.fillStyle = "#9d261c";
  c.fillRect(7, 395, 498, 30);
  for (const x of [19, 493])
    for (const y of [20, 412]) {
      c.fillStyle = "#472c1d";
      c.fillRect(x - 6, y - 6, 12, 12);
      c.fillStyle = "#aba294";
      c.fillRect(x - 5, y - 5, 8, 6);
    }
  const map = new T.CanvasTexture(plate);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({ map, roughness: 0.57, metalness: 0.15 });
}

export async function marketMaterials(
  loader: T.TextureLoader,
  atlas: (
    t: T.Texture<HTMLImageElement>,
    x: number,
    y: number,
    w: number,
    h: number,
    storey?: number,
  ) => T.MeshStandardMaterial,
) {
  const [fort, market, stone, poster, print] = await Promise.all(
    [
      "fort.jpg",
      "market.jpg",
      "stone.jpg",
      "poster.jpg",
      "street-print.webp",
    ].map(async (f) => {
      const t = await loader.loadAsync("/" + f);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    }),
  );
  stone.wrapS = stone.wrapT = T.RepeatWrapping;
  stone.repeat.set(14, 17);
  const basalt = atlas(fort, 0, 0, 1, 1, 4.5);
  basalt.color.setRGB(0.84, 0.72, 0.68);
  basalt.userData.bleach = 0.56;
  return {
    print,
    stop: stopBoard(),
    fort: basalt,
    market: atlas(market, 0, 0, 1, 1, 3),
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
export async function plantMarketTrees(
  sites: ReturnType<typeof marketStreet>[number][],
  put: Put,
  {
    posts = [],
    declare = unbreakable,
  }: { posts?: Post[]; declare?: Declare } = {},
) {
  const mat = await treeMaterials();
  const models = new Map<
    string,
    { bark: T.BufferGeometry; foliage: T.BufferGeometry }
  >();
  for (const { x, z, kind, size, yaw, height } of sites) {
    if (!models.has(kind)) {
      const tree = treeGeometry(kind, 4513 + models.size * 712);
      // Dust catches on the roadside leaves, softening strong greens
      // and reds without tinting the bark or the harbour trees.
      const { color } = tree.foliage.attributes;
      for (let i = 0; i < color.count; i++) {
        const r = color.getX(i),
          g = color.getY(i),
          b = color.getZ(i);
        const dust = 0.27 * (0.3 * r + 0.6 * g + 0.1 * b);
        color.setXYZ(
          i,
          0.78 * r + 1.22 * dust,
          0.73 * g + dust,
          0.74 * b + 0.75 * dust,
        );
      }
      models.set(kind, tree);
    }
    const width = size / (kind === "rain" ? 12.8 : 11.5);
    const model = models.get(kind)!;
    model.foliage.computeBoundingBox();
    const h = height * model.foliage.boundingBox!.max.y,
      shape = { w: 0.4, d: 0.4, h, yaw, y: 0.11 };
    const prop = declare("tree", x, z, shape, () => {
      for (const [part, geometry] of Object.entries(model))
        put(
          geometry,
          mat[part as keyof typeof mat],
          0xffffff,
          x,
          0.11,
          z,
          width,
          height,
          width,
          yaw,
        );
    });
    // Its trunk got in the way when the street was laid out.
    const post = posts.find(([a, b]) => a === x && b === z);
    if (prop && post) post[4] = prop;
  }
}

// Cart centres are shared by the wheel beds and the people tending them.
export function fruitCarts(side: number, block: number) {
  const x = 72 + side * 8.94;
  const offsets = side < 0 ? [23, 29, 54] : [18, 26, 51];
  return offsets.map((z) => ({ x, z: 84 * block + z }));
}

// One shared mesh per fruit. A recessed calyx, faint lobes and a darker
// underside keep the stacked rows legible in shade. Positions stay in the
// original unit sphere so the instance scale still describes the fruit.
function produce() {
  const g = new T.IcosahedronGeometry(0.5, 1);
  const { position, normal } = g.attributes;
  const pigment = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const a = Math.atan2(z, x),
      top = T.MathUtils.smoothstep(y, 0.36, 0.5);
    const r = 1 + 0.038 * Math.cos(5 * a) * (1.2 - 2 * Math.abs(y));
    position.setXYZ(i, x * r, y - 0.06 * top, z * r);
    normal.setXYZ(i, 2 * x, 2 * y, 2 * z);
    const light =
      (0.55 + 0.77 * (y + 0.5)) *
      (1 - 0.79 * top) *
      (0.94 + 0.06 * Math.cos(a * 5));
    pigment.push(light, light * 0.97, light * 0.91);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(pigment, 3));
  return g;
}

export function marketStreet({
  box,
  beam,
  put,
  base,
  plane,
  shade,
  posts,
  art,
  declare = unbreakable,
}: Dressing) {
  const flat = new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), -pi / 2);
  const trees = [];
  const fruit = produce(),
    skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.57 }),
    wheel = new T.TorusGeometry(0.294, 0.026, 6, 24),
    { panel, fabric } = cartCanopy();
  let seed = 788;
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  // Fruit can be shot off the carts (gameplay/props.ts): tag the batch and
  // record each cart bed (centre, half extents, top) for the loose fruit.
  fruit.userData.prop = "fruit";
  fruit.userData.beds = [];
  function cart(x: number, z: number, index: number) {
    const shape = { w: 1.1, d: 1.98, h: 2.7, y: 0.11 };
    const prop = declare("cart", x, z, shape, () => {
      put(plane, shade, 0xffffff, x, 0.114, z, 1.85, 3.12, 1, flat);
      const ink = 0x282829,
        wood = 0xb18251,
        accent = [0x396b69, 0x80372c, 0x445c71][index % 3];
      for (let i = -2; i <= 2; i++)
        for (const s of [-1, 1]) posts.push([x + s * 0.29, z + i * 0.4]);
      box(x, 0.83, z, 1, 0.106, 1.94, accent);
      // Slatted undercarriage with a ventilated produce crate on the shelf.
      for (const u of [-0.23, 0, 0.23])
        box(x + u, 0.424, z, 0.196, 0.045, 1.42, wood);
      for (const v of [-0.63, 0.63])
        box(x, 0.431, z + v, 0.89, 0.049, 0.055, ink);
      const plastic = [0x32574b, 0x904030, 0x2c4a61][index];
      put(crate, cratePlastic, plastic, x, 0.584, z, 0.6, 0.275, 0.59, 0);
      for (const v of [-0.305, 0.305])
        box(x, 0.937, z + v, 0.96, 0.112, 0.019, wood);
      for (const s of [-1, 1]) {
        box(x + s * 0.49, 0.915, z, 0.045, 0.13, 1.97, wood);
        box(x, 0.918, z + s * 0.951, 1, 0.14, 0.053, wood);
        box(x + s * 0.49, 0.973, z, 0.052, 0.019, 1.971, 0xc19765);
        box(x, 0.918, z + s * 0.981, 0.98, 0.065, 0.012, accent);
        for (const v of [-0.93, -0.305, 0.305, 0.93]) {
          box(x + s * 0.517, 0.89, z + v, 0.017, 0.177, 0.046, ink);
          box(x + s * 0.529, 0.933, z + v, 0.008, 0.014, 0.016, 0xc5bba1);
        }
        for (const j of [-1, 1]) {
          // oxlint-disable-next-line oxc/approx-constant -- a wheel offset in metres
          const a = x + s * 0.434,
            b = z + j * 0.622;
          put(plane, shade, 0xffffff, a, 0.115, b, 0.32, 0.56, 1, flat);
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
      beam(new V(x, 0.12, z), new V(x, 2.74, z), 0.043, ink);
      for (let k = 0; k < 12; k++) {
        const angle = (k * pi) / 6,
          c = canvasDye(index, k);
        put(panel, fabric, c, x, 2.26, z, 1.27, 1, 1.27, angle);
        const tip = new V(
          x + Math.sin(angle) * 1.27,
          2.26,
          z + Math.cos(angle) * 1.27,
        );
        beam(new V(x, 2.638, z), tip, 0.018, ink);
      }
    });
    // The fruit rolls off on its own: props.ts looks after it.
    fruit.userData.beds.push({ x, z, hx: 0.47, hz: 0.93, top: 0.883, prop });
    for (let it = 0; it < 3; it++)
      for (let r = 0; r < 3; r++)
        for (let i = 0; i < 7 - r; i++)
          for (let j = 0; j < 5 - r; j++) {
            const kind = (index + it) % 4;
            const c = [0xb7aa48, 0xdb8928, 0xa53422, 0x83903c][kind];
            const tilt = Math.sin(i * 54 + j * 29 + r * 17 + z);
            put(
              fruit,
              skin,
              new T.Color(c).multiplyScalar(0.54 + rand() * 0.65),
              x + (i - 3 + r * 0.5) * 0.123,
              0.94 + r * 0.098 + rand() * 0.026,
              z + (it - 1) * 0.61 + (j - 2 + r * 0.5) * 0.115,
              0.121,
              [0.128, 0.114, 0.105, 0.122][kind] + 0.005 * tilt,
              0.118,
              new T.Quaternion().setFromEuler(
                new T.Euler(0.21 * tilt, i + j, 0.24 * Math.cos(z + i * 3 + j)),
              ),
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
        if (j === 0 && s === -1 && dz === 14 && art.stop) {
          const centre = x - 0.52;
          box(centre, 2.89, z, 0.84, 0.72, 0.048, 0x302c26);
          for (const side of [-1, 1]) {
            box(x - 0.043, 2.89 + side * 0.235, z, 0.14, 0.058, 0.17, 0x4e4a43);
            put(
              plane,
              art.stop,
              0xffffff,
              centre,
              2.89,
              z + 0.027 * side,
              0.82,
              0.692,
              1,
              side > 0 ? 0 : pi,
            );
          }
        }
        box(x, 7, z, 1.18, 0.1, 0.093, 0x47423e);
        for (let n = 0; n < 3; n++) {
          const end = dz === 62 ? 36 : 24;
          const point = (t: number) =>
            new V(
              x - 0.45 + n * 0.44,
              7.11 - (0.83 + n * 0.31) * Math.sin(t * pi),
              z + t * end,
            );
          for (let k = 0; k < 12; k++)
            beam(point(k / 12), point((k + 1) / 12), 0.028, 0x242020);
          if (dz === 14 && s === 1) {
            const cross = (t: number) =>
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
      for (const bed of fruitCarts(s, j))
        cart(bed.x, bed.z, Math.floor(rand() * 3));
    }
  // The monsoon leaves small windrows of curled leaves and scraps in the
  // gutters. Two shared silhouettes break up the otherwise straight kerb.
  function folded(points: number[]) {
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
