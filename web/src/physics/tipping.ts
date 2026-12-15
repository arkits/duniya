// Two-wheelers stand on their tyres (or a stand) and fall over when shoved.
//
// tipOver(root, side, shove)  start a fall. side > 0 tips toward the body's
//                             local +X (right), shove (m/s) is how hard the
//                             hit was. Returns true if this starts a fall.
// righten(root)               stand it back up (the player picks it up).
//
// The fall is a rigid body coming down on its bars and pegs (solver.ts,
// hull.ts). State lives in root.userData.tip:
//   { side, angle, rate, down }   angle from upright (rad); rate is how fast
//                                 it starts; down once it lies still.

import type { Vehicle } from "../types/vehicles.ts";

const COM = 0.55; // m: centre-of-mass height of a bike
export const TIP_SIDE = 0.55; // m/s sideways kick that knocks a bike over
export const TIP_ANY = 2.8; // m/s kick in any direction
// A rider has a foot down and the bars in hand: it takes a real blow, not
// a nudge in a queue, to put a ridden bike on the ground.
export const RIDDEN_SIDE = 2.4;
export const RIDDEN_ANY = 4.5;

export function tipOver(root: Vehicle, side: number, shove: number) {
  const u = root.userData;
  if (u.tip) return false;
  u.tip = {
    side: side < 0 ? -1 : 1,
    angle: 0.02,
    rate: Math.min(5, 0.5 + (0.45 * Math.abs(shove)) / COM),
    down: false,
  };
  return true;
}

export function righten(root: Vehicle) {
  delete root.userData.tip;
  root.rotation.z = 0;
}
