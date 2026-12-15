// Builds the derelict mill hall from layout.ts: wet slab floor, plaster and
// brick walls with broken steel windows, two-tier rusted steel frame,
// galleries, Pratt roof trusses (several collapsed), scraps of corrugated
// roof, machinery, barrels, rubble and fallen beams. Static geometry is merged
// per material to keep draw calls low.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  HALL,
  FIRES,
  BROKEN_TRUSSES,
  ROOF_LEFT,
  MACHINES,
  BARRELS,
  RUBBLE,
  FALLEN_BEAMS,
  bays,
  columns,
} from "./layout.ts";
import * as tex from "./textures.ts";
import { patchShader } from "../../render/patch-shader.ts";

function rand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** World-projected UVs: each face takes the two axes it spans, / tile metres. */
function projectUV(g: T.BufferGeometry, tile: number) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i), p.getY(i)];
    else if (ay >= az) [u, v] = [p.getX(i), p.getZ(i)];
    else [u, v] = [p.getX(i), p.getY(i)];
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return g;
}

class Batch {
  declare tile: number;
  declare parts: T.BufferGeometry[];

  constructor(tile: number) {
    this.tile = tile;
    this.parts = [];
  }
  add(g: T.BufferGeometry, matrix?: T.Matrix4) {
    g = g.index ? g.toNonIndexed() : g;
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes))
      if (k !== "position" && k !== "normal" && k !== "uv")
        g.deleteAttribute(k);
    this.parts.push(this.tile ? projectUV(g, this.tile) : g);
    return this;
  }
  box(
    cx: number,
    cy: number | undefined,
    cz: number,
    sx: number | undefined,
    sy: number | undefined,
    sz?: number,
    rot?: T.Quaternion,
  ) {
    const m = new T.Matrix4().compose(
      new T.Vector3(cx, cy, cz),
      rot ?? new T.Quaternion(),
      new T.Vector3(1, 1, 1),
    );
    return this.add(new T.BoxGeometry(sx, sy, sz), m);
  }
  /** Square-section member between two points. */
  beam(a: T.Vector3, b: T.Vector3, w = 0.22, h = w) {
    const d = new T.Vector3().subVectors(b, a),
      len = d.length();
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      d.normalize(),
    );
    const m = new T.Matrix4().compose(
      new T.Vector3().addVectors(a, b).multiplyScalar(0.5),
      q,
      new T.Vector3(1, 1, 1),
    );
    return this.add(new T.BoxGeometry(w, len, h), m);
  }
  /** Vertical I-section column. */
  column(
    x: number,
    z: number,
    y0: number,
    y1: number,
    size = 0.46,
    alongX = false,
  ) {
    const h = y1 - y0,
      y = (y0 + y1) / 2,
      f = 0.06;
    if (alongX) {
      this.box(x, y, z - size / 2 + f / 2, size, h, f);
      this.box(x, y, z + size / 2 - f / 2, size, h, f);
      this.box(x, y, z, f, h, size);
    } else {
      this.box(x - size / 2 + f / 2, y, z, f, h, size);
      this.box(x + size / 2 - f / 2, y, z, f, h, size);
      this.box(x, y, z, size, h, f);
    }
    return this;
  }
  mesh(material: T.Material, { cast = true, receive = true } = {}) {
    const g = mergeGeometries(this.parts, false);
    const m = new T.Mesh(g, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }
}

const V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);

function floorMaterial(
  maps: {
    map: T.CanvasTexture<any>;
    roughnessMap: T.CanvasTexture<any>;
    bumpMap: T.CanvasTexture<any>;
  },
  mask: T.CanvasTexture<any>,
) {
  const m = new T.MeshStandardMaterial({
    ...maps,
    color: 0xffffff,
    roughness: 1,
    metalness: 0,
    bumpScale: 2.16,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.floorMask = { value: mask };
    s.uniforms.hallMin = { value: new T.Vector2(HALL.minX, HALL.minZ) };
    s.uniforms.hallSize = {
      value: new T.Vector2(HALL.maxX - HALL.minX, HALL.maxZ - HALL.minZ),
    };
    s.vertexShader = patchShader(
      s.vertexShader,
      ["#include <common>", "#include <common>\nvarying vec2 vHall;"],
      [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvHall = position.xz;",
      ],
    );
    s.fragmentShader = patchShader(
      s.fragmentShader,
      [
        "#include <common>",
        `#include <common>
varying vec2 vHall;
uniform sampler2D floorMask;
uniform vec2 hallMin, hallSize;
vec3 hallMask;`,
      ],
      [
        "#include <map_fragment>",
        `#include <map_fragment>
hallMask = texture2D(floorMask, (vHall - hallMin) / hallSize).rgb;
// Detail at a different angle and period breaks the four-metre repeat.
// Scuffs poke up out of the broken meniscus, exposing dry aggregate.
vec3 scuffs=texture2D(map,mat2(.351,.273,-.273,.351)*vHall).rgb;
float wet = smoothstep(.24, .734, hallMask.r + (.105-diffuseColor.g)*3.7 + (.105-scuffs.g)*4.4);
float grit=smoothstep(.071,.129,scuffs.g);
diffuseColor.rgb*=mix(.459,1.078,grit);
// The galleries shield the outer bays. Modulate the pool of skylight
// with local soot and damp patches, leaving broken glints in the centre.
diffuseColor.rgb *= mix(1.0, .26, smoothstep(7.5, 14.2, abs(vHall.x)));
diffuseColor.rgb *= mix(1.0, 0.18, hallMask.g);
diffuseColor.rgb *= mix(1.0, 0.62, hallMask.b);
// damp concrete darkens everywhere under the open roof, standing water most
diffuseColor.rgb *= mix(0.49, 0.26, wet);`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor * 0.75, .044 + .106*grit, wet);`,
      ],
      [
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), wet*(.971-.183*grit)));`,
      ],
    );
  };
  return m;
}

export function buildHall() {
  const group = new T.Group();
  group.name = "mill-hall";
  const r = rand(4242);
  const H = HALL,
    W = H.maxX,
    G = H.gallery;

  const concrete = tex.concrete();
  for (const t of Object.values(concrete)) t.repeat.set(1, 1);
  const floorMat = floorMaterial(concrete, tex.floorMask());
  const plasterMaps = tex.plaster();
  const plasterMat = new T.MeshStandardMaterial({
    ...plasterMaps,
    color: 0xafa99f,
    roughness: 1,
    bumpScale: 0.9,
  });
  const rustMaps = tex.rust();
  const rustMat = new T.MeshStandardMaterial({
    ...rustMaps,
    roughness: 1,
    metalness: 0.35,
    bumpScale: 0.8,
  });
  const sheetMaps = tex.corrugated();
  const sheetMat = new T.MeshStandardMaterial({
    ...sheetMaps,
    roughness: 1,
    metalness: 0.4,
    bumpScale: 3,
    side: T.DoubleSide,
  });
  const slabMat = new T.MeshStandardMaterial({
    map: concrete.map,
    color: 0x8c8780,
    roughness: 0.95,
  });

  // ---- floor
  const floorGeo = new T.PlaneGeometry(W * 2, H.maxZ - H.minZ, 1, 1).rotateX(
    -Math.PI / 2,
  );
  floorGeo.translate(0, 0, (H.maxZ + H.minZ) / 2);
  projectUV(floorGeo, 4);
  const floor = new T.Mesh(floorGeo, floorMat);
  floor.receiveShadow = true;
  group.add(floor);

  // ---- walls with window openings (plaster), all bays
  const walls = new Batch(3.2);
  const t = 0.55;
  const bayList = bays();
  const winLow = { y0: 1.7, y1: 6.2, w: 3.1 },
    winHigh = { y0: 9.8, y1: 15.6, w: 4.3 };
  const windows = [];
  for (const side of [-1, 1]) {
    const x = side * (W + t / 2);
    for (let i = 0; i < bayList.length - 1; i++) {
      const z0 = bayList[i],
        z1 = bayList[i + 1],
        zc = (z0 + z1) / 2,
        bw = z1 - z0;
      walls.box(x, winLow.y0 / 2, zc, t, winLow.y0, bw);
      walls.box(
        x,
        (winLow.y1 + winHigh.y0) / 2,
        zc,
        t,
        winHigh.y0 - winLow.y1,
        bw,
      );
      walls.box(
        x,
        (winHigh.y1 + H.wallHeight) / 2,
        zc,
        t,
        H.wallHeight - winHigh.y1,
        bw,
      );
      for (const wdw of [winLow, winHigh]) {
        const pier = (bw - wdw.w) / 2,
          hh = wdw.y1 - wdw.y0,
          yc = (wdw.y0 + wdw.y1) / 2;
        walls.box(x, yc, z0 + pier / 2, t, hh, pier);
        walls.box(x, yc, z1 - pier / 2, t, hh, pier);
        windows.push({
          x: side * (W + 0.05),
          z: zc,
          y: yc,
          w: wdw.w,
          h: hh,
          side,
        });
      }
    }
    // end bays to the hall corners
    for (const [za, zb] of [
      [H.minZ, bayList[0]],
      [bayList.at(-1), H.maxZ],
    ])
      if (zb! - za! > 0.01)
        walls.box(
          x,
          H.wallHeight / 2,
          (za! + zb!) / 2,
          t,
          H.wallHeight,
          zb! - za!,
        );
  }
  // gable end walls: big window band at the far end, a loading door at ours
  for (const [z, door] of [
    [H.minZ - t / 2, false],
    [H.maxZ + t / 2, true],
  ] as const) {
    const xs = [-17, -11.4, -5.7, 0, 5.7, 11.4, 17];
    for (let i = 0; i < xs.length - 1; i++) {
      const x0 = xs[i],
        x1 = xs[i + 1],
        xc = (x0 + x1) / 2,
        w = x1 - x0;
      const ww = w - 1.6;
      if (door && Math.abs(xc) < 3) {
        walls.box(xc, (7 + H.wallHeight) / 2, z, w, H.wallHeight - 7, t);
        continue;
      }
      walls.box(xc, 1.1, z, w, 2.2, t);
      walls.box(xc, (6.8 + 9.6) / 2, z, w, 2.8, t);
      walls.box(xc, (15.8 + H.wallHeight) / 2, z, w, H.wallHeight - 15.8, t);
      for (const [y0, y1] of [
        [2.2, 6.8],
        [9.6, 15.8],
      ]) {
        walls.box(x0 + 0.4, (y0 + y1) / 2, z, 0.8, y1 - y0, t);
        walls.box(x1 - 0.4, (y0 + y1) / 2, z, 0.8, y1 - y0, t);
        windows.push({
          x: xc,
          z: z + (z < 0 ? 0.3 : -0.3),
          y: (y0 + y1) / 2,
          w: ww,
          h: y1 - y0,
          side: 0,
        });
      }
    }
    // gable triangle above the eaves
    const gable = new T.Shape([
      new T.Vector2(-W, H.wallHeight),
      new T.Vector2(W, H.wallHeight),
      new T.Vector2(0, H.ridge),
    ]);
    const gg = new T.ExtrudeGeometry(gable, { depth: t, bevelEnabled: false });
    gg.translate(0, 0, z - t / 2);
    walls.add(gg);
  }
  group.add(walls.mesh(plasterMat));

  // ---- window grids (steel frames, grimy glass, many panes gone)
  const glassMat = [61, 62, 63, 64].map(
    (s) =>
      new T.MeshStandardMaterial({
        map: tex.windowGrid(s),
        transparent: true,
        roughness: 0.4,
        metalness: 0.2,
        side: T.DoubleSide,
        depthWrite: false,
      }),
  );
  const winGroups = glassMat.map((): T.BufferGeometry[] => []);
  windows.forEach((w, i) => {
    const g = new T.PlaneGeometry(w.w, w.h);
    if (w.side) g.rotateY((w.side * Math.PI) / 2);
    g.translate(w.x, w.y, w.z);
    winGroups[i % 4].push(g);
  });
  winGroups.forEach((gs, i) => {
    const m = new T.Mesh(mergeGeometries(gs), glassMat[i]);
    m.renderOrder = 2;
    group.add(m);
  });

  // ---- outside: a bright overcast backdrop seen through the windows
  const backdropMat = new T.MeshBasicMaterial({
    color: new T.Color(0.35, 0.395, 0.45),
    fog: false,
  });
  const back = new Batch(0);
  for (const side of [-1, 1]) {
    back.add(
      new T.PlaneGeometry(H.maxZ - H.minZ + 40, 40)
        .rotateY((-side * Math.PI) / 2)
        .translate(side * (W + 9), 12, (H.maxZ + H.minZ) / 2),
    );
    back.add(
      new T.PlaneGeometry(W * 2 + 40, 40)
        .rotateY(side < 0 ? 0 : Math.PI)
        .translate(0, 12, side < 0 ? H.minZ - 9 : H.maxZ + 9),
    );
  }
  group.add(back.mesh(backdropMat, { cast: false, receive: false }));
  // silhouettes of neighbouring mill sheds and a chimney beyond the far wall
  const sil = new Batch(0);
  for (let i = 0; i < 9; i++) {
    const x = -24 + i * 6 + r() * 3,
      h = 6 + r() * 9;
    sil.box(x, h / 2, H.minZ - 7, 5 + r() * 3, h, 1);
  }
  sil.add(
    new T.CylinderGeometry(1.1, 1.6, 34, 12).translate(9, 17, H.minZ - 7.5),
  );
  for (const side of [-1, 1])
    for (let i = 0; i < 10; i++) {
      const z = H.minZ + i * 8 + r() * 3,
        h = 5 + r() * 10;
      sil.box(side * (W + 7), h / 2, z, 1, h, 6 + r() * 2);
    }
  group.add(
    sil.mesh(
      new T.MeshBasicMaterial({
        color: new T.Color(0.078, 0.087, 0.101),
        fog: false,
      }),
      { cast: false, receive: false },
    ),
  );

  // ---- steel frame: columns, pilasters, gallery girders, trusses, purlins
  const steel = new Batch(2.5);
  for (const c of columns()) {
    steel.column(c.x, c.z, 0, H.wallHeight);
    steel.box(c.x, 0.166, c.z, 0.79, 0.332, 0.735);
    for (const y of [0.44, 7.36, 7.75, 9.08])
      steel.box(c.x, y, c.z, 0.538, 0.098, 0.529);
    // knee braces up into the truss
    steel.beam(
      V(c.x, H.wallHeight - 2.2, c.z),
      V(c.x - Math.sign(c.x) * 2.2, H.wallHeight, c.z),
      0.14,
    );
    steel.beam(
      V(c.x, H.wallHeight - 2.2, c.z),
      V(c.x + Math.sign(c.x) * 2.2, H.wallHeight + 0.6, c.z),
      0.14,
    );
  }
  // Slack drive belts and disconnected loom power feeds hang below
  // the surviving galleries. Merge them into the structural steel batch.
  const sag = rand(316);
  for (const side of [-1, 1]) {
    const x = side * G.inner;
    for (let i = 1; i < bayList.length; i++) {
      const end = bayList[i],
        start = bayList[i - 1];
      if (sag() < 0.32) continue;
      const drop = 0.48 + sag() * 2;
      for (let wire = 0; wire < 3; wire++) {
        const y = G.y - 0.46 - wire * 0.093;
        const line = new T.CatmullRomCurve3([
          V(x, y, start),
          V(x + side * 0.26, y - drop - sag() * 0.74, start + 2.52),
          V(x, y, end),
        ]);
        steel.add(new T.TubeGeometry(line, 14, wire ? 0.022 : 0.045, 5));
      }
      const cx = x + side * 0.24;
      steel.add(
        new T.TorusGeometry(0.478, 0.069, 6, 20)
          .rotateY(Math.PI / 2)
          .translate(cx, 6.64, end),
      );
      steel.beam(V(cx, 7.8, end), V(cx, 6.64, end), 0.123);
    }
  }
  for (const z of bayList)
    for (const side of [-1, 1]) {
      steel.column(side * (W - 0.3), z, 0, H.wallHeight, 0.4);
      // gallery cross beam, wall to column
      steel.box(
        (side * (G.inner + W)) / 2,
        G.y - 0.35,
        z,
        W - G.inner,
        0.5,
        0.26,
      );
    }
  for (const side of [-1, 1]) {
    const x = side * G.inner;
    // gallery edge girder, rails and posts
    steel.box(x, G.y - 0.35, (H.minZ + H.maxZ) / 2, 0.3, 0.7, H.maxZ - H.minZ);
    steel.box(x, G.y + 1.1, (H.minZ + H.maxZ) / 2, 0.07, 0.07, H.maxZ - H.minZ);
    steel.box(
      x,
      G.y + 0.55,
      (H.minZ + H.maxZ) / 2,
      0.05,
      0.05,
      H.maxZ - H.minZ,
    );
    for (let z = H.minZ + 0.5; z < H.maxZ; z += 1.5)
      steel.box(x, G.y + 0.55, z, 0.06, 1.1, 0.06);
    // eaves beam along the wall top and an upper tie at the column heads
    steel.box(
      side * (W - 0.3),
      H.wallHeight,
      (H.minZ + H.maxZ) / 2,
      0.4,
      0.5,
      H.maxZ - H.minZ,
    );
    steel.box(
      x,
      H.wallHeight,
      (H.minZ + H.maxZ) / 2,
      0.3,
      0.4,
      H.maxZ - H.minZ,
    );
    // wall pipes on brackets
    for (const [y, rad] of [
      [4.6, 0.18],
      [7.2, 0.12],
    ]) {
      steel.add(
        new T.CylinderGeometry(rad, rad, H.maxZ - H.minZ, 10)
          .rotateX(Math.PI / 2)
          .translate(side * (W - 0.55), y, (H.minZ + H.maxZ) / 2),
      );
    }
  }
  const panels = 12;
  const chordY = (x: number) =>
    H.wallHeight + (H.ridge - H.wallHeight) * (1 - Math.abs(x) / W);
  for (const z of bayList) {
    const broken = BROKEN_TRUSSES.has(z);
    const keep = (x: number) => !broken || Math.abs(x) > 10.5;
    for (let i = 0; i < panels; i++) {
      const xa = -W + (i * 2 * W) / panels,
        xb = -W + ((i + 1) * 2 * W) / panels;
      if (!keep(xa) || !keep(xb)) continue;
      steel.beam(V(xa, H.wallHeight, z), V(xb, H.wallHeight, z), 0.2, 0.26);
      steel.beam(V(xa, chordY(xa), z), V(xb, chordY(xb), z), 0.22, 0.28);
      steel.beam(V(xb, H.wallHeight, z), V(xb, chordY(xb), z), 0.12);
      const inner = Math.abs(xa) > Math.abs(xb) ? [xa, xb] : [xb, xa];
      steel.beam(
        V(inner[0], H.wallHeight, z),
        V(inner[1], chordY(inner[1]), z),
        0.12,
      );
    }
    if (broken) {
      // torn ends hanging into the hall
      for (const side of [-1, 1]) {
        const x0 = (side * 2 * W) / 3;
        steel.beam(
          V(x0, H.wallHeight, z),
          V(
            x0 - side * (2 + r() * 2),
            H.wallHeight - 3 - r() * 3,
            z + (r() - 0.5) * 2,
          ),
          0.2,
          0.26,
        );
        steel.beam(
          V(x0, chordY(x0), z),
          V(
            x0 - side * (3 + r() * 2),
            chordY(x0) - 1 - r() * 2,
            z + (r() - 0.5),
          ),
          0.22,
        );
      }
    }
  }
  // purlins between trusses, with gaps where the roof fell in
  for (let i = 0; i < bayList.length - 1; i++) {
    const z0 = bayList[i],
      z1 = bayList[i + 1];
    for (let k = -5; k <= 5; k++) {
      const x = (k / 5.5) * W;
      const brokenEnd = BROKEN_TRUSSES.has(z0) || BROKEN_TRUSSES.has(z1);
      if (brokenEnd && Math.abs(x) < 10.5) continue;
      if (Math.abs(x) < 9 && r() < 0.35) continue;
      const y = chordY(x) + 0.25;
      steel.beam(V(x, y, z0), V(x, y, z1), 0.14, 0.2);
    }
  }
  // fallen members leaning on rubble
  for (const b of FALLEN_BEAMS) {
    const dx = Math.cos(b.angle) * b.length * 0.5,
      dz = Math.sin(b.angle) * b.length * 0.5;
    steel.beam(
      V(b.x - dx, 0.2, b.z - dz),
      V(b.x + dx, b.length * Math.sin(b.lean), b.z + dz),
      0.3,
      0.4,
    );
  }
  group.add(steel.mesh(rustMat));

  // ---- gallery slabs (concrete) over the machinery bays
  const slabs = new Batch(4);
  for (const side of [-1, 1])
    slabs.box(
      (side * (G.inner + W)) / 2,
      G.y,
      (H.minZ + H.maxZ) / 2,
      W - G.inner,
      G.depth,
      H.maxZ - H.minZ,
    );
  // far gallery bridging the end wall
  slabs.box(0, G.y, H.minZ + 3, 2 * G.inner, G.depth, 6);
  group.add(slabs.mesh(slabMat));

  // ---- roof sheeting: strips near the eaves, holes torn through
  const sheets = new Batch(0);
  const quad = (
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    uw: number,
    uh: number,
  ) => {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3),
    );
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        [0, 0, uw, 0, uw, uh, 0, 0, uw, uh, 0, uh],
        2,
      ),
    );
    g.computeVertexNormals();
    return g;
  };
  for (let i = 0; i < bayList.length - 1; i++) {
    const z0 = bayList[i],
      z1 = bayList[i + 1];
    for (const side of [-1, 1]) {
      const reach =
        W * ROOF_LEFT * (0.6 + r() * 0.9) * (BROKEN_TRUSSES.has(z0) ? 1 : 1.63);
      const strips = 3;
      for (let k = 0; k < strips; k++) {
        if (r() < 0.22) continue;
        const xa = side * (W - (reach * k) / strips),
          xb = side * (W - (reach * (k + 1)) / strips);
        const ya = chordY(xa) + 0.45,
          yb = chordY(xb) + 0.45;
        const len = Math.hypot(xb - xa, yb - ya);
        // ragged torn edge: the inner corners droop a little
        const sag = k === strips - 1 ? 0.3 + r() * 0.6 : 0;
        sheets.add(
          quad(
            [xa, ya, z0],
            [xa, ya, z1],
            [xb, yb - sag * r(), z1],
            [xb, yb - sag, z0],
            (z1 - z0) / 1.2,
            len / 2,
          ),
        );
      }
    }
  }
  group.add(sheets.mesh(sheetMat));

  // ---- machinery
  const iron = new Batch(1.5);
  // Broken line shafts, still resting in the bearings of the upper
  // gallery, give the long open bays a second layer of silhouettes.
  for (const side of [-1, 1]) {
    const x = side * (G.inner + 0.563);
    for (let i = 1; i < bayList.length; i += 2) {
      const z = bayList[i] - H.bay * 0.5;
      iron.add(
        new T.CylinderGeometry(0.109, 0.109, H.bay, 10)
          .rotateX(Math.PI / 2)
          .translate(x, 5.44, z),
      );
      for (const dz of [-2.44, -0.67, 0.06, 2.44]) {
        const radius = Math.abs(dz) > 2 ? 0.248 : 0.599;
        iron.add(
          new T.CylinderGeometry(radius, radius, 0.271, 16)
            .rotateX(Math.PI / 2)
            .translate(x, 5.44, z + dz),
        );
        if (radius < 0.3)
          iron.beam(V(x, 5.44, z + dz), V(x, 8.23, z + dz), 0.104);
        else
          iron.add(
            new T.TorusGeometry(radius, 0.054, 5, 20).translate(
              x,
              5.44,
              z + dz + 0.14,
            ),
          );
      }
    }
  }
  for (const m of MACHINES) {
    if (m.kind === "flywheel") {
      const wheel = new T.TorusGeometry(m.r, 0.16, 8, 40).rotateY(Math.PI / 2);
      iron.add(wheel, new T.Matrix4().makeTranslation(m.x, m.r + 0.35, m.z));
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        iron.beam(
          V(m.x, m.r + 0.35, m.z),
          V(m.x, m.r + 0.35 + Math.sin(a) * m.r, m.z + Math.cos(a) * m.r),
          0.12,
        );
      }
      iron.add(
        new T.CylinderGeometry(0.3, 0.3, 1.4, 14)
          .rotateZ(Math.PI / 2)
          .translate(m.x, m.r + 0.35, m.z),
      );
      iron.box(m.x + 0.55, (m.r + 0.35) / 2, m.z, 0.35, m.r + 0.35, 1.2);
      iron.box(m.x - 0.55, (m.r + 0.35) / 2, m.z, 0.35, m.r + 0.35, 1.2);
      iron.box(m.x, 0.15, m.z + m.r * 0.2, 1.8, 0.3, m.r * 2 + 0.8);
      // gear housing beside it
      iron.add(
        new T.CylinderGeometry(m.r * 0.45, m.r * 0.45, 0.6, 24)
          .rotateZ(Math.PI / 2)
          .translate(m.x + 1.0, m.r * 0.45 + 0.3, m.z + m.r * 0.6),
      );
    } else if (m.kind === "loom") {
      const { w, d, h } = m;
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          iron.box(
            m.x + (sx * w) / 2.2,
            h / 2,
            m.z + (sz * d) / 2.2,
            0.18,
            h,
            0.18,
          );
      iron.box(m.x, h, m.z, w, 0.2, d);
      iron.box(m.x, 0.6, m.z, w * 0.9, 0.15, d * 0.95);
      for (let k = 0; k < 4; k++)
        iron.add(
          new T.CylinderGeometry(0.16, 0.16, d * 0.9, 10)
            .rotateX(Math.PI / 2)
            .translate(
              m.x - w / 3 + (k * w) / 4.5,
              h * 0.75 - (k % 2) * 0.35,
              m.z,
            ),
        );
    } else if (m.kind === "boiler") {
      iron.add(
        new T.CylinderGeometry(m.r, m.r, m.length, 24)
          .rotateX(Math.PI / 2)
          .translate(m.x, m.r + 0.5, m.z),
      );
      iron.add(
        new T.CylinderGeometry(0.25, 0.25, 6, 10).translate(
          m.x,
          m.r + 3.5,
          m.z - m.length / 3,
        ),
      );
      for (const s of [-1, 1])
        iron.box(m.x, 0.4, m.z + (s * m.length) / 3, m.r * 2, 0.8, 0.4);
    }
  }
  // Narrow shards of roof sheet and splintered timber, collected around
  // column bases and collapsed bays. All sit below the walkable step.
  const scraps = rand(427);
  for (const site of [...columns(), ...RUBBLE, ...FIRES] as {
    x: number;
    z: number;
    r?: number;
    size?: number;
  }[]) {
    for (let i = 0; i < 13; i++) {
      const angle = scraps() * Math.PI * 2;
      const d = (site.size ?? site.r ?? 1.31) * (0.57 + scraps() * 1.16);
      const length = 0.14 + scraps() ** 3 * (site.size ? 0.67 : 1.86);
      const x = site.x + Math.cos(angle) * d,
        z = site.z + Math.sin(angle) * d;
      const turn = new T.Quaternion().setFromEuler(
        new T.Euler(
          0.045 * scraps(),
          angle + 0.731 * scraps(),
          scraps() * 0.061,
        ),
      );
      iron.box(
        x,
        0.02 + scraps() * 0.022,
        z,
        length,
        0.033,
        0.042 + scraps() * 0.145,
        turn,
      );
    }
  }
  group.add(iron.mesh(rustMat));

  // ---- barrels: rust-streaked paint
  const barrelMaps = tex.rust(101);
  const barrelMat = new T.MeshStandardMaterial({
    ...barrelMaps,
    color: 0x9fb0c0,
    roughness: 1,
    metalness: 0.5,
    bumpScale: 0.5,
  });
  const barrels = new Batch(0);
  for (const b of BARRELS) {
    const g = new T.CylinderGeometry(0.42, 0.42, 1.25, 18, 1);
    for (const y of [-0.3, 0.3]) {
      const rib = new T.TorusGeometry(0.43, 0.025, 4, 18)
        .rotateX(Math.PI / 2)
        .translate(0, y, 0);
      barrels.add(
        rib,
        new T.Matrix4().compose(
          V(b.x, b.tipped ? 0.42 : 0.63, b.z),
          new T.Quaternion().setFromEuler(
            new T.Euler(b.tipped ? Math.PI / 2 : 0, b.x * 3, 0),
          ),
          V(1, 1, 1),
        ),
      );
    }
    barrels.add(
      g,
      new T.Matrix4().compose(
        V(b.x, b.tipped ? 0.42 : 0.63, b.z),
        new T.Quaternion().setFromEuler(
          new T.Euler(b.tipped ? Math.PI / 2 : 0, b.x * 3, 0),
        ),
        V(1, 1, 1),
      ),
    );
  }
  group.add(barrels.mesh(barrelMat));

  // ---- rubble heaps and scattered debris (instanced chunks)
  const chunkGeo = new T.DodecahedronGeometry(1, 0);
  // Fracture the regular polyhedron while keeping shared corners welded.
  const corner = chunkGeo.attributes.position;
  for (let i = 0; i < corner.count; i++) {
    const x = corner.getX(i),
      y = corner.getY(i),
      z = corner.getZ(i);
    const scale = 0.91 + 0.22 * Math.sin(x * 41 + y * 61 - z * 17);
    corner.setXYZ(i, x * scale, y * scale, z * scale);
  }
  chunkGeo.computeVertexNormals();
  const chunkMat = new T.MeshStandardMaterial({
    map: concrete.map,
    color: 0x9a948c,
    roughness: 0.95,
    flatShading: true,
  });
  const chunks = [];
  for (const fire of FIRES) {
    for (let i = 0; i < 44; i++) {
      const angle = r() * Math.PI * 2,
        d = fire.size * (0.2 + r() ** 2 * 1.46),
        s = 0.039 + r() ** 2 * 0.172;
      chunks.push([
        fire.x + Math.cos(angle) * d,
        s * 0.36,
        fire.z + Math.sin(angle) * d,
        s,
      ]);
    }
  }
  for (const h of RUBBLE) {
    const n = Math.round(h.r * 26);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * h.r,
        s = 0.12 + r() * 0.35 * (1 - d / h.r) + 0.05;
      chunks.push([
        h.x + Math.cos(a) * d,
        (h.r - d) * 0.35 + s * 0.4,
        h.z + Math.sin(a) * d,
        s,
      ]);
    }
  }
  for (let i = 0; i < 610; i++) {
    const x = (r() - 0.5) * 2 * (W - 1.5),
      z = H.minZ + 1 + r() * (H.maxZ - H.minZ - 2),
      s = 0.025 + r() ** 3 * (Math.abs(x) > 7 ? 0.293 : 0.131);
    chunks.push([x, s * 0.4, z, s]);
  }
  const rubble = new T.InstancedMesh(chunkGeo, chunkMat, chunks.length);
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    e = new T.Euler();
  chunks.forEach(([x, y, z, s], i) => {
    q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6));
    m4.compose(
      V(x, y, z),
      q,
      V(s * (0.63 + r() * 0.92), s * (0.37 + r() * 0.51), s),
    );
    rubble.setMatrixAt(i, m4);
    rubble.setColorAt(
      i,
      new T.Color().setRGB(
        0.35 + r() * 0.8,
        0.295 + r() * 0.52,
        0.266 + r() * 0.36,
      ),
    );
  });
  rubble.castShadow = rubble.receiveShadow = true;
  group.add(rubble);

  // ---- sky above the open roof
  const sky = new T.Mesh(
    new T.SphereGeometry(320, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new T.MeshBasicMaterial({
      map: tex.overcast(),
      side: T.BackSide,
      fog: false,
      color: new T.Color(1.55, 1.6, 1.68),
      depthWrite: false,
    }),
  );
  sky.material.map!.repeat.set(3, 1);
  sky.renderOrder = -10;
  sky.position.y = -20;
  group.add(sky);

  return group;
}
