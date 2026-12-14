import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { dressPlayer } from "./wardrobe.js";
import { ridingHelmet } from "./helmet.js";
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

// Contact points in the forward-facing character rig, before its half turn
// into vehicle space. Left/right limbs mirror the first coordinate.
const ridingPoses = {
  bike: {
    seat: [0, 0.896, -0.182],
    lean: 0.36,
    neck: -0.28,
    foot: [0.211, 0.406, -0.129],
    wrist: [0.289, 1.078, 0.283],
  },
  bicycle: {
    seat: [0, 1.008, -0.218],
    lean: 0.39,
    neck: -0.3,
    wrist: [0.265, 1.104, 0.207],
  },
  scooter: {
    seat: [0, 0.896, -0.171],
    lean: 0.225,
    neck: -0.17,
    foot: [0.126, 0.337, 0.036],
    wrist: [0.289, 1.012, 0.232],
  },
  auto: {
    seat: [0, 1.049, 0.24],
    lean: 0.13,
    neck: -0.09,
    foot: [0.195, 0.66, 0.63],
    wrist: [0.24, 1.19, 0.66],
  },
};

export function mountRider(model, textiles, pose = "bike") {
  const contacts = ridingPoses[pose];
  const auto = pose === "auto",
    bicycle = pose === "bicycle",
    movingBars = bicycle || pose === "scooter";
  const arms = [],
    legs = [];
  const body = clone(model.scene);
  dressPlayer(body, textiles);
  const bone = (n) => body.getObjectByName(n);
  const x = new V(1, 0, 0);
  const hips = bone("Hips");
  body.position.copy(new V(...contacts.seat).sub(at(hips)));
  rotate(bone("Spine"), new Q().setFromAxisAngle(x, contacts.lean));
  rotate(bone("Neck"), new Q().setFromAxisAngle(x, contacts.neck));
  for (const side of [-1, 1]) {
    const get = (n) => bone((side === 1 ? "Left" : "Right") + n);
    const mirrored = ([x, y, z]) => new V(side * x, y, z);
    const boot = get("Foot"),
      hand = get("Hand");
    const footQ = boot.getWorldQuaternion(new Q());
    if (bicycle) {
      const thigh = get("UpLeg"),
        shin = get("Leg");
      legs.push({
        thigh,
        shin,
        boot,
        side,
        thighRest: thigh.quaternion.clone(),
        shinRest: shin.quaternion.clone(),
        footQ,
      });
    } else {
      limb(
        get("UpLeg"),
        get("Leg"),
        boot,
        mirrored(contacts.foot),
        new V(side * 0.235, 0, 1),
      );
      rotate(boot, footQ.multiply(boot.getWorldQuaternion(new Q()).invert()));
    }
    const wrist = mirrored(contacts.wrist);
    const bend = new V(side * 0.55, -1, -0.33);
    const arm = get("Arm"),
      elbow = get("ForeArm");
    limb(arm, elbow, hand, wrist, bend.clone());
    const finger = get("HandMiddle1");
    if (!auto && finger)
      aim(
        hand,
        finger,
        wrist
          .clone()
          .add(
            new V(0, movingBars ? -0.042 : -0.038, movingBars ? 0.108 : 0.11),
          ),
      );
    if (movingBars) {
      // Curl the fingers down over the grips and back under the levers.
      for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
        const [base, mid, tip] = [1, 2, 3].map((i) => get("Hand" + f + i));
        if (!tip) continue;
        aim(base, mid, at(base).add(new V(0, -1, 0.32)));
        aim(mid, tip, at(mid).add(new V(0, -0.6, -1)));
      }
      const facing = new Q().setFromAxisAngle(new V(0, 1, 0), Math.PI);
      arms.push({
        arm,
        elbow,
        hand,
        bend,
        upperRest: arm.quaternion.clone(),
        lowerRest: elbow.quaternion.clone(),
        wrist: wrist.applyQuaternion(facing),
        grip: facing.multiply(hand.getWorldQuaternion(new Q())),
      });
    }
  }
  const rider = new T.Group();
  const helmet = auto || bicycle ? null : ridingHelmet();
  if (bicycle) {
    const scale = body.scale.clone();
    rider.userData.pedal = (crank) => {
      const facing = rider.getWorldQuaternion(new Q());
      for (const {
        thigh,
        shin,
        boot,
        side,
        thighRest,
        shinRest,
        footQ,
      } of legs) {
        // The ball of the foot rests over the spindle. Solve in world
        // space so a banked frame carries the rider and pedals together.
        const pedal = crank.getObjectByName(
          side === 1 ? "Left pedal" : "Right pedal",
        );
        const target = pedal.localToWorld(new V(0, 0.107, 0.066));
        thigh.quaternion.copy(thighRest);
        shin.quaternion.copy(shinRest);
        const bend = new V(side * 0.16, 0, 1).applyQuaternion(facing);
        // Solve with rigid links in the unscaled rig. Mira's wardrobe
        // stretches the horizontal axes, which would change the link lengths.
        body.worldToLocal(target);
        body.scale.setScalar(1);
        limb(thigh, shin, boot, body.localToWorld(target), bend);
        boot.quaternion
          .copy(shin.getWorldQuaternion(new Q()).invert())
          .multiply(facing)
          .multiply(footQ)
          .normalize();
        body.scale.copy(scale);
      }
    };
  }
  if (movingBars) {
    // The controls rotate with the fork. Keep both palms attached while
    // the elbows bend independently, including at full steering lock.
    const spine = bone("Spine"),
      head = bone("Head");
    const rest = spine.quaternion.clone();
    const parent = spine.parent.getWorldQuaternion(new Q()).normalize();
    const inverse = parent.clone().invert();
    rider.userData.followFork = (fork) => {
      // Bring the outside shoulder forward on tight turns. Apply the bend
      // in the original rider frame so vehicle heading and lean cancel out.
      const turn = fork.rotation.y;
      const twist = new Q().setFromEuler(
        new T.Euler(0.52 * Math.abs(turn), 0.55 * turn, 0, "YXZ"),
      );
      spine.quaternion
        .copy(inverse)
        .multiply(twist)
        .multiply(parent)
        .multiply(rest);
      if (helmet) {
        helmet.quaternion.copy(twist);
        helmet.position
          .set(0, 0.083, 0.033)
          .applyQuaternion(twist)
          .add(rider.worldToLocal(at(head)));
      }
      const facing = rider.getWorldQuaternion(new Q());
      const steering = fork.getWorldQuaternion(new Q());
      for (const {
        arm,
        elbow,
        hand,
        bend,
        wrist,
        grip,
        upperRest,
        lowerRest,
      } of arms) {
        // Start from the fitted pose each time to avoid accumulating error
        // on rigs with non-uniform scale.
        arm.quaternion.copy(upperRest);
        elbow.quaternion.copy(lowerRest);
        const target = fork.localToWorld(wrist.clone().sub(fork.position));
        limb(arm, elbow, hand, target, bend.clone().applyQuaternion(facing));
        hand.quaternion
          .copy(elbow.getWorldQuaternion(new Q()).invert())
          .multiply(steering)
          .multiply(grip)
          .normalize();
      }
    };
  }
  rider.name = "Rider";
  rider.add(body);
  if (helmet) {
    const helmetPos = at(bone("Head")).add(new V(0, 0.083, 0.033));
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
