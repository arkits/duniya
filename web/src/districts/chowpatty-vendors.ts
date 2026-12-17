// Chowpatty counters. Local metres, X across the counter, +Z towards the
// customer. The same brazier sits either on a cart or on legs in the sand.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { stocktake } from "../physics/shelves.ts";
import type { Lot, Run, Shelf } from "../physics/shelves.ts";

// The floor stock and the working surface share this datum.
export const COUNTER_HEIGHT = 0.96;
const steel = 0xc7ced2,
  brass = 0xe4a84d,
  iron = 0x403b3b,
  coal = 0x251f20,
  cream = 0xffedc0,
  wood = 0x99532c,
  leaf = 0x419736,
  chilli = 0xc63219,
  rose = 0xd91b5b;
const pi = Math.PI,
  half = pi / 2;
const box = new T.BoxGeometry(),
  ball = new T.SphereGeometry(0.5, 12, 8),
  crumb = new T.IcosahedronGeometry(0.5),
  tube = new T.CylinderGeometry(0.5, 0.5, 1, 16),
  wire = new T.CylinderGeometry(0.5, 0.5, 1, 7),
  hoop = new T.TorusGeometry(0.5, 0.036, 5, 24);

// One small atlas. Grain, checked tea towel, wicker and blistered kernels.
// Each ear wraps exactly once, with char in patches across neighbouring rows.
function surfaceMap() {
  const size = 256,
    data = new Uint8Array(size * size * 4 * 4);
  let state = 107;
  const rand = () => (state = Math.imul(state, 16807) >>> 0) / 4294967296;
  for (let tile = 0; tile < 4; tile++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = 4 * ((tile * size + y) * size + x);
        let r = 1,
          g = 1,
          b = 1;
        let v = 0.74 + rand() * 0.26;
        if (tile === 1) {
          const weft = (x % 32 < 14 ? 1 : 0) + (y % 32 < 14 ? 1 : 0);
          g = b = 1 - weft * 0.4;
          v *= x % 16 < 2 || y % 16 < 2 ? 0.75 : 1;
        } else if (tile === 2) {
          const u = (x + (y & 8)) % 16;
          v *= (0.7 + 0.3 * Math.sin((pi * u) / 16)) * (y % 8 < 2 ? 0.53 : 1);
        } else if (tile === 3) {
          const u = x / 16,
            w = y / 11 + 0.09 * Math.sin(u * 2);
          const h =
            Math.pow(Math.abs(2 * (u % 1) - 1), 3) +
            Math.pow(Math.abs(2 * (w - Math.floor(w)) - 1), 3);
          const burn =
            Math.sin(Math.floor(u) * 1.67 + Math.floor(w) * 0.52) +
            Math.cos(Math.floor(w) * 1.43 + Math.floor(u) * 0.56);
          r = 1;
          g = 0.74 + 0.11 * Math.sin(Math.floor(w) * 14 + Math.floor(u) * 32);
          b = 0.18;
          v *= Math.max(0.38, 1.14 - h * 0.62);
          if (burn > 1.25 && h < burn - 1.1) {
            v *= 0.23 + 0.22 * h;
            g *= 0.55;
          }
        }
        data[i] = Math.min(255, r * v * 255);
        data[i + 1] = Math.min(255, g * v * 255);
        data[i + 2] = Math.min(255, b * v * 255);
        data[i + 3] = 255;
      }
  const t = new T.DataTexture(data, size, size * 4);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = T.RepeatWrapping;
  t.generateMipmaps = true;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Bake the small pieces once per recipe. Copies across the market share
// buffers, and each counter can be culled independently of the rest of the row.
export function createVendorModels(
  glowy = (m: T.MeshStandardMaterial) => m,
  counterHeight = COUNTER_HEIGHT,
) {
  const map = surfaceMap();
  const finish = (roughness: number, metalness: number) =>
    glowy(
      new T.MeshStandardMaterial({
        vertexColors: true,
        map,
        roughness,
        metalness,
      }),
    );
  const materials = {
    goods: finish(0.61, 0.015),
    shadow: new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
    metal: finish(0.31, 0.58),
    glass: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.14,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
    fire: new T.MeshBasicMaterial({ vertexColors: true }),
  };
  /** A run of triangles in the mesh of one finish. */
  type Cut = Run & { finish: string };
  const templates = new Map<
    string,
    { group: T.Group; wares: Lot<Cut>[]; fixed: Cut[] }
  >();
  function template(kind: string) {
    let made = templates.get(kind);
    if (!made) {
      const group = new T.Group();
      group.name = "chowpatty-" + kind;
      const { batches, wares, fixed } = build(kind, counterHeight),
        starts: Record<string, number[]> = {};
      for (const [finish, parts] of Object.entries(batches)) {
        if (!parts.length) continue;
        let from = 0;
        starts[finish] = parts.map((g) => (from += g.index!.count));
        const mesh = new T.Mesh(
          mergeGeometries(parts),
          materials[finish as keyof typeof materials],
        );
        mesh.name = kind + "-" + finish;
        mesh.receiveShadow = finish === "goods" || finish === "metal";
        group.add(mesh);
      }
      const run = ({ finish, part }: Mark): Cut => {
        const { index, type } = batches[finish as keyof typeof batches][part];
        return {
          finish,
          start: starts[finish][part] - index!.count,
          count: index!.count,
          round: /^(Sphere|Icosahedron)/.test(type),
        };
      };
      made = {
        group,
        wares: wares.map((w) => ({ ...w, marks: w.marks.map(run) })),
        fixed: fixed.map(run),
      };
      templates.set(kind, made);
    }
    return made;
  }
  /** A counter's worth of one trade, sharing its geometry with the others. */
  const model = (kind: string) => template(kind).group.clone();
  return Object.assign(model, {
    /**
     * What can be shot off a model, once it stands where it belongs. `beds`
     * are the solid boxes under it, as unit cubes placed in the world.
     */
    shelf(kind: string, model: T.Object3D, beds: T.Matrix4[]): Shelf {
      const { wares, fixed } = template(kind);
      model.updateWorldMatrix(true, true);
      const piece = (run: Cut) => ({
        mesh: model.getObjectByName(kind + "-" + run.finish) as T.Mesh,
        run,
      });
      return {
        sphere: new T.Box3()
          .setFromObject(model)
          .getBoundingSphere(new T.Sphere()),
        wares: wares.map(({ marks, ...about }) => ({
          ...about,
          pieces: marks.map(piece),
        })),
        fixed: fixed.map(piece),
        beds,
      };
    },
  });
}

/** Where a piece went: the nth geometry of a finish. */
interface Mark {
  finish: string;
  part: number;
}
function build(kind: string, counterHeight: number) {
  const batches: Record<
    "goods" | "metal" | "glass" | "fire" | "shadow",
    T.BufferGeometry[]
  > = { goods: [], metal: [], glass: [], fire: [], shadow: [] };
  const stock = stocktake<Mark>(),
    { ware } = stock;
  function add(finish: keyof typeof batches, g: T.BufferGeometry) {
    stock.note({ finish, part: batches[finish].length });
    batches[finish].push(g);
  }
  let seed = 301;
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296;
  // Feather the contact patches into steel and fabric without casting
  // hundreds of small shadows into the directional light's shadow map.
  function contact(
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
  ) {
    const geo = new T.CircleGeometry(0.5, 16);
    const colors = new Float32Array(geo.attributes.position.count * 4);
    colors[3] = 0.84;
    geo.setAttribute("color", new T.BufferAttribute(colors, 4));
    geo
      .scale(width, depth, 1)
      .rotateX(-half)
      .translate(x, y + 0.003, z);
    add("shadow", geo);
  }
  function part(
    shape: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
    rotation?: number[] | T.Quaternion,
    finish = "goods",
    tile = 0,
  ) {
    const geo = shape.clone();
    if (!geo.index)
      geo.setIndex(
        Array.from({ length: geo.attributes.position.count }, (_, i) => i),
      );
    const { position, uv } = geo.attributes,
      rgb = new Float32Array(position.count * 3);
    const color = new T.Color(col);
    for (let i = 0; i < position.count; i++) {
      const light = 0.52 + 0.48 * uv.getY(i);
      color.toArray(rgb, i * 3);
      for (let j = 0; j < 3; j++) rgb[i * 3 + j] *= light;
      uv.setXY(i, uv.getX(i), (tile + 0.006 + 0.988 * uv.getY(i)) / 4);
    }
    geo.setAttribute("color", new T.BufferAttribute(rgb, 3));
    geo.scale(w, h, d);
    if (rotation)
      geo.applyQuaternion(
        (rotation as T.Quaternion).isQuaternion
          ? (rotation as T.Quaternion)
          : new T.Quaternion().setFromEuler(new T.Euler(...(rotation as Vec3))),
      );
    geo.translate(x, y, z);
    add(finish as keyof typeof batches, geo);
  }
  const block = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    rot?: number[] | null,
    mat?: string,
    tile?: number,
  ) => part(box, x, y, z, w, h, d, c, rot!, mat, tile);
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    rot?: number[],
  ) => part(ball, x, y, z, w, h, d, c, rot);
  const disc = (
    x: number,
    y: number,
    z: number,
    d: number,
    h: number,
    c = steel,
    mat = "metal",
    rot?: number[],
  ) => part(tube, x, y, z, d, h, d, c, rot, mat);
  const rim = (
    x: number,
    y: number,
    z: number,
    d: number,
    c = steel,
    rot = [half, 0, 0],
  ) => part(hoop, x, y, z, d, d, d, c, rot, "metal");
  function rod(a: number[], b: number[], d: number, c = steel, mat = "metal") {
    const p = new T.Vector3(...a),
      v = new T.Vector3(...b).sub(p);
    p.addScaledVector(v, 0.5);
    const len = v.length(),
      q = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        v.normalize(),
      );
    part(wire, p.x, p.y, p.z, d, len, d, c, q, mat);
  }
  function turn(
    x: number,
    y: number,
    z: number,
    profile: number[][],
    c = steel,
    mat = "metal",
    tile = 0,
    n = 20,
    rot?: number[],
  ) {
    const shape = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      n,
    );
    // The lathe's stock V is based on ring count. Use distance along
    // the cob so the kernels stay the same size between the tapered ends.
    if (tile === 3) {
      const { uv, position } = shape.attributes;
      const phase = Math.floor(random() * 16) / 16;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) + phase, (position.getY(i) + 0.162) / 0.321);
    }
    part(shape, x, y, z, 1, 1, 1, c, rot, mat, tile);
  }
  function garnish(
    x: number,
    y: number,
    z: number,
    r: number,
    colors: number[],
    count = 30,
    s = 0.018,
  ) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4,
        l = r * Math.sqrt(random());
      part(
        crumb,
        x + l * Math.sin(a),
        y + random() * s * 0.35,
        z + l * Math.cos(a),
        s,
        s * 0.62,
        s * 1.4,
        colors[i % colors.length],
        [0, a, 0],
      );
    }
  }
  const tray = (...of: Parameters<typeof sheet>) =>
    ware("metal", () => sheet(...of));
  function sheet(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    c = steel,
  ) {
    block(x, y + 0.012, z, w, 0.024, d, c, null, "metal");
    for (const j of [-1, 1]) {
      block(x + (j * w) / 2, y + 0.024, z, 0.012, 0.038, d, c, null, "metal");
      block(x, y + 0.024, z + (j * d) / 2, w, 0.038, 0.012, c, null, "metal");
    }
  }
  function bowl(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    fill: number,
    c = steel,
  ) {
    ware("metal", () => {
      turn(
        x,
        y,
        z,
        [
          [0, 0],
          [r * 0.58, 0],
          [r * 0.86, h * 0.42],
          [r, h],
          [r * 0.92, h],
          [r * 0.8, h * 0.52],
          [0, h * 0.48],
        ],
        c,
      );
      rim(x, y + h, z, 2 * r, c);
      if (fill) disc(x, y + h * 0.882, z, r * 1.837, h * 0.072, fill, "goods");
      contact(x, y, z, 2.91 * r, 2.86 * r);
    });
  }
  function condiments(x: number, z: number, colors: number[]) {
    colors.forEach((c, i) => {
      const u = x + 0.225 * i;
      ware("metal", () => {
        bowl(u, 0, z, 0.102, 0.105, c);
        garnish(u, 0.097, z, 0.078, [c, c, cream], 14, 0.012);
        rod([u, 0.09, z], [u + 0.076, 0.23, z - 0.07], 0.012);
      });
    });
  }
  function can(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c = steel,
  ) {
    ware("metal", () => {
      contact(x, y, z, 3.13 * r, 3.13 * r);
      disc(x, y + h / 2, z, r * 2, h, c);
      for (const k of [0.06, 0.82, 1]) rim(x, y + h * k, z, 2 * r);
      disc(x, y + h + 0.012, z, 2.08 * r, 0.024);
      disc(x, y + h + 0.043, z, r * 0.42, 0.04, iron);
      for (const j of [-1, 1])
        rim(x + j * r, y + h * 0.69, z, r * 0.47, brass, [0, half, 0]);
    });
  }
  function cloth(x: number, z: number, w: number, d: number) {
    block(x, 0.001, z, w, 0.002, d, 0xfff6e2, null, "goods", 1);
    if (z + d / 2 >= 0.83) {
      block(x, 0.005, 0.823, w, 0.006, 0.054, 0xfff6e2, null, "goods", 1);
      block(x, -0.032, 0.85, w, 0.08, 0.012, 0xfff6e2, null, "goods", 1);
    }
  }
  function basket(x: number, y: number, z: number, r: number, h: number) {
    ware("wood", () => {
      turn(
        x,
        y,
        z,
        [
          [0, 0],
          [r * 0.71, 0],
          [r, h],
          [r * 0.94, h],
          [r * 0.84, h * 0.63],
          [0, h * 0.63],
        ],
        0xd3964d,
        "goods",
        2,
      );
      rim(x, y + h, z, 2 * r, 0xd69750);
    });
  }
  function cooler(x: number, y: number, z: number, w: number, c: number) {
    ware("plastic", () => {
      block(x, y + 0.22, z, w, 0.44, 0.49, c);
      for (const k of [0.03, 0.37, 0.45])
        block(x, y + k, z, w + 0.022, 0.035, 0.512, cream);
      for (const j of [-1, 1])
        block(x + j * w * 0.33, y + 0.37, z + 0.265, 0.047, 0.115, 0.018, iron);
      block(x, y + 0.24, z + 0.251, w * 0.58, 0.034, 0.012, cream);
    });
  }
  function stove(x: number, z: number, w: number, d: number) {
    block(x, 0.075, z, w, 0.135, d, iron, null, "metal");
    block(x, 0.091, z + d / 2, w, 0.095, 0.016, steel, null, "metal");
    for (const j of [-1, 1]) {
      disc(
        x + w * j * 0.32,
        0.09,
        z + d / 2 + 0.024,
        0.067,
        0.041,
        coal,
        "goods",
        [half, 0, 0],
      );
      block(
        x + w * j * 0.32,
        0.099,
        z + d / 2 + 0.047,
        0.008,
        0.026,
        0.006,
        cream,
      );
      block(x + w * j * 0.3, 0.158, z, 0.04, 0.035, d, coal);
    }
  }
  function display(
    x: number,
    z: number,
    w: number,
    c: number,
    stock: (y: number) => void,
  ) {
    for (const y of [0, 0.265, 0.53]) {
      sheet(x, y, z, w, 0.56, y === 0.53 ? c : steel);
      if (y < 0.53) stock(y + 0.024);
    }
    for (const j of [-1, 1])
      for (const k of [-1, 1])
        block(
          x + (j * w) / 2,
          0.27,
          z + k * 0.28,
          0.026,
          0.54,
          0.026,
          c,
          null,
          "metal",
        );
    block(x, 0.27, z + 0.28, w, 0.51, 0.006, 0xcdeafa, null, "glass");
  }

  function pav(x: number, y: number, z: number, vada: boolean) {
    ware("fruit", () => {
      contact(x, y, z, 0.247, 0.226);
      oval(x, y + 0.024, z, 0.187, 0.054, 0.165, 0xd79750);
      if (vada) {
        oval(x, y + 0.071, z, 0.179, 0.091, 0.165, 0xc36612);
        for (let i = 0; i < 12; i++) {
          const t = (i * pi) / 6;
          part(
            crumb,
            x + 0.081 * Math.sin(t),
            y + 0.069,
            z + 0.075 * Math.cos(t),
            0.029,
            0.034,
            0.025,
            i % 3 ? 0xd9861f : 0xb6590e,
            [0, t, 0],
          );
        }
        oval(x, y + 0.097, z, 0.172, 0.019, 0.17, leaf);
        oval(x, y + 0.104, z + 0.014, 0.151, 0.016, 0.15, chilli);
      }
      const h = y + (vada ? 0.122 : 0.055);
      const bun = ball.clone();
      const pos = bun.attributes.position;
      const square = (v: number) =>
        (Math.sign(v) * Math.pow(Math.abs(v * 2), 0.58)) / 2;
      for (let i = 0; i < pos.count; i++)
        pos.setXYZ(
          i,
          square(pos.getX(i)),
          Math.max(-0.28, pos.getY(i)),
          square(pos.getZ(i)),
        );
      bun.computeVertexNormals();
      part(
        bun,
        x,
        h + 0.015,
        z,
        0.179,
        0.105,
        0.163,
        random() > 0.5 ? 0xd48435 : 0xcf722c,
        [0, random() * 0.14, 0],
      );
      oval(x, h - 0.01, z, 0.193, 0.033, 0.177, 0xfac977);
    });
  }
  function bottles(x: number, z: number, n = 5) {
    const colors = [rose, 0xf9900e, 0x49ae35, 0x68285f, 0x108dc2, 0xf4bb28];
    tray(x + (n - 1) * 0.076, 0, z, n * 0.152, 0.18);
    for (let i = 0; i < n; i++) {
      const u = x + i * 0.152,
        c = colors[i],
        h = 0.36 + 0.04 * (i % 2);
      ware("glass", () => {
        turn(
          u,
          0.024,
          z,
          [
            [0, 0],
            [0.057, 0],
            [0.065, 0.025],
            [0.065, h - 0.14],
            [0.058, h - 0.115],
            [0.026, h - 0.08],
            [0.022, h],
            [0, h],
          ],
          c,
        );
        disc(u, h + 0.028, z, 0.057, 0.04, brass);
        disc(u, 0.187, z, 0.133, 0.119, cream, "goods");
        disc(u, 0.188, z + 0.066, 0.081, 0.007, c, "goods", [half, 0, 0]);
        block(u, 0.188, z + 0.071, 0.049, 0.014, 0.004, cream);
        rod([u, h + 0.05, z], [u + 0.028, h + 0.1, z], 0.011);
      });
    }
  }
  function drink(x: number, y: number, z: number, c: number, sundae = false) {
    ware("glass", () => {
      contact(x, y, z, 0.201, 0.193);
      turn(
        x,
        y,
        z,
        [
          [0, 0],
          [0.068, 0],
          [0.068, 0.012],
          [0.025, 0.025],
          [0.024, 0.06],
          [0.067, 0.085],
          [0, 0.086],
        ],
        0xb9d3d6,
      );
      turn(
        x,
        y,
        z,
        [
          [0, 0.082],
          [0.067, 0.085],
          [0.087, 0.326],
          [0, 0.326],
        ],
        c,
        "goods",
      );
      rim(x, y + 0.326, z, 0.174);
      turn(
        x,
        y,
        z,
        [
          [0.07, 0.079],
          [0.093, 0.333],
        ],
        0xa4dae7,
        "glass",
      );
      disc(x, y + 0.317, z, 0.174, 0.026, cream, "goods");
      if (sundae) {
        for (let i = 0; i < 19; i++) {
          const a = i * 2.4;
          part(
            crumb,
            x + 0.071 * Math.sin(a),
            y + 0.091 + random() * 0.019,
            z + 0.071 * Math.cos(a),
            0.008,
            0.009,
            0.008,
            0x491735,
          );
        }
        turn(
          x,
          y,
          z,
          [
            [0.071, 0.109],
            [0.075, 0.157],
          ],
          0xb32451,
          "goods",
        );
        turn(
          x,
          y,
          z,
          [
            [0.075, 0.157],
            [0.078, 0.193],
          ],
          0xffdfb6,
          "goods",
        );
        oval(x, y + 0.34, z, 0.145, 0.119, 0.145, 0xffedce);
        garnish(x, y + 0.394, z, 0.041, [0x708335, 0xb27629], 12, 0.012);
        oval(x - 0.018, y + 0.409, z, 0.042, 0.042, 0.042, 0xb30b26);
      }
      rod(
        [x + 0.035, y + 0.29, z - 0.03],
        [x + 0.085, y + 0.489, z - 0.065],
        0.011,
        rose,
        "goods",
      );
    });
  }
  function coconut(x: number, y: number, z: number, open: boolean) {
    ware("fruit", () => {
      turn(
        x,
        y,
        z,
        [
          [0, 0],
          [0.084, 0.012],
          [0.125, 0.105],
          [0.116, 0.208],
          [0.078, 0.25],
          [0, 0.26],
        ],
        random() > 0.5 ? 0x93ac33 : 0x638a32,
        "goods",
        0,
        10,
      );
      if (open) {
        turn(
          x,
          y + 0.207,
          z,
          [
            [0.117, 0],
            [0.067, 0.056],
            [0, 0.056],
          ],
          cream,
          "goods",
          0,
          10,
        );
        disc(x, y + 0.265, z, 0.051, 0.005, wood, "goods");
        rod([x, y + 0.26, z], [x - 0.057, y + 0.427, z], 0.012, rose, "goods");
      } else disc(x, y + 0.26, z, 0.057, 0.024, wood, "goods");
    });
  }
  function corn(x: number, y: number, z: number, angle: number, raw = false) {
    ware("fruit", () => {
      const rot = [half, angle, 0, "YXZ"] as unknown as number[];
      turn(
        x,
        y,
        z,
        [
          [0, -0.162],
          [0.038, -0.15],
          [0.048, -0.105],
          [0.051, 0.088],
          [0.045, 0.142],
          [0.034, 0.155],
          [0, 0.159],
        ],
        raw ? 0x9aaf42 : 0xffffff,
        "goods",
        raw ? 0 : 3,
        16,
        rot,
      );
      const stalk = (l: number) => [
        x + l * Math.sin(angle),
        y,
        z + l * Math.cos(angle),
      ];
      rod(stalk(0.13), stalk(0.29), 0.037, cream, "goods");
      for (const j of [-1, 1]) {
        const p = stalk(0.22);
        oval(
          p[0] + j * 0.019,
          y,
          p[2],
          0.038,
          0.034,
          0.19,
          raw ? leaf : 0xae934a,
          [0, angle + j * 0.16, 0],
        );
      }
    });
  }
  function grill(x: number, y: number, z: number) {
    block(x, y + 0.08, z, 1.09, 0.16, 0.62, 0x67554b, null, "metal");
    for (const j of [-1, 1]) {
      block(
        x,
        y + 0.111,
        z + 0.316 * j,
        1.12,
        0.184,
        0.024,
        0x826352,
        null,
        "metal",
      );
      block(
        x,
        y + 0.211,
        z + 0.316 * j,
        1.14,
        0.025,
        0.038,
        steel,
        null,
        "metal",
      );
      block(x + j * 0.55, y + 0.111, z, 0.027, 0.19, 0.62, iron);
      for (const k of [-1, 1])
        rod(
          [x + j * 0.55, y + 0.137, z + k * 0.13],
          [x + j * 0.674, y + 0.16, z + k * 0.13],
          0.02,
        );
      rod(
        [x + j * 0.674, y + 0.16, z - 0.14],
        [x + j * 0.674, y + 0.16, z + 0.14],
        0.042,
        wood,
        "goods",
      );
      for (let i = -6; i <= 6; i++) {
        disc(
          x + i * 0.074,
          y + 0.118,
          z + 0.33 * j,
          0.045,
          0.006,
          coal,
          "goods",
          [half, 0, 0],
        );
        disc(
          x + i * 0.074,
          y + 0.119,
          z + 0.334 * j,
          0.029,
          0.005,
          0xc33c0e,
          "fire",
          [half, 0, 0],
        );
      }
    }
    block(x, y + 0.174, z, 1.063, 0.012, 0.601, 0xff5a0f, null, "fire");
    for (let i = 0; i < 105; i++) {
      part(
        crumb,
        x + ((i % 15) - 7) * 0.071 + random() * 0.019,
        y + 0.176 + random() * 0.014,
        z + (Math.floor(i / 15) - 3) * 0.084,
        0.068 + random() * 0.037,
        0.075,
        0.094,
        [0x392b25, 0x675854, 0x312a28, 0x94827c, 0x4f433a][i % 5],
        [0, random() * 3, random()],
      );
    }
    for (let i = -10; i <= 10; i++)
      rod(
        [x + i * 0.051, y + 0.237, z - 0.33],
        [x + i * 0.051, y + 0.237, z + 0.33],
        0.012,
        iron,
      );
    for (const j of [-1, 1])
      rod(
        [x - 0.55, y + 0.247, z + j * 0.112],
        [x + 0.55, y + 0.247, z + j * 0.112],
        0.014,
      );
    for (let i = -2; i <= 2; i++)
      corn(
        x + i * 0.164,
        y + 0.302,
        z + 0.029 * Math.cos(i * 8),
        i * 0.09 + 0.17,
      );
    for (const j of [-1, 1])
      rod(
        [x - 0.505, y + 0.255, z + 0.29],
        [x - 0.442 + j * 0.044, y + 0.255, z - 0.17],
        0.017,
      );
  }
  switch (kind) {
    case "roaster": {
      for (const j of [-1, 1]) {
        for (const k of [-1, 1])
          rod(
            [j * 0.56, -0.09, k * 0.317],
            [j * 0.465, 0.52, k * 0.221],
            0.044,
            0x736252,
          );
        rod([j * 0.51, 0.194, -0.284], [j * 0.51, 0.194, 0.284], 0.031);
        rod([-0.51, 0.194, j * 0.274], [0.469, 0.5, j * 0.22], 0.025, 0x736252);
      }
      tray(0, 0.196, 0, 1.04, 0.519, 0x766559);
      for (let k = 0; k < 6; k++)
        corn(-0.375 + k * 0.15, 0.273, -0.06, -0.13, true);
      grill(0, 0.49, 0);
      break;
    }
    case "corn":
      grill(-0.32, 0, 0.12);
      basket(0.7, 0, -0.04, 0.362, 0.207);
      for (let k = -2; k <= 2; k++)
        corn(0.7 + k * 0.112, 0.217, -0.08, k * 0.22, true);
      condiments(0.46, 0.545, [chilli, cream]);
      bowl(0.959, 0, 0.548, 0.134, 0.099, leaf);
      for (let i = 0; i < 6; i++)
        ware("fruit", () => {
          oval(
            0.96 + 0.078 * Math.cos(i * 1.25),
            0.121,
            0.55 + 0.079 * Math.sin(i * 1.25),
            0.084,
            0.079,
            0.084,
            0xb6c837,
          );
        });
      break;
    case "vada":
      display(-0.66, 0.31, 0.84, 0xe34021, (y) => {
        for (let i = 0; i < 8; i++)
          pav(
            -0.96 + (i % 4) * 0.199,
            y,
            0.182 + Math.floor(i / 4) * 0.238,
            y < 0.1,
          );
      });
      stove(0.5, -0.11, 0.765, 0.63);
      bowl(0.5, 0.167, -0.11, 0.407, 0.197, 0x8c4210, iron);
      for (const j of [-1, 1])
        rim(0.5 + j * 0.418, 0.375, -0.11, 0.148, iron, [0, half, 0]);
      for (let i = 0; i < 10; i++)
        ware("fruit", () => {
          oval(
            0.5 + 0.27 * Math.sin((i * pi) / 5),
            0.353,
            -0.11 + 0.265 * Math.cos((i * pi) / 5),
            0.139,
            0.114,
            0.143,
            0xeb8c13,
          );
        });
      ware("metal", () => {
        disc(0.5, 0.356, -0.11, 0.227, 0.016);
        for (let i = -2; i <= 2; i++)
          for (let j = -2; j <= 2; j++)
            disc(0.5 + i * 0.033, 0.365, -0.11 + j * 0.033, 0.016, 0.005, iron);
        rod([0.5, 0.356, -0.11], [0.817, 0.55, -0.497], 0.024);
      });
      cloth(0.436, 0.56, 1.117, 0.55);
      condiments(0.057, 0.509, [leaf, chilli, 0x9f3913]);
      bowl(0.853, 0, 0.53, 0.205, 0.047, cream);
      pav(0.857, 0.045, 0.53, true);
      break;
    case "falooda":
      can(-0.757, 0, -0.183, 0.263, 0.52);
      bottles(0.092, -0.29, 6);
      cloth(0.025, 0.445, 1.03, 0.79);
      tray(0.03, 0.012, 0.42, 0.94, 0.473, brass);
      for (let i = 0; i < 8; i++)
        drink(
          -0.301 + (i % 4) * 0.215,
          0.036,
          0.318 + Math.floor(i / 4) * 0.212,
          [0xff789a, 0xf7ac58, 0xff96b6, 0xb8dc78][i % 4],
          true,
        );
      condiments(0.667, 0.49, [0x926138, 0x71922d]);
      bowl(-0.784, 0, 0.409, 0.189, 0.18, cream);
      for (let i = 0; i < 5; i++)
        ware("fruit", () => {
          oval(
            -0.783 + Math.sin(i * 1.26) * 0.111,
            0.19,
            0.41 + Math.cos(i * 1.26) * 0.11,
            0.134,
            0.138,
            0.134,
            0xffe9b6,
          );
        });
      cooler(-0.839, -counterHeight, 1.211, 0.63, 0xb12d62);
      break;

    case "bhaji":
    case "ragda":
    case "dosa": {
      const dosa = kind === "dosa",
        bhaji = kind === "bhaji";
      stove(-0.375, 0.019, 1.207, 0.95);
      disc(-0.375, 0.196, 0.019, 1.173, 0.055, iron);
      rim(-0.375, 0.227, 0.019, 1.166, iron);
      if (dosa) {
        ware("fruit", () => {
          disc(-0.37, 0.229, 0.019, 0.805, 0.011, 0xedaf4d, "goods");
          disc(-0.37, 0.236, 0.019, 0.69, 0.006, 0xffe094, "goods");
          garnish(
            -0.37,
            0.246,
            0.019,
            0.18,
            [chilli, 0xecaa33, leaf],
            52,
            0.041,
          );
        });

        tray(0.684, 0, 0.371, 0.739, 0.44);
        for (const z of [0.283, 0.44])
          ware("fruit", () => {
            disc(0.68, 0.095, z, 0.135, 0.63, 0xeab14f, "goods", [0, 0, half]);
          });

        can(0.81, 0, -0.27, 0.219, 0.39);
      } else {
        disc(
          -0.488,
          0.241,
          0,
          0.688,
          0.038,
          bhaji ? 0xba3911 : 0xbf7a2a,
          "goods",
        );
        garnish(
          -0.478,
          0.264,
          0,
          0.318,
          [bhaji ? chilli : 0xeab54b, leaf, 0xe28629, 0xffc47a],
          152,
          0.035,
        );
        ware("fruit", () => {
          block(-0.477, 0.291, 0, 0.123, 0.047, 0.086, 0xffe487, [0, 0.33, 0]);
        });

        for (let i = 0; i < 5; i++) {
          const x = -0.077 + 0.127 * Math.cos(i * 0.74 - 1.48),
            z = 0.337 * Math.sin(i * 0.74 - 1.48);
          if (bhaji) pav(x, 0.225, z, false);
          else
            ware("fruit", () =>
              disc(x, 0.255, z, 0.148, 0.058, 0xe69228, "goods"),
            );
        }
        if (bhaji) {
          tray(0.719, 0, -0.222, 0.737, 0.588);
          for (let i = 0; i < 12; i++)
            pav(
              0.462 + (i % 4) * 0.17,
              0.024,
              -0.393 + Math.floor(i / 4) * 0.169,
              false,
            );
        } else can(0.708, 0, -0.25, 0.289, 0.415, brass);
        condiments(0.427, 0.407, [0xe09eab, leaf, chilli]);
      }
      ware("metal", () => {
        block(
          -0.62,
          0.299,
          -0.175,
          0.143,
          0.018,
          0.193,
          steel,
          [0.16, 0, 0],
          "metal",
        );
        rod([-0.62, 0.305, -0.236], [-0.62, 0.447, -0.709], 0.024);
        rod(
          [-0.62, 0.406, -0.566],
          [-0.62, 0.45, -0.736],
          0.042,
          wood,
          "goods",
        );
      });
      break;
    }
    case "puri":
    case "sev":
    case "bhel": {
      if (kind === "puri") {
        display(-0.645, 0.22, 0.88, brass, (y) => {
          for (let i = 0; i < 18; i++) {
            const x = -0.978 + (i % 6) * 0.132,
              z = 0.053 + Math.floor(i / 6) * 0.161;
            ware("fruit", () => {
              oval(
                x,
                y + 0.054,
                z,
                0.126,
                0.111,
                0.126,
                i % 3 ? 0xeeb25a : 0xdc8f37,
              );
              disc(x, y + 0.107, z, 0.039, 0.004, wood, "goods");
            });
          }
        });
        for (const x of [0.168, 0.785]) {
          ware("metal", () => {
            turn(
              x,
              0,
              -0.122,
              [
                [0, 0],
                [0.152, 0],
                [0.27, 0.148],
                [0.282, 0.292],
                [0.17, 0.419],
                [0.194, 0.457],
                [0.161, 0.457],
                [0.15, 0.367],
                [0, 0.366],
              ],
              brass,
            );
            disc(
              x,
              0.391,
              -0.122,
              0.299,
              0.024,
              x < 0.5 ? 0x495b1c : 0x813912,
              "goods",
            );
            rod([x, 0.382, -0.122], [x + 0.15, 0.658, -0.222], 0.021);
          });
        }
        condiments(0.012, 0.522, [0xe3ab43, leaf, chilli, 0xc8986d]);
      } else {
        const sev = kind === "sev";
        for (let i = 0; i < (sev ? 3 : 5); i++) {
          const x = -0.883 + i * 0.338,
            h = sev ? 0.29 : 0.417 - 0.036 * i;
          const c = [0xffedc0, 0xf6b624, 0xc08733, 0xf4d177, 0xbd571f][i];
          ware("plastic", () => {
            disc(x, h / 2, -0.29, 0.296, h, c, "goods");
            disc(x, h, -0.29, 0.32, 0.046, chilli);
            disc(x, h * 0.56, -0.29, 0.3, 0.091, cream, "goods");
            disc(x, h * 0.56, -0.139, 0.067, 0.012, leaf, "goods", [
              half,
              0,
              0,
            ]);
          });
        }
        ware("metal", () => {
          bowl(0.746, 0, -0.135, 0.337, 0.272, 0xffd77d);
          garnish(
            0.746,
            0.256,
            -0.135,
            0.293,
            [cream, leaf, chilli, 0xffbd35],
            98,
            0.026,
          );
          rod([0.724, 0.238, -0.185], [0.941, 0.58, -0.34], 0.03);
        });
        if (sev) {
          tray(-0.632, 0, 0.337, 0.87, 0.58);
          for (let i = 0; i < 8; i++) {
            const x = -0.93 + (i % 4) * 0.193,
              z = 0.2 + Math.floor(i / 4) * 0.232;
            ware("fruit", () => {
              disc(x, 0.048, z, 0.178, 0.044, 0xcd782b, "goods");
              oval(x, 0.079, z, 0.156, 0.043, 0.156, 0xe9ab31);
              garnish(x, 0.104, z, 0.066, [cream, leaf, chilli], 12);
            });
          }
        } else {
          for (let i = 0; i < 4; i++) {
            const x = -0.941 + i * 0.203;
            ware("fruit", () => {
              turn(
                x,
                0,
                0.32,
                [
                  [0, 0],
                  [0.04, 0],
                  [0.093, 0.236],
                  [0, 0.236],
                ],
                cream,
                "goods",
              );
              garnish(x, 0.242, 0.32, 0.075, [leaf, 0xebaa22, cream], 26);
            });
          }
        }
        condiments(0, 0.55, [leaf, chilli, 0xffc623, 0xd78d91, cream]);
      }
      break;
    }
    case "gola": {
      // Hand-cranked ice shaver, screw press and spoked flywheel.
      const x = -0.613;
      block(x, 0.047, 0.057, 0.721, 0.094, 0.609, 0x12727f);
      for (const j of [-1, 1])
        rod(
          [x + j * 0.25, 0.074, 0],
          [x + j * 0.25, 0.795, 0],
          0.063,
          0x19959b,
        );
      block(x, 0.781, 0, 0.572, 0.091, 0.111, 0x107984);
      disc(x, 0.724, 0, 0.071, 0.488);
      for (let i = 0; i < 6; i++) rim(x, 0.835 + i * 0.022, 0, 0.087);
      disc(x, 0.956, 0, 0.14, 0.049, brass);
      disc(x, 0.51, 0, 0.384, 0.044, iron);
      block(x, 0.408, 0, 0.327, 0.168, 0.29, 0xc4ecff);
      disc(x, 0.313, 0, 0.497, 0.066, 0x21737f);
      bowl(x, 0.095, 0.103, 0.184, 0.124, 0xfff9da);
      rim(x - 0.344, 0.518, 0, 0.627, chilli, [0, half, 0]);
      for (let i = 0; i < 4; i++)
        disc(x - 0.344, 0.518, 0, 0.024, 0.615, chilli, "metal", [
          (i * pi) / 4,
          0,
          0,
        ]);
      rod([x - 0.44, 0.518, 0], [x - 0.21, 0.518, 0], 0.074);
      rod([x - 0.344, 0.518, 0.29], [x - 0.506, 0.518, 0.29], 0.048, wood);
      bottles(0.104, -0.27, 6);
      bottles(0.189, 0.056, 5);
      tray(0.013, 0, 0.575, 1.357, 0.235);
      for (let i = 0; i < 6; i++) {
        const u = -0.517 + 0.214 * i;
        ware("fruit", () => {
          disc(u, 0.103, 0.574, 0.126, 0.158, cream, "goods");
          oval(
            u,
            0.208,
            0.574,
            0.141,
            0.21,
            0.137,
            [rose, 0x853478, 0xffa820, 0x52bf39][i % 4],
          );
          block(u, 0.331, 0.574, 0.02, 0.123, 0.009, 0xe6ba7e);
        });
      }
      break;
    }
    case "kulfi":
      ware("plastic", () => {
        cooler(-0.501, 0, 0, 1.043, 0x2485cc);
        for (const x of [-0.786, -0.237]) {
          disc(x, 0.478, 0, 0.39, 0.025);
          disc(x, 0.509, 0, 0.107, 0.051, iron);
        }
      });
      can(0.655, 0, -0.176, 0.309, 0.539, brass);
      tray(0.028, 0, 0.523, 1.862, 0.353);
      for (let i = 0; i < 11; i++) {
        const x = -0.793 + i * 0.162;
        ware("fruit", () => {
          turn(
            x,
            0.025,
            0.53,
            [
              [0, 0],
              [0.056, 0],
              [0.067, 0.098],
              [0.041, 0.242],
              [0, 0.251],
            ],
            [0xffecb7, 0xc4d369, 0xf7ae39][i % 3],
            "goods",
            0,
            10,
          );
          block(x, 0.307, 0.53, 0.02, 0.107, 0.008, wood);
          rim(x, 0.12, 0.53, 0.131);
        });
      }
      break;

    case "sandwich": {
      stove(-0.567, -0.077, 0.802, 0.539);
      block(-0.567, 0.214, -0.077, 0.788, 0.083, 0.539, iron);
      block(
        -0.567,
        0.484,
        -0.395,
        0.787,
        0.068,
        0.559,
        iron,
        [1.382, 0, 0],
        "metal",
      );
      for (let i = -6; i <= 6; i++)
        block(
          -0.567 + i * 0.052,
          0.49,
          -0.358,
          0.012,
          0.015,
          0.507,
          steel,
          [1.382, 0, 0],
          "metal",
        );
      for (const x of [-0.748, -0.408])
        ware("fruit", () => {
          block(x, 0.287, -0.068, 0.239, 0.065, 0.239, 0xeeba62);
        });

      const slice = new T.CylinderGeometry(0.162, 0.162, 1, 3);
      tray(0.528, 0, 0.37, 1.024, 0.556);
      for (let i = 0; i < 8; i++) {
        const x = 0.161 + (i % 4) * 0.241,
          z = 0.199 + Math.floor(i / 4) * 0.259;
        ware("fruit", () => {
          [cream, leaf, chilli, 0xffd648, cream].forEach((c, j) =>
            part(slice, x, 0.041 + j * 0.026, z, 1, 0.027, 1, c),
          );
        });
      }
      condiments(-0.906, 0.49, [leaf, chilli, cream]);
      for (let i = 0; i < 10; i++)
        ware("fruit", () => {
          block(
            0.717,
            0.022 + i * 0.041,
            -0.26,
            0.332,
            0.037,
            0.306,
            i % 2 ? cream : 0xf8cd7a,
            [0, i * 0.014, 0],
          );
        });
      break;
    }
    case "chai": {
      const x = -0.513;
      stove(x, 0, 0.701, 0.611);
      ware("metal", () => {
        turn(x, 0.173, 0, [
          [0, 0],
          [0.193, 0],
          [0.257, 0.07],
          [0.281, 0.229],
          [0.224, 0.339],
          [0.147, 0.385],
          [0.164, 0.415],
          [0, 0.415],
        ]);
        disc(x, 0.614, 0, 0.137, 0.053, iron);
        rim(x, 0.622, 0, 0.525, iron, [0, 0, 0]);
        rod([x + 0.192, 0.34, 0], [x + 0.411, 0.437, 0], 0.117);
        rod([x + 0.398, 0.437, 0], [x + 0.518, 0.605, 0], 0.08);
        rim(x + 0.52, 0.604, 0, 0.089);
      });
      for (let i = 0; i < 3; i++)
        can(
          0.218 + i * 0.329,
          0,
          -0.227,
          0.14,
          0.35 + i * 0.082,
          [0x974629, brass, steel][i],
        );
      cloth(0.462, 0.507, 1.104, 0.65);
      for (let i = 0; i < 10; i++) {
        const u = 0.127 + (i % 5) * 0.168,
          z = 0.401 + Math.floor(i / 5) * 0.166;
        ware("glass", () => {
          turn(
            u,
            0.042,
            z,
            [
              [0, 0],
              [0.045, 0],
              [0.067, 0.167],
              [0, 0.167],
            ],
            0xaf6335,
            "goods",
            0,
            10,
          );
          disc(u, 0.211, z, 0.132, 0.006, 0xe3a162, "goods");
          rim(u, 0.221, z, 0.139);
        });
      }
      ware("metal", () => {
        sheet(0.463, 0.016, 0.486, 0.893, 0.369, iron);
        for (const j of [-1, 1])
          rod(
            [0.46 + j * 0.409, 0.041, 0.48],
            [0.46 + j * 0.409, 0.33, 0.48],
            0.015,
          );
        rod([0.051, 0.33, 0.48], [0.869, 0.33, 0.48], 0.021);
      });
      can(-0.872, -counterHeight, 1.211, 0.241, 0.529);
      can(-0.389, -counterHeight, 1.132, 0.164, 0.378, brass);
      break;
    }
    case "coco":
      for (let h = 0; h < 3; h++)
        for (let i = 0; i < 5 - h; i++)
          for (let j = 0; j < 3 - h; j++)
            coconut(
              -0.973 + i * 0.252 + h * 0.126,
              h * 0.19,
              -0.418 + j * 0.255 + h * 0.128,
              false,
            );
      ware("wood", () => {
        block(0.705, 0.071, 0, 0.581, 0.142, 0.616, wood);
      });

      coconut(0.734, 0.142, 0, true);
      for (let i = 0; i < 5; i++) coconut(-0.835 + i * 0.363, 0, 0.523, true);
      basket(0.78, -counterHeight, 1.291, 0.389, 0.353);
      for (let i = 0; i < 5; i++)
        coconut(
          0.78 + Math.sin(i * 1.257) * 0.221,
          -0.878,
          1.291 + Math.cos(i * 1.257) * 0.221,
          false,
        );
      coconut(0.78, -0.766, 1.291, false);
      break;
    case "paan":
      for (let row = 0; row < 3; row++) {
        const z = -0.435 + row * 0.248,
          h = (3 - row) * 0.119;
        block(-0.142, h / 2, z, 1.814, h, 0.244, wood);
        for (let i = 0; i < 8; i++) {
          const x = -0.926 + i * 0.221;
          ware("metal", () => {
            bowl(
              x,
              h,
              z,
              0.099,
              0.103,
              [0x983e2c, 0xe8af43, 0x77a32e, 0xf5ede1, 0xcb6544][(i + row) % 5],
              brass,
            );
            rim(x, h + 0.086, z, 0.191, brass);
          });
        }
      }
      tray(-0.069, 0, 0.453, 1.885, 0.477, brass);
      for (let i = 0; i < 11; i++) {
        const x = -0.871 + i * 0.158;
        ware("fruit", () => {
          oval(x, 0.054, 0.456, 0.24, 0.041, 0.38, leaf, [0, 0.315, 0]);
          part(
            new T.ConeGeometry(0.079, 0.122, 3),
            x,
            0.13,
            0.476,
            1,
            1,
            1,
            0x2a7031,
          );
          oval(x, 0.189, 0.476, 0.037, 0.037, 0.037, rose);
        });
      }
      break;
    case "juice": {
      // Lever citrus press, cut oranges and freshly poured juice.
      block(-0.662, 0.035, 0, 0.51, 0.07, 0.591, 0xbc3324);
      rod([-0.662, 0.047, -0.179], [-0.662, 0.859, -0.179], 0.074);
      block(-0.662, 0.765, -0.047, 0.118, 0.104, 0.435, 0xc83923);
      rod([-0.662, 0.744, 0.116], [-0.662, 0.539, 0.116], 0.068);
      oval(-0.662, 0.569, 0.116, 0.298, 0.15, 0.298, 0xbf361e);
      bowl(-0.662, 0.358, 0.116, 0.167, 0.11, 0xff8815);
      rod([-0.662, 0.392, -0.172], [-0.662, 0.392, 0.083], 0.04);
      disc(-0.662, 0.186, 0.116, 0.163, 0.236);
      rod([-0.662, 0.77, -0.173], [-0.271, 1.021, 0.194], 0.036);
      rod([-0.328, 0.988, 0.144], [-0.206, 1.063, 0.255], 0.059, iron);
      basket(0.51, 0, -0.152, 0.401, 0.248);
      for (let i = 0; i < 32; i++) {
        const a = i * 2.4,
          l = 0.315 * Math.sqrt(i / 32);
        ware("fruit", () => {
          oval(
            0.51 + l * Math.cos(a),
            0.396 - l * l * 1.59,
            -0.152 + l * Math.sin(a),
            0.131,
            0.131,
            0.131,
            i % 2 ? 0xff8112 : 0xffac19,
          );
        });
      }
      tray(-0.012, 0, 0.58, 1.829, 0.267);
      for (let i = 0; i < 7; i++)
        drink(
          -0.766 + i * 0.252,
          0.024,
          0.56,
          [0xffb21f, 0xf65d38, 0xb7c849][i % 3],
        );
      break;
    }
    default:
      throw new Error("Unknown Chowpatty counter " + kind);
  }
  return { batches, ...stock.take() };
}

// Small painted medallions on both ends of the bilingual sign boards.
export function paintDish(
  c: CanvasRenderingContext2D,
  kind: string,
  x: number,
  y: number,
) {
  c.save();
  c.translate(x, y);
  const ellipse = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    a = 0,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, 2 * pi);
    c.fill();
  };
  const panel = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const gold = "#f6b02e",
    rust = "#a94418",
    green = "#388440",
    red = "#ce3025",
    white = "#fff1ba";
  ellipse(0, 0, 80, 80, "#623011");
  ellipse(0, 0, 76, 76, "#fff3cd");
  ellipse(0, 0, 67, 67, "#e6d39c");
  ellipse(0, 2, 64, 63, "#fffbda");
  ellipse(1, 37, 44, 11, "#d3ab6e");
  if (kind === "corn") {
    c.rotate(0.6);
    panel(-6, 23, 12, 44, 5, "#a16b2b");
    panel(-28, -61, 56, 98, 26, rust);
    for (let i = 0; i < 45; i++) {
      const u = (i % 5) - 2,
        v = Math.floor(i / 5) - 4;
      if (u * u + v * v < 20)
        panel(u * 10 - 4, v * 10 - 16, 9, 9, 3, i % 7 ? gold : "#924917");
    }
    for (const j of [-1, 1]) ellipse(j * 22, 27, 11, 34, green, 0.61 * j);
  } else if (kind === "vada" || kind === "sandwich") {
    panel(-49, 15, 98, 22, 11, rust);
    panel(-49, 16, 98, 14, 8, gold);
    panel(-55, -7, 110, 28, 14, rust);
    panel(-54, -9, 108, 21, 10, "#f48514");
    panel(-56, -15, 112, 9, 4, green);
    panel(-51, -44, 102, 31, kind === "vada" ? 16 : 4, rust);
    panel(-49, -42, 98, 23, 11, gold);
    ellipse(-13, -35, 21, 4, white);
  } else if (kind === "kulfi" || kind === "gola") {
    for (const j of [-1, 0, 1]) {
      c.save();
      c.rotate(j * 0.57);
      panel(-5, 15, 10, 43, 4, rust);
      panel(
        -16,
        -53,
        32,
        77,
        16,
        (kind === "kulfi"
          ? [gold, "#abc33c", "#ed821e"]
          : ["#c01a61", "#5a337e", "#f39718"]
        )[j + 1],
      );
      panel(-10, -42, 5, 39, 3, "#ffffffaa");
      c.restore();
    }
  } else if (kind === "falooda" || kind === "chai" || kind === "juice") {
    const chai = kind === "chai";
    if (!chai) {
      c.rotate(0.32);
      panel(-1, -68, 8, 82, 3, red);
      c.rotate(-0.32);
    } else
      for (const j of [-1, 0, 1]) ellipse(j * 16, -39, 4, 14, "#bc9265", 0.36);
    panel(-34, -21, 68, 71, 14, "#643625");
    panel(
      -30,
      -16,
      60,
      61,
      11,
      chai ? "#b8551b" : kind === "juice" ? "#ff9212" : "#e6366b",
    );
    panel(-24, -9, 7, 43, 3, "#ffffffaa");
    ellipse(0, -16, 30, 7, white);
    if (kind === "falooda") {
      ellipse(-4, -22, 24, 19, "#fca6bd");
      ellipse(-12, -42, 10, 10, red);
    }
  } else if (kind === "coco" || kind === "paan") {
    if (kind === "coco") {
      ellipse(0, 8, 48, 47, green);
      ellipse(-7, 5, 36, 41, "#94be3e");
      ellipse(0, -24, 36, 16, white);
      panel(-5, -65, 8, 48, 3, red);
    } else {
      for (const j of [-1, 1]) ellipse(j * 18, 0, 27, 52, green, j * 0.55);
      ellipse(0, 0, 12, 12, red);
    }
  } else if (kind === "dosa") {
    c.rotate(-0.42);
    panel(-57, -25, 112, 50, 16, rust);
    panel(-56, -23, 109, 40, 15, gold);
    ellipse(49, 0, 14, 24, rust);
    ellipse(48, 0, 10, 18, white);
    ellipse(-24, 39, 17, 14, green);
  } else {
    ellipse(0, 0, 55, 51, gold);
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4,
        d = 11 * Math.sqrt(i);
      const u = Math.cos(a) * d,
        v = Math.sin(a) * d;
      if (kind === "puri" || kind === "sev") {
        ellipse(u, v, 13, 12, rust);
        ellipse(u, v - 3, 12, 11, gold);
        ellipse(u, v - 5, 6, 5, green);
      } else ellipse(u, v, 9, 7, [green, red, rust, white][i % 4], a);
    }
  }
  c.restore();
}
