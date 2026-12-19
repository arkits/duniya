// Vehicles down the street: one mesh in place of ten to twenty-five
// (render/stand-in.ts). Wheels stand still in it, at a distance where a spoke
// is thinner than a pixel.
import type * as T from "three";
import { TINTS, bakeStandIn } from "../render/stand-in.ts";
import { lowDetail } from "../render/culling.ts";
import type { Part, StandIn } from "../render/stand-in.ts";
import type { Model } from "../types/people.ts";
import type { Vehicle } from "../types/vehicles.ts";

/** m from the player at which no vehicle can be made out any more. */
export const vehicleSight = () => (lowDetail() ? 260 : 420);

const shape = () =>
  lowDetail()
    ? { triangles: 1200, size: 0.05 }
    : { triangles: 2600, size: 0.03 };

// Needles in the dials. They come and go with whoever looks at them.
const tiny = (o: T.Object3D) => o.userData.fine || o.name.endsWith("Needle");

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
    // Whoever waits for its turn on the road is hidden as a whole.
    if (
      (!o.visible && o !== root) ||
      o.name === "Rider" ||
      o.userData.groundShadow
    )
      return;
    if (o.userData.bullock || o.isSkinnedMesh || o.isInstancedMesh)
      plain = false;
    if (o.isMesh && !tiny(o)) {
      if (Array.isArray(o.material)) plain = false;
      parts.push({ mesh: o, matrix: inverse.clone().multiply(o.matrixWorld) });
    }
    for (const child of o.children) walk(child);
  })(root);
  if (!plain) return null;
  if (!templates.has(template)) templates.set(template, templates.size);
  // Two parts may share a paint on one of them and not on another, so each
  // part gets its own where there is room. Otherwise it tells them apart.
  const own = parts.length <= TINTS,
    paints = [...new Set(parts.map(({ mesh }) => mesh.material))],
    looks = own
      ? parts.map(({ mesh }) => mesh.name)
      : parts.map(({ mesh }) => paints.indexOf(mesh.material));
  return bakeStandIn(
    ["vehicle", templates.get(template), own, ...looks].join(),
    parts,
    { ...shape(), own, sight: vehicleSight() },
  );
}
