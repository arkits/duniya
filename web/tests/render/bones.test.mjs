import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { flattenBones, turnLazily } from "../../src/render/bones.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} is not ${b}`);

test("the angles of a bone follow its quaternion once they are asked for", () => {
  const bone = new T.Bone(),
    plain = new T.Object3D(),
    q = new T.Quaternion().setFromEuler(new T.Euler(0.4, -0.9, 0.2));
  turnLazily(bone);
  for (const o of [bone, plain]) {
    o.quaternion.copy(q);
    o.rotation.y += 0.3;
    o.quaternion.slerp(new T.Quaternion(), 0.25);
    o.rotation.x = 1.1;
  }
  for (const axis of ["x", "y", "z"])
    near(bone.rotation[axis], plain.rotation[axis]);
  for (const axis of ["x", "y", "z", "w"])
    near(bone.quaternion[axis], plain.quaternion[axis]);
  const copy = new T.Euler().copy(bone.rotation);
  near(copy.z, plain.rotation.z);
});

test("turning a bone by its angles turns it at once", () => {
  const bone = new T.Bone();
  turnLazily(bone);
  turnLazily(bone);
  bone.rotation.set(0.1, 0.2, 0.3);
  const q = new T.Quaternion().setFromEuler(new T.Euler(0.1, 0.2, 0.3));
  near(bone.quaternion.angleTo(q), 0);
});

test("bones are flattened as three does it", () => {
  const bones = Array.from({ length: 3 }, (_, i) => {
      const bone = new T.Bone();
      bone.position.set(i, 2 * i, -i);
      bone.rotation.set(0.3 * i, 1 - i, 0.2);
      bone.scale.setScalar(1 + 0.1 * i);
      bone.updateMatrixWorld();
      return bone;
    }),
    skeleton = new T.Skeleton(bones);
  bones.forEach((bone, i) => {
    bone.position.x += 1;
    bone.rotation.y += 0.5 * i;
    bone.updateMatrixWorld();
  });
  flattenBones(skeleton);
  bones.forEach((bone, i) => {
    const want = new T.Matrix4().multiplyMatrices(
      bone.matrixWorld,
      skeleton.boneInverses[i],
    );
    want.elements.forEach((v, k) => near(skeleton.boneMatrices[i * 16 + k], v));
  });
});
