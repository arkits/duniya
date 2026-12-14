// Builds the flooded rock-cut hall from layout.js: carved pillars, beams,
// side steps and platforms, shrine doorways with seated reliefs, the sanctum,
// rough rock walls and vault, hanging roots, torches and braziers.
// Geometry is merged per material to keep draw calls low.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  HALL,
  PILLAR,
  PLATFORM,
  TORCHES,
  BRAZIERS,
  SHRINES,
  SANCTUM,
  SKYLIGHT,
  roots,
  rng,
} from "./layout.js";
import { stoneTextures, carvingTextures } from "./textures.js";

/** World-scaled box projection UVs (one tile per `scale` metres). */
function boxUV(geo, scale) {
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i), p.getY(i)];
    else if (ay >= az) [u, v] = [p.getX(i), p.getZ(i)];
    else [u, v] = [p.getX(i), p.getY(i)];
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
  return geo;
}

function merge(list) {
  const geos = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(x.attributes))
      if (!["position", "normal", "uv"].includes(k)) x.deleteAttribute(k);
    return x;
  });
  return mergeGeometries(geos, false);
}

function box(w, h, d, x, y, z, ry = 0) {
  const g = new T.BoxGeometry(w, h, d);
  if (ry) g.rotateY(ry);
  return g.translate(x, y, z);
}

/** Rough rock surface: a subdivided plane displaced along its normal. */
function rockPlane(w, h, seg, amp, seed, place) {
  const g = new T.PlaneGeometry(w, h, Math.ceil(w * seg), Math.ceil(h * seg));
  const r = rng(seed);
  const waves = Array.from({ length: 9 }, (_, i) => ({
    fx: (r() - 0.5) * (0.6 + i * 0.45),
    fy: (r() - 0.5) * (0.6 + i * 0.45),
    ph: r() * 6.3,
    a: amp / (1 + i * 0.7),
  }));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    let d = 0;
    for (const s of waves)
      d += Math.sin(x * s.fx * 3 + y * s.fy * 3 + s.ph) * s.a;
    // Fade displacement at the borders so panels meet cleanly.
    const edge = Math.min(
      1,
      (w / 2 - Math.abs(x)) / 0.6,
      (h / 2 - Math.abs(y)) / 0.6,
    );
    p.setZ(i, d * Math.max(0, edge) + amp * 0.6 * Math.max(0, edge));
  }
  g.computeVertexNormals();
  place(g);
  return g;
}

/** Seated multi-armed deity silhouette (original design) for reliefs. */
function deityShape() {
  const s = new T.Shape();
  const pts = [
    [0, 1.0],
    [0.12, 0.92],
    [0.13, 0.8],
    [0.09, 0.72],
    [0.22, 0.68],
    [0.4, 0.86],
    [0.46, 0.82],
    [0.3, 0.6],
    [0.28, 0.5],
    [0.44, 0.5],
    [0.5, 0.42],
    [0.3, 0.38],
    [0.26, 0.24],
    [0.5, 0.2],
    [0.55, 0.1],
    [0.45, 0.0],
  ];
  s.moveTo(-0.45, 0);
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(-pts[i][0], pts[i][1]);
  for (const [x, y] of pts) s.lineTo(x, y);
  return s;
}

function relief(scale, x, y, z, ry) {
  const g = new T.ExtrudeGeometry(deityShape(), {
    depth: 0.12 * scale,
    bevelEnabled: true,
    bevelThickness: 0.05 * scale,
    bevelSize: 0.03 * scale,
    bevelSegments: 2,
  });
  g.scale(scale, scale, 1);
  g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

export async function buildHall() {
  const group = new T.Group();
  group.name = "temple-hall";
  const stoneTex = stoneTextures(512, 11);
  const wallTex = stoneTextures(512, 23, {
    base: [0.33, 0.3, 0.27],
    dark: [0.13, 0.11, 0.09],
    moss: 0.55,
    bump: 9,
  });
  const carveTex = carvingTextures(512);
  const stone = new T.MeshStandardMaterial({
    ...stoneTex,
    color: 0xc4bab0,
    normalScale: new T.Vector2(1.1, 1.1),
  });
  const rock = new T.MeshStandardMaterial({
    ...wallTex,
    color: 0xcfc2b4,
    normalScale: new T.Vector2(1.4, 1.4),
  });
  const carved = new T.MeshStandardMaterial({
    ...carveTex,
    roughness: 0.86,
    color: 0xe0d0c0,
    normalScale: new T.Vector2(1.6, 1.6),
  });
  const dark = new T.MeshStandardMaterial({ color: 0x0c0907, roughness: 1 });
  const iron = new T.MeshStandardMaterial({
    color: 0x2b2724,
    roughness: 0.5,
    metalness: 0.85,
  });
  const wood = new T.MeshStandardMaterial({ color: 0x2c1e15, roughness: 0.92 });
  const S = [], // stone pieces (box-projected)
    R = [], // rough rock
    C = [], // carved panels (own UVs)
    D = [], // dark recesses
    I = [], // iron
    W = []; // roots

  const front = HALL.front,
    back = HALL.back,
    len = front - back,
    midZ = (front + back) / 2,
    hw = HALL.halfWidth;

  // Floor under the water and the side platforms with their steps.
  S.push(box(hw * 2, 0.4, len, 0, -0.2, midZ));
  for (const sx of [-1, 1])
    for (let i = 1; i <= HALL.steps; i++) {
      const x0 = HALL.basinHalf + (i - 1) * HALL.stepRun;
      S.push(
        box(
          hw - x0,
          i * HALL.stepRise,
          len,
          sx * (x0 + (hw - x0) / 2),
          (i * HALL.stepRise) / 2,
          midZ,
        ),
      );
    }

  // Carved pillars with beams.
  const panel = (w, h, x, y, z, ry) =>
    C.push(new T.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z));
  for (const sx of [-1, 1]) {
    const px = sx * PILLAR.x;
    for (const pz of PILLAR.zs) {
      S.push(box(PILLAR.base, 0.9, PILLAR.base, px, 0.45, pz));
      S.push(box(1.55, 0.25, 1.55, px, 1.02, pz));
      S.push(box(1.3, 1.62, 1.3, px, 1.95, pz));
      S.push(box(1.46, 0.36, 1.46, px, 2.94, pz));
      S.push(box(1.22, 1.92, 1.22, px, 4.08, pz));
      S.push(box(1.42, 0.26, 1.42, px, 5.16, pz));
      S.push(box(1.62, 0.34, 1.62, px, 5.46, pz));
      S.push(box(2.3, 0.42, 1.0, px, 5.84, pz));
      S.push(box(1.0, 0.42, 2.5, px, 6.26, pz));
      for (let k = 0; k < 4; k++) {
        const ry = (k * Math.PI) / 2,
          ox = Math.sin(ry),
          oz = Math.cos(ry);
        panel(1.12, 1.42, px + ox * 0.652, 1.95, pz + oz * 0.652, ry);
        panel(1.04, 1.68, px + ox * 0.612, 4.08, pz + oz * 0.612, ry);
      }
      // Cross beam to the side wall.
      const wx = (hw - PILLAR.x) / 2 + PILLAR.x;
      S.push(box(hw - PILLAR.x, 0.7, 0.95, sx * wx, 7.05, pz));
    }
    // Long beam over each pillar row and the aisle ceiling.
    S.push(box(1.3, 1.6, len, px, 7.3, midZ));
    S.push(
      box(
        hw - PILLAR.x + 0.4,
        0.5,
        len,
        sx * ((hw + PILLAR.x) / 2),
        HALL.ceiling + 0.25,
        midZ,
      ),
    );
    // Side walls (rough rock).
    R.push(
      rockPlane(len, HALL.ceiling + 0.6, 1.6, 0.35, 40 + sx, (g) =>
        g
          .rotateY((-sx * Math.PI) / 2)
          .translate(sx * (hw + 0.2), (HALL.ceiling + 0.6) / 2, midZ),
      ),
    );
  }

  // Nave vault: rough rock arching from the beams.
  {
    const w = PILLAR.x * 2 - 1.0;
    const g = rockPlane(w, len, 1.3, 0.55, 77, (g) => g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getY(i),
        d = p.getZ(i);
      const arch = Math.cos(((x / (w / 2)) * Math.PI) / 2);
      p.setXYZ(i, x, 8.0 + (HALL.naveCeiling - 8.0) * arch - d, -z + midZ);
    }
    // Opening above the skylight shaft.
    g.computeVertexNormals();
    g.scale(1, 1, 1);
    // Flip winding so the surface faces down.
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3)
      [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.computeVertexNormals();
    R.push(g);
  }

  // End walls.
  R.push(
    rockPlane(hw * 2 + 1, HALL.naveCeiling + 0.5, 1.4, 0.4, 91, (g) =>
      g
        .rotateY(Math.PI)
        .translate(0, (HALL.naveCeiling + 0.5) / 2, front + 0.2),
    ),
  );
  R.push(
    rockPlane(hw * 2 + 1, HALL.naveCeiling + 0.5, 1.4, 0.5, 92, (g) =>
      g.translate(0, (HALL.naveCeiling + 0.5) / 2, back - 0.2),
    ),
  );
  // Entrance arch behind the spawn (dark passage).
  D.push(box(3.2, 4.4, 0.2, 0, 2.2, front - 0.05));
  S.push(
    box(0.7, 4.6, 0.8, -1.95, 2.3, front - 0.3),
    box(0.7, 4.6, 0.8, 1.95, 2.3, front - 0.3),
  );
  S.push(box(4.8, 0.8, 1.0, 0, 5.0, front - 0.3));

  // Shrine doorways in the side walls.
  for (const sh of SHRINES) {
    const f = sh.facing, // +1 on the left wall (faces +x)
      wx = sh.x + f * 0.2,
      base = PLATFORM;
    const along = (u, out, y, w, h, d) =>
      box(d, h, w, wx + f * out, y, sh.z + u);
    S.push(
      along(-1.35, 0.35, base + 1.8, 0.55, 3.6, 0.7),
      along(1.35, 0.35, base + 1.8, 0.55, 3.6, 0.7),
    );
    S.push(along(0, 0.4, base + 3.9, 3.4, 0.6, 0.8));
    S.push(along(0, 0.5, base + 4.35, 3.9, 0.3, 1.0));
    S.push(along(0, 0.35, base + 4.75, 2.8, 0.5, 0.7));
    S.push(along(0, 0.25, base + 5.15, 1.7, 0.4, 0.5));
    S.push(along(0, 0.9, base + 0.12, 3.2, 0.24, 1.0));
    S.push(along(0, 1.3, base + 0.06, 2.4, 0.12, 0.9));
    D.push(along(0, 0.04, base + 1.65, 2.2, 3.1, 0.06));
    C.push(
      new T.PlaneGeometry(2.4, 0.5)
        .rotateY((f * Math.PI) / 2)
        .translate(wx + f * 0.81, base + 3.9, sh.z),
    );
    S.push(relief(1.45, wx + f * 0.12, base + 0.3, sh.z, (f * Math.PI) / 2));
    // Pedestal under the figure.
    S.push(along(0, 0.3, base + 0.18, 1.5, 0.36, 0.5));
  }

  // Sanctum at the back: tall frame, deep recess, a large relief and steps.
  {
    const z = SANCTUM.z + 0.2,
      w = SANCTUM.width,
      h = SANCTUM.height;
    S.push(
      box(0.9, h, 1.2, -w / 2, h / 2, z + 0.5),
      box(0.9, h, 1.2, w / 2, h / 2, z + 0.5),
    );
    S.push(box(w + 1.8, 0.8, 1.4, 0, h + 0.4, z + 0.6));
    S.push(box(w + 0.6, 0.6, 1.0, 0, h + 1.1, z + 0.5));
    S.push(box(w - 1.2, 0.6, 0.8, 0, h + 1.7, z + 0.4));
    D.push(box(w - 0.9, h - 0.6, 0.1, 0, (h - 0.6) / 2 + 0.6, z + 0.05));
    S.push(relief(4.2, 0, 1.2, z + 0.2, 0));
    for (let i = 0; i < 4; i++)
      S.push(
        box(
          w + 2 - i * 0.6,
          0.3 * (i + 1),
          0.6,
          0,
          0.15 * (i + 1),
          z + 2.6 - i * 0.6,
        ),
      );
    C.push(new T.PlaneGeometry(w - 1, 0.6).translate(0, h + 0.4, z + 1.31));
  }

  // Hanging roots.
  for (const r of roots()) {
    for (let k = 0; k < r.strands; k++) {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        pts.push(
          new T.Vector3(
            r.x + Math.sin(r.sway + t * 3 + k) * 0.25 * t + k * 0.12,
            r.top - r.length * t,
            r.z + Math.cos(r.sway * 1.7 + t * 2.4) * 0.2 * t + k * 0.08,
          ),
        );
      }
      W.push(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(pts),
          10,
          0.035 + 0.02 * ((k + 1) % 2),
          5,
          false,
        ),
      );
    }
  }

  // Rubble along the water's edge and the platforms.
  {
    const r = rng(19);
    for (let i = 0; i < 40; i++) {
      const g = new T.IcosahedronGeometry(0.2 + r() * 0.45, 0);
      g.scale(1, 0.5 + r() * 0.4, 1 + r() * 0.4);
      const sx = r() < 0.5 ? -1 : 1;
      const x = sx * (HALL.basinHalf + 0.2 + r() * 4.5),
        z = back + 2 + r() * (len - 4);
      const y = x * sx > HALL.basinHalf + 2.2 ? PLATFORM : 0.15;
      g.rotateY(r() * 6).translate(x, y, z);
      S.push(g);
    }
  }

  // Torches: iron bracket and cup.
  for (const t of TORCHES) {
    I.push(
      new T.CylinderGeometry(0.03, 0.03, 0.55)
        .rotateZ(Math.PI / 2 - t.side * 0.5)
        .translate(t.x - t.side * 0.0, t.y - 0.25, t.z),
    );
    I.push(
      new T.CylinderGeometry(0.13, 0.06, 0.24, 10).translate(
        t.x + t.side * 0.2,
        t.y,
        t.z,
      ),
    );
    I.push(
      new T.CylinderGeometry(0.04, 0.04, 0.5).translate(
        t.x + t.side * 0.2,
        t.y - 0.3,
        t.z,
      ),
    );
  }
  // Braziers: stone pedestal and iron bowl.
  const bowl = (r) =>
    new T.LatheGeometry(
      [
        [0.05, 0],
        [r * 0.6, 0.05],
        [r * 0.95, 0.22],
        [r, 0.34],
        [r * 0.9, 0.34],
        [r * 0.55, 0.12],
        [0.05, 0.1],
      ].map(([x, y]) => new T.Vector2(x, y)),
      16,
    );
  const braziers = BRAZIERS.map((b) => {
    const y0 = b.inWater ? 0 : PLATFORM;
    const h = b.inWater ? 1.15 : 0.8;
    S.push(
      new T.CylinderGeometry(0.28, 0.42, h, 10).translate(b.x, y0 + h / 2, b.z),
    );
    I.push(bowl(0.6).translate(b.x, y0 + h, b.z));
    return { x: b.x, y: y0 + h + 0.3, z: b.z };
  });

  const add = (list, mat, uvScale, cast = true) => {
    if (!list.length) return null;
    const g = merge(list);
    if (uvScale) boxUV(g, uvScale);
    g.computeBoundingSphere();
    const m = new T.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  add(S, stone, 2.2);
  add(R, rock, 3.2, false);
  add(C, carved, 0);
  add(D, dark, 0, false);
  add(I, iron, 0.5);
  add(W, wood, 0.6);

  // Skylight: a bright rough opening in the vault.
  const sky = new T.Mesh(
    new T.CircleGeometry(SKYLIGHT.radius, 24),
    new T.MeshBasicMaterial({ color: new T.Color(2.2, 2.0, 1.7) }),
  );
  sky.rotation.x = Math.PI / 2;
  sky.position.set(SKYLIGHT.x, HALL.naveCeiling - 0.3, SKYLIGHT.z);
  group.add(sky);

  return {
    group,
    torches: TORCHES.map((t) => ({
      x: t.x + t.side * 0.2,
      y: t.y + 0.15,
      z: t.z,
    })),
    braziers,
    shrineFires: SHRINES.map((s) => ({
      x: s.x + s.facing * 1.6,
      y: PLATFORM + 0.25,
      z: s.z + 0.95,
    })),
  };
}
