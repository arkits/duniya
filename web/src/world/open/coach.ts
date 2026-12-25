// The inside of a coach of scripts/local_train.py, in its own metres: +X to its
// front, +Y up from the top of the rails, +Z to the right. Where one can walk,
// stand and sit in it, and what it stops from outside. No three.js.
import { COACHES } from "./train-routes.ts";
import type { CoachPose } from "./train-sim.ts";
import type { Rider } from "../../crowd/train-passengers.ts";
import type { Point } from "../../types/vehicles.ts";

export const FLOOR = 0.95;
export const HALF = 9.55, // m to the end of its body
  SIDE = 1.65; // and to its outside
const INSIDE = 1.55,
  ROOF = 3.95;
export const DOORS = [-4.6, 4.6];
const DOOR = 0.85, // m, half as wide
  AISLE = 0.5,
  GANGWAY = 0.55,
  VESTIBULE = [3.45, 5.75],
  PARTITION = 6.35, // of the cab
  CLIMB = 0.55; // m that one can step up through a door
export const CAB = { x: 7.95, z: -0.68, eye: { x: 8, y: 2.2, z: -0.68 } };

export interface Seat {
  x: number;
  z: number;
  /** Which way along the coach whoever sits there faces. */
  face: 1 | -1;
}
const bays = {
  motor: [-8.35, -6.65, -2.55, -0.85, 0.85, 2.55],
  trailer: [-8.35, -6.65, -2.55, -0.85, 0.85, 2.55, 6.65, 8.35],
};
const seatsOf = (list: number[]): Seat[] =>
  list.flatMap((bay) =>
    ([-1, 1] as const).flatMap((end) =>
      [-1.24, -0.76, 0.76, 1.24].map((z) => ({
        x: bay + 0.6 * end,
        z,
        face: -end as 1 | -1,
      })),
    ),
  );
export const SEATS = {
  motor: seatsOf(bays.motor),
  trailer: seatsOf(bays.trailer),
};
export const SEAT_TOP = 1.38;
/** Coaches at the ends of a train have a cab. */
export const isMotor = (i: number) => i === 0 || i === COACHES - 1;
export const seatsIn = (i: number) =>
  isMotor(i) ? SEATS.motor : SEATS.trailer;

/** Some seats are taken before the player gets there. */
export const isTaken = (train: number, coach: number, seat: number) =>
  ((train * 131 + coach * 37 + seat * 53 + ((seat * seat) % 11) * 7) % 100) /
    100 <
  0.45;
/** Out of the way of the doors and the aisle. */
const CORNERS = [-1, 1].flatMap((end) =>
  [3.78, 5.42].flatMap((x) => [-0.82, 0.82].map((z) => ({ x: end * x, z }))),
);
const aboard = new Map<string, Rider[]>();
/** Who travels in a coach. Its driver is behind a wall. */
export function ridersOf(train: number, coach: number) {
  const key = train + ":" + coach;
  let list = aboard.get(key);
  if (!list) {
    const who = (k: number) => (train * 7919 + coach * 1543 + k * 389) % 9973;
    list = seatsIn(coach).flatMap((seat, k) =>
      isTaken(train, coach, k)
        ? [
            {
              x: seat.x,
              y: SEAT_TOP,
              z: seat.z,
              yaw: (seat.face * Math.PI) / 2,
              stands: false,
              who: who(k),
            },
          ]
        : [],
    );
    for (const [k, { x, z }] of CORNERS.entries()) {
      const n = who(100 + k);
      if (n % 5 > 1) continue;
      list.push({
        x,
        y: FLOOR,
        z,
        yaw: Math.atan2(4.6 * Math.sign(x) - x, -z) + ((n % 13) - 6) / 9,
        stands: true,
        who: n,
      });
    }
    aboard.set(key, list);
  }
  return list;
}

/** From the city to a coach. */
export function toCoach(c: CoachPose, p: Point, out: Point): Point {
  const dx = p.x - c.x,
    dy = p.y - c.y,
    dz = p.z - c.z,
    [sy, cy] = [Math.sin(c.yaw), Math.cos(c.yaw)],
    [sp, cp] = [Math.sin(c.pitch), Math.cos(c.pitch)],
    [sr, cr] = [Math.sin(c.roll), Math.cos(c.roll)],
    x = dx * cy - dz * sy,
    z = dx * sy + dz * cy,
    u = x * cp + dy * sp,
    v = dy * cp - x * sp;
  out.x = u;
  out.y = v * cr + z * sr;
  out.z = z * cr - v * sr;
  return out;
}
/** And back. */
export function fromCoach(c: CoachPose, p: Point, out: Point): Point {
  const [sy, cy] = [Math.sin(c.yaw), Math.cos(c.yaw)],
    [sp, cp] = [Math.sin(c.pitch), Math.cos(c.pitch)],
    [sr, cr] = [Math.sin(c.roll), Math.cos(c.roll)],
    v = p.y * cr - p.z * sr,
    w = p.y * sr + p.z * cr,
    x = p.x * cp - v * sp,
    y = p.x * sp + v * cp;
  out.x = c.x + x * cy + w * sy;
  out.y = c.y + y;
  out.z = c.z - x * sy + w * cy;
  return out;
}

const atDoor = (x: number, r: number) =>
  Math.abs(Math.abs(x) - DOORS[1]) < DOOR - r;
/** Is this between its walls, or in one of its doorways? */
export const within = ({ x, y, z }: Point) =>
  y > FLOOR - CLIMB &&
  y < ROOF - 1 &&
  Math.abs(x) < HALF + 0.2 &&
  Math.abs(z) < (atDoor(x, 0) ? SIDE + 0.12 : SIDE);

/** Can someone `r` wide stand there inside coach `i`? */
export function clearInside(i: number, { x, z }: Point, r: number) {
  const side = Math.abs(z),
    end = Math.abs(x);
  // The gangways to the next coaches. The cab has a wall across.
  if (isMotor(i) && x > PARTITION - r) return false;
  if (end > HALF - 0.1 - r) return side < GANGWAY - r;
  if (end > VESTIBULE[0] + r && end < VESTIBULE[1] - r)
    return side < INSIDE - r || atDoor(x, r);
  return side < AISLE - r * 0.7;
}
/** Does it stop someone outside whose feet are there? Not at a door they could
 * step or jump in through. */
export function blocksOutside({ x, y, z }: Point, r: number) {
  if (Math.abs(x) > HALF + 0.18 + r || Math.abs(z) > SIDE + r) return false;
  if (y > ROOF || y < -2) return false;
  return !(atDoor(x, r * 0.8) && y > FLOOR - CLIMB);
}
/** m along a ray in the coach's metres until it meets a wall or a partition
 * from inside. Not where it goes straight out by a door. */
export function strikeInside(o: Point, d: Point, pad: number) {
  const to = (v: number, dv: number, lo: number, hi: number) =>
    Math.abs(dv) > 1e-6 ? Math.max(0, ((dv > 0 ? hi : lo) - v) / dv) : Infinity;
  const over = to(o.y, d.y, FLOOR + pad, 2.95 - pad),
    side = to(o.z, d.z, pad - INSIDE, INSIDE - pad);
  let best =
    Math.abs(d.z) > 0.75 && atDoor(o.x + d.x * side, pad)
      ? over
      : Math.min(side, over);
  // Glass stands between the doors and the seats, but for the aisle.
  for (const end of [-1, 1])
    for (const x of VESTIBULE) {
      const t = (end * x - o.x) / d.x;
      if (t > 0 && t < best && Math.abs(o.z + d.z * t) > AISLE - 0.05)
        best = Math.max(0, t - pad);
    }
  return best;
}
/** m along a ray to the outside of its body. */
export function strikeOutside(o: Point, d: Point, pad: number) {
  let near = 0,
    far = Infinity;
  for (const [v, dv, lo, hi] of [
    [o.x, d.x, -HALF - pad, HALF + pad],
    [o.y, d.y, 0.3 - pad, ROOF + pad],
    [o.z, d.z, -SIDE - pad, SIDE + pad],
  ]) {
    if (Math.abs(dv) < 1e-9) {
      if (v < lo || v > hi) return Infinity;
      continue;
    }
    const a = (lo - v) / dv,
      b = (hi - v) / dv;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far && near > 0 ? near : Infinity;
}
