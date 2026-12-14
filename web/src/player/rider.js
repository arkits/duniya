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

// Cross sections of a full-face shell. The chin projects forward and down,
// while the rear rim rises behind the neck to clear the collar in a lean.
// Coordinates are millimetres relative to the centre of the rider's head.
function ridingHelmet() {
  const helmet = new T.Group();
  helmet.name = "Road helmet";
  function band(name, rings, color, metalness, roughness, arc = Math.PI) {
    const xyz = [],
      index = [];
    const steps = 48;
    rings.forEach(([y, width, depth, shift, drop], row) => {
      for (let i = 0; i <= steps; i++) {
        const a = ((2 * i) / steps - 1) * arc,
          forward = Math.cos(a);
        xyz.push(
          (width * Math.sin(a)) / 1000,
          (y - drop * forward) / 1000,
          (shift + depth * forward) / 1000,
        );
        if (!row || !i) continue;
        const b = row * (steps + 1) + i,
          a0 = b - steps - 2;
        index.push(a0, a0 + 1, b, a0, b, b - 1);
      }
    });
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new T.Mesh(
      g,
      new T.MeshStandardMaterial({ color, metalness, roughness }),
    );
    mesh.name = name;
    helmet.add(mesh);
  }
  band(
    "Shell",
    [
      [-126, 69, 84, 25, 23],
      [-122, 105, 133, 26, 24],
      [-113, 122, 150, 25, 24],
      [-88, 136, 166, 20, 17],
      [-60, 140, 173, 17, 10],
      [-40, 143, 167, 9, 5],
      [5, 145, 164, 3, 0],
      [55, 137, 151, -3, 0],
      [83, 123, 136, -5, 0],
      [115, 97, 108, -8, 0],
      [138, 67, 78, -8, 0],
      [152, 37, 44, -8, 0],
      [157, 0, 0, -8, 0],
    ],
    0x27292c,
    0.26,
    0.26,
  );
  band(
    "Visor seal",
    [
      [-48, 146, 176, 11, 6],
      [-40, 147, 174, 11, 4],
      [38, 147, 163, 0, 0],
      [48, 143, 158, -2, 0],
    ],
    0x101114,
    0.12,
    0.56,
    1.39,
  );
  band(
    "Smoked visor",
    [
      [-42, 148, 178, 11, 5],
      [-14, 150, 176, 7, 2],
      [20, 149, 170, 2, 0],
      [43, 146, 164, -1, 0],
    ],
    0x405667,
    0.63,
    0.14,
    1.36,
  );
  band(
    "Reflector",
    [
      [-83, 139, 170, 19, 16],
      [-78, 140, 171, 19, 15],
    ],
    0xcaae80,
    0.38,
    0.29,
  );
  band(
    "Neck roll",
    [
      [-139, 80, 98, 25, 23],
      [-124, 115, 141, 25, 24],
      [-117, 119, 149, 25, 24],
    ],
    0x161619,
    0.05,
    0.72,
  );
  return helmet;
}

export function mountRider(model, textiles, auto = false) {
  const body = clone(model.scene);
  dressPlayer(body, textiles);
  const bone = (n) => body.getObjectByName(n);
  const x = new V(1, 0, 0);
  const hips = bone("Hips");
  body.position.copy(
    new V(0, auto ? 1.049 : 0.896, auto ? 0.24 : -0.182).sub(at(hips)),
  );
  rotate(bone("Spine"), new Q().setFromAxisAngle(x, auto ? 0.13 : 0.36));
  rotate(bone("Neck"), new Q().setFromAxisAngle(x, auto ? -0.09 : -0.28));
  for (const side of [-1, 1]) {
    const get = (n) => bone((side === 1 ? "Left" : "Right") + n);
    const boot = get("Foot"),
      hand = get("Hand");
    const footQ = boot.getWorldQuaternion(new Q());
    limb(
      get("UpLeg"),
      get("Leg"),
      boot,
      auto
        ? new V(side * 0.195, 0.66, 0.63)
        : new V(side * 0.211, 0.406, -0.129),
      new V(side * 0.235, 0, 1),
    );
    rotate(boot, footQ.multiply(boot.getWorldQuaternion(new Q()).invert()));
    limb(
      get("Arm"),
      get("ForeArm"),
      hand,
      auto ? new V(side * 0.24, 1.19, 0.66) : new V(side * 0.289, 1.078, 0.283),
      new V(side * 0.55, -1, -0.33),
    );
    const finger = get("HandMiddle1");
    if (!auto && finger) aim(hand, finger, new V(side * 0.289, 1.04, 0.393));
  }
  const rider = new T.Group();
  rider.name = "Rider";
  rider.add(body);
  if (!auto) {
    const helmetPos = at(bone("Head")).add(new V(0, 0.083, 0.033));
    const helmet = ridingHelmet();
    helmet.position.copy(helmetPos);
    const pack = backpack();
    // Rest the pack on the upper back, tilted with the riding lean, then let
    // the chest bone carry it.
    const chest = bone("Spine2");
    pack.position.copy(at(chest)).add(new V(0, BACKPACK.lift, -BACKPACK.back));
    pack.rotation.x = BACKPACK.tilt;
    body.updateMatrixWorld(true);
    chest.attach(pack);
    rider.add(helmet);
    body.getObjectByName("Kabir_Strands")?.removeFromParent();
  }
  rider.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  rider.rotation.y = Math.PI;
  return rider;
}
