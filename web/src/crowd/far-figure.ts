// Fort's commuters from across the street: one skinned mesh in place of eight
// or nine (render/stand-in.ts), on the same bones, so nobody misses a step.
import * as T from "three";
import { bakeStandIn } from "../render/stand-in.ts";
import type { Part, StandIn } from "../render/stand-in.ts";
import {
  dressStandIn,
  fade,
  fitMaterial,
  shownOn,
} from "./commuter-wardrobe.ts";
import { boneOver, plain, shapeOf } from "./figure-shadow.ts";

const SHAPE = { triangles: 1800, size: 0.015 };

/** Call once they are dressed and carry what they carry. */
export async function farFigure(root: T.Object3D): Promise<StandIn | null> {
  const caster = root.getObjectByName("Figure shadow") as T.SkinnedMesh;
  if (!caster) return null;
  const { skeleton, bindMatrix } = caster,
    parts: Part[] = [];
  root.updateWorldMatrix(true, true);
  root.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh === caster || mesh.userData.groundShadow) return;
    if (mesh.isSkinnedMesh) parts.push(skin(mesh as T.SkinnedMesh));
    else {
      const bone = boneOver(mesh.parent, root) ?? holding(mesh, root),
        at = skeleton.bones.indexOf(bone as T.Bone);
      if (at >= 0) parts.push(carried(mesh, at, skeleton, bindMatrix));
    }
  });
  const key = parts
    .map(
      ({ mesh, geometry = mesh.geometry }) =>
        geometry.uuid + (mesh.material.map?.uuid ?? ""),
    )
    .join();
  return bakeStandIn(key, parts, SHAPE, (geometry, material) => {
    const figure = new T.SkinnedMesh(geometry, material),
      compile = material.onBeforeCompile;
    material.onBeforeCompile = (s, renderer) => {
      compile.call(material, s, renderer);
      dressStandIn(s, root.userData.looks);
      fade(s);
    };
    material.customProgramCacheKey = () => "stand-in-figure";
    fitMaterial(material, root.userData.build, true);
    figure.bind(skeleton, bindMatrix);
    // Its own matrix moves it off its bones, which are in world space. three
    // would cancel that out.
    figure.bindMatrixInverse.identity();
    figure.updateMatrixWorld = T.Object3D.prototype.updateMatrixWorld;
    figure.customDepthMaterial = caster.customDepthMaterial;
    return figure;
  });
}

/** The hand a shopping bag follows, though it does not hang from it. */
const holding = (mesh: T.Object3D, root: T.Object3D) =>
  mesh.name === "Market shopping"
    ? root.getObjectByName(
        (mesh.position.x > 0 ? "Left" : "Right") + "HandMiddle1",
      )!
    : null;

// In the formats of figure-shadow.ts: another one takes another pipeline.
const joints = (array: Uint16Array) => new T.BufferAttribute(array, 4);
const weights = (array: Float32Array) => new T.BufferAttribute(array, 4);
const fitted = (count: number, on: boolean) =>
  new T.BufferAttribute(new Float32Array(count).fill(+on), 1);
const shown = (count: number, on: (vertex: number) => number) =>
  new T.BufferAttribute(
    Float32Array.from({ length: count }, (_, i) => on(i)),
    1,
  );

function skin(mesh: T.SkinnedMesh): Part {
  const geometry = shapeOf(mesh),
    { position, skinIndex, skinWeight } = geometry.attributes,
    piece = shownOn(mesh);
  return {
    mesh,
    geometry,
    extra: {
      skinIndex: joints(Uint16Array.from(plain(skinIndex, 4))),
      skinWeight: weights(plain(skinWeight, 4)),
      // The same pieces as the everyday materials widen.
      fitted: fitted(position.count, !!mesh.customDepthMaterial),
      shown: shown(position.count, piece),
    },
    // A shirt lies within a detail of the jacket over it.
    piece,
  };
}

/** A hat or a bag, as skin on the bone it hangs from. */
function carried(
  mesh: T.Object3D,
  bone: number,
  skeleton: T.Skeleton,
  bindMatrix: T.Matrix4,
): Part {
  const { count } = mesh.geometry.attributes.position,
    joint = new Uint16Array(count * 4),
    weight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    joint[i * 4] = bone;
    weight[i * 4] = 1;
  }
  return {
    mesh,
    matrix: bindMatrix
      .clone()
      .invert()
      .multiply(skeleton.boneInverses[bone].clone().invert())
      .multiply(skeleton.bones[bone].matrixWorld.clone().invert())
      .multiply(mesh.matrixWorld),
    extra: {
      skinIndex: joints(joint),
      skinWeight: weights(weight),
      fitted: fitted(count, false),
      shown: shown(count, shownOn(mesh)),
    },
  };
}
