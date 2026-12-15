import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Open, stackable market tray in a unit box. The cart shelf and the
// stacks outside shops use the same moulding, with different proportions.
function mould() {
  const parts: T.BufferGeometry[] = [];
  const bar = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    shade = 1,
  ) => {
    const g = new T.BoxGeometry(w, h, d).translate(x, y, z);
    const { position, normal } = g.attributes;
    const tones = [];
    for (let i = 0; i < position.count; i++) {
      const v =
        shade * (0.84 + 0.16 * normal.getY(i) + 0.24 * position.getY(i));
      tones.push(v, v, v);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(tones, 3));
    parts.push(g);
  };
  bar(0, -0.455, 0, 0.97, 0.09, 0.97, 0.55);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) bar(s * 0.45, 0, t * 0.45, 0.079, 0.97, 0.079);
    // Three banks of vents below the recessed carrying handles.
    for (let i = 0; i < 4; i++) {
      const y = -0.367 + i * 0.187;
      bar(0, y, s * 0.465, 0.84, 0.128, 0.032);
      bar(s * 0.465, y, 0, 0.032, 0.128, 0.84);
    }
    for (const t of [-1, 1]) {
      bar(t * 0.303, 0.31, s * 0.465, 0.235, 0.15, 0.032);
      bar(s * 0.465, 0.31, t * 0.328, 0.032, 0.15, 0.187);
      bar(t * 0.253, -0.075, s * 0.485, 0.037, 0.769, 0.03, 1.23);
      bar(s * 0.485, -0.075, t * 0.262, 0.03, 0.769, 0.053, 1.23);
    }
    bar(0, 0.429, s * 0.465, 1, 0.142, 0.07, 1.17);
    bar(s * 0.465, 0.429, 0, 0.07, 0.142, 0.86, 1.17);
  }
  return mergeGeometries(parts);
}
export const crate = mould();
export const cratePlastic = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.61,
});
