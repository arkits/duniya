// The hand that sounds the horn. One timer says how far the press has gone,
// and every rig poses itself from it: the palm on the pad in a cabin
// (vehicles/cabin.ts) and behind the wheel as seen from outside (driver.ts),
// the thumb on the button of a handlebar (rider.ts).
//
//   const horn = createHornPress()
//   horn.press(seconds)            when it sounds, for as long as it does
//   horn.update(dt)                once a frame, 0..1 in horn.amount
import * as T from "three";
import { at, rotate } from "./limb.ts";

const REACH = 0.11, // s from the rim to the pad
  RETURN = 0.26,
  LIFT = 0.3, // how far the hand comes off for a second press
  TAP = 0.07; // s up, and as long again back down

export function createHornPress() {
  let reach = 0, // 0 at rest, 1 on the pad
    hold = 0, // s left to lean on it
    tap = Infinity; // s since it was pressed again
  return {
    get amount() {
      const lift = tap < 2 * TAP ? Math.sin((Math.PI * tap) / (2 * TAP)) : 0;
      return T.MathUtils.smoothstep(reach, 0, 1) * (1 - LIFT * lift);
    },
    press(seconds: number) {
      if (reach > 0.8) tap = 0;
      hold = REACH + Math.max(0.12, seconds - REACH - RETURN / 2);
    },
    update(dt: number) {
      tap += dt;
      hold -= dt;
      reach = T.MathUtils.clamp(
        reach + (hold > 0 ? dt / REACH : -dt / RETURN),
        0,
        1,
      );
    },
    /** Out of the vehicle: nothing left to let go of. */
    reset() {
      reach = hold = 0;
      tap = Infinity;
    },
  };
}

const V = T.Vector3;
const basis = (along: T.Vector3, across: T.Vector3) => {
  const x = across.clone().projectOnPlane(along).normalize();
  return new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(x, along, x.clone().cross(along)),
  );
};
/**
 * Turn an open right hand flat onto a horn pad.
 * @param middle the knuckle of its middle finger
 * @param index the knuckles at either edge of the palm
 * @param wheel orientation of the steering wheel, +Z to the driver
 * @returns the wrist's offset from the middle of the pad
 */
export function palmOnPad(
  hand: T.Object3D,
  middle: T.Object3D,
  [index, pinky]: T.Object3D[],
  wheel: T.Quaternion,
) {
  // Fingers up and towards the middle of the car, thumb side leading.
  const up = new V(-0.42, 1, 0).normalize().applyQuaternion(wheel);
  const right = new V(1, 0.42, 0).normalize().applyQuaternion(wheel);
  const along = at(middle).sub(at(hand)).normalize();
  const across = at(pinky).sub(at(index));
  rotate(hand, basis(up, right).multiply(basis(along, across).invert()));
  const length = at(middle).distanceTo(at(hand));
  return up
    .multiplyScalar(-0.62 * length)
    .add(new V(0, 0, 0.03).applyQuaternion(wheel));
}
