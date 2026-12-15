// Sculpt in the front elevation of the 2000 x 1125 concept. The waterline
// is 950, and horizontal offsets are measured from its centreline.
import * as T from "three";
import { patch, mesh } from "../temple/sculpt.js";
import { patchShader } from "../../render/patch-shader.ts";
/** @returns {Vec3} */
export const point = (x, y, z = 0) => [x, 950 - y, z];

export function joint(parent, name, x, y, z) {
  const pivot = new T.Group(),
    parts = new T.Group();
  pivot.name = name;
  pivot.position.set(...point(x, y, z));
  parts.position.copy(pivot.position).negate();
  pivot.add(parts);
  parent.add(pivot);
  return { pivot, parts };
}

// Smooth rings, each specified by height in the concept, lateral centre,
// depth and the two radii. Optional deformation shapes anatomical landmarks.
export function loft(parent, material, sections, shape) {
  const profiles = [0, 1, 2, 3, 4].map(
    (i) =>
      new T.SplineCurve(sections.map((row, j) => new T.Vector2(j, row[i]))),
  );
  const g = patch(40, sections.length * 4, (u, v) => {
    const [y, x, z, w, d] = profiles.map((curve) => curve.getPoint(v).y);
    const a = (u - 0.5) * Math.PI * 2;
    const p = [x + w * Math.sin(a), y, z + d * Math.cos(a)];
    return point(...(shape ? shape(...p, a, v) : p));
  });
  mesh(parent, material, g);
}

// Atlas coordinates use a 360-unit square independently of texture resolution.
export function overlay(parent, mat, [x, y, w, h], surface) {
  return mesh(
    parent,
    mat,
    patch(
      48,
      40,
      (u, v) => point(...surface(u, v)),
      (u, v) => [((x + u * w) * 1254) / 360, ((y + v * h) * 1254) / 360],
    ),
  );
}

export function flowing(mat, clock, hair = false) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.motion = clock;
    shader.vertexShader =
      "uniform vec2 motion;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      float t=motion.x;
      float r=${hair ? "smoothstep(25.,165.,abs(position.x))" : "1.-smoothstep(95.,420.,position.y)"};
      float a=position.x*.037+position.y*.025+position.z*.018;
      float f=r*(1.+motion.y*.84);
      transformed.x+=f*(10.*sin(t*2.7+a)+7.*cos(t*2.+position.y*.025)+${hair ? "0." : "21."});
      transformed.z+=f*(12.*sin(t*2.4+a)-motion.y*22.);
      transformed.y+=f*(9.*cos(t*3.2+a)+motion.y*20.);
    `,
      ]);
  };
  mat.customProgramCacheKey = () => (hair ? "simhika-hair" : "simhika-silk");
  return mat;
}
