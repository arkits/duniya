import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dressPlayer } from "./wardrobe.js";

const V = T.Vector3,
  Q = T.Quaternion;
const at = (o) => o.getWorldPosition(new V());
function rotate(bone, q) {
  const parent = bone.parent.getWorldQuaternion(new Q());
  bone.quaternion.premultiply(
    parent.clone().invert().multiply(q).multiply(parent),
  );
}
function aim(bone, child, goal) {
  const src = at(bone);
  rotate(
    bone,
    new Q().setFromUnitVectors(
      at(child).sub(src).normalize(),
      goal.clone().sub(src).normalize(),
    ),
  );
}

// Solve each two-link chain in the plane defined by the target and the bend
// direction. The boot and wrist contacts stay fixed across the two body sizes.
function limb(a, b, c, target, bend) {
  const start = at(a);
  const l = at(b).distanceTo(start),
    r = at(c).distanceTo(at(b));
  const axis = target.clone().sub(start);
  const d = T.MathUtils.clamp(
    axis.length(),
    Math.abs(l - r) + 0.001,
    l + r - 0.001,
  );
  axis.normalize();
  const h = (l * l + d * d - r * r) / (2 * d);
  const mid = bend
    .addScaledVector(axis, -axis.dot(bend))
    .normalize()
    .multiplyScalar(Math.sqrt(Math.max(0, l * l - h * h)))
    .addScaledVector(axis, h)
    .add(start);
  aim(a, b, mid);
  aim(b, c, target);
}

export function mountRider(model, textiles) {
  const body = clone(model.scene);
  dressPlayer(body, textiles);
  const bone = (n) => body.getObjectByName(n);
  const x = new V(1, 0, 0);
  const hips = bone("Hips");
  body.position.copy(new V(0, 0.896, -0.182).sub(at(hips)));
  rotate(bone("Spine"), new Q().setFromAxisAngle(x, 0.36));
  rotate(bone("Neck"), new Q().setFromAxisAngle(x, -0.28));
  for (const side of [-1, 1]) {
    const get = (n) => bone((side === 1 ? "Left" : "Right") + n);
    const boot = get("Foot"),
      hand = get("Hand");
    const footQ = boot.getWorldQuaternion(new Q());
    limb(
      get("UpLeg"),
      get("Leg"),
      boot,
      new V(side * 0.211, 0.406, -0.129),
      new V(side * 0.235, 0, 1),
    );
    rotate(boot, footQ.multiply(boot.getWorldQuaternion(new Q()).invert()));
    limb(
      get("Arm"),
      get("ForeArm"),
      hand,
      new V(side * 0.289, 1.078, 0.283),
      new V(side * 0.55, -1, -0.33),
    );
    const finger = get("HandMiddle1");
    if (finger) aim(hand, finger, new V(side * 0.289, 1.04, 0.393));
  }
  const helmetPos = at(bone("Head")).add(new V(0, 0.083, 0.033));
  const helmet = new T.Group();
  helmet.position.copy(helmetPos);
  for (const [color, size, y, z, metal, rough] of [
    [0x1c1e22, [0.146, 0.162, 0.159], 0, 0, 0.31, 0.24],
    [0x141416, [0.143, 0.053, 0.155], -0.079, 0.01, 0.16, 0.64],
    [0x29333a, [0.146, 0.078, 0.114], 0.001, 0.075, 0.79, 0.09],
    [0x99978b, [0.147, 0.008, 0.158], -0.03, 0.003, 0.45, 0.29],
  ]) {
    const m = new T.Mesh(
      new T.SphereGeometry(1, 36, 22),
      new T.MeshStandardMaterial({ color, metalness: metal, roughness: rough }),
    );
    m.scale.set(...size);
    m.position.set(0, y, z);
    helmet.add(m);
  }
  const rider = new T.Group();
  rider.add(body, helmet);
  rider.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  rider.rotation.y = Math.PI;
  return rider;
}
