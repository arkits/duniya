// Arcade-realistic vehicle physics for Duniya.
//
// drive(car, speed, dt, keys, roadClear) -> new signed forward speed (m/s)
//   car        THREE.Object3D; local -Z is forward, rotation.y is heading.
//              Its userData picks the handling (handling.ts).
//   speed      signed forward speed from the previous frame (m/s).
//   keys       Set of KeyboardEvent.code values currently held.
//   roadClear  (car, nextPosition) => boolean, evaluated with car's current
//              quaternion, so heading changes are collision-checked as well.
//              Optional roadClear.depths(car, pos) => { solid, vehicles } (or
//              roadClear.penetration(car, pos) => number; see collisions.ts)
//              lets an overlapping car move only where it digs no deeper into
//              solid geometry, squeezing slowly past other cars if it must;
//              without either a trapped car gets a short escape distance.
//              Optional roadClear.smash(car, pos, v) breaks street furniture
//              in the way: the car goes on with the velocity that is left.
//
// After each call car.userData.physics.impact holds the largest speed (m/s)
// into an obstacle this frame: the full speed for a head-on stop, the normal
// share for a glancing scrape, 0 when nothing was hit.
//
// Contact solver hooks (physics/solver.ts):
//   * When the first blocked move of a frame is blocked only by other
//     vehicles (roadClear.solid(car, next) says static geometry is clear),
//     userData.physics.hitV = { x, z, w } holds the world velocity (m/s) and
//     yaw rate the car arrived with, so momentum can be exchanged with what it
//     hit. Cleared at the start of every call.
//   * setVelocity(car, vx, vz, dSpin) writes a post-impulse world velocity
//     back (forward speed, lateral slip) and adds an external yaw rate
//     (userData.physics.spin, rad/s) that the tyres then scrub off.
//
// Model: bicycle steering about the rear axle. Full lock asks for a little
// more than the tyres can hold at any speed, the body answers with a lag, and
// the yaw rate is limited by grip. A lateral (slip) velocity decays with
// traction. The handbrake unloads the rear tyres: steering swings the tail
// round, and power feeds part of the slide back into forward speed. An engine
// with gears eases off at the limit of grip, so holding W does not push a car
// out of its corner. Movement is sub-stepped, slides along surfaces at any
// angle, sweeps to the contact point on a head-on hit and depenetrates when
// already overlapping. handling.ts has the numbers of each vehicle, and
// per-car state lives in car.userData.physics.

import { condition, damageVehicle } from "./damage.ts";
import { revs, shiftGear } from "./gearbox.ts";
import { specFor } from "./handling.ts";
import type { Spec } from "./handling.ts";
import type { Vector3 } from "three";
import type {
  DriveState,
  Overlap,
  RoadClear,
  Vehicle,
} from "../types/vehicles.ts";

const G = 9.81;

const has = (keys: Set<string>, ...codes: string[]) =>
  codes.some((c) => keys.has(c));
const toward = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

/** Acceleration of the engine at full throttle, after `load` of cornering. */
function pull(
  v: number,
  s: Spec,
  st: DriveState,
  load: number,
  cond: ReturnType<typeof condition>,
) {
  if (!cond.power) return 0;
  const share = (v / (s.top * cond.top)) ** 2,
    band = 1 + s.torque * 0.5 * (revs(s, st.gear ?? 0, v) - 0.5),
    changing = (st.shift ?? 0) > 0 ? 0.08 : 1;
  return (
    s.accel *
      cond.power *
      band *
      changing *
      (1 - EASE * load * load) *
      Math.max(0, 1 - share) +
    // Carries its own drag, so that the top speed really is the top speed.
    (s.rolling + s.aero * v * v) * Math.max(0, 1 - Math.abs(1 - share))
  );
}

function longitudinal(
  v: number,
  h: number,
  s: Spec,
  st: DriveState,
  load: number,
  gas: boolean,
  rev: boolean,
  hard: boolean,
  cond: ReturnType<typeof condition>,
) {
  // Locked rear wheels alone stop a sliding car far less.
  if (hard) return toward(v, 0, s.hardBrake * (1 - 0.75 * st.drift!) * h);
  if (gas && rev) return toward(v, 0, s.brake * h);
  let a = 0;
  if (gas) {
    if (v < -0.2) return toward(v, 0, s.brake * h);
    a = st.throttle! * pull(v, s, st, load, cond);
  } else if (rev) {
    if (v > 0.2) return toward(v, 0, s.brake * h);
    a =
      -s.reverseAccel *
      Math.min(1, cond.power * 4) *
      Math.max(0, 1 - (v / s.reverseTop) ** 2);
  }
  v += a * h;
  // Resistances never reverse direction on their own.
  const resist = s.rolling + s.aero * v * v + (gas || rev ? 0 : s.engineBrake);
  v = toward(v, 0, resist * h);
  if (!gas && !rev && Math.abs(v) < 0.05) v = 0;
  return v;
}

const EASE = 0.75; // share of the power held back at the limit of grip
const DEMAND = 1.15; // full lock asks for this much of the grip
const TRAIL = 1.14; // braking into a corner loads the front tyres
const SCRUB = 0.2; // speed lost to cornering at the limit
const CARRY = 0.55; // of a slide's energy that power turns into speed
const DEFLECT = [10, 20, 30, 40, 50, 60, 70].map((d) => (d * Math.PI) / 180);
const SCRAPE = 2.5; // m/s² of friction while sliding along a surface
const ALIGN = 1.6; // rad/s the body swings parallel to a surface it scrapes
const TRAPPED_TOP = 3; // m/s while overlapping something
const SQUEEZE = 0.6; // m/s a trapped car may deepen overlap with other cars
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const parked = (): DriveState => ({
  steer: 0,
  lat: 0,
  speed: 0,
  contact: false,
  yaw: 0,
  throttle: 0,
  drift: 0,
  gear: 0,
  shift: 0,
});

export function drive(
  car: Vehicle,
  speed: number,
  dt: number,
  keys: Set<string>,
  roadClear: RoadClear,
): number {
  const s = specFor(car);
  const st = (car.userData.physics ??= parked());
  st.impact = 0;
  st.shove = null;
  st.hitV = null;
  st.scrape = null;
  if (!Number.isFinite(st.spin)) st.spin = 0;
  if (!Number.isFinite(speed)) speed = 0;
  if (!(dt > 0)) return speed;
  dt = Math.min(dt, 0.1);
  // Speed reset externally (exit, respawn): drop stale slip and contact.
  if (Math.abs(speed - st.speed) > 0.01) {
    st.lat = 0;
    st.contact = false;
    st.pinned = false;
    st.spin = 0;
    st.yaw = st.throttle = st.drift = 0;
    st.gear = shiftGear(s, 0, speed);
    st.shift = 0;
  }
  // The state may have been made elsewhere, with only some of it.
  st.yaw ??= 0;
  st.throttle ??= 0;
  st.drift ??= 0;

  const gas = has(keys, "KeyW", "ArrowUp");
  const rev = has(keys, "KeyS", "ArrowDown");
  const hard = keys.has("Space");
  if (car.userData.bicycle) st.pedalling = gas && !rev && !hard;
  const input =
    Number(has(keys, "KeyA", "ArrowLeft")) -
    Number(has(keys, "KeyD", "ArrowRight"));

  const pos = car.position;
  const half = car.userData.half ?? 1.19;
  const pivot = s.wheelbase / 2; // centre sits this far ahead of the rear axle
  const pen =
    typeof roadClear.depths === "function"
      ? (next: Vector3) => roadClear.depths!(car, next)
      : typeof roadClear.penetration === "function"
        ? (next: Vector3) => ({
            solid: roadClear.penetration!(car, next),
            vehicles: 0,
          })
        : null;

  // Already overlapping something (traffic drove into us, spawned in a
  // queue...): the car may still move, but only out of the overlap. With a
  // penetration measure any move that does not deepen it is allowed; without
  // one the car gets a limited escape distance so it cannot tunnel through
  // a building while "trapped".
  let trapped = !roadClear(car, pos.clone());
  const none: Overlap = { solid: 0, vehicles: 0 };
  let depth = trapped && pen ? pen(pos) : none;
  if (!trapped) st.trapTravel = 0;
  const budget = 2 * half + 2;

  // null when blocked, otherwise the overlap depth `next` would have.
  let clear = false;
  const probe = (next: Vector3) => {
    clear = roadClear(car, next);
    if (clear) return none;
    if (!trapped) return null;
    if (pen) {
      const d = pen(next);
      return d.solid <= depth.solid + 1e-6 &&
        d.vehicles <= depth.vehicles + SQUEEZE * h + 1e-6
        ? d
        : null;
    }
    return (st.trapTravel ?? 0) < budget ? depth : null;
  };

  let shock = 0; // m/s lost to things that broke
  const n = Math.min(16, Math.max(1, Math.ceil((Math.abs(speed) * dt) / 0.2)));
  const h = dt / n;
  let v = speed;
  // Damaged parts: weaker engine, bent wheels that pull and shimmy, less grip.
  const cond = condition(car);
  const grip = s.grip * cond.grip * (car.userData.ride?.grip ?? 1);

  for (let i = 0; i < n; i++) {
    // Share of the grip that cornering uses already.
    const edge = grip * G; // m/s²
    const load = Math.min(1, Math.abs(st.yaw * v) / edge);
    const pressed = gas && !rev && !hard;
    st.throttle = pressed
      ? 1 - (1 - st.throttle) * Math.exp(-s.spool * h)
      : st.throttle * Math.exp(-14 * h);
    // Space while steering breaks the back loose; it grips again by degrees.
    const loose = hard && input !== 0 && Math.hypot(v, st.lat) > 2.5;
    st.drift = toward(st.drift, loose ? 1 : 0, (loose ? 7 : 3.2) * h);
    st.shift = Math.max(0, (st.shift ?? 0) - h);
    const gear = shiftGear(s, st.gear ?? 0, Math.max(0, v));
    if (gear > (st.gear ?? 0) && pressed) st.shift = s.shift;
    st.gear = gear;
    v = longitudinal(v, h, s, st, load, gas, rev, hard, cond);
    // Pressed up against another vehicle, the solver decides how fast.
    if (trapped && (!pen || depth.solid > 1e-6))
      v = Math.max(-TRAPPED_TOP, Math.min(TRAPPED_TOP, v));

    // Full lock at a crawl; at speed, just past what the tyres can hold. It
    // takes as long to wind on at any speed, so a tap stays a small correction.
    const swing = 1 + st.drift * (0.45 + 1.1 * s.tail);
    const lock = Math.min(
      s.maxSteer,
      Math.atan(
        (s.wheelbase * edge * DEMAND * swing) /
          Math.max(v * v + st.drift * st.lat ** 2, 1),
      ),
    );
    const rolling = Math.min(1, Math.abs(v) / 6);
    st.wobble = (st.wobble ?? 0) + Math.abs(v) * h * 1.7;
    const target =
      input * lock +
      (cond.pull + cond.wobble * 0.035 * Math.sin(st.wobble)) * rolling;
    const rate =
      Math.abs(target) < Math.abs(st.steer) || target * st.steer < 0
        ? s.steerReturn
        : s.steerRate;
    st.steer = toward(
      st.steer,
      target,
      rate * Math.max(0.12, lock / s.maxSteer) * h,
    );

    // Bicycle yaw rate, capped by available lateral grip. Power washes a
    // front-driven nose wide, and braking tucks it in.
    const maxYaw =
      ((edge * swing * (rev && v > 0.2 ? TRAIL : 1)) /
        Math.max(Math.hypot(v, st.drift * st.lat), 1)) *
      (1 - s.push * st.throttle * load);
    // A tail swinging round keeps swinging by the speed of the slide, also
    // past the point where the car no longer moves forwards.
    if (!st.drift || !st.way) st.way = v < 0 ? -1 : 1;
    const pace = v + (st.way * Math.hypot(v, st.lat) - v) * st.drift;
    const wanted = Math.max(
      -maxYaw,
      Math.min(maxYaw, (pace * Math.tan(st.steer)) / s.wheelbase),
    );
    // Weight takes time to turn, and time to stop turning.
    st.yaw +=
      (wanted - st.yaw) *
      (1 -
        Math.exp(-s.turnIn * Math.max(1, 6 / Math.max(0.1, Math.abs(v))) * h));
    let yawRate = st.yaw;
    // Tyre scrub: cornering load costs some forward speed.
    v = toward(v, 0, Math.abs(yawRate * v) * SCRUB * load * h);
    // Spin from a collision rides on top of steering; the tyres scrub it off
    // (faster with more grip and more speed over the ground).
    if (st.spin) {
      yawRate += st.spin;
      st.spin = toward(
        st.spin * Math.exp(-1.5 * h),
        0,
        grip * G * (hard ? 0.3 : 0.42) * h,
      );
      if (Math.abs(st.spin) < 0.005) st.spin = 0;
    }

    // World velocity is preserved through the heading change; tyres then
    // pull the lateral component back toward zero (traction / slip).
    const yaw0 = car.rotation.y;
    const yaw1 = yaw0 + yawRate * h;
    const vx = -Math.sin(yaw0) * v + Math.cos(yaw0) * st.lat;
    const vz = -Math.cos(yaw0) * v - Math.sin(yaw0) * st.lat;
    let fwd = -Math.sin(yaw1) * vx - Math.cos(yaw1) * vz;
    let lat = Math.cos(yaw1) * vx - Math.sin(yaw1) * vz;
    const slid0 = lat;
    const recover =
      s.slipRecovery *
      (1 - 0.75 * st.drift) *
      (1 - 0.5 * s.tail * st.throttle * load);
    const held = toward(lat * Math.exp(-recover * h), 0, edge * 0.2 * h);
    // However hard it slides, the tyres only have so much to give.
    lat = toward(lat, held, edge * (1.7 - 1.05 * st.drift) * h);
    if (pressed && fwd > 1)
      fwd = Math.sqrt(fwd * fwd + CARRY * (slid0 * slid0 - lat * lat));
    if (!gas && !rev && Math.abs(fwd) < 0.05) fwd = 0;

    // The rear axle follows the velocity; the nose swings around it, so a
    // car parked against a wall can steer away without its tail clipping.
    const dx =
      (-Math.sin(yaw1) * fwd + Math.cos(yaw1) * lat) * h +
      pivot * (Math.sin(yaw0) - Math.sin(yaw1));
    const dz =
      (-Math.cos(yaw1) * fwd - Math.sin(yaw1) * lat) * h +
      pivot * (Math.cos(yaw0) - Math.cos(yaw1));
    if (!dx && !dz && yaw1 === yaw0) {
      v = fwd;
      st.lat = lat;
      continue;
    }

    const attempt = (yaw: number, mx: number, mz: number) => {
      car.rotation.y = yaw;
      const next = pos.clone();
      next.x += mx;
      next.z += mz;
      const d = probe(next);
      if (d !== null) {
        if (trapped && !pen)
          st.trapTravel = (st.trapTravel ?? 0) + Math.hypot(mx, mz);
        pos.copy(next);
        depth = d;
        if (clear) trapped = false;
        return true;
      }
      car.rotation.y = yaw0;
      return false;
    };

    if (attempt(yaw1, dx, dz)) {
      v = fwd;
      st.lat = lat;
      st.contact = false;
      if (Math.abs(fwd) > 0.5) st.pinned = false;
      continue;
    }
    // Something that breaks when hit hard enough: carry on through it, with
    // the momentum it leaves.
    if (roadClear.smash) {
      car.rotation.y = yaw1;
      const next = pos.clone();
      next.x += dx;
      next.z += dz;
      const left = roadClear.smash(car, next, { x: vx, z: vz, w: yawRate });
      car.rotation.y = yaw0;
      if (left) {
        shock = Math.max(shock, left.loss);
        st.spin = (st.spin ?? 0) + Math.max(-3, Math.min(3, left.w - yawRate));
        st.contact = false;
        v = -Math.sin(yaw1) * left.x - Math.cos(yaw1) * left.z;
        st.lat = Math.cos(yaw1) * left.x - Math.sin(yaw1) * left.z;
        const was = Math.hypot(vx, vz),
          kept = was ? Math.min(1, Math.hypot(left.x, left.z) / was) : 0;
        // With something firmer behind it, the next step finds out.
        attempt(yaw1, dx * kept, dz * kept);
        continue;
      }
    }
    // Stopped by another vehicle rather than the world: remember how we
    // arrived, for the contact solver's momentum exchange.
    if (!st.hitV && typeof roadClear.solid === "function") {
      car.rotation.y = yaw1;
      const next = pos.clone();
      next.x += dx;
      next.z += dz;
      if (roadClear.solid(car, next)) st.hitV = { x: vx, z: vz, w: yawRate };
      car.rotation.y = yaw0;
    }
    // Keep heading, move straight along it (drops slip into the obstacle).
    const fx = -Math.sin(yaw0) * fwd * h,
      fz = -Math.cos(yaw0) * fwd * h;
    if ((yaw1 !== yaw0 || lat) && attempt(yaw0, fx, fz)) {
      v = toward(fwd, 0, 3 * h);
      st.lat = 0;
      st.yaw *= 0.5;
      if (Math.abs(fwd) > 0.5) st.pinned = false;
      continue;
    }
    st.lat = st.yaw = 0;
    // Slide along the surface: deflect the motion by the smallest angle that
    // is free, keeping only the along-surface share (cos) of it. Works for
    // walls, posts and other cars at any orientation.
    // A hit whose deflections are free on both sides at the same angle is
    // square-on (flat wall, dead-centre post): that is a stop, not a slide.
    const free = (mx: number, mz: number) => {
      car.rotation.y = yaw0;
      const next = pos.clone();
      next.x += mx;
      next.z += mz;
      return probe(next) !== null;
    };
    let slid = false;
    if (fwd) {
      for (const a of DEFLECT) {
        const c = Math.cos(a);
        const moves = [1, -1].map((sg) => {
          const sn = Math.sin(sg * a);
          return [(fx * c - fz * sn) * c, (fx * sn + fz * c) * c, sg];
        });
        const ok = moves.filter(([mx, mz]) => free(mx, mz));
        car.rotation.y = yaw0;
        if (ok.length !== 1) {
          if (ok.length) break;
          continue;
        }
        const [mx, mz] = ok[0];
        attempt(yaw0, mx, mz);
        // Toward the surface being scraped (world), for sparks.
        const wx = fx - mx,
          wz = fz - mz,
          wl = Math.hypot(wx, wz);
        if (wl > 1e-6)
          st.scrape = { x: wx / wl, z: wz / wl, speed: Math.abs(fwd) };
        if (!st.contact) {
          v = fwd * c;
          if (!st.pinned)
            st.impact = Math.max(st.impact, Math.abs(fwd) * Math.sin(a));
        } else v = toward(fwd, 0, SCRAPE * h);
        st.contact = true;
        // Let the body swing parallel to the surface instead of pinning
        // its nose into it.
        const dir = Math.atan2(-mx, -mz) + (fwd < 0 ? Math.PI : 0);
        const max = ALIGN * h * Math.min(1, Math.abs(fwd) / 4);
        const turn = Math.max(-max, Math.min(max, wrap(dir - yaw0)));
        if (turn) attempt(yaw0 + turn, 0, 0);
        slid = true;
        break;
      }
    }
    if (slid) continue;

    // Head-on: close the remaining gap, then a small rebound.
    if (fwd) {
      let lo = 0,
        hi = 1;
      for (let k = 0; k < 6; k++) {
        const mid = (lo + hi) / 2;
        car.rotation.y = yaw0;
        const next = pos.clone();
        next.x += fx * mid;
        next.z += fz * mid;
        if (probe(next) !== null) lo = mid;
        else hi = mid;
      }
      // Rest a couple of centimetres short of the surface.
      lo -= 0.02 / Math.hypot(fx, fz);
      if (lo > 0) attempt(yaw0, fx * lo, fz * lo);
      car.rotation.y = yaw0;
    }
    if (!st.pinned) st.impact = Math.max(st.impact, Math.abs(fwd));
    st.pinned = true;
    v =
      Math.abs(fwd) > 2
        ? -Math.sign(fwd) * Math.min(1.5, 0.12 * Math.abs(fwd))
        : 0;
    st.steer *= 0.5;
    st.contact = false;
    break;
  }

  // Vehicle contacts are charged by the impulse solver, once per pair.
  if (!st.hitV && st.impact > 0) {
    const sign = Math.sign(speed);
    damageVehicle(
      car,
      st.impact,
      sign * Math.sin(car.rotation.y),
      sign * Math.cos(car.rotation.y),
    );
  }
  // What broke has charged its own damage (breakables.ts). A rider still
  // feels it, and may come off.
  st.impact = Math.max(st.impact, shock);
  st.speed = v;
  // For the body on its springs (impact-fx.ts) and the cameras.
  st.surge = Math.max(-1.3 * G, Math.min(1.3 * G, (v - speed) / dt));
  st.sway = st.yaw * v;
  // Squeal, smoke and rubber on the road.
  const ground = Math.hypot(v, st.lat);
  st.skid =
    !s.gears || ground < 2
      ? 0
      : Math.min(
          1,
          Math.max(
            (Math.abs(st.lat) - 1.6) / 3.5,
            hard ? 0.8 * Math.min(1, Math.max(0, (ground - 4) / 7)) : 0,
            rev && v > 8 ? 0.35 * Math.min(1, (v - 8) / 8) : 0,
            0,
          ),
        );
  return v;
}

// Overwrite a driven car's velocity after an external impulse. (vx, vz) is
// the new world velocity, dSpin an added yaw rate (rad/s). Returns the new
// signed forward speed; pass it to the next drive() call.
export function setVelocity(car: Vehicle, vx: number, vz: number, dSpin = 0) {
  const st = (car.userData.physics ??= parked());
  const y = car.rotation.y;
  const fwd = -Math.sin(y) * vx - Math.cos(y) * vz,
    lat = Math.cos(y) * vx - Math.sin(y) * vz;
  st.speed = Number.isFinite(fwd) ? fwd : 0;
  st.lat = Number.isFinite(lat) ? lat : 0;
  const spin = (Number.isFinite(st.spin) ? st.spin! : 0) + (dSpin || 0);
  st.spin = Math.max(-4, Math.min(4, spin));
  st.pinned = false;
  st.contact = false;
  return st.speed;
}
