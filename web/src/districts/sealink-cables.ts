// Anti-aliased stay cables for the Sea Link.
//
// Each cable is drawn as a camera-facing ribbon expanded in the vertex shader.
// The ribbon is never narrower than ~1 px; when the real diameter is thinner
// than that, coverage goes into alpha instead (the "phone wire" technique), so
// distant stays resolve as faint continuous lines instead of shimmering.
//
//   const mesh = createCableMesh(cables, material)
//   cables: [{ a: [x, y, z], b: [x, y, z], r, sag }]  (metres, world space)
//   material: MeshStandardMaterial (onBeforeCompile is chained)
// Also used for Fort's overhead street wires (world.ts). Where many meshes
// share one material, as the streamed map's street wires do, patch it once:
//
//   const look = cableLook(material)
//   const mesh = cableMesh(cableGeometry(cables), look)
import { bufferSize } from "../render/buffer-size.ts";
import * as T from "three";
import { patchShader } from "../render/patch-shader.ts";

const SEGMENTS = 8;

/** Point on a cable at t in [0, 1] with a parabolic sag (metres at mid-span). */
export function cablePoint(
  c: { a: number[]; b: number[]; r: number; sag: number },
  t: number,
) {
  const s = 4 * t * (1 - t) * (c.sag ?? 0);
  return [
    c.a[0] + (c.b[0] - c.a[0]) * t,
    c.a[1] + (c.b[1] - c.a[1]) * t - s,
    c.a[2] + (c.b[2] - c.a[2]) * t,
  ];
}

export function cableGeometry(
  cables: { a: number[]; b: number[]; r: number; sag: number }[],
) {
  const pos = [],
    end = [],
    side = [],
    rad = [],
    along = [],
    idx = [];
  for (const c of cables) {
    for (let k = 0; k < SEGMENTS; k++) {
      const t0 = k / SEGMENTS,
        t1 = (k + 1) / SEGMENTS,
        p0 = cablePoint(c, t0),
        p1 = cablePoint(c, t1),
        s = pos.length / 3;
      // Four vertices: (p0,-1) (p0,+1) (p1,-1) (p1,+1). Each knows the other
      // end of its segment so the shader can build the ribbon direction.
      for (const [p, q, t] of [
        [p0, p1, t0],
        [p1, p0, t1],
      ] as const)
        for (const sd of [-1, 1]) {
          pos.push(...p);
          end.push(...q);
          side.push(p === p0 ? sd : -sd);
          rad.push(c.r);
          along.push(t);
        }
      idx.push(s, s + 2, s + 1, s + 1, s + 2, s + 3);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("aEnd", new T.Float32BufferAttribute(end, 3));
  g.setAttribute("aSide", new T.Float32BufferAttribute(side, 1));
  g.setAttribute("aRadius", new T.Float32BufferAttribute(rad, 1));
  g.setAttribute("aAlong", new T.Float32BufferAttribute(along, 1));
  // Unused by the shader, but without normals three.js forces flat shading.
  g.setAttribute(
    "normal",
    new T.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3),
  );
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function createCableMesh(
  cables: { a: number[]; b: number[]; r: number; sag: number }[],
  material: T.MeshStandardMaterial,
) {
  return cableMesh(cableGeometry(cables), cableLook(material));
}

/** Patch a material, and make the depth material, for cable meshes to share. */
export function cableLook(material: T.MeshStandardMaterial) {
  const res = { value: new T.Vector2(1920, 1080) };
  const prev = material.onBeforeCompile,
    // Asked for now: by default it is the text of onBeforeCompile, which is
    // about to be the same for every cable.
    prevKey = material.customProgramCacheKey();
  material.transparent = true;
  material.onBeforeCompile = (sh, r) => {
    prev?.(sh, r);
    sh.uniforms.cableRes = res;
    sh.vertexShader = patchShader(
      sh.vertexShader,
      [
        "void main() {",
        `attribute vec3 aEnd;
attribute float aSide;
attribute float aRadius;
attribute float aAlong;
uniform vec2 cableRes;
varying float vCableAlpha;
varying float vAlong;
void main() {`,
      ],
      [
        "#include <project_vertex>",
        `vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec4 mvEnd = modelViewMatrix * vec4(aEnd, 1.0);
  vec3 cAxis = normalize(mvEnd.xyz - mvPosition.xyz);
  vec3 cEye = normalize(-mvPosition.xyz);
  vec3 cSide = normalize(cross(cAxis, cEye));
  // World-space size of one pixel at this depth.
  float cPix = max(-mvPosition.z, 0.05) * 2.0 / (projectionMatrix[1][1] * cableRes.y);
  float cW = max(aRadius, cPix * 0.75);
  vCableAlpha = aRadius / cW;
  vAlong = aAlong;
  mvPosition.xyz += cSide * aSide * cW;
  vNormal = normalize(cSide * aSide + cEye * 0.45);
  gl_Position = projectionMatrix * mvPosition;`,
      ],
    );
    sh.fragmentShader = patchShader(
      sh.fragmentShader,
      [
        "void main() {",
        "varying float vCableAlpha;\nvarying float vAlong;\nvoid main() {",
      ],
      [
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
  diffuseColor.a *= clamp(vCableAlpha, 0.0, 1.0);
  // Grime collects towards the lower anchors.
  diffuseColor.rgb *= mix(0.78, 1.0, smoothstep(0.0, 0.25, vAlong));`,
      ],
    );
  };
  // Keep the chained shader's key so differently patched materials (the Sea
  // Link's hazy stays, Fort's street wires) never share a program.
  material.customProgramCacheKey = () => "cable|" + prevKey;
  // Shadows: same ribbon, at least 6 cm wide, facing the light.
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    sh.vertexShader = patchShader(
      sh.vertexShader,
      [
        "void main() {",
        "attribute vec3 aEnd;\nattribute float aSide;\nattribute float aRadius;\nvoid main() {",
      ],
      [
        "#include <project_vertex>",
        `vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec4 mvEnd = modelViewMatrix * vec4(aEnd, 1.0);
  vec3 cSide = normalize(cross(normalize(mvEnd.xyz - mvPosition.xyz), vec3(0.0, 0.0, 1.0)));
  mvPosition.xyz += cSide * aSide * max(aRadius, 0.06);
  gl_Position = projectionMatrix * mvPosition;`,
      ],
    );
  };
  depth.customProgramCacheKey = () => "sealink-cable-depth";
  return { material, depth, res };
}
export type CableLook = ReturnType<typeof cableLook>;

export function cableMesh(
  geometry: T.BufferGeometry,
  { material, depth, res }: CableLook,
) {
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.onBeforeRender = (renderer) => bufferSize(renderer, res.value);
  return mesh;
}
