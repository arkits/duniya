// Bullet damage to vehicle glazing. A first hit stars the pane: a small hole
// with radial and ring cracks frosting the glass around it. More hits near
// the same spot open the hole until the pane falls in. The breakage is a
// shader on a per-vehicle copy of the glass material, so it costs no extra
// geometry and repair() (damage.ts) puts the shared material back.
//
//   isGlass(mesh, material)            true for windscreens and windows
//   glassAt(mesh, materialIndex)       that material, or null
//   holeAt(root, mesh, local)          true if a local point is open air
//   shatter(root, mesh, index, local, normal)
//                                      crack or open the pane at a point in
//                                      the mesh's own space; returns
//                                      "crack" | "break"
//   restoreGlass(root)                 undo all of it

import { Vector3, Vector4 } from "three";
import { patchShader } from "../render/patch-shader.ts";
import type {
  WebGLProgramParametersWithUniforms,
  MeshStandardMaterial,
  Material,
  Object3D,
} from "three";
import type { Vehicle } from "../types/vehicles.ts";

// Material names of the glazing in the GLB vehicles (vehicle-visuals.ts
// gives the same ones their reflections).
const GLASS = new Set(["43545a", "324859", "FleetGlass"]);
const HOLES = 8;

export function isGlass(mesh: Object3D, material: Material) {
  if (!material) return false;
  return (
    GLASS.has(material.name) ||
    mesh.name === "Windows" ||
    /glass|window|windscreen/i.test(material.name ?? "") ||
    (material.transparent &&
      material.opacity < 0.9 &&
      !(material as MeshStandardMaterial).map)
  );
}

export function glassAt(mesh: Object3D, index = 0) {
  const m = Array.isArray(mesh.material)
    ? mesh.material[index ?? 0]
    : mesh.material;
  return isGlass(mesh, m) ? m : null;
}

/** The holes in one pane, shared with its shader. */
interface Cracks {
  holes: Vector4[]; // w: damage, 0..1
  normals: Vector3[];
  count: { value: number };
}
const broken = new WeakMap<
  Vehicle,
  Map<Object3D, { original: Material | Material[]; state: Cracks }>
>();

function crackedCopy(material: Material) {
  const holes = Array.from({ length: HOLES }, () => new Vector4());
  const normals = Array.from({ length: HOLES }, () => new Vector3(0, 0, 1));
  const state = { holes, normals, count: { value: 0 } };
  const copy = material.clone();
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.() ?? "";
  copy.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    renderer: any,
  ) => {
    before?.call(material, shader, renderer);
    shader.uniforms.glassHoles = { value: holes };
    shader.uniforms.glassNormals = { value: normals };
    shader.uniforms.glassCount = state.count;
    shader.vertexShader =
      "varying vec3 vGlass;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvGlass = transformed;",
      ]);
    shader.fragmentShader =
      `uniform vec4 glassHoles[${HOLES}];
uniform vec3 glassNormals[${HOLES}];
uniform int glassCount;
varying vec3 vGlass;
float glassHash(float n){return fract(sin(n)*43758.5453);}
` +
      patchShader(shader.fragmentShader, [
        "#include <color_fragment>",
        `#include <color_fragment>
        float frost = 0.;
        for (int i = 0; i < ${HOLES}; i++) {
          if (i >= glassCount) break;
          vec4 h = glassHoles[i];
          vec3 n = normalize(glassNormals[i]);
          vec3 d = vGlass - h.xyz;
          d -= n * dot(d, n);
          float r = length(d);
          // h.w: 0..1 damage. The open hole grows with it; the frosted web
          // reaches further.
          float hole = 0.006 + 0.5 * h.w * h.w;
          float reach = 0.1 + 0.32 * h.w;
          if (r < hole * (0.8 + 0.4 * glassHash(floor(atan(d.y, d.x + 1e-4) * 9.) + float(i))))
            discard;
          if (r > reach + hole) continue;
          vec3 t = normalize(abs(n.y) < .9 ? cross(n, vec3(0., 1., 0.)) : cross(n, vec3(1., 0., 0.)));
          vec3 b = cross(n, t);
          float a = atan(dot(d, b), dot(d, t));
          float seed = float(i) * 7.31 + h.x * 13.1;
          // Eleven irregular radial cracks...
          float spokes = 11.;
          float cell = floor((a + 3.14159) / 6.28318 * spokes);
          float centre = (cell + .5 + .35 * (glassHash(cell + seed) - .5)) / spokes * 6.28318 - 3.14159;
          float radial = 1. - smoothstep(0., .0035 + r * .012, abs(sin(a - centre)) * r);
          // ...and broken rings between them.
          float ring = fract((r - hole) / (0.022 + 0.05 * h.w) + glassHash(cell + seed + 3.));
          float rings = (1. - smoothstep(0., .07, abs(ring - .5) * 2. - .86)) * step(.4, glassHash(cell * 3. + floor((r - hole) * 40.) + seed));
          float fade = 1. - smoothstep(reach * .45, reach + hole, r);
          float web = max(radial, rings * .7) * fade;
          // Crushed glass right at the rim.
          web = max(web, (1. - smoothstep(hole, hole + .012, r)) * .9);
          frost = max(frost, web);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .9), frost * .85);
        diffuseColor.a = max(diffuseColor.a, frost * .92);
        `,
      ]);
  };
  copy.customProgramCacheKey = () => key + "|glass-damage";
  return { copy, state };
}

function stateOf(root: Vehicle, mesh: Object3D, index: number) {
  let meshes = broken.get(root);
  if (!meshes) broken.set(root, (meshes = new Map()));
  let entry = meshes.get(mesh);
  if (!entry) {
    const original = mesh.material;
    const material = Array.isArray(original) ? original[index ?? 0] : original;
    const { copy, state } = crackedCopy(material);
    if (Array.isArray(original)) {
      const list = original.slice();
      list[index ?? 0] = copy;
      mesh.material = list;
    } else mesh.material = copy;
    entry = { original, state };
    meshes.set(mesh, entry);
  }
  return entry.state;
}

export function holeAt(root: Vehicle, mesh: Object3D, local: Vector3) {
  const state = broken.get(root)?.get(mesh)?.state;
  if (!state) return false;
  for (let i = 0; i < state.count.value; i++) {
    const h = state.holes[i];
    const r = Math.hypot(local.x - h.x, local.y - h.y, local.z - h.z);
    if (r < 0.006 + 0.5 * h.w * h.w) return true;
  }
  return false;
}

export function shatter(
  root: Vehicle,
  mesh: Object3D,
  index: number,
  local: Vector3,
  normal: Vector3,
) {
  const state = stateOf(root, mesh, index);
  const { holes, normals, count } = state;
  // A hit near an earlier one weakens the same star.
  for (let i = 0; i < count.value; i++) {
    const h = holes[i];
    if (Math.hypot(local.x - h.x, local.y - h.y, local.z - h.z) < 0.26) {
      h.w = Math.min(1, h.w + 0.34);
      return h.w > 0.6 ? "break" : "crack";
    }
  }
  const slot =
    count.value < HOLES
      ? count.value++
      : holes.reduce((m, h, i) => (h.w < holes[m].w ? i : m), 0);
  holes[slot].set(local.x, local.y, local.z, 0.12);
  normals[slot].copy(normal);
  return "crack";
}

export function restoreGlass(root: Vehicle) {
  const meshes = broken.get(root);
  if (!meshes) return;
  for (const [mesh, { original }] of meshes) {
    const kept = new Set([original].flat());
    for (const m of [mesh.material].flat()) if (!kept.has(m)) m.dispose();
    mesh.material = original;
  }
  broken.delete(root);
}
