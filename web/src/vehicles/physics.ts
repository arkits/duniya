// Arcade-realistic vehicle physics for Duniya.
//
// drive(car, speed, dt, keys, roadClear) -> new signed forward speed (m/s)
//   car        THREE.Object3D; local -Z is forward, rotation.y is heading.
//              car.userData.half (0.65 rickshaw, 1.19 taxi) picks the handling.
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
// Model: kinematic bicycle steering with smoothed, speed-sensitive steering
// angle about the rear axle, grip-limited yaw rate, a decaying lateral (slip)
// velocity for traction, an engine curve with aero/rolling drag, and
// sub-stepped movement that slides along surfaces at any angle, sweeps to the
// contact point on a head-on hit and depenetrates when already overlapping. Per-car state lives in
// car.userData.physics.

import { condition, damageVehicle } from "./damage.ts";
import type { Vector3 } from "three";
import type {
  DriveState,
  Overlap,
  RoadClear,
  Vehicle,
} from "../types/vehicles.ts";

const G = 9.81;

export const SPECS = {
  taxi: {
    accel: 7.4, // m/s² at low speed
    top: 36, // m/s (~130 km/h)
    reverseAccel: 3.2,
    reverseTop: 7.5,
    brake: 8.5, // S / opposing W
    hardBrake: 11.5, // Space
    engineBrake: 0.9,
    rolling: 0.25,
    aero: 0.0016, // * v²
    wheelbase: 2.6,
    maxSteer: 0.58, // rad at standstill
    steerSpeed: 11, // m/s at which steering lock halves
    steerRate: 2.6, // rad/s toward target
    steerReturn: 4.2, // rad/s back to centre
    grip: 0.95, // friction coefficient
    slipRecovery: 7.5, // 1/s lateral slip decay
  },
  bike: {
    accel: 8.95,
    top: 40,
    reverseAccel: 1.6,
    reverseTop: 2.2,
    brake: 9.2,
    hardBrake: 11.2,
    engineBrake: 1.34,
    rolling: 0.21,
    aero: 0.00165,
    wheelbase: 1.35,
    maxSteer: 0.55,
    steerSpeed: 7.8,
    steerRate: 2.85,
    steerReturn: 5,
    grip: 0.91,
    slipRecovery: 9,
  },
  bicycle: {
    accel: 2.6,
    top: 10.4,
    reverseAccel: 1.1,
    reverseTop: 1.35,
    brake: 4.2,
    hardBrake: 6.6,
    engineBrake: 0, // Freewheel when the rider stops pedalling.
    rolling: 0.17,
    aero: 0.008,
    wheelbase: 1.1,
    maxSteer: 0.61,
    steerSpeed: 4.2,
    steerRate: 3.25,
    steerReturn: 4.6,
    grip: 0.78,
    slipRecovery: 9,
  },
  scooter: {
    accel: 5.6,
    top: 23,
    reverseAccel: 1.45,
    reverseTop: 1.8,
    brake: 7.5,
    hardBrake: 9.4,
    engineBrake: 1.2,
    rolling: 0.23,
    aero: 0.0026,
    wheelbase: 1.16,
    maxSteer: 0.63,
    steerSpeed: 6,
    steerRate: 3.25,
    steerReturn: 5,
    grip: 0.83,
    slipRecovery: 8,
  },
  rickshaw: {
    accel: 5.4,
    top: 19.5, // ~70 km/h
    reverseAccel: 2.6,
    reverseTop: 5,
    brake: 7,
    hardBrake: 9,
    engineBrake: 1.3,
    rolling: 0.35,
    aero: 0.0045,
    wheelbase: 1.95,
    maxSteer: 0.68,
    steerSpeed: 8,
    steerRate: 3.6,
    steerReturn: 5.5,
    grip: 0.78, // narrow tyres, high centre of mass
    slipRecovery: 5,
  },
};

// Short hatchbacks and autos have similar capsule lengths. A modeled
// wheelbase takes precedence over the old length-based classification.
export type Spec = typeof SPECS.taxi;
const regionalSpecs = new Map<string, Spec>();
export function specFor(car: Vehicle): Spec {
  const u = car.userData;
  if (u?.bicycle) return SPECS.bicycle;
  if (u?.scooter) return SPECS.scooter;
  if (u?.bike && u.riderPose !== "cruiser") return SPECS.bike;
  if (u?.model) {
    if (!regionalSpecs.has(u.model)) {
      const spec = {
        ...(u.bike ? SPECS.bike : SPECS.taxi),
        wheelbase: u.wheelbase!,
      };
      if (u.riderPose === "cruiser")
        Object.assign(spec, {
          accel: 6.15,
          top: 34.5,
          maxSteer: 0.51,
          steerRate: 2.55,
        });
      if (u.model === "Ambulance")
        Object.assign(spec, {
          accel: 4.12,
          top: 29.8,
          brake: 7.2,
          reverseTop: 5.2,
          grip: 0.83,
          steerRate: 2.09,
        });
      if (u.model === "Padmini")
        Object.assign(spec, {
          accel: 4.61,
          top: 30.5,
          brake: 7.26,
          grip: 0.82,
        });
      if (u.truck)
        Object.assign(spec, {
          accel: 3.4,
          top: 25,
          brake: 6.3,
          hardBrake: 8.7,
          reverseTop: 4.8,
          steerRate: 1.65,
          steerReturn: 2.6,
          grip: 0.79,
        });
      if (u.riderPose === "tractor")
        Object.assign(spec, {
          accel: 2.7,
          top: 9.2,
          reverseTop: 3.6,
          reverseAccel: 1.7,
          engineBrake: 1.32,
          brake: 5.2,
          hardBrake: 7.1,
          maxSteer: 0.68,
          steerRate: 1.85,
        });
      if (u.riderPose === "cart")
        Object.assign(spec, {
          accel: 1.36,
          top: 2.45,
          reverseTop: 0.97,
          reverseAccel: 1.04,
          brake: 2.1,
          hardBrake: 3.22,
          rolling: 0.08,
          engineBrake: 1.18,
          maxSteer: 0.77,
          steerRate: 1.54,
          steerReturn: 2.16,
        });
      regionalSpecs.set(u.model, spec);
    }
    return regionalSpecs.get(u.model)!;
  }
  return (u?.half ?? 1.19) < 0.9 ? SPECS.rickshaw : SPECS.taxi;
}

const has = (keys: Set<string>, ...codes: string[]) =>
  codes.some((c) => keys.has(c));
const toward = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);

function longitudinal(
  v: number,
  h: number,
  s: Spec,
  gas: boolean,
  rev: boolean,
  hard: boolean,
  cond: ReturnType<typeof condition>,
) {
  if (hard) return toward(v, 0, s.hardBrake * h);
  if (gas && rev) return toward(v, 0, s.brake * h);
  let a = 0;
  if (gas) {
    if (v < -0.2) return toward(v, 0, s.brake * h);
    a = s.accel * cond.power * Math.max(0, 1 - (v / (s.top * cond.top)) ** 2);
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
  }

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
  const grip = s.grip * cond.grip;

  for (let i = 0; i < n; i++) {
    v = longitudinal(v, h, s, gas, rev, hard, cond);
    if (trapped) v = Math.max(-TRAPPED_TOP, Math.min(TRAPPED_TOP, v));

    // Speed-sensitive steering lock, smoothed.
    const lock = s.maxSteer / (1 + (v / s.steerSpeed) ** 2);
    const rolling = Math.min(1, Math.abs(v) / 6);
    st.wobble = (st.wobble ?? 0) + Math.abs(v) * h * 1.7;
    const target =
      input * lock +
      (cond.pull + cond.wobble * 0.035 * Math.sin(st.wobble)) * rolling;
    const rate =
      Math.abs(target) < Math.abs(st.steer) || target * st.steer < 0
        ? s.steerReturn
        : s.steerRate;
    st.steer = toward(st.steer, target, rate * h);

    // Bicycle yaw rate, capped by available lateral grip.
    let yawRate = (v * Math.tan(st.steer)) / s.wheelbase;
    const maxYaw = (grip * G * (hard ? 0.7 : 1)) / Math.max(Math.abs(v), 1);
    yawRate = Math.max(-maxYaw, Math.min(maxYaw, yawRate));
    // Tyre scrub: cornering load costs some forward speed.
    v = toward(v, 0, Math.abs(yawRate * v) * 0.1 * h);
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
    const recover = s.slipRecovery * (hard ? 0.55 : 1);
    lat *= Math.exp(-recover * h);
    lat = toward(lat, 0, grip * G * 0.25 * h);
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
      if (Math.abs(fwd) > 0.5) st.pinned = false;
      continue;
    }
    st.lat = 0;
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
