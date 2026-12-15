// Builds the flooded rock-cut hall from layout.ts: carved pillars, beams,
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
} from "./layout.ts";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { patchShader } from "../../render/patch-shader.ts";

/** World-scaled box projection UVs (one tile per `scale` metres). */
function boxUV(geo: T.BufferGeometry, scale: number) {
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

function merge(list: T.BufferGeometry[]) {
  const geos = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(x.attributes))
      if (!["position", "normal", "uv"].includes(k)) x.deleteAttribute(k);
    return x;
  });
  return mergeGeometries(geos, false);
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
) {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(0.045, h * 0.19));
  if (ry) g.rotateY(ry);
  return g.translate(x, y, z);
}

/** Rough rock surface: a subdivided plane displaced along its normal. */
function rockPlane(
  w: number,
  h: number,
  seg: number,
  amp: number,
  seed: number,
  place: (g: T.BufferGeometry) => void,
) {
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

function relief(scale: number, x: number, y: number, z: number, ry: number) {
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

// The pieces are merged in hall coordinates. Use that common space so the
// mineral band and the damp patches continue across every stone joint.
function patina(
  material: T.MeshStandardMaterial,
  stone: T.Texture<HTMLImageElement>,
) {
  material.onBeforeCompile = (s) => {
    s.uniforms.grit = { value: stone };
    s.vertexShader =
      "varying vec3 hallPoint;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nhallPoint=position;",
      ]);
    s.fragmentShader =
      "varying vec3 hallPoint; uniform sampler2D grit;\n" +
      patchShader(
        s.fragmentShader,
        [
          "#include <map_fragment>",
          `#include <map_fragment>
        vec2 stoneUV=vec2(hallPoint.x+hallPoint.z*.83,hallPoint.y+hallPoint.z*.24);
        float mottling=texture2D(grit,stoneUV*.28).g;
        float streak=texture2D(grit,stoneUV*vec2(1.55,.13)).r;
        float height=hallPoint.y-${HALL.water}+clamp(mottling-.14,-.16,.25)+.11*streak;
        float wet=1.-smoothstep(.025,.58,height);
        float moss=1.-smoothstep(.14,1.27,height+streak);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.46,.61,.39),moss)*(.84+min(.57,mottling*1.9));
        diffuseColor.rgb+=vec3(.055,.046,.032)*(1.-smoothstep(.0,.065,abs(height-.23)));
        diffuseColor.rgb*=mix(1.,.56,wet);
      `,
        ],
        [
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.28+min(streak,.29),wet);
      `,
        ],
        [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
        // Warm light baked around the low offering shelves and their lintels.
        vec3 delta=vec3(abs(hallPoint.x)-11.3, hallPoint.y-1.67,mod(hallPoint.z+1.5,6.)-3.);
        float falloff=max(0.,1.-dot(delta,delta)*.094);
        float shelf=1.-smoothstep(.6,1.6,min(abs(hallPoint.z-7.5),max(-16.5-hallPoint.z,hallPoint.z+4.5)));
        totalEmissiveRadiance+=vec3(2.4,.87,.32)*shelf*falloff*falloff*diffuseColor.rgb;
      `,
        ],
      );
  };
}

export async function buildHall(
  maps: Record<string, T.Texture<HTMLImageElement>>,
) {
  const group = new T.Group();
  group.name = "temple-hall";
  const stone = new T.MeshStandardMaterial({
    map: maps.stone,
    bumpMap: maps.stone,
    bumpScale: 0.026,
    roughness: 0.84,
    color: 0xd5cec9,
  });
  const rock = stone.clone();
  rock.color.set(0x9d9386);
  rock.bumpScale = 0.05;
  const carved = new T.MeshStandardMaterial({
    map: maps.relief,
    bumpMap: maps.relief,
    bumpScale: 0.026,
    roughness: 0.78,
    color: 0xc8c2bb,
  });
  for (const material of [stone, rock, carved]) patina(material, maps.stone);
  const dark = new T.MeshStandardMaterial({ color: 0x0c0907, roughness: 1 });
  const iron = new T.MeshStandardMaterial({
    color: 0x2b2724,
    roughness: 0.5,
    metalness: 0.85,
  });
  const wood = new T.MeshStandardMaterial({ color: 0x2c1e15, roughness: 0.92 });
  const fluted = [],
    S = [], // stone pieces (box-projected)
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
  const panel = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    ry: number,
  ) => C.push(new T.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z));
  for (const sx of [-1, 1]) {
    const px = sx * PILLAR.x;
    for (const pz of PILLAR.zs) {
      S.push(box(PILLAR.base, 0.9, PILLAR.base, px, 0.45, pz));
      S.push(box(1.55, 0.25, 1.55, px, 1.02, pz));
      S.push(box(1.3, 1.62, 1.3, px, 1.95, pz));
      S.push(box(1.46, 0.36, 1.46, px, 2.94, pz));
      // Turned lotus capitals over a fluted neck, between the square
      // plinth and the corbel supporting the roof beam.
      const profile = [
        [0.74, 3.1],
        [0.74, 3.18],
        [0.65, 3.21],
        [0.6, 3.26],
        [0.57, 3.32],
        [0.54, 3.39],
        [0.54, 4.26],
        [0.59, 4.34],
        [0.61, 4.6],
        [0.69, 4.68],
        [0.69, 4.76],
        [0.61, 4.81],
        [0.7, 4.9],
        [0.7, 5.05],
      ];
      const column = new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        72,
      );
      const pos = column.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i),
          theta = Math.atan2(pos.getX(i), pos.getZ(i));
        const r = y > 3.36 && y < 4.66 ? 1 + 0.033 * Math.cos(theta * 18) : 1;
        pos.setXYZ(i, pos.getX(i) * r, y, pos.getZ(i) * r);
      }
      column.computeVertexNormals();
      fluted.push(column.translate(px, 0, pz));
      // A turned lotus collar. Each petal catches a separate torch highlight.
      for (let i = 0; i < 18; i++) {
        const a = (i * Math.PI) / 9;
        S.push(
          new T.SphereGeometry(1, 7, 5)
            .scale(0.097, 0.177, 0.061)
            .rotateX(0.24)
            .translate(0, 4.5, 0.61)
            .rotateY(a)
            .translate(px, 0, pz),
        );
      }
      for (const [y, r] of [
        [1.17, 0.718],
        [2.72, 0.708],
        [3.24, 0.67],
        [4.36, 0.6],
        [4.67, 0.685],
        [4.79, 0.676],
        [4.96, 0.705],
      ]) {
        fluted.push(
          new T.TorusGeometry(r, 0.047, 8, 36)
            .rotateX(Math.PI / 2)
            .translate(px, y, pz),
        );
      }
      for (const [y, r, h] of [
        [0.61, 1.86, 0.21],
        [0.9, 1.72, 0.085],
        [1.14, 1.57, 0.086],
        [2.75, 1.43, 0.105],
        [3.14, 1.5, 0.08],
        [5.33, 1.67, 0.08],
        [5.67, 1.84, 0.16],
      ])
        S.push(box(r, h, r, px, y, pz));
      S.push(box(1.42, 0.26, 1.42, px, 5.16, pz));
      S.push(box(1.62, 0.34, 1.62, px, 5.46, pz));
      S.push(box(2.3, 0.42, 1.0, px, 5.84, pz));
      S.push(box(1.0, 0.42, 2.5, px, 6.26, pz));
      for (let k = 0; k < 4; k++) {
        const ry = (k * Math.PI) / 2,
          ox = Math.sin(ry),
          oz = Math.cos(ry);
        panel(1.03, 1.035, px + ox * 0.658, 2.03, pz + oz * 0.658, ry);
        for (const sign of [-1, 1]) {
          S.push(
            box(
              0.071,
              1.2,
              0.083,
              px + ox * 0.66 + oz * 0.565 * sign,
              2.03,
              pz + oz * 0.66 - ox * 0.565 * sign,
              ry,
            ),
          );
          S.push(
            box(
              1.09,
              0.066,
              0.083,
              px + ox * 0.66,
              2.03 + sign * 0.565,
              pz + oz * 0.66,
              ry,
            ),
          );
        }
        for (const a of [-0.48, -0.16, 0.16, 0.48])
          panel(
            0.31,
            0.31,
            px + ox * 0.738 + oz * a,
            2.94,
            pz + oz * 0.738 - ox * a,
            ry,
          );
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
    const w = PILLAR.x * 2 + 0.6;
    const g = rockPlane(w, len, 2.4, 0.32, 77, (g) => g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getY(i),
        d = p.getZ(i);
      const arch = Math.cos(((x / (w / 2)) * Math.PI) / 2);
      p.setXYZ(i, x, 8.0 + (HALL.naveCeiling - 8.0) * arch - d, -z + midZ);
    }
    // Flip winding so the surface faces down.
    const idx = g.index!.array;
    for (let i = 0; i < idx.length; i += 3)
      [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    // Remove the vault faces over the shaft instead of intersecting
    // a luminous disc with the irregular stone.
    const solid = [];
    for (let i = 0; i < idx.length; i += 3) {
      const j = idx[i];
      if (
        Math.hypot(p.getX(j) - SKYLIGHT.x, p.getZ(j) - SKYLIGHT.z) >
        SKYLIGHT.radius * 0.62
      )
        solid.push(j, idx[i + 1], idx[i + 2]);
    }
    g.setIndex(solid);
    g.computeVertexNormals();
    R.push(g);
    const rockRand = rng(956);
    for (let i = 0; i < 110; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (3.7 + rockRand() * 2.4),
        z = back + rockRand() * len;
      const shard = new T.DodecahedronGeometry(0.38 + rockRand() * 0.7);
      shard.scale(1.35, 0.84, 1.4).rotateY(rockRand() * 3);
      R.push(shard.translate(x, 10.56 - 0.39 * Math.abs(x), z));
    }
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
  const shrineFires = [];
  for (const sh of SHRINES) {
    const f = sh.facing, // +1 on the left wall (faces +x)
      wx = sh.x + f * 0.2,
      base = PLATFORM;
    const along = (
      u: number,
      out: number,
      y: number,
      w: number,
      h: number,
      d: number,
    ) => box(d, h, w, wx + f * out, y, sh.z + u);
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
    // A recessed ogee arch above a pair of fluted door jambs.
    const arch = new T.Shape();
    arch.moveTo(-1.16, 0);
    arch.bezierCurveTo(-1.16, 0.76, -0.45, 0.91, 0, 1.33);
    arch.bezierCurveTo(0.45, 0.91, 1.16, 0.76, 1.16, 0);
    arch.lineTo(0.91, 0);
    arch.bezierCurveTo(0.91, 0.54, 0.32, 0.71, 0, 1);
    arch.bezierCurveTo(-0.32, 0.71, -0.91, 0.54, -0.91, 0);
    S.push(
      new T.ExtrudeGeometry(arch, {
        depth: 0.18,
        bevelSize: 0.028,
        bevelThickness: 0.04,
        bevelSegments: 1,
        curveSegments: 10,
      })
        .rotateY((f * Math.PI) / 2)
        .translate(wx + f * 0.68, base + 2.62, sh.z),
    );
    for (const side of [-1, 1]) {
      for (const u of [1.14, 1.36, 1.58])
        S.push(
          new T.CylinderGeometry(0.086, 0.109, 2.83, 10).translate(
            wx + f * 0.71,
            base + 1.78,
            sh.z + side * u,
          ),
        );
      for (const h of [0.45, 2.62, 3.38])
        S.push(along(side * 1.35, 0.49, base + h, 0.74, 0.13, 0.8));
      for (const u of [0.49, 0.85, 1.21]) {
        const x = wx + f * 1.24,
          z = sh.z + u * side;
        const y = base + 0.24;
        I.push(
          new T.CylinderGeometry(0.118, 0.064, 0.097, 10).translate(
            x,
            y + 0.048,
            z,
          ),
        );
        shrineFires.push({ x, y: y + 0.11, z, size: u === 0.85 ? 0.34 : 0.2 });
      }
    }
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

  // Broken lip around the opening, with smaller fragments hanging below
  // the rim. The daylight behind them is softened by the shaft.
  const rift = rng(460);
  for (let i = 0; i < 38; i++) {
    const a = i * 2.4;
    const r = 1.42 + rift() * 0.85;
    R.push(
      new T.DodecahedronGeometry(0.27 + rift() * 0.45)
        .scale(1.3, 0.87, 1.14)
        .rotateY(a)
        .translate(
          SKYLIGHT.x + r * Math.sin(a),
          HALL.naveCeiling - 0.41 - rift() * 0.36,
          SKYLIGHT.z + r * Math.cos(a),
        ),
    );
  }
  // Forked rootlets hang down over the corbels. Keep the narrow ends
  // irregular and taper each branch to avoid a row of hanging rods.
  for (const sx of [-1, 1])
    for (const z of [-4.7, -11.8, -17.4]) {
      const x = sx * (4.3 + rift() * 0.5);
      const length = 3.9 + rift() * 0.97;
      for (let k = 0; k < 7; k++) {
        const drift = (rift() - 0.5) * 1.45,
          depth = rift() - 0.5;
        const points = Array.from({ length: 12 }, (_, i) => {
          const t = i / 11;
          return new T.Vector3(
            x + 0.14 * Math.sin(t * 11) + drift * t * t + 0.12 * (rift() - 0.5),
            9.44 - t * (length - k * 0.14),
            z + depth * t + 0.16 * Math.cos(t * 8 + k),
          );
        });
        const curve = new T.CatmullRomCurve3(points);
        const branch = new T.TubeGeometry(curve, 28, 0.04, 5, false);
        const pos = branch.attributes.position;
        const point = new T.Vector3();
        for (let i = 0; i < pos.count; i++) {
          const t = Math.floor(i / 6) / 28;
          point
            .fromBufferAttribute(pos, i)
            .lerp(curve.getPointAt(t), 0.02 + 0.95 * t);
          pos.setXYZ(i, point.x, point.y, point.z);
        }
        W.push(branch);
      }
    }
  // Hanging roots.
  for (const r of roots(57)) {
    if (Math.abs(r.x) < 2.3) continue;
    for (let k = 0; k < r.strands; k++) {
      const pts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        pts.push(
          new T.Vector3(
            r.x + Math.sin(r.sway + t * 3 + k) * 0.25 * t + k * 0.12,
            r.top + 2.08 - (r.length + 2.08) * t,
            r.z + Math.cos(r.sway * 1.7 + t * 2.4) * 0.2 * t + k * 0.08,
          ),
        );
      }
      W.push(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(pts),
          22,
          0.013 + 0.011 * ((k + 1) % 2),
          5,
          false,
        ),
      );
    }
  }

  // Fractured risers and washed-up blocks along the sides of the pool.
  const chip = rng(778);
  for (const side of [-1, 1])
    for (let k = 0; k < 3; k++) {
      for (let z = back; z < front;) {
        const len = Math.min(front - z, 1 + 2 * chip());
        const h = (k + 2) * HALL.stepRise;
        S.push(
          box(
            0.62,
            h * 0.29,
            len - 0.018,
            side * (HALL.basinHalf + 0.836 + k * 0.55),
            h * 0.863,
            z + len / 2,
            (chip() - 0.5) * 0.03,
          ),
        );
        z += len;
      }
    }
  for (const sx of [-1, 1])
    for (const pz of PILLAR.zs) {
      for (let i = 0; i < 12; i++) {
        const a = chip() * 6.28;
        const stone = new T.DodecahedronGeometry(0.04 + chip() * 0.19);
        S.push(
          stone
            .scale(1, 0.74, 1.4)
            .rotateY(a)
            .translate(
              sx * PILLAR.x + Math.sin(a) * 1.08,
              HALL.water - 0.04,
              pz + Math.cos(a) * 1.08,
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
    for (const dy of [-0.06, 0.071, 0.123]) {
      I.push(
        new T.TorusGeometry(0.132 + dy * 0.18, 0.012, 6, 14)
          .rotateX(Math.PI / 2)
          .translate(t.x + t.side * 0.2, t.y + dy, t.z),
      );
    }
    for (let j = 0; j < 6; j++) {
      const angle = (j * Math.PI) / 3;
      I.push(
        new T.CylinderGeometry(0.013, 0.011, 0.23, 6).translate(
          t.x + t.side * 0.2 + 0.122 * Math.sin(angle),
          t.y + 0.052,
          t.z + 0.122 * Math.cos(angle),
        ),
      );
    }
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
  const bowl = (r: number) =>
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

  const add = (
    list: T.BufferGeometry[],
    mat: T.MeshStandardMaterial,
    uvScale: number,
    cast = true,
  ) => {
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
  add(S, stone, 1.75);
  add(fluted, stone, 0);
  add(R, rock, 3.2, false);
  add(C, carved, 0);
  add(D, dark, 0, false);
  add(I, iron, 0.5);
  add(W, wood, 0.6);

  // Skylight: a bright rough opening in the vault.
  const sky = new T.Mesh(
    new T.CircleGeometry(SKYLIGHT.radius * 1.9, 32),
    new T.MeshBasicMaterial({ color: new T.Color(0.55, 0.54, 0.485) }),
  );
  sky.rotation.x = Math.PI / 2;
  sky.position.set(SKYLIGHT.x, HALL.naveCeiling + 0.45, SKYLIGHT.z);
  group.add(sky);

  return {
    group,
    torches: TORCHES.map((t) => ({
      x: t.x + t.side * 0.2,
      y: t.y + 0.15,
      z: t.z,
    })),
    braziers,
    shrineFires,
  };
}
