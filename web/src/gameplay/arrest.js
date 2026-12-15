// Police on foot. When a pursuit SUV catches a player who is on foot or
// barely moving, its crew gets out, runs the player down and either pulls
// them from the driver's seat or cuffs them. If the player drives off (or
// leaves the officers far behind on foot) the crew runs back, gets in and
// the chase goes on.
//
// Plain functions with no three.js import, like police.js and carjack.js.
// Officers are { x, z, yaw } on the ground; yaw 0 faces +z.
//
//   shouldDeploy({ distance, copSpeed, onFoot, targetSpeed })
//   shouldRecall({ inCar, targetSpeed, fromSuv })
//   createOfficer(x, z, yaw)
//   stepOfficer(o, dt, { goal, door, recall, clear })
//   grabbed(o, dt, { distance, onFoot, speed })     true when the cuffs go on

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
export const STUCK = 1.5; // s blocked on the way back before boarding anyway

/** Should a pursuit SUV stop and let its crew out? */
export function shouldDeploy({ distance, copSpeed, onFoot, targetSpeed }) {
  return (
    distance < DEPLOY_RANGE &&
    copSpeed < DEPLOY_SPEED &&
    (onFoot || targetSpeed < SLOW_CAR)
  );
}

/** Should an officer on foot give up and run back to the SUV? */
export function shouldRecall({ inCar, targetSpeed, fromSuv }) {
  return inCar ? targetSpeed > GETAWAY || fromSuv > RECALL : fromSuv > GIVE_UP;
}

export function createOfficer(x, z, yaw = 0) {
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

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TRIES = [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.1, -2.1];
// The same turns, one side first.
const LEFT = [0, 0.45, 0.9, 1.4, 2.1, -0.45, -0.9, -1.4, -2.1],
  RIGHT = LEFT.map((t) => -t);

/**
 * Moves one officer for dt seconds.
 *   goal    {x, z} to run at: the player, or the player's door
 *   door    {x, z} of the officer's own seat in the SUV
 *   recall  run back to the SUV instead
 *   clear   (x, z) => walkable
 */
export function stepOfficer(o, dt, { goal, door, recall, clear = () => true }) {
  o.t += dt;
  if (o.state === "aboard") return o;
  if (o.state === "exit" && o.t >= EXIT) {
    o.state = "chase";
    o.t = 0;
  }
  if (o.state === "chase" && recall) o.state = "return";
  else if (o.state === "return" && !recall) o.state = "chase";
  const back = o.state === "return";
  const to = back ? door : goal;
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
  const stop = back ? 0.3 : REACH * 0.7;
  const want =
    o.state === "exit" || o.state === "hold" || d <= stop
      ? 0
      : d > 3
        ? RUN
        : Math.max(WALK, Math.min(RUN, (d - stop) * 2.2));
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
  o.yaw += wrap(o.heading - o.yaw) * Math.min(1, 12 * dt);
  return o;
}

/**
 * Accumulates time in reach and reports the grab. distance is to the
 * player on foot or to the door of the player's (stopped) vehicle; speed is
 * the player's or the vehicle's.
 */
export function grabbed(o, dt, { distance, onFoot, speed }) {
  if (o.state !== "chase") {
    o.hold = 0;
    return false;
  }
  const ok = onFoot
    ? distance < REACH && speed < BREAK_FREE
    : distance < DOOR_REACH && speed < 1.2;
  o.hold = ok ? o.hold + dt : Math.max(0, o.hold - 2 * dt);
  return o.hold >= (onFoot ? HOLD : DOOR_HOLD);
}
