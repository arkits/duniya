// Police presence at Apollo Bunder: a white patrol SUV by the sea-wall
// barricades and constables posted around the plaza. Layout is data; the
// SUV is built from boxes so it maps to a simple kit in another engine.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// [x, z, yaw] in world metres. yaw 0 points the bonnet towards -z.
export const JEEP = [-92.4, -114.5, 0.06];
// Footprint for collisions, [x0, x1, z0, z1].
export const JEEP_RECT = [
  JEEP[0] - 1.0,
  JEEP[0] + 1.0,
  JEEP[1] - 2.2,
  JEEP[1] + 2.2,
];
// Constables: [x, z, facing x, facing z].
export const POSTS = [
  [-95.7, -119.6, -88, -119],
  [-95.5, -122.4, -88, -126],
  [-90.4, -117.6, -85, -122],
  [-89.9, -111.2, -84, -108],
  [-95.8, -131.5, -86, -131],
  [-66.6, -174.2, -70, -165],
  [-92.6, -174.3, -88, -165],
  [-62.2, -144.4, -55, -140],
];

const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);

/** Bolero-style patrol SUV, origin at ground centre, bonnet towards -z. */
export function policeJeep() {
  const S = (o) => new T.MeshStandardMaterial(o);
  const paint = S({ color: 0xf1f1ee, metalness: 0.25, roughness: 0.32 });
  const trim = S({ color: 0x1a1b1d, roughness: 0.7 });
  const glass = S({ color: 0x1b232b, metalness: 0.4, roughness: 0.08 });
  const stripe = S({ color: 0x1f3f8f, roughness: 0.45 });
  const red = S({ color: 0xd2191e, emissive: 0x7a0a0c, roughness: 0.3 });
  const blue = S({ color: 0x1b4fd6, emissive: 0x0a2580, roughness: 0.3 });
  const lamp = S({ color: 0xfff6dc, emissive: 0x6b6150, roughness: 0.2 });
  const tyre = S({ color: 0x151515, roughness: 0.85 });
  const rim = S({ color: 0x8e9396, metalness: 0.7, roughness: 0.35 });
  const g = new T.Group();
  g.name = "Police SUV";
  const parts = new Map();
  const add = (geo, m) => {
    if (!parts.has(m)) parts.set(m, []);
    parts.get(m).push(geo.index ? geo.toNonIndexed() : geo);
  };
  // Body: boxy lower tub, upright cabin, short bonnet.
  add(box(1.76, 0.78, 4.12, 0, 0.84, 0.05), paint);
  add(box(1.72, 0.66, 2.75, 0, 1.56, 0.52), paint);
  add(box(1.7, 0.1, 1.15, 0, 1.25, -1.38), paint);
  // Glass: windscreen, side windows, rear window.
  add(box(1.56, 0.6, 0.04, 0, 1.55, -0.86), glass);
  for (const s of [-1, 1]) {
    add(box(0.02, 0.48, 1.05, s * 0.87, 1.6, -0.28), glass);
    add(box(0.02, 0.48, 1.25, s * 0.87, 1.6, 1.02), glass);
    add(box(0.03, 0.12, 4.0, s * 0.885, 0.96, 0.05), stripe);
    add(box(0.05, 0.9, 0.08, s * 0.87, 1.55, 0.38), trim);
    // Wheel arches and wheels.
    for (const z of [-1.28, 1.32]) {
      const t = new T.CylinderGeometry(0.37, 0.37, 0.27, 20).rotateZ(
        Math.PI / 2,
      );
      t.translate(s * 0.76, 0.37, z);
      add(t, tyre);
      const r = new T.CylinderGeometry(0.2, 0.2, 0.29, 12).rotateZ(Math.PI / 2);
      r.translate(s * 0.77, 0.37, z);
      add(r, rim);
      add(box(0.06, 0.12, 0.95, s * 0.9, 0.82, z), trim);
    }
    add(box(0.28, 0.16, 0.04, s * 0.6, 0.98, -2.09), lamp);
    add(box(0.12, 0.24, 0.04, s * 0.78, 1.08, 2.12), red);
  }
  add(box(1.56, 0.56, 0.04, 0, 1.6, 1.9), glass);
  // Grille and bumpers.
  add(box(0.9, 0.3, 0.04, 0, 0.98, -2.1), trim);
  add(box(1.84, 0.2, 0.2, 0, 0.5, -2.12), trim);
  add(box(1.84, 0.2, 0.2, 0, 0.5, 2.16), trim);
  // Spare wheel on the tailgate.
  const spare = new T.CylinderGeometry(0.34, 0.34, 0.24, 18).rotateX(
    Math.PI / 2,
  );
  spare.translate(0, 1.0, 2.3);
  add(spare, tyre);
  // Light bar.
  add(box(1.2, 0.06, 0.26, 0, 1.92, -0.2), trim);
  add(box(0.5, 0.11, 0.22, -0.3, 2.0, -0.2), red);
  add(box(0.5, 0.11, 0.22, 0.3, 2.0, -0.2), blue);
  // One draw call per material.
  for (const [m, list] of parts) {
    const mesh = new T.Mesh(mergeGeometries(list), m);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
