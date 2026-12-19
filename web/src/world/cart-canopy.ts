import * as T from "three";
import { windMaterial } from "../render/breeze.ts";
import { seeThrough } from "../render/see-through.ts";

// One twelfth of a handcart parasol, from the ferrule to the bound hem.
// The roof stretches between straight ribs. Only the unfastened fabric
// moves in a gust, with equal weights at the two edges of each panel.
export function cartCanopy() {
  const position: number[] = [],
    color: number[] = [],
    flex: number[] = [],
    indices: number[] = [];
  const columns = 9;
  const row = (r: number, drop = 0, binding = false) => {
    const start = flex.length;
    for (let k = 0; k < columns; k++) {
      const u = k / (columns - 1);
      const span = Math.sin(u * Math.PI);
      const pleat = Math.sin(5 * u * Math.PI);
      const sag = span * (0.018 * r + 0.035 * Math.sin(Math.PI * r));
      const fold = drop * (0.012 * pleat - 0.009 * span);
      const x = r * u * 0.5 + fold * 0.26;
      const z = r * (1 - u * (1 - Math.cos(Math.PI / 6))) + fold;
      const y = 0.39 * (1 - r) - sag - drop * (0.095 + 0.046 * span);
      position.push(x, y, z);
      const edge = k === 0 || k === columns - 1;
      const shade =
        (edge ? 0.71 : 1) *
        (binding ? 0.48 : drop ? 0.73 + 0.09 * pleat : 1.12 - 0.14 * r);
      color.push(shade, shade, shade);
      flex.push(
        0.012 * span * Math.sin(Math.PI * r) +
          drop * drop * (0.039 + 0.019 * span),
      );
      if (start && k) {
        const i = start + k;
        indices.push(
          i - columns - 1,
          i - 1,
          i,
          i - columns - 1,
          i,
          i - columns,
        );
      }
    }
  };
  for (const r of [0.012, 0.35, 0.73, 0.96, 1]) row(r);
  row(1, 0.1);
  row(1, 0.86);
  row(1, 0.94, true);
  row(1, 1, true);
  const panel = new T.BufferGeometry();
  panel.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  panel.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  panel.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
  panel.setIndex(indices);
  panel.computeVertexNormals();
  const fabric = seeThrough(
    windMaterial(
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.96,
      }),
    ),
  );
  return { panel, fabric };
}

export function canvasDye(index: number, stripe: number) {
  return stripe % 2 ? 0xd9bd88 : [0x954e3a, 0x446474, 0xb27838][index % 3];
}
