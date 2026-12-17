// Police on foot. When a pursuit SUV catches a player who is on foot or
// barely moving, its crew gets out, runs the player down and either pulls
// them from the driver's seat or cuffs them. If the player drives off (or
// leaves the officers far behind on foot) the crew runs back, gets in and
// the chase goes on.
//
// Plain functions with no three.js import, like police.ts and carjack.ts.
// Officers are { x, z, yaw } on the ground; yaw 0 faces +z.
//
//   shouldDeploy({ distance, copSpeed, onFoot, targetSpeed })
//   shouldRecall({ inCar, targetSpeed, fromSuv })
//   createOfficer(x, z, yaw)
//   createZeal(temper, build), crewTempers()        how rough each one is
//   surround(officers, centre, { radius, taken, clear })   a place for each
//   stepOfficer(o, dt, { goal, stop, look, door, recall, clear })
//   separate(officers, dt, clear)                   no two in one spot
//   grabbed(o, dt, { distance, onFoot, speed })     true when the cuffs go on

import type { Officer } from "../types/people.ts";
import type { XZ } from "../types/vehicles.ts";

type Clear = (x: number, z: number) => boolean;
/** A bearing round the player, held by an officer or taken. */
interface Bearing {
  at: number;
  fixed: boolean;
  ok?: boolean;
}
interface Orders {
  /** Where to run: the player, or the player's door. */
  goal: XZ;
  /** How close is close enough, m. */
  stop?: number;
  /** What to face once there. */
  look?: XZ | null;
  /** The officer's own seat in the SUV. */
  door: XZ | null; // none: nowhere to go back to
  /** Run back to the SUV instead. */
  recall?: boolean;
  clear?: Clear;
  /** Their top speed, m/s. */
  run?: number;
}

export const DEPLOY_RANGE = 18; // m from the SUV to the player
export const DEPLOY_SPEED = 3; // m/s: the SUV has nearly stopped
export const SLOW_CAR = 2.5; // m/s: a car slower than this can be boarded
export const RUN = 5.05; // m/s: a sprinting player (5.5) can just outrun them
export const WALK = 1.7; // m/s closing the last couple of metres
export const REACH = 1.05; // m: a hand on the player's shoulder
export const DOOR_REACH = 0.9; // m from the player's door to open it
export const HOLD = 0.4; // s in reach of a player on foot before the cuffs
export const DOOR_HOLD = 0.55; // s at the door of a stopped car
export const BREAK_FREE = 4.2; // m/s: running this fast shakes off a grab
export const GETAWAY = 7; // m/s: driving off this fast sends the crew back
export const RECALL = 28; // m from the SUV to a player in a vehicle
export const GIVE_UP = 70; // m from the SUV to a player on foot
export const EXIT = 0.75; // s climbing out before the run starts
export const ARREST = 3.6; // s from the grab to "Busted"
export const COOLDOWN = 3; // s after boarding before the crew gets out again
export const SPACE = 0.75; // m between two officers, centre to centre
export const RING = 0.9; // m: officers round the player, all in reach
export const CORDON = 1.6; // m: standing back while a colleague has hold
export const STUCK = 1.5; // s blocked on the way back before boarding anyway

/** What an officer's temper makes of them. */
export interface Zeal {
  rough: boolean; // hits first and reaches for the cuffs later
  anger: number; // s of fighting once one of them has been struck
  settle: number; // s off that for each clean hit on the player
  lag: number; // further s between blows
  hold: number; // times as long in reach before the cuffs go on
  run: number; // m/s
  power: number; // of a blow, 1 being ordinary
}
export const ROUGH = 0.75; // temper above which they hit first

/** `temper`: 0 patient .. 1 itching for a fight. `build`: 0 slight .. 1 burly. */
export function createZeal(temper = 0.5, build = 0.5): Zeal {
  return {
    rough: temper > ROUGH,
    anger: 3 + 6 * temper,
    settle: 3 - 2 * temper,
    lag: 0.1 + 0.8 * (1 - temper),
    hold: 1.5 - temper,
    run: RUN + 0.6 * (temper - 0.7),
    power: 0.8 + 0.6 * build,
  };
}
/** Tempers for the two in one SUV: a patient one and a hard one, either side. */
export function crewTempers(rnd = Math.random) {
  const pair = [rnd() / 2, (1 + rnd()) / 2];
  return rnd() < 0.5 ? pair : pair.reverse();
}

/** Should a pursuit SUV stop and let its crew out? */
export function shouldDeploy({
  distance,
  copSpeed,
  onFoot,
  targetSpeed,
}: {
  distance: number;
  copSpeed: number;
  onFoot: boolean;
  targetSpeed: number;
}) {
  return (
    distance < DEPLOY_RANGE &&
    copSpeed < DEPLOY_SPEED &&
    (onFoot || targetSpeed < SLOW_CAR)
  );
}

/** Should an officer on foot give up and run back to the SUV? */
export function shouldRecall({
  inCar,
  targetSpeed,
  fromSuv,
}: {
  inCar: boolean;
  targetSpeed: number;
  fromSuv: number;
}) {
  return inCar ? targetSpeed > GETAWAY || fromSuv > RECALL : fromSuv > GIVE_UP;
}

export function createOfficer(x: number, z: number, yaw = 0) {
  return {
    x,
    z,
    yaw,
    heading: yaw,
    state: "exit", // exit, chase, return, aboard, hold
    t: 0,
    speed: 0,
    gait: 0, // 0 idle, 1 walk, 2 run
    hold: 0, // s in reach
    stuck: 0, // s running back without getting closer
    best: Infinity, // m: closest to the door so far
    bias: 0, // side (+1 / -1) to go round an obstacle, 0 when clear
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const TRIES = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1];
// The same turns, one side first.
const LEFT = [0, 0.45, 0.9, 1.4, 2.1, -0.45, -0.9, -1.4, -2.1],
  RIGHT = LEFT.map((t) => -t);

/**
 * Gives every officer a place on a ring round centre, as close as possible to
 * the side they are already on. Places are SPACE apart (or evenly spread, if
 * the ring is too small for that) and clear of the bearings in taken.
 * Returns a { x, z } per officer, null where there is no walkable room left.
 */
export function surround(
  officers: XZ[],
  centre: XZ,
  {
    radius = RING,
    taken = [],
    clear = (_x, _z) => true,
  }: { radius?: number; taken?: number[]; clear?: Clear } = {},
): (XZ | null)[] {
  const all: Bearing[] = [
    ...taken.map((at) => ({ at: wrap(at), fixed: true })),
    ...officers.map((o) => ({
      at: Math.atan2(o.x - centre.x, o.z - centre.z),
      fixed: false,
    })),
  ];
  const n = all.length,
    gap = Math.min(
      2 * Math.asin(Math.min(1, SPACE / (2 * radius))),
      (2 * Math.PI) / n,
    );
  // Ease neighbours apart round the circle.
  const order = all.slice().sort((a, b) => a.at - b.at);
  for (let pass = n > 1 ? 0 : 60; pass < 60; pass++)
    for (let i = 0; i < n; i++) {
      const a = order[i],
        b = order[(i + 1) % n],
        turn = 2 * Math.PI;
      const between = i + 1 < n ? b.at - a.at : b.at + turn - a.at;
      const short = gap - between;
      if (short <= 1e-4 || (a.fixed && b.fixed)) continue;
      a.at -= a.fixed ? 0 : b.fixed ? short : short / 2;
      b.at += b.fixed ? 0 : a.fixed ? short : short / 2;
    }
  // A place inside a wall or a car moves round to the nearest free one.
  const point = (at: number) => ({
    x: centre.x + Math.sin(at) * radius,
    z: centre.z + Math.cos(at) * radius,
  });
  const free = (at: number) => {
    const q = point(at);
    return clear(q.x, q.z);
  };
  const mine = all.slice(taken.length);
  for (const s of mine) s.ok = free(s.at);
  for (const s of mine) {
    if (s.ok) continue;
    for (let turn = 0.25; turn <= Math.PI && !s.ok; turn += 0.25)
      for (const at of [s.at + turn, s.at - turn]) {
        const room = all.every(
          (q) =>
            q === s ||
            !(q.fixed || q.ok) ||
            Math.abs(wrap(q.at - at)) > gap - 0.02,
        );
        if (!room || !free(at)) continue;
        s.at = at;
        s.ok = true;
        break;
      }
  }
  return mine.map((s) => (s.ok ? point(s.at) : null));
}

/**
 * Eases apart officers closer than SPACE, up to 3 m/s. One with fixed set
 * (cuffing the player, or on the ground) stays put and the other gives way.
 */
export function separate(
  officers: (XZ & { fixed?: boolean })[],
  dt: number,
  clear: Clear = (_x, _z) => true,
) {
  const most = 3 * dt;
  for (let i = 0; i < officers.length; i++)
    for (let j = i + 1; j < officers.length; j++) {
      const a = officers[i],
        b = officers[j];
      if (a.fixed && b.fixed) continue;
      let dx = b.x - a.x,
        dz = b.z - a.z,
        d = Math.hypot(dx, dz);
      if (d >= SPACE) continue;
      if (d < 1e-3) {
        // Exactly on top of each other: any direction will do.
        dx = Math.sin(i + 2 * j);
        dz = Math.cos(i + 2 * j);
        d = 1;
      }
      const push = Math.min(most, SPACE - Math.hypot(b.x - a.x, b.z - a.z));
      const share = a.fixed || b.fixed ? push : push / 2;
      for (const [o, s] of [
        [a, -share / d],
        [b, share / d],
      ] as [officer: (typeof officers)[number], share: number][]) {
        if (o.fixed || !clear(o.x + dx * s, o.z + dz * s)) continue;
        o.x += dx * s;
        o.z += dz * s;
      }
    }
}

/**
 * Moves one officer for dt seconds.
 *   goal    {x, z} to run at: the player, or the player's door
 *   stop    how close to the goal is close enough, m
 *   look    {x, z} to face once there, instead of the way they came
 *   door    {x, z} of the officer's own seat in the SUV, null without one
 *   recall  run back to the SUV instead
 *   clear   (x, z) => walkable
 *   run     their top speed, m/s
 */
export function stepOfficer(
  o: Officer,
  dt: number,
  {
    goal,
    stop: near = REACH * 0.7,
    look = null,
    door,
    recall,
    clear = (_x, _z) => true,
    run = RUN,
  }: Orders,
) {
  o.t += dt;
  if (o.state === "aboard") return o;
  if (o.state === "exit" && o.t >= EXIT) {
    o.state = "chase";
    o.t = 0;
  }
  if (o.state === "chase" && recall && door) o.state = "return";
  else if (o.state === "return" && !(recall && door)) o.state = "chase";
  const back = o.state === "return";
  const to = back ? door! : goal;
  const dx = to.x - o.x,
    dz = to.z - o.z,
    d = Math.hypot(dx, dz);
  // Blocked short of the door (a post, a parked car): climb in anyway.
  if (!back) {
    o.best = Infinity;
    o.stuck = 0;
  } else if (d < o.best - 0.25) {
    o.best = d;
    o.stuck = 0;
  } else o.stuck += dt;
  if (back && (d < 0.9 || o.stuck > STUCK)) {
    o.state = "aboard";
    o.speed = 0;
    o.gait = 0;
    return o;
  }
  const stop = back ? 0.3 : near;
  const want =
    o.state === "exit" || o.state === "hold" || d <= stop
      ? 0
      : d > 3
        ? run
        : Math.max(WALK, Math.min(run, (d - stop) * 2.2));
  o.speed +=
    Math.sign(want - o.speed) * Math.min(Math.abs(want - o.speed), 14 * dt);
  if (d > 1e-3) o.heading = Math.atan2(dx, dz);
  const step = Math.min(o.speed * dt, Math.max(0, d - stop));
  let moved = !step;
  // Keep going round an obstacle on the side already chosen, so the
  // officer slides along it instead of dithering at its middle.
  for (const turn of o.bias ? (o.bias > 0 ? LEFT : RIGHT) : TRIES) {
    if (moved) break;
    const h = o.heading + turn,
      x = o.x + Math.sin(h) * step,
      z = o.z + Math.cos(h) * step;
    if (!clear(x, z)) continue;
    o.x = x;
    o.z = z;
    moved = true;
    if (turn) {
      o.bias ||= Math.sign(turn);
      o.clearFor = 0;
    } else if ((o.clearFor = (o.clearFor ?? 0) + dt) > 1) o.bias = 0;
  }
  if (!moved) o.speed *= 0.5;
  o.gait = o.speed > 2.6 ? 2 : o.speed > 0.2 ? 1 : 0;
  const facing =
    look && !back && d < stop + 0.6
      ? Math.atan2(look.x - o.x, look.z - o.z)
      : o.heading;
  o.yaw += wrap(facing - o.yaw) * Math.min(1, 12 * dt);
  return o;
}

/**
 * Accumulates time in reach and reports the grab. distance is to the
 * player on foot or to the door of the player's (stopped) vehicle; speed is
 * the player's or the vehicle's. patience stretches the time it takes.
 */
export function grabbed(
  o: Pick<Officer, "state" | "hold">,
  dt: number,
  {
    distance,
    onFoot,
    speed,
    patience = 1,
  }: { distance: number; onFoot: boolean; speed: number; patience?: number },
) {
  if (o.state !== "chase") {
    o.hold = 0;
    return false;
  }
  const ok = onFoot
    ? distance < REACH && speed < BREAK_FREE
    : distance < DOOR_REACH && speed < 1.2;
  o.hold = ok ? o.hold + dt : Math.max(0, o.hold - 2 * dt);
  return o.hold >= patience * (onFoot ? HOLD : DOOR_HOLD);
}
