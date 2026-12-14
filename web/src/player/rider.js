import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { dressPlayer } from "./wardrobe.js";
import { BACKPACK } from "./rider-gear.js";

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

// Charcoal riding backpack: body, front pocket, zips, shoulder straps.
function backpack() {
  const g = new T.Group(),
    { w, h, d } = BACKPACK;
  const fabric = new T.MeshStandardMaterial({
    color: 0x24262a,
    roughness: 0.86,
  });
  const trim = new T.MeshStandardMaterial({ color: 0x121314, roughness: 0.7 });
  const zip = new T.MeshStandardMaterial({
    color: 0x8a8c8e,
    metalness: 0.8,
    roughness: 0.35,
  });
  const add = (geo, mat, x, y, z) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  // Pack hangs behind the origin (-z is away from the rider's back).
  add(new RoundedBoxGeometry(w, h, d, 4, 0.05), fabric, 0, 0, -d / 2);
  add(
    new RoundedBoxGeometry(w * 0.78, h * 0.42, d * 0.45, 3, 0.035),
    fabric,
    0,
    -h * 0.2,
    -d - d * 0.12,
  );
  add(
    new T.BoxGeometry(w * 0.7, 0.008, 0.008),
    zip,
    0,
    -h * 0.01,
    -d - d * 0.3,
  );
  add(new T.BoxGeometry(w * 0.82, 0.008, 0.008), zip, 0, h * 0.43, -d * 0.62);
  add(
    new RoundedBoxGeometry(0.09, 0.03, 0.03, 2, 0.012),
    trim,
    0,
    h / 2 + 0.012,
    -d * 0.3,
  );
  for (const s of [-1, 1]) {
    // Straps run from the top of the pack over the shoulders.
    const strap = add(
      new T.BoxGeometry(0.055, 0.3, 0.014),
      trim,
      s * w * 0.3,
      h * 0.38,
      0.05,
    );
    strap.rotation.x = -1.05;
    add(
      new T.BoxGeometry(0.05, h * 0.75, 0.012),
      trim,
      s * w * 0.32,
      -h * 0.05,
      0.004,
    );
    add(
      new T.BoxGeometry(0.03, 0.06, 0.012),
      zip,
      s * w * 0.32,
      -h * 0.4,
      0.008,
    );
  }
  return g;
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
  const pack = backpack();
  // Rest the pack on the upper back, tilted with the riding lean, then let
  // the chest bone carry it.
  const chest = bone("Spine2");
  pack.position.copy(at(chest)).add(new V(0, BACKPACK.lift, -BACKPACK.back));
  pack.rotation.x = BACKPACK.tilt;
  body.updateMatrixWorld(true);
  chest.attach(pack);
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
