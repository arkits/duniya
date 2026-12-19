// How a vehicle stands on the road: its height and pitch from the ground under
// its axles, and what potholes and speed breakers do to that at speed. No
// three.js.
//
//   settleOn(car, height, bumps, dt)   put it on the road after a step of dt
//   settleOn(car, height, bumps)       the same for one that was just put there
//
// An axle is thrown up by a rise and falls back no faster than its springs push
// it. So a fast car flies off the top of a breaker, and clears a pothole that a
// slow one drops into.

import type { RoadBumps } from "../world/road-bumps.ts";
import type { Ride, Vehicle } from "../types/vehicles.ts";

const PUSH = 24; // m/s² that the springs and gravity press a wheel down with
const THROW = 1.6; // m/s, the fastest a bump sends an axle up
const HARD = 4; // m/s, the hardest jolt there is
const SOFT = 0.45; // m/s that the springs take without anyone noticing
const JUMP = 4; // m in one step: not driven but put there

type Height = (x: number, z: number, feet: number) => number;
type Bumps = Pick<RoadBumps, "at">;

function axle(
  ride: Ride,
  which: "front" | "back",
  road: number,
  dt: number,
): number {
  const a = ride[which];
  const rise = (road - a.road) / dt,
    v = a.v - PUSH * dt,
    y = a.y + v * dt;
  a.road = road;
  if (y > road) {
    a.y = y;
    a.v = v;
    return 0;
  }
  a.y = road;
  a.v = Math.max(-THROW, Math.min(THROW, rise));
  return Math.min(HARD, Math.max(0, rise - Math.max(v, -THROW) - SOFT));
}

export function settleOn(
  car: Vehicle,
  height: Height,
  bumps: Bumps | null,
  dt = 0,
) {
  const { position, rotation, userData } = car,
    { x, y, z } = position,
    base = userData.wheelbase ?? 2.6,
    sin = Math.sin(rotation.y),
    cos = Math.cos(rotation.y),
    dx = (-sin * base) / 2,
    dz = (-cos * base) / 2;
  let front = height(x + dx, z + dz, y),
    back = height(x - dx, z - dz, y);
  if (bumps) {
    // The road is asked for under the middle of each axle. Holes and breakers
    // are felt at the wheels.
    const track = userData.bike ? 0 : (userData.halfWidth ?? 0.8) - 0.12,
      wheel = (end: number, side: number) =>
        bumps.at(
          x + dx * end + cos * track * side,
          z + dz * end - sin * track * side,
          y,
        );
    const fl = wheel(1, -1),
      fr = track ? wheel(1, 1) : fl,
      bl = wheel(-1, -1),
      br = track ? wheel(-1, 1) : bl;
    front -= bumps.at(x + dx, z + dz, y);
    back -= bumps.at(x - dx, z - dz, y);
    const nose = (fl + fr) / 2,
      tail = (bl + br) / 2;
    let ride = userData.ride;
    if (!ride || !(dt > 0) || Math.hypot(x - ride.x, z - ride.z) > JUMP)
      ride = userData.ride = {
        front: { y: nose, road: nose, v: 0 },
        back: { y: tail, road: tail, v: 0 },
        roll: 0,
        jolt: 0,
        x,
        z,
      };
    else
      ride.jolt = Math.max(
        axle(ride, "front", nose, dt),
        axle(ride, "back", tail, dt),
      );
    ride.x = x;
    ride.z = z;
    ride.roll = track ? (fr + br - fl - bl) / (4 * track) : 0;
    front += ride.front.y;
    back += ride.back.y;
  }
  rotation.order = "YXZ";
  position.y = (front + back) / 2 + 0.015;
  rotation.x = Math.atan2(front - back, base);
}
