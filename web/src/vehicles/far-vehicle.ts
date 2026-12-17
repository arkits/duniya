// Vehicles down the street: one mesh in place of ten to twenty-five
// (render/stand-in.ts). Wheels stand still in it, at a distance where a spoke
// is thinner than a pixel.
import type * as T from "three";
import { bakeStandIn } from "../render/stand-in.ts";
import type { Part, StandIn } from "../render/stand-in.ts";
import type { Model } from "../types/people.ts";
import type { Vehicle } from "../types/vehicles.ts";

const SHAPE = { triangles: 1200, size: 0.05 };

const templates = new Map<Model, number>(); // template -> number, for the key

/** Whether it still has the shape and parts that farVehicle() baked. */
export function unharmed({ userData: u }: Vehicle) {
  return !(u.parts || u.roll || u.rollBody || u.tip || u.fire);
}

/** Vehicles cloned from the same `template` share their geometry. */
export async function farVehicle(
  root: Vehicle,
  template: Model,
): Promise<StandIn | null> {
  const parts: Part[] = [];
  let plain = true;
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  (function walk(o: T.Object3D) {
    if (!o.visible || o.name === "Rider" || o.userData.groundShadow) return;
    if (o.userData.bullock || o.isSkinnedMesh || o.isInstancedMesh)
      plain = false;
    if (o.isMesh && !o.userData.fine) {
      if (Array.isArray(o.material)) plain = false;
      parts.push({ mesh: o, matrix: inverse.clone().multiply(o.matrixWorld) });
    }
    for (const child of o.children) walk(child);
  })(root);
  if (!plain) return null;
  if (!templates.has(template)) templates.set(template, templates.size);
  // The paints two of them share may differ in number, and so in order.
  const paints = [...new Set(parts.map(({ mesh }) => mesh.material))],
    order = parts.map(({ mesh }) => paints.indexOf(mesh.material));
  return bakeStandIn(
    ["vehicle", templates.get(template), ...order].join(),
    parts,
    SHAPE,
  );
}
