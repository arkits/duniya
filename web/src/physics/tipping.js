// Two-wheelers stand on their tyres (or a stand) and fall over when shoved.
//
// tipOver(root, side, shove)  start a fall. side > 0 tips toward the body's
//                             local +X (right), shove (m/s) is how hard the
//                             hit was. Returns true if this starts a fall.
// stepTip(root, dt)           advance the fall and pose root.rotation.z.
//                             Returns true while still moving.
// righten(root)               stand it back up (the player picks it up).
//
// The roll is an inverted pendulum about the tyre contact line: once past
// upright gravity takes over, it lands on its bars and pegs at REST and
// bounces once if it hit hard. State lives in root.userData.tip:
//   { side, angle, rate, down }   down once it lies still.

import { G } from "./rigid.js";

const COM = 0.55; // m: centre-of-mass height of a bike
const INERTIA = 1.35; // pivot inertia over m * COM² (spread-out mass)
export const REST = 1.3; // rad: lying on the bars and footpegs
export const TIP_SIDE = 0.55; // m/s sideways kick that knocks a bike over
export const TIP_ANY = 2.8; // m/s kick in any direction
// A rider has a foot down and the bars in hand: it takes a real blow, not
// a nudge in a queue, to put a ridden bike on the ground.
export const RIDDEN_SIDE = 2.4;
export const RIDDEN_ANY = 4.5;

export function tipOver(root, side, shove) {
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

export function stepTip(root, dt) {
  const t = root.userData.tip;
  if (!t) return false;
  if (!t.down) {
    const n = Math.max(1, Math.ceil(dt / 0.01)),
      h = dt / n;
    for (let i = 0; i < n && !t.down; i++) {
      t.rate += ((G / (INERTIA * COM)) * Math.sin(t.angle) - 0.4 * t.rate) * h;
      t.angle += t.rate * h;
      if (t.angle >= REST) {
        t.angle = REST;
        if (t.rate > 1.6) t.rate *= -0.24;
        else {
          t.rate = 0;
          t.down = true;
        }
      } else if (t.angle < 0.02) {
        t.angle = 0.02;
        t.rate = Math.abs(t.rate);
      }
    }
  }
  // Positive rotation.z lifts the right side, so falling right is negative.
  root.rotation.z = -t.side * t.angle;
  return !t.down;
}

export function righten(root) {
  delete root.userData.tip;
  root.rotation.z = 0;
}
