// Collision shapes and mass for the vehicles, in the model's own frame:
// the origin on the road between the wheels, local -Z forward.
//
// Every vehicle gets two colliders. On its wheels it is a tall prism as wide
// as the capsule vehicles/collisions.ts steers by, so whatever blocks a driven
// car is also what it hits. Thrown about, it has the shape you see: sills, a
// narrower roof, and the bars and pegs a fallen bike lies on.

import RAPIER, {
  CART,
  FALLEN,
  FRUIT,
  GROUND,
  PARKED,
  PART,
  VEHICLE,
  WALL,
  groups,
  identity,
} from "./rapier.ts";
import { massOf } from "./rigid.ts";
import type { Space } from "./space.ts";
import type {
  Collider,
  ColliderDesc,
  RigidBody,
} from "@dimforge/rapier3d-compat";
import type { Vehicle } from "../types/vehicles.ts";
import type { Wheel } from "../types/vehicles.ts";

type Mass = ReturnType<typeof massOf>;

/** A vehicle in the rigid-body world. */
export interface Hull {
  rb: RigidBody;
  driven: Collider;
  thrown: Collider;
  /** What fallen bikes meet of a car on its wheels, down into the road. */
  skirt: Collider | null;
  /** Height of the centre of mass. */
  hc: number;
  /** Contact points of the tyres in the body's frame. */
  wheels: Pick<Wheel, "x" | "z" | "lost">[];
}

// Collision groups. Traffic on its lanes and parked cars (IDLE) only meet
// what is driven, pushed or loose, never each other.
const LIGHT = PART | FRUIT;
export const IDLE = groups(PARKED, VEHICLE | LIGHT),
  UPRIGHT = groups(VEHICLE, VEHICLE | PARKED | LIGHT | WALL),
  THROWN = groups(
    VEHICLE,
    VEHICLE | PARKED | FALLEN | LIGHT | WALL | GROUND | CART,
  ),
  THROWN_BIKE = groups(FALLEN, THROWN & 0xffff),
  SKIRT = groups(VEHICLE, FALLEN);

/** Half width at the sills, height, and height of the centre of mass. */
export function rollShape(root: Vehicle) {
  const u = root.userData;
  const small = (u.half ?? 1.19) < 0.9;
  const w = (u.halfWidth ?? (small ? 0.69 : 0.94)) * 0.92,
    H = u.height ?? (u.parkedBus ? 3.1 : small ? 1.75 : 1.55);
  return { w, H, hc: u.bike ? 0.55 : Math.min(1.25, H * 0.42) };
}

// Four points round a vertical axis section, mirrored left to right.
const ring = (out: number[], x: number, y: number, z0: number, z1: number) => {
  for (const s of [-1, 1]) out.push(s * x, y, z0, s * x, y, z1);
};

function bodyHull(root: Vehicle, m: Mass) {
  const u = root.userData,
    L = m.half + m.radius,
    { w, H } = rollShape(root),
    out: number[] = [];
  if (u.bike) {
    const low = u.scooter || u.bicycle ? 0.12 : 0.17;
    ring(out, 0.05, 0, -L * 0.7, L * 0.7);
    ring(out, 0.05, 0.3, -L, L);
    ring(out, 0.05, 0.62, -L * 0.75, L * 0.9);
    ring(out, 0.25, low, -0.1, 0.35); // pegs
    ring(out, 0.33, 0.97, -0.45, -0.3); // bars
    ring(out, 0.12, 0.86, 0.1, 0.65); // seat
    ring(out, 0.02, 1.16, -0.35, 0.1); // nothing flat to stand on upside down
    return new Float32Array(out);
  }
  const box = u.truck || u.parkedBus || H > 2.2;
  const belt = box ? H * 0.8 : H * 0.55;
  ring(out, w * 0.92, 0.2, -L * 0.94, L * 0.94);
  ring(out, w, 0.45, -L * 0.88, L * 0.88);
  ring(out, w * 0.7, 0.45, -L, L); // bumpers, rounded at the corners
  ring(out, w, belt, -L * 0.84, L * 0.9);
  ring(out, w * 0.7, belt, -L * (box ? 1 : 0.94), L * 0.97);
  if (box) ring(out, w * 0.94, H, -L * 0.94, L * 0.97);
  else ring(out, w * 0.78, H, m.half < 0.9 ? -L * 0.5 : -L * 0.26, L * 0.56);
  return new Float32Array(out);
}

// The upright prism, with the corners cut like the capsule's round ends.
function drivenHull(m: Mass, H: number, bottom = 0.2) {
  const L = m.half + m.radius,
    r = m.radius,
    cut = r * 0.42,
    out: number[] = [];
  for (const y of [bottom, H]) {
    ring(out, r, y, -L + cut, L - cut);
    ring(out, r - cut, y, -L, L);
  }
  return new Float32Array(out);
}

/**
 * A rigid body for a vehicle, disabled until it is needed. A two-wheeler
 * has no wheels to stand on.
 */
export function vehicleBody(space: Space, root: Vehicle): Hull {
  const m = massOf(root),
    { w, H, hc } = rollShape(root),
    L = m.half + m.radius,
    bike = !!root.userData.bike;
  const com = { x: 0, y: hc, z: 0 };
  const inertia = bike
    ? { x: (m.mass * L * L) / 4, y: m.inertia, z: 0.35 * hc * hc * m.mass }
    : {
        x: (m.mass * (4 * L * L + H * H)) / 12,
        y: m.inertia,
        z: (m.mass * (4 * w * w + H * H)) / 12,
      };
  const rb = space.add(
    RAPIER.RigidBodyDesc.dynamic()
      .setAdditionalMassProperties(m.mass, com, inertia, identity)
      .setEnabled(false),
    root.position.x,
    root.position.y,
    root.position.z,
  );
  const part = (desc: ColliderDesc, groups: number) =>
    space.world.createCollider(
      desc
        .setDensity(0)
        .setFriction(0.35)
        .setRestitution(0.12)
        .setCollisionGroups(groups),
      rb,
    );
  const driven = part(
    RAPIER.ColliderDesc.convexHull(drivenHull(m, Math.max(H, 1.1)))!,
    IDLE,
  );
  const thrown = part(
    RAPIER.ColliderDesc.convexHull(bodyHull(root, m))!,
    bike ? THROWN_BIKE : THROWN,
  );
  // On its wheels a car does not move up or down. It would ride up on a bike
  // lying in front of it and pin that, and itself, to the road.
  const skirt = bike
    ? null
    : part(
        RAPIER.ColliderDesc.convexHull(drivenHull(m, Math.max(H, 1.1), -0.7))!,
        SKIRT,
      );
  // Sheet metal slides; bars and pegs catch.
  thrown.setFriction(bike ? 0.6 : 0.25);
  thrown.setRestitution(0);
  thrown.setEnabled(false);
  const wheels: Hull["wheels"] = [];
  if (!bike) {
    const base = (root.userData.wheelbase ?? 2 * m.half) / 2 + 0.06;
    for (const x of [-1, 1])
      for (const z of [-1, 1]) wheels.push({ x: x * w * 0.84, z: z * base });
  }
  return { rb, driven, thrown, skirt, hc, wheels };
}
