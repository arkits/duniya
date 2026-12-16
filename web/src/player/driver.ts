// The player at the wheel of a car, van or lorry, as seen from outside. One
// rig per character is refitted to each cabin: the eyes go where the driver's
// view (vehicles/cabin.ts) has them, so the head clears every roof, and the
// hands close on the steering wheel of the exterior model.
//
//   const driver = seatDriver(model)
//   driver.userData.fit(cabinFor(car))   before adding it to the car
//   driver.userData.updateFace(dt, speed, steer, horn)
//
// The group is named "Rider" like those of the two-wheelers, which is what
// damage, fire and gunfire look for to leave a person alone.
import * as T from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { dressPlayer } from "./wardrobe.ts";
import { createExpression } from "./expression.ts";
import { steeringWheel } from "../vehicles/cabin-layout.ts";
import { at, aim, curl, limb, rotate } from "./limb.ts";
import { palmOnPad } from "./horn-press.ts";
import type { Model } from "../types/people.ts";
import type { CabinLayout } from "../vehicles/cabin-layout.ts";

const V = T.Vector3,
  Q = T.Quaternion;
const FINGERS = ["Index", "Middle", "Ring", "Pinky", "Thumb"];
const RECLINE = 0.2; // rad
const EYES = [0.09, 0.11] as const; // m above and ahead of the head bone
const REACH = 0.415; // m from the eyes ahead to the steering wheel
const HOLD = 0.3; // rad above the spokes, about ten to two
// Less than the cabin's 1.82, so that both arms still reach at full lock. The
// wheels of the exterior models are fixed and don't give it away.
const TURN = 1.1;
const LOCK = 0.68; // rad of front wheel the arms can follow
const X = new V(1, 0, 0);
const PAD = 0.045, // m the horn pad stands proud of the rim
  CLEAR = 0.08; // m the hand lifts off the rim on its way there

interface Arm {
  side: number; // 1 is the car's right
  upper: T.Object3D;
  fore: T.Object3D;
  hand: T.Object3D;
  fingers: T.Object3D[][];
  /** Axis of each distal bone, which has no fingertip to aim at. */
  tips: T.Vector3[];
  // Where the hand rests on the wheel, in the wheel's own space.
  wrist: T.Vector3;
  grip: T.Quaternion;
}

export function seatDriver(model: Model) {
  const body = clone(model.scene);
  dressPlayer(body);
  const driver = new T.Group();
  driver.name = "Rider";
  driver.rotation.y = Math.PI;
  driver.add(body);
  const bone = (n: string) => body.getObjectByName(n)!;
  const rest = new Map<T.Object3D, T.Quaternion>();
  body.traverse((o) => {
    if (o.isBone) rest.set(o, o.quaternion.clone());
    if (!o.isMesh) return;
    // The car's own shadow covers the cabin.
    o.receiveShadow = true;
    o.frustumCulled = false;
  });
  const arms = [1, -1].map((side): Arm => {
    const get = (n: string) => bone((side === 1 ? "Right" : "Left") + n);
    const fingers = FINGERS.map((f) =>
      [1, 2, 3].map((n) => get("Hand" + f + n)),
    );
    return {
      side,
      upper: get("Arm"),
      fore: get("ForeArm"),
      hand: get("Hand"),
      fingers,
      tips: fingers.map(([, b, c]) =>
        at(c)
          .sub(at(b))
          .normalize()
          .applyQuaternion(c.getWorldQuaternion(new Q()).invert()),
      ),
      wrist: new V(),
      grip: new Q(),
    };
  });
  // The steering wheel, beside the body in the car's space.
  const wheel = new T.Object3D();
  const elbow = (side: number) => new V(side * 0.5, -1, 0.25);

  // Close a hand round the rim: knuckles over the top of it, palm inwards.
  function hold(a: Arm, radius: number, tube: number) {
    const { side, upper, fore, hand, fingers, tips } = a;
    const facing = wheel.quaternion;
    const spoke = new V(
      side * Math.cos(HOLD),
      Math.sin(HOLD),
      0,
    ).applyQuaternion(facing);
    const rim = spoke.clone().multiplyScalar(radius).add(wheel.position);
    const along = new V(
      -side * Math.sin(HOLD),
      Math.cos(HOLD),
      0,
    ).applyQuaternion(facing);
    const forward = new V(0, 0, -1)
      .applyQuaternion(facing)
      .addScaledVector(spoke, -0.3)
      .normalize();
    const palm = along.clone().cross(forward).multiplyScalar(side).normalize();
    const wrist = rim.clone().addScaledVector(forward, -0.09);
    const centre = new V();
    // The palm's offset from the wrist depends on the arm, so settle it.
    for (let i = 0; i < 3; i++) {
      limb(upper, fore, hand, wrist, elbow(side));
      aim(hand, fingers[1][0], at(hand).add(forward));
      const across = at(fingers[0][0])
        .sub(at(fingers[3][0]))
        .projectOnPlane(forward)
        .normalize();
      rotate(
        hand,
        new Q().setFromAxisAngle(
          forward,
          Math.atan2(
            across.clone().cross(along).dot(forward),
            across.dot(along),
          ),
        ),
      );
      centre
        .copy(at(fingers[1][0]))
        .lerp(at(fingers[2][0]), 0.5)
        .addScaledVector(palm, tube + 0.011);
      wrist.add(rim).sub(centre);
    }
    for (const [i, chain] of fingers.entries()) {
      const thumb = i === 4;
      curl(
        chain,
        tips[i],
        centre,
        along,
        tube + (thumb ? 0.019 : 0.009),
        thumb ? forward.clone().negate() : forward,
        thumb ? -0.007 : 0,
      );
    }
    const inverse = facing.clone().invert();
    a.wrist.copy(at(hand)).sub(wheel.position).applyQuaternion(inverse);
    a.grip.copy(inverse).multiply(hand.getWorldQuaternion(new Q()));
  }

  // The right hand leaves the rim for the horn. Its hold on the rim is kept
  // joint by joint, as fitted to the cabin, to come back to.
  const [right] = arms;
  const reach = [right.upper, right.fore, right.hand, ...right.fingers.flat()];
  const holding = reach.map(() => new Q());
  // Where the palm lies on the pad, in the car's space.
  const padWrist = new V(),
    padHand = new Q();
  function reachForHorn() {
    const { upper, fore, hand, fingers } = right;
    reach.forEach((b, i) => holding[i].copy(b.quaternion));
    for (const b of fingers.flat()) b.quaternion.copy(rest.get(b)!);
    const pad = new V(0, 0, PAD)
      .applyQuaternion(wheel.quaternion)
      .add(wheel.position);
    const wrist = pad.clone();
    // The hand turns with the forearm, so settle it.
    for (let i = 0; i < 3; i++) {
      limb(upper, fore, hand, wrist, elbow(1));
      wrist
        .copy(pad)
        .add(
          palmOnPad(
            hand,
            fingers[1][0],
            [fingers[0][0], fingers[3][0]],
            wheel.quaternion,
          ),
        );
    }
    padWrist.copy(wrist);
    hand.getWorldQuaternion(padHand);
    letGo();
  }
  const letGo = () => reach.forEach((b, i) => b.quaternion.copy(holding[i]));

  let held = NaN,
    pressed = 0;
  function fit(layout: CabinLayout) {
    driver.removeFromParent();
    driver.position.set(0, 0, 0);
    for (const [b, q] of rest) b.quaternion.copy(q);
    driver.updateMatrixWorld(true);
    const lean = new Q().setFromAxisAngle(X, RECLINE);
    rotate(bone("Spine"), lean);
    rotate(bone("Neck"), lean.invert());
    const [x, y, z] = layout.eye;
    const [up, ahead] = EYES;
    const { centre, radius, tube, tilt } = steeringWheel(layout);
    // Pull the driver up to a wheel beyond a comfortable reach.
    const slide = Math.max(0, z - REACH - centre[2]);
    const head = at(bone("Head"));
    driver.position.set(x, y - up, z + ahead - slide).sub(head);
    driver.updateMatrixWorld(true);
    for (const side of [1, -1]) {
      const get = (n: string) => bone((side === 1 ? "Right" : "Left") + n);
      const foot = get("Foot");
      const sole = foot.getWorldQuaternion(new Q());
      limb(
        get("UpLeg"),
        get("Leg"),
        foot,
        new V(x + side * 0.12, y - 0.68, z - 0.6),
        new V(side * 0.22, 1, 0),
      );
      // Heels down, toes up on the pedals.
      rotate(
        foot,
        new Q()
          .setFromAxisAngle(X, 0.6)
          .multiply(sole)
          .multiply(foot.getWorldQuaternion(new Q()).invert()),
      );
    }
    wheel.position.fromArray(centre);
    wheel.quaternion.setFromAxisAngle(X, tilt);
    for (const a of arms) hold(a, radius, tube);
    reachForHorn();
    held = pressed = 0;
  }
  // Both hands stay where they are on the rim and go round with it.
  const turned = new Q(),
    frame = new Q(),
    carried = new T.Matrix4(),
    axis = new V(0, 0, 1);
  function steer(angle: number, press: number) {
    const still = Math.abs(angle - held) < 1e-3 && press === pressed;
    if (still || !driver.parent) return;
    if (pressed) letGo();
    held = angle;
    pressed = press;
    const car = driver.parent;
    car.updateWorldMatrix(true, false);
    carried.copy(car.matrixWorld);
    turned.setFromAxisAngle(axis, angle).premultiply(wheel.quaternion);
    car.getWorldQuaternion(frame);
    for (const { side, upper, fore, hand, wrist, grip } of arms) {
      const target = wrist.clone().applyQuaternion(turned).add(wheel.position);
      const palm = turned.clone().multiply(grip);
      if (press && side === 1) {
        // Back over the rim, then down onto the pad.
        target.lerp(padWrist, press);
        target.add(
          axis
            .clone()
            .applyQuaternion(wheel.quaternion)
            .multiplyScalar(CLEAR * Math.sin(Math.PI * press)),
        );
        palm.slerp(padHand, press);
      }
      target.applyMatrix4(carried);
      limb(upper, fore, hand, target, elbow(side).applyQuaternion(frame));
      hand.quaternion
        .copy(fore.getWorldQuaternion(new Q()).invert())
        .multiply(frame)
        .multiply(palm)
        .normalize();
    }
    if (!press) return;
    // The fingers open before the palm arrives.
    for (const b of right.fingers.flat())
      b.quaternion.slerp(rest.get(b)!, Math.min(1, press * 1.6));
  }

  const expression = createExpression(body);
  let elapsed = 0;
  driver.userData.fit = fit;
  driver.userData.updateFace = (
    dt: number,
    _speed: number,
    steering: number,
    horn = 0,
  ) => {
    elapsed += dt;
    steer(T.MathUtils.clamp(steering, -LOCK, LOCK) * TURN, horn);
    expression(elapsed, 0, 1, T.MathUtils.clamp(steering * 2, -1, 1));
  };
  return driver;
}
