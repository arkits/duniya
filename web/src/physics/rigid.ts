// Planar (XZ) rigid-body helpers shared by the vehicle contact solver.
//
// Conventions match three.js and vehicles/physics.ts:
//   * heading is Object3D.rotation.y; local -Z is forward, so the forward unit
//     vector is (-sin y, -cos y) and the right-hand unit vector is (cos y, -sin y);
//   * a positive yaw rate w (d rotation.y / dt) moves a point at offset (rx, rz)
//     from the centre with velocity w * (rz, -rx);
//   * the yaw "cross product" of an offset r and a vector n is
//     r × n = rz * nx - rx * nz, so an impulse J at r changes w by (r × J) / I.
//
// Vehicles are capsules: a centre segment of ±half along the heading with a
// radius, exactly as collisions.js tests them, so contacts found here agree
// with what roadClear blocks.

import type { Vehicle } from "../types/vehicles.ts";

/** A body as the contact solver sees it: a point mass with yaw inertia. */
export interface RigidBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  w: number; // yaw rate, rad/s
  invMass: number;
  invInertia: number;
}

export const G = 9.81;

export const PED_RADIUS = 0.3; // m, a standing person
export const PED_MASS = 72; // kg

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export { wrap };

// Mass (kg), yaw inertia (kg m²) and capsule size for a vehicle root.
export function massOf(o: Vehicle) {
  const u = o.userData ?? {};
  const half = u.half ?? 1.19;
  const radius = u.model ? u.halfWidth! : u.bike ? 0.413 : 0.935;
  let mass;
  if (u.mass) mass = u.mass;
  else if (u.parkedBus || half > 3) mass = 11500;
  else if (u.bicycle) mass = 92; // steel roadster + rider
  else if (u.scooter) mass = 175; // step-through + rider
  else if (u.bike) mass = 230; // bike + rider
  else if ((u.height ?? 0) > 2.4) mass = 2600; // tempo
  else if (half < 0.9) mass = 420; // auto rickshaw + driver
  else mass = 1150; // Premier, Omni, kaali-peeli
  const length = 2 * (half + radius),
    width = 2 * radius;
  return {
    mass,
    inertia: (mass * (length * length + width * width)) / 12,
    half,
    radius,
  };
}

// Capsule end points for a heading, written into out = [ax, az, bx, bz].
export function capsuleEnds(
  x: number,
  z: number,
  yaw: number,
  half: number,
  out = [0, 0, 0, 0],
) {
  const fx = -Math.sin(yaw) * half,
    fz = -Math.cos(yaw) * half;
  out[0] = x - fx;
  out[1] = z - fz;
  out[2] = x + fx;
  out[3] = z + fz;
  return out;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Closest point on segment a-b to p: returns t in [0, 1].
export function closestT(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  const vx = bx - ax,
    vz = bz - az,
    l2 = vx * vx + vz * vz;
  return l2 ? clamp01(((px - ax) * vx + (pz - az) * vz) / l2) : 0;
}

// Closest points between segments p1-q1 and p2-q2 (Ericson, RTCD 5.1.9).
// Writes [x1, z1, x2, z2] into out and returns the distance.
export function closestSegments(
  p1x: number,
  p1z: number,
  q1x: number,
  q1z: number,
  p2x: number,
  p2z: number,
  q2x: number,
  q2z: number,
  out: number[],
) {
  const d1x = q1x - p1x,
    d1z = q1z - p1z,
    d2x = q2x - p2x,
    d2z = q2z - p2z,
    rx = p1x - p2x,
    rz = p1z - p2z,
    a = d1x * d1x + d1z * d1z,
    e = d2x * d2x + d2z * d2z,
    f = d2x * rx + d2z * rz;
  let s, t;
  if (a <= 1e-12 && e <= 1e-12) {
    s = t = 0;
  } else if (a <= 1e-12) {
    s = 0;
    t = clamp01(f / e);
  } else {
    const c = d1x * rx + d1z * rz;
    if (e <= 1e-12) {
      t = 0;
      s = clamp01(-c / a);
    } else {
      const b = d1x * d2x + d1z * d2z,
        denom = a * e - b * b;
      s = denom > 1e-12 ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  const x1 = p1x + d1x * s,
    z1 = p1z + d1z * s,
    x2 = p2x + d2x * t,
    z2 = p2z + d2z * t;
  // Crossing segments: the closest points coincide; pick the mid point.
  out[0] = x1;
  out[1] = z1;
  out[2] = x2;
  out[3] = z2;
  return Math.hypot(x1 - x2, z1 - z2);
}

// Velocity of a body point at offset (rx, rz) from its centre.
export const pointVelX = (b: RigidBody, _rx: number, rz: number) =>
  b.vx + b.w * rz;
export const pointVelZ = (b: RigidBody, rx: number, _rz: number) =>
  b.vz - b.w * rx;

// Effective inverse mass of a body along unit direction (nx, nz) at offset r.
export function inverseMassAlong(
  b: RigidBody,
  rx: number,
  rz: number,
  nx: number,
  nz: number,
) {
  if (!b.invMass) return 0;
  const rn = rz * nx - rx * nz;
  return b.invMass + rn * rn * b.invInertia;
}

// Apply impulse (jx, jz) at offset (rx, rz) to body b.
export function applyImpulse(
  b: RigidBody,
  jx: number,
  jz: number,
  rx: number,
  rz: number,
) {
  if (!b.invMass) return;
  b.vx += jx * b.invMass;
  b.vz += jz * b.invMass;
  b.w += (rz * jx - rx * jz) * b.invInertia;
}

// Restitution falls to zero for slow contacts so pushing and resting
// contact stay put instead of chattering.
export function restitution(closing: number, bounce = 0.22) {
  const v = Math.abs(closing);
  if (v < 0.8) return 0;
  if (v > 4) return bounce;
  return (bounce * (v - 0.8)) / 3.2;
}

// Resolve one contact between bodies a and b with unit normal n pointing from
// b to a, at world point (cx, cz). Coulomb friction mu. Returns the normal
// impulse magnitude (0 when the bodies are separating).
export function solveContact(
  a: RigidBody,
  b: RigidBody,
  nx: number,
  nz: number,
  cx: number,
  cz: number,
  mu = 0.45,
  bounce = 0.22,
) {
  const rax = cx - a.x,
    raz = cz - a.z,
    rbx = cx - b.x,
    rbz = cz - b.z;
  const rvx = pointVelX(a, rax, raz) - pointVelX(b, rbx, rbz),
    rvz = pointVelZ(a, rax, raz) - pointVelZ(b, rbx, rbz);
  const vn = rvx * nx + rvz * nz;
  if (vn >= 0) return 0;
  const kn =
    inverseMassAlong(a, rax, raz, nx, nz) +
    inverseMassAlong(b, rbx, rbz, nx, nz);
  if (!(kn > 0)) return 0;
  const jn = (-(1 + restitution(vn, bounce)) * vn) / kn;
  applyImpulse(a, nx * jn, nz * jn, rax, raz);
  applyImpulse(b, -nx * jn, -nz * jn, rbx, rbz);
  // Friction along the tangent, from the post-normal relative velocity.
  const tx = -nz,
    tz = nx;
  const ux = pointVelX(a, rax, raz) - pointVelX(b, rbx, rbz),
    uz = pointVelZ(a, rax, raz) - pointVelZ(b, rbx, rbz);
  const vt = ux * tx + uz * tz;
  const kt =
    inverseMassAlong(a, rax, raz, tx, tz) +
    inverseMassAlong(b, rbx, rbz, tx, tz);
  if (kt > 0 && vt) {
    const max = mu * jn;
    const jt = Math.max(-max, Math.min(max, -vt / kt));
    applyImpulse(a, tx * jt, tz * jt, rax, raz);
    applyImpulse(b, -tx * jt, -tz * jt, rbx, rbz);
  }
  return jn;
}

// Tyre forces on a free-rolling or skidding car body for one step h:
// independent friction budgets along and across the heading, plus yaw damping.
// `roll` and `slide` are decelerations in m/s².
export function tyreFriction(
  b: RigidBody & { spinDamp: number },
  yaw: number,
  h: number,
  roll: number,
  slide: number,
) {
  const fx = -Math.sin(yaw),
    fz = -Math.cos(yaw),
    rx = Math.cos(yaw),
    rz = -Math.sin(yaw);
  let f = b.vx * fx + b.vz * fz,
    s = b.vx * rx + b.vz * rz;
  const toward = (v: number, d: number) =>
    v > 0 ? Math.max(0, v - d) : Math.min(0, v + d);
  f = toward(f, roll * h);
  s = toward(s, slide * h);
  b.vx = fx * f + rx * s;
  b.vz = fz * f + rz * s;
  // A spinning car scrubs its yaw on the tyres: lateral grip times the
  // wheelbase lever over the yaw inertia, roughly 4-6 rad/s² for a car.
  b.w = toward(b.w * Math.exp(-1.2 * h), b.spinDamp * h);
  return f;
}
