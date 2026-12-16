// The large silhouettes and both sides of the advertising survive coarsening.
// One shared box model, one material and one instance batch per occupied tile.
import * as T from "three";
import type { Tile } from "../../types/open-world.ts";
import type { Point } from "../../types/vehicles.ts";
import { settler } from "../settle.ts";

const FENCE = 1,
  NET = 2,
  AD = 3;
export const skylineShader = {
  pars: "varying vec3 vFinish,vLocal,vPanel;",
  vertex: `
    vFinish=instanceColor;
    vPanel=vec3(uv,normal.z);
    vLocal=(instanceMatrix*vec4(transformed,1.)).xyz;`,
  color: `
    float finish=floor(vFinish.r*.5+.001);
    vec3 paint=vFinish-vec3(finish*2.,0.,0.);
    vec2 p=vLocal.xz+vLocal.y*vec2(.41,.86);
    float age=oNoise(p*1.7);
    if(finish>=${AD}.&&abs(vPanel.z)>.5){
      float id=mod(finish-${AD}.+(vPanel.z<0.?5.:0.),12.);
      vec2 cell=vec2(mod(id,3.),3.-floor(id/3.));
      vec2 q=(cell+.012+.976*vPanel.xy)/vec2(3.,4.);
      paint=texture2D(hoardings,q).rgb;
      totalEmissiveRadiance+=paint*.32;
    }else if(finish==${FENCE}.){
      float ribs=sin(6.2832*84.*vPanel.x);
      paint*=.83+.17*ribs*(1.-smoothstep(.002,.006,fwidth(vPanel.x)));
      if(vPanel.y>.87)paint=mix(vec3(.032),vec3(.92,.52,.04),step(.5,fract(vPanel.x*27.+vPanel.y*5.)));
    }else if(finish==${NET}.){
      vec2 q=vPanel.xy;
      float fold=q.x*42.+.9*sin(q.y*13.+q.x*5.);
      paint*=.8+.13*sin(fold)+.09*sin(fold*3.3);
      vec2 seam=abs(fract(q*vec2(3.,6.))-.5);
      paint*=.7+.3*smoothstep(.0,.035,min(seam.x,seam.y));
      // Small openings in the safety mesh resolve to solid fabric at distance.
      vec2 weave=q*vec2(98.,230.);
      if(max(fwidth(weave).x,fwidth(weave).y)<.5 && length(fract(weave)-.5)<.29)discard;
    }
    diffuseColor.rgb=paint*(.84+.28*age);`,
};

const steel = 0x3c4144,
  iron = 0x62696a,
  concrete = 0xb3a998,
  rust = 0x8a4d2c;
const SLAB = 0.38; // m, the thickness of a floor plate
const up = new T.Vector3(0, 1, 0);
type Frame = Point & { yaw: number };
type Vec = [number, number, number];

export function createSkyline(material: T.Material) {
  const cube = new T.BoxGeometry();
  return (tile: Tile, fine: boolean) => {
    if (!tile.skyline) return null;
    const { boards, towers, sites } = tile.skyline;
    const matrices: number[] = [],
      colours: number[] = [];
    const base = new T.Matrix4(),
      matrix = new T.Matrix4(),
      offset = new T.Vector3(),
      rotation = new T.Quaternion(),
      size = new T.Vector3(),
      colour = new T.Color();
    const placed = settler();
    const origin = (p: Frame) => {
      placed.reset();
      base.makeRotationY(p.yaw).setPosition(p.x - tile.ox, p.y, p.z - tile.oz);
    };
    function add(tint: number, finish = 0) {
      matrix.premultiply(base).toArray(matrices, matrices.length);
      colour.setHex(tint);
      colours.push(colour.r + finish * 2, colour.g, colour.b);
    }
    function box(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      tint: number,
      finish = 0,
    ) {
      [x, y, z, w, h, d] = placed.add([x, y, z, w, h, d]);
      matrix.makeScale(w, h, d).setPosition(x, y, z);
      add(tint, finish);
    }
    function beam([x, y, z]: Vec, [u, v, w]: Vec, r: number, tint: number) {
      size.set(u - x, v - y, w - z);
      const length = size.length();
      rotation.setFromUnitVectors(up, size.normalize());
      offset.set((x + u) / 2, (y + v) / 2, (z + w) / 2);
      matrix.compose(offset, rotation, size.set(r, length, r));
      add(tint);
    }

    for (const b of boards) {
      origin(b);
      const { width: w, lift: y } = b,
        h = w * 0.59;
      box(0, y + h / 2, 0, w + 0.32, h + 0.32, 0.6, steel);
      box(0, y + h / 2, 0, w, h, 0.68, steel, AD + b.ad);
      box(0, y - 0.38, 0, w * 0.97, 0.37, 1.25, steel);
      for (const s of [-1, 1]) {
        const x = s * w * 0.31;
        if (!b.roof) box(x, -0.36, 0, 1.35, 2.28, 1.75, concrete);
        box(x, y / 2, 0, 0.52, y, 0.72, steel);
        if (!fine) continue;
        for (const side of [-1, 1]) {
          box(x + side * 0.54, y / 2, 0, 0.12, y, 0.74, iron);
          beam([x, 0.45, 0], [x + side * w * 0.16, y - 0.45, 0], 0.13, steel);
        }
        // Catwalk and three lamps on each face.
        box(0, y - 0.63, s * 0.74, w, 0.09, 0.86, iron);
        for (const u of [-0.39, 0, 0.39]) {
          box(w * u, y + h + 0.22, s * 0.53, 0.1, 0.13, 1.28, steel);
          box(w * u, y + h + 0.16, s * 1.17, 0.81, 0.27, 0.34, steel);
          box(w * u, y + h + 0.02, s * 1.17, 0.68, 0.04, 0.24, 0xf5e4b1);
        }
      }
      if (fine) {
        const n = Math.ceil(y / 0.39);
        for (let k = 0; k < n; k++)
          box(-w * 0.31, (y * (k + 0.5)) / n, 0.43, 1.18, 0.052, 0.07, iron);
      }
    }

    for (const t of towers) {
      origin(t);
      box(0, -0.31, 0, 5.8, 2.4, 5.8, concrete);
      // Four tapered legs, braced on all faces, narrowing above the waist.
      const tiers = fine ? 10 : 5;
      for (let j = 0; j < tiers; j++) {
        const a = (j * 42) / tiers,
          b = ((j + 1) * 42) / tiers;
        const radius = (h: number) => 0.24 + 2.28 * (1 - h / 42) ** 1.42;
        const u = radius(a),
          v = radius(b);
        for (const s of [-1, 1]) {
          for (const r of [-1, 1]) {
            beam([s * u, a, r * u], [s * v, b, r * v], 0.19, iron);
            if (fine || s === 1)
              beam([s * u, a, r * u], [-s * v, b, r * v], 0.095, steel);
            if (fine || r === 1)
              beam([s * u, a, r * u], [s * v, b, -r * v], 0.095, steel);
          }
          if (fine) {
            box(0, b, s * v, 2 * v, 0.12, 0.12, iron);
            box(s * v, b, 0, 0.12, 0.12, 2 * v, iron);
          }
        }
      }
      for (let j = 0; j < 3; j++) {
        const y = 29 + 5 * j,
          w = [5.6, 4.6, 3.4][j];
        box(0, y, 0, w * 2 + 0.45, 0.24, 0.47, iron);
        for (const s of [-1, 1]) {
          const x = s * w;
          beam([0, y + 2.5, 0], [x, y, 0], 0.14, iron);
          box(x, y - 0.86, 0, 0.25, 1.72, 0.25, 0x273638);
          if (fine)
            for (let k = 0; k < 6; k++)
              box(x, y - 0.3 - k * 0.23, 0, 0.39, 0.09, 0.39, 0x52726b);
          const q = t.next;
          if (!q) continue;
          // Transform the next crossarm into this tower's frame. Its heading
          // and ground elevation can both change, even across a tile seam.
          const dx = q.x - t.x + x * q.cos,
            dz = q.z - t.z - x * q.sin;
          const endX = dx * t.cos - dz * t.sin,
            endZ = dx * t.sin + dz * t.cos;
          const n = fine ? 12 : 6,
            sag = Math.hypot(dx, dz) * 0.026;
          let prev: Vec = [x, y - 1.7, 0];
          for (let k = 1; k <= n; k++) {
            const f = k / n;
            const point: Vec = [
              x + (endX - x) * f,
              y - 1.7 + f * (q.y - t.y) - 4 * sag * f * (1 - f),
              endZ * f,
            ];
            beam(prev, point, fine ? 0.074 : 0.12, 0x242627);
            prev = point;
          }
        }
      }
    }

    for (const b of sites) {
      origin(b);
      const { w, d, h } = b,
        seed = b.tint!;
      const floors = Math.round(h / 3.35),
        step = h / floors;
      const cement = [0xafa794, 0xa59f95, 0xbdb5ab][seed % 3];
      // Fenced site follows the existing solid plot. Beyond it the lift
      // core and open floor plates let the sky show through the frame. It stops
      // under the first floor plate, whose edges lie in the same planes: any
      // overlap would flicker between concrete and stripes.
      const foot = -3.15,
        fence = step - SLAB;
      box(
        0,
        (foot + fence) / 2,
        0,
        w,
        fence - foot,
        d,
        [0x266c83, 0x63797a, 0x2c526e][seed % 3],
        FENCE,
      );
      box(-w * 0.12, h / 2, -d * 0.12, w * 0.27, h + 2.3, d * 0.29, 0x80786b);
      for (let j = 1; j <= floors; j++)
        box(
          0,
          j * step - SLAB / 2,
          0,
          w,
          SLAB,
          d,
          j % 3 === 0 ? concrete : cement,
        );
      const nx = Math.ceil(w / 4.8),
        nz = Math.ceil(d / 4.8);
      for (let i = 0; i <= nx; i++)
        for (let j = 0; j <= nz; j++) {
          if (i && j && i !== nx && j !== nz) continue;
          const x = (w - 1.25) * (i / nx - 0.5),
            z = (d - 1.25) * (j / nz - 0.5);
          box(x, h / 2, z, 0.58, h, 0.58, cement);
          if (fine) {
            const length = 1.1 + ((i + j + seed) % 4) * 0.5;
            box(x, h + length / 2, z, 0.38, length, 0.38, cement);
            for (const s of [-1, 1])
              box(x + s * 0.13, h + length + 0.42, z, 0.05, 1.15, 0.05, rust);
          }
        }
      // Woven safety screens, partly infilled bays and fresh shuttering.
      const side = seed % 2 ? 1 : -1,
        green = [0x15846b, 0x28756b, 0x297983, 0x367259][seed % 4];
      const drop =
        step * Math.max(2, Math.floor(floors * (0.37 + 0.15 * (seed % 5))));
      const span = w * (0.18 + 0.07 * (seed % 4));
      box(
        side * (w * 0.44 - span * 0.5),
        h - drop * 0.5 - 0.65,
        d / 2 + 0.05,
        span,
        drop,
        0.12,
        green,
        NET,
      );
      if (seed % 3)
        box(-side * w * 0.5, h * 0.72, 0, 0.12, h * 0.38, d * 0.94, green, NET);
      box(0, h - 0.38, 0, w + 0.82, 0.32, d + 0.82, 0x997043);
      if (h >= 29 && w >= 19 && seed % 3 === 1) {
        // Climbing crane on the lift core, with the jib over the work deck.
        const yellow = 0xe5a11d,
          x = -w * 0.12,
          z = -d * 0.12,
          top = h + 10;
        const start = -w * 0.45,
          end = w * 0.48;
        for (const s of [-1, 1]) {
          for (const q of [-1, 1])
            box(x + s * 0.69, h + 5, z + q * 0.69, 0.17, 10, 0.17, yellow);
          beam([x + s * 0.69, top, z], [x, top + 3.6, z], 0.21, yellow);
          beam(
            [x, top + 3.6, z],
            [s > 0 ? end : start, top + 1, z],
            0.08,
            steel,
          );
          box(
            (start + end) / 2,
            top + 0.5 + s * 0.5,
            z,
            end - start,
            0.17,
            1.55,
            yellow,
          );
          if (fine)
            for (let k = 0; k < 6; k++) {
              const y = h + k * 1.6,
                u = k % 2 ? 0.69 : -0.69;
              beam(
                [x - u, y, z + s * 0.69],
                [x + u, y + 1.6, z + s * 0.69],
                0.12,
                yellow,
              );
              beam(
                [x + s * 0.69, y, z - u],
                [x + s * 0.69, y + 1.6, z + u],
                0.12,
                yellow,
              );
            }
        }
        for (let k = 0; k < 14; k++) {
          const step = (end - start) / 14;
          beam(
            [start + k * step, top + (k % 2), z],
            [start + (k + 1) * step, top + ((k + 1) % 2), z],
            0.13,
            yellow,
          );
        }
        box(start + 1, top - 0.27, z, 2, 1.75, 1.86, iron);
        box(x + 1.4, top - 0.57, z, 1.45, 1.65, 1.34, 0x283e48);
        box(x + 1.4, top - 1.35, z, 1.65, 0.35, 1.54, yellow);
        box(end * 0.76, top - 2.75, z, 0.066, 5.5, 0.066, steel);
        box(end * 0.76, top - 5.5, z, 0.52, 0.65, 0.52, yellow);
      }
      if (!fine) continue;
      box(0, 1.51, d / 2 + 0.05, w * 0.38, 3.02, 0.11, 0x535b5d, FENCE);
      for (const s of [-1, 1]) {
        box(s * w * 0.19, 1.58, d / 2 + 0.16, 0.15, 3.16, 0.22, steel);
        for (let j = 1; j < floors * 0.48; j++) {
          box(
            -side * w * 0.19,
            (j + 0.5) * step,
            s * (d / 2 - 0.83),
            w * 0.45,
            step - 0.33,
            0.28,
            0x995c42,
          );
          box(
            0,
            j * step + 0.78,
            s * (d / 2 - 0.34),
            w - 0.6,
            0.08,
            0.09,
            0xe5a033,
          );
        }
        box(0, h + 0.89, s * (d / 2 - 0.18), w, 0.12, 0.11, 0xe9a128);
        for (let j = 0; j <= nx; j++)
          box(
            (j / nx - 0.5) * (w - 0.45),
            h + 0.46,
            s * (d / 2 - 0.18),
            0.09,
            0.95,
            0.09,
            steel,
          );
      }
    }
    if (!colours.length) return null;
    const mesh = new T.InstancedMesh(cube, material, colours.length / 3);
    mesh.instanceMatrix.array.set(matrices);
    mesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(colours),
      3,
    );
    mesh.name = "skyline";
    mesh.castShadow = fine;
    mesh.receiveShadow = true;
    return mesh;
  };
}
