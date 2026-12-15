import * as T from "three";
import { windMaterial } from "../render/breeze.ts";
import { AWNING_WALL } from "./shop-layout.ts";

export function canvasMaterial() {
  return windMaterial(
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      roughness: 0.94,
    }),
  );
}

// Sheets are parameterized across the weave, then down from the fixing.
// Bake seam shadows into the cloth and leave the same wind weights on
// edges shared by two panels so they cannot pull apart.
type Stitch = [x: number, y: number, z: number, c: T.Color, flex: number];
function sheet(
  columns: number,
  rows: number[],
  sample: (u: number, v: number) => Stitch,
) {
  const points = [],
    colours = [],
    weights = [],
    triangles = [];
  for (let j = 0; j < rows.length; j++) {
    for (let k = 0; k <= columns; k++) {
      const i = weights.length;
      const [x, y, z, c, w] = sample(k / columns, rows[j]);
      points.push(x, y, z);
      colours.push(c.r, c.g, c.b);
      weights.push(w);
      if (j && k)
        triangles.push(
          i - columns - 2,
          i - 1,
          i,
          i - columns - 2,
          i,
          i - columns - 1,
        );
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  mesh.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
  mesh.setAttribute("flex", new T.Float32BufferAttribute(weights, 1));
  mesh.setIndex(triangles);
  mesh.computeVertexNormals();
  return mesh;
}

export function shopAwnings(
  put: (
    geo: T.BufferGeometry,
    mat: T.Material,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rot?: T.Quaternion | number,
  ) => void,
) {
  const cloth = canvasMaterial();
  const roof = sheet(2, [0, 0.52, 0.94, 1], (u, v) => {
    const sag = Math.sin(Math.PI * v);
    const shade = (u === 0.5 ? 1 : 0.81) * (0.7 + 0.36 * v);
    return [
      u - 0.5,
      -0.039 * sag - 0.009 * sag * Math.sin(u * Math.PI),
      v,
      new T.Color().setScalar(shade),
      0.013 * sag,
    ];
  });
  const hem = sheet(6, [0, 0.18, 0.79, 0.86, 0.91, 1], (u, v) => {
    const scallop = Math.sin(Math.PI * u);
    const fold = Math.sin(3 * Math.PI * u);
    const shade =
      (v === 0.86 ? 1.42 : v === 1 ? 0.49 : 0.78 + 0.11 * fold) *
      (v === 0 ? 0.57 : 1);
    return [
      u - 0.5,
      -v * (0.69 + 0.31 * scallop),
      v * 0.014 * fold,
      new T.Color().setScalar(shade),
      0.052 * v * v * scallop,
    ];
  });
  return (
    a: number,
    b: number,
    yaw: number,
    offset: number,
    {
      pitch,
      depth,
      strips,
      height = AWNING_WALL.height,
    }: {
      pitch: number;
      depth: number;
      strips: { fabric: number; trim: number; drop: number }[];
      height?: number;
    },
  ) => {
    const rotation = new T.Quaternion().setFromEuler(
      new T.Euler(pitch, yaw, 0, "YXZ"),
    );
    const nx = Math.sin(yaw),
      nz = Math.cos(yaw);
    const reach = Math.cos(pitch) * depth;
    const lipY = height - Math.sin(pitch) * depth;
    for (const [i, { fabric, trim, drop }] of strips.entries()) {
      const u = offset + (i - (strips.length - 1) / 2) * 0.32;
      const x = a + nx * AWNING_WALL.offset + nz * u;
      const z = b + nz * AWNING_WALL.offset - nx * u;
      put(roof, cloth, fabric, x, height, z, 0.32, 1, depth, rotation);
      if (drop)
        put(
          hem,
          cloth,
          trim,
          x + nx * reach,
          lipY,
          z + nz * reach,
          0.32,
          drop,
          1,
          yaw,
        );
    }
  };
}

// Pin the upper corners to the line and gather the fabric into uneven
// vertical folds. The bottom border follows the hem as the wind lifts it.
export function hangingCloth() {
  return sheet(
    22,
    [0, 0.055, 0.17, 0.38, 0.62, 0.8, 0.86, 0.887, 0.92, 0.945, 0.982, 1],
    (u, v) => {
      const span = Math.sin(Math.PI * u);
      const phase = u * 7 * Math.PI + 0.75 * Math.sin(u * 12) + 0.9 * v;
      const pleat = Math.sin(phase) + 0.24 * Math.sin(phase * 2.4);
      const hem = 0.027 * Math.sin(u * 6 + 0.85) + 0.009 * pleat;
      const depth = 0.012 + 0.032 * v + 0.021 * span;
      const shade = (0.89 + 0.11 * pleat) * (1 - 0.21 * (1 - v));
      const c = new T.Color().setScalar(shade);
      if (v === 0.86 || v === 0.92 || v === 1) c.multiplyScalar(0.44);
      if (v === 0.887 || v === 0.945) c.multiplyScalar(1.58);
      return [
        (u - 0.5) * (1 - 0.064 * v) + 0.019 * v * pleat,
        -v + 0.044 * span * (v - 1) + hem * v,
        depth * pleat + 0.035 * Math.sin(v * Math.PI),
        c,
        0.145 * v * v + 0.035 * v * span,
      ];
    },
  );
}
