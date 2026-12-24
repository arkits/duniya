// Cheaper shadows for the fleet. A vehicle is 9 to 27 meshes with their own
// materials, and each one used to be drawn again into both sun cascades.
// Shadow maps only need positions, so every template gets a single merged
// silhouette that casts for all of its body parts. It steps aside near the
// camera once the bodywork has changed shape (worse than a dent, or something
// has come off), everywhere if the vehicle rolls over, and returns on repair.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { reduceDetail } from "../render/culling.ts";
import { simplifyLater } from "../render/reduced.ts";
import type { Model } from "../types/people.ts";
import type { Vehicle, VehicleData } from "../types/vehicles.ts";

// Never coloured: the culling hook keeps it out of the camera and mirror.
// Transparent so that measuring and shooting code skips it like a decal.
const silhouetteMaterial = new T.MeshBasicMaterial({
  transparent: true,
  side: T.DoubleSide,
});
const silhouettes = new Map<Model, Map<number, T.BufferGeometry>>(); // template -> geometry
const contacts = new Map<string, T.BufferGeometry>(); // signature -> geometry

// Parts that turn on their own keep their own shadow.
const articulated = (o: Vehicle, bike: boolean) =>
  o.userData.bullock ||
  o.name === "TractorSteering" ||
  o.name === "LoaderSteering" ||
  o.name === "AutoSteering" ||
  o.name === "Fork" ||
  o.name === "Crank" ||
  o.name === "Stand" ||
  o.name === "Rider" ||
  (bike && o.name.startsWith("Wheel"));

const heavy = ({ index, attributes }: T.BufferGeometry) =>
  (index ?? attributes.position).count > 1800;

function bodyParts(root: Vehicle) {
  const parts = [];
  (function walk(o) {
    if (!o.visible || (o !== root && articulated(o, !!root.userData.bike)))
      return;
    if (
      o.isMesh &&
      o.castShadow &&
      !o.isSkinnedMesh &&
      !o.isInstancedMesh &&
      !o.userData.groundShadow
    )
      parts.push(o);
    for (const c of o.children) walk(c);
  })(root);
  return parts;
}

function silhouette(root: Vehicle, parts: Vehicle[]) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const pieces = parts.map((o) => {
    const position = o.geometry.attributes.position;
    // Decoded to floats: templates mix quantized and plain attributes.
    const array = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      array[i * 3] = position.getX(i);
      array[i * 3 + 1] = position.getY(i);
      array[i * 3 + 2] = position.getZ(i);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(array, 3));
    const { index } = o.geometry;
    g.setIndex(
      index
        ? Array.from(index.array)
        : Array.from({ length: position.count }, (_, i) => i),
    );
    return g.applyMatrix4(
      new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld),
    );
  });
  // Welded by position alone, so panel edges and UV seams collapse together.
  const g = mergeGeometries(pieces);
  simplifyLater(g, { ratio: 0.12, error: 0.02, welded: true }, (index) =>
    g.setIndex(index),
  );
  return g;
}

/**
 * Pure: whether only a dent or two tells a vehicle from a new one.
 * @param most wear of any side, of 1 for one caved in
 */
export function intact({ parts, panels }: VehicleData, most = 0.5) {
  if (!parts) return true;
  const { front, rear, left, right, roof, wheels } = parts;
  if (Math.max(front, rear, left, right, roof) > most) return false;
  if (wheels.some((wheel) => wheel.lost)) return false;
  for (const key in panels) if (panels[key].state !== "on") return false;
  return true;
}

/**
 * Give `root` a merged caster. Vehicles cloned from the same `template` with
 * the same visible parts share its geometry.
 * @returns call once a frame while the vehicle is drawn
 */
export function castAsOne(root: Vehicle, template: Model): () => void {
  root.traverse((o) => {
    if (o.isMesh && !o.userData.groundShadow && heavy(o.geometry))
      reduceDetail(o);
  });
  const parts = bodyParts(root);
  if (parts.length < 2) return () => {};
  if (!silhouettes.has(template)) silhouettes.set(template, new Map());
  const shared = silhouettes.get(template)!;
  if (!shared.has(parts.length))
    shared.set(parts.length, silhouette(root, parts));
  const caster = new T.Mesh(shared.get(parts.length), silhouetteMaterial);
  caster.name = "Silhouette";
  caster.castShadow = true;
  caster.userData.shadowOnly = caster.userData.groundShadow = true;
  root.add(caster);
  let reach: "all" | "far" | "none" | null = null; // of the silhouette
  const update = () => {
    const { roll, rollBody, tip } = root.userData;
    const now =
      roll || rollBody || tip ? "none" : intact(root.userData) ? "all" : "far";
    if (now === reach) return;
    reach = now;
    caster.castShadow = now !== "none";
    caster.userData.farOnly = now === "far";
    for (const o of parts) {
      o.userData.shadowedBy = now === "all";
      o.userData.nearOnly = now === "far";
    }
  };
  update();
  return update;
}

/** Fold a vehicle's contact decals, which share a material, into one mesh. */
export function mergeContacts(root: Vehicle) {
  const decals = root.children.filter((o) => o.userData.groundShadow);
  if (decals.length < 2) return;
  const key = decals
    .map(({ position: p, geometry: { parameters: g } }) =>
      [p.x, p.y, p.z, g.width, g.height].map((v) => v.toFixed(4)).join(),
    )
    .join("|");
  if (!contacts.has(key))
    contacts.set(
      key,
      mergeGeometries(
        decals.map((o) => {
          o.updateMatrix();
          return o.geometry.clone().applyMatrix4(o.matrix);
        }),
      ),
    );
  const [first] = decals;
  const merged = new T.Mesh(contacts.get(key), first.material);
  merged.userData.groundShadow = true;
  merged.receiveShadow = first.receiveShadow;
  root.remove(...decals);
  root.add(merged);
}
