import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { cloneFigure } from "./clone-figure.ts";
import { dressPlayer } from "./wardrobe.ts";
import { createExpression } from "./expression.ts";
import { ridingHelmet } from "./helmet.ts";
import { BACKPACK } from "./rider-gear.ts";

import { at, aim, limb, rotate } from "./limb.ts";
import { palmOnPad } from "./horn-press.ts";
import type { Model } from "../types/people.ts";
const V = T.Vector3,
  Q = T.Quaternion;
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
  const add = (
    geo: T.BufferGeometry,
    mat: T.MeshStandardMaterial,
    x: number,
    y: number,
    z: number,
  ) => {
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
  cruiser: {
    seat: [0, 0.842, -0.236],
    lean: 0.125,
    neck: -0.086,
    foot: [0.218, 0.361, 0.233],
    wrist: [0.328, 1.089, 0.125],
  },
  bike: {
    seat: [0, 0.896, -0.182],
    lean: 0.36,
    neck: -0.28,
    foot: [0.211, 0.406, -0.129],
    wrist: [0.31, 1.116, 0.292],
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
  tractor: {
    seat: [0, 1.312, -0.725],
    lean: 0.165,
    neck: -0.14,
    foot: [0.337, 0.829, -0.202],
    wrist: [0.194, 1.487, -0.341],
  },
  cart: {
    seat: [0, 1.212, -0.296],
    lean: 0.148,
    neck: -0.105,
    foot: [0.228, 0.781, 0.093],
    wrist: [0.138, 1.422, 0.018],
  },
  auto: {
    seat: [0, 0.93, 0.1],
    lean: 0.3,
    neck: -0.24,
    foot: [0.195, 0.69, 0.56],
    wrist: [0.285, 1.232, 0.57],
  },
};

// Where the thumb presses the horn, on the model in vehicle space. It is on
// the left of the bars; a bicycle's bell hangs on the right.
const hornButtons: Partial<Record<string, number[]>> = {
  cruiser: [-0.243, 1.079, -0.172],
  bike: [-0.226, 1.081, -0.347],
  scooter: [-0.225, 1.011, -0.299],
  auto: [-0.238, 1.199, -0.645],
  bicycle: [0.226, 1.091, -0.29],
};

interface Arm {
  arm: T.Object3D | undefined;
  elbow: T.Object3D | undefined;
  hand: T.Object3D | undefined;
  bend: T.Vector3;
  upperRest: T.Quaternion;
  lowerRest: T.Quaternion;
  wrist: T.Vector3;
  grip: T.Quaternion;
}

interface Leg {
  thigh: T.Object3D | undefined;
  shin: T.Object3D | undefined;
  boot: T.Object3D | undefined;
  side: number;
  thighRest: T.Quaternion;
  shinRest: T.Quaternion;
  footQ: T.Quaternion;
}

export function mountRider(
  model: Model,
  pose: keyof typeof ridingPoses = "bike",
) {
  const contacts = ridingPoses[pose];
  const bicycle = pose === "bicycle",
    movingBars = pose !== "tractor" && pose !== "cart";
  const arms: Arm[] = [],
    legs: Leg[] = [];
  const body = cloneFigure(model.scene);
  const character = dressPlayer(body);
  const bone = (n: string) => body.getObjectByName(n);
  const x = new V(1, 0, 0);
  const hips = bone("Hips");
  body.position.copy(new V(...contacts.seat).sub(at(hips)));
  rotate(bone("Spine"), new Q().setFromAxisAngle(x, contacts.lean));
  rotate(bone("Neck"), new Q().setFromAxisAngle(x, contacts.neck));
  for (const side of [-1, 1]) {
    const get = (n: string) => bone((side === 1 ? "Left" : "Right") + n);
    const mirrored = ([x, y, z]: number[]) => new V(side * x, y, z);
    const boot = get("Foot")!,
      hand = get("Hand")!;
    const footQ = boot.getWorldQuaternion(new Q());
    if (bicycle) {
      const thigh = get("UpLeg")!,
        shin = get("Leg")!;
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
        mirrored((contacts as typeof ridingPoses.bike).foot),
        new V(side * 0.235, 0, 1),
      );
      rotate(boot, footQ.multiply(boot.getWorldQuaternion(new Q()).invert()));
    }
    const wrist = mirrored(contacts.wrist);
    const bend = new V(side * 0.55, -1, -0.33);
    const arm = get("Arm")!,
      elbow = get("ForeArm")!;
    limb(arm, elbow, hand, wrist, bend.clone());
    const finger = get("HandMiddle1");
    if (finger)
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
  const helmet =
    pose === "bike" || pose === "scooter" || pose === "cruiser"
      ? ridingHelmet()
      : null;
  if (bicycle) {
    rider.userData.pedal = (crank: T.Object3D) => {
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
        )!;
        const target = pedal.localToWorld(new V(0, 0.107, 0.066));
        thigh!.quaternion.copy(thighRest);
        shin!.quaternion.copy(shinRest);
        const bend = new V(side * 0.16, 0, 1).applyQuaternion(facing);
        limb(thigh, shin, boot, target, bend);
        boot!.quaternion
          .copy(shin!.getWorldQuaternion(new Q()).invert())
          .multiply(facing)
          .multiply(footQ)
          .normalize();
      }
    };
  }
  if (movingBars) {
    // The controls rotate with the fork. Keep both palms attached while
    // the elbows bend independently, including at full steering lock.
    const spine = bone("Spine")!,
      head = bone("Head");
    const rest = spine.quaternion.clone();
    const parent = spine.parent!.getWorldQuaternion(new Q()).normalize();
    const inverse = parent.clone().invert();
    rider.userData.followFork = (fork: T.Object3D) => {
      // Bring the outside shoulder forward on tight turns. Apply the bend
      // in the original rider frame so vehicle heading and lean cancel out.
      // Lean less in an auto, or the collar comes up into the driver's view.
      const turn = fork.rotation.y * (pose === "auto" ? 0.5 : 1);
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
        arm!.quaternion.copy(upperRest);
        elbow!.quaternion.copy(lowerRest);
        const target = fork.localToWorld(wrist.clone().sub(fork.position));
        limb(arm, elbow, hand, target, bend.clone().applyQuaternion(facing));
        hand!.quaternion
          .copy(elbow!.getWorldQuaternion(new Q()).invert())
          .multiply(steering)
          .multiply(grip)
          .normalize();
      }
    };
  }
  rider.name = "Rider";
  rider.add(body);
  const expression = createExpression(body);
  let elapsed = 0;
  let sound: ((press: number) => void) | undefined;
  rider.userData.updateFace = (
    dt: number,
    speed: number,
    steer: number,
    horn = 0,
  ) => {
    elapsed += dt;
    sound?.(horn);
    // Follow the steering with the eyes while keeping the helmet aligned.
    expression(
      elapsed,
      T.MathUtils.smoothstep(Math.abs(speed), 5, 27) * 0.62,
      1,
      T.MathUtils.clamp(steer * 2, -1, 1),
    );
  };
  if (helmet) {
    const helmetPos = at(bone("Head")).add(new V(0, 0.083, 0.033));
    helmet.position.copy(helmetPos);
    const pack = backpack();
    // Rest the pack on the upper back, tilted with the riding lean, then let
    // the chest bone carry it.
    const chest = bone("Spine2")!;
    pack.position.copy(at(chest)).add(new V(0, BACKPACK.lift, -BACKPACK.back));
    pack.rotation.x = BACKPACK.tilt;
    body.updateMatrixWorld(true);
    chest.attach(pack);
    rider.add(helmet);
    // Nothing loose under it, but it is not on yet while getting on.
    const strands = body.getObjectByName(character + "_Strands");
    if (strands) strands.visible = false;
    Object.assign(rider.userData, { helmet, strands });
  }
  rider.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  rider.rotation.y = Math.PI;
  rider.updateMatrixWorld(true);
  sound = hornReach(bone, pose);
  return rider;
}

/** Blends the joints that reach for the horn between their two poses. */
function hornReach(bone: (n: string) => T.Object3D | undefined, pose: string) {
  const button = hornButtons[pose];
  const side = button && button[0] < 0 ? "Left" : "Right";
  const get = (n: string) => bone(side + n)!;
  const thumb = [1, 2, 3].map((i) => get("HandThumb" + i));
  let joints: T.Object3D[];
  let reach: () => void;
  if (button) {
    if (!thumb[2]) return;
    joints = thumb;
    reach = () => {
      const goal = new V(...button);
      const [, b, c] = thumb;
      const length = 0.65 * at(c).distanceTo(at(b));
      const local = at(c)
        .sub(at(b))
        .normalize()
        .applyQuaternion(c.getWorldQuaternion(new Q()).invert());
      const tip = () =>
        local
          .clone()
          .applyQuaternion(c.getWorldQuaternion(new Q()))
          .multiplyScalar(length)
          .add(at(c));
      // Swing the whole thumb over first, then bend it onto the button.
      for (let i = 0; i < 30; i++)
        for (const joint of thumb) {
          const from = at(joint);
          rotate(
            joint,
            new Q().setFromUnitVectors(
              tip().sub(from).normalize(),
              goal.clone().sub(from).normalize(),
            ),
          );
        }
    };
  } else if (pose === "tractor") {
    const [arm, elbow, hand] = ["Arm", "ForeArm", "Hand"].map(get);
    joints = [arm, elbow, hand];
    // The boss of the steering wheel in scripts/fleet/tractor.mjs.
    reach = () => {
      const wheel = new Q().setFromAxisAngle(new V(1, 0, 0), -1.04);
      const pad = new V(0, 0, 0.036)
        .applyQuaternion(wheel)
        .add(new V(0, 1.464, 0.283));
      const wrist = pad.clone();
      for (let i = 0; i < 3; i++) {
        limb(arm, elbow, hand, wrist, new V(0.55, -1, 0.33));
        wrist
          .copy(pad)
          .add(
            palmOnPad(
              hand,
              get("HandMiddle1"),
              [get("HandIndex1"), get("HandPinky1")],
              wheel,
            ),
          );
      }
    };
  } else return;
  const copy = () => joints.map((o) => o.quaternion.clone());
  const rest = copy();
  reach();
  const pressed = copy();
  joints.forEach((o, i) => o.quaternion.copy(rest[i]));
  let last = 0;
  return (press: number) => {
    if (press === last) return;
    last = press;
    joints.forEach((o, i) =>
      o.quaternion.slerpQuaternions(rest[i], pressed[i], press),
    );
  };
}
