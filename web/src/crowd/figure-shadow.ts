// One shadow per person. A commuter is six to eight skinned meshes plus a hat,
// and each was drawn again into every sun shadow map. As with the vehicles
// (vehicles/shadow-proxy.ts), a merged copy on the same bones casts for all of
// them. People wearing the same pieces share its geometry.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { simplifyLater } from "../render/reduced.ts";

// Never coloured: the culling hook keeps it out of the camera and mirror.
// Transparent so that measuring and shooting code skips it like a decal.
const material = new T.MeshBasicMaterial({ transparent: true });
const shared = new Map<string, T.BufferGeometry>(); // pieces -> geometry

type Attribute = T.BufferAttribute | T.InterleavedBufferAttribute;

/** Decoded floats: the pieces mix quantized and plain attributes. */
export function plain(a: Attribute, size: number) {
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++)
    for (let j = 0; j < size; j++) out[i * size + j] = a.getComponent(i, j);
  return out;
}

/** Some pieces have a plainer shape for shadows and for far away. */
export const shapeOf = (mesh: T.Object3D): T.BufferGeometry =>
  mesh.userData.simple ?? mesh.geometry;

export const boneOver = (o: T.Object3D | null, root: T.Object3D) => {
  while (o && o !== root && !o.isBone) o = o.parent;
  return o?.isBone ? o : null;
};

/**
 * Give a dressed figure a single merged shadow caster.
 * @param fitted whether the depth material widens this mesh to the person's
 *   build (attribute `fitted` is 1 there)
 * @param depth the caster's depth material
 * @returns the caster, or null when there is nothing to merge
 */
export function castFigureAsOne(
  root: T.Object3D,
  fitted: (mesh: T.Object3D) => boolean,
  depth: T.Material,
): T.SkinnedMesh | null {
  const skins: T.SkinnedMesh[] = [],
    worn: { mesh: T.Object3D; bone: T.Object3D }[] = [];
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.castShadow) return;
    if (o.isSkinnedMesh) {
      skins.push(o as T.SkinnedMesh);
      return;
    }
    const bone = boneOver(o.parent, root);
    if (bone) worn.push({ mesh: o, bone });
  });
  const [first] = skins;
  // All on the same bones, or their indices mean different things.
  if (
    !first ||
    skins.some(
      (o) =>
        o.skeleton !== first.skeleton || !o.bindMatrix.equals(first.bindMatrix),
    )
  )
    return null;
  const { skeleton, bindMatrix } = first,
    hats = worn.filter(({ bone }) => skeleton.bones.includes(bone as T.Bone)),
    parts = [...skins, ...hats.map((h) => h.mesh)];
  if (parts.length < 2) return null;

  const key = parts.map((o) => shapeOf(o).uuid).join();
  let geometry = shared.get(key);
  if (!geometry) {
    root.updateWorldMatrix(true, true);
    geometry = mergeGeometries([
      ...skins.map((o) => piece(o, fitted(o) ? 1 : 0)),
      ...hats.map(({ mesh, bone }) => hat(mesh, bone, skeleton, bindMatrix)),
    ]);
    const merged = geometry;
    simplifyLater(merged, { ratio: 0.2, error: 0.008, welded: true }, (index) =>
      merged.setIndex(index),
    );
    shared.set(key, geometry);
  }

  const caster = new T.SkinnedMesh(geometry, material);
  caster.name = "Figure shadow";
  caster.position.copy(first.position);
  caster.quaternion.copy(first.quaternion);
  caster.scale.copy(first.scale);
  caster.bind(skeleton, bindMatrix);
  caster.castShadow = true;
  caster.customDepthMaterial = depth;
  caster.userData.shadowOnly = caster.userData.groundShadow = true;
  // Wide enough for someone knocked flat (see cullGroup in main.ts).
  caster.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 4);
  first.parent!.add(caster);
  for (const o of parts) o.userData.shadowedBy = true;
  // The culling hook reads that, and is only asked about culled meshes. A pose
  // leaves the sphere around its bind pose, so nothing else may cull a skin.
  for (const o of skins) o.frustumCulled = o.userData.always = true;
  return caster;
}

function assemble(
  source: T.BufferGeometry,
  position: Float32Array,
  joints: Uint16Array,
  weights: Float32Array,
  fitted: number,
) {
  const g = new T.BufferGeometry(),
    count = position.length / 3;
  g.setAttribute("position", new T.BufferAttribute(position, 3));
  g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
  g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
  g.setAttribute(
    "fitted",
    new T.BufferAttribute(new Float32Array(count).fill(fitted), 1),
  );
  g.setIndex(
    source.index
      ? Array.from(source.index.array)
      : Array.from({ length: count }, (_, i) => i),
  );
  return g;
}

function piece(mesh: T.SkinnedMesh, fitted: number) {
  const geometry = shapeOf(mesh);
  const { position, skinIndex, skinWeight } = geometry.attributes;
  return assemble(
    geometry,
    plain(position, 3),
    Uint16Array.from(plain(skinIndex, 4)),
    plain(skinWeight, 4),
    fitted,
  );
}

// Hats and glasses hang from the head: the same place, as skin on that bone.
function hat(
  mesh: T.Object3D,
  bone: T.Object3D,
  skeleton: T.Skeleton,
  bindMatrix: T.Matrix4,
) {
  const at = skeleton.bones.indexOf(bone as T.Bone),
    { position } = mesh.geometry.attributes,
    points = new T.BufferAttribute(plain(position, 3), 3);
  points.applyMatrix4(
    bindMatrix
      .clone()
      .invert()
      .multiply(skeleton.boneInverses[at].clone().invert())
      .multiply(bone.matrixWorld.clone().invert())
      .multiply(mesh.matrixWorld),
  );
  const joints = new Uint16Array(position.count * 4),
    weights = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    joints[i * 4] = at;
    weights[i * 4] = 1;
  }
  return assemble(
    mesh.geometry,
    points.array as Float32Array,
    joints,
    weights,
    0,
  );
}
