import { Vector3 } from "three";
import type { Group } from "three";
import type { Vehicle } from "../types/vehicles.ts";
import type { XZ } from "../types/vehicles.ts";

type Clear = (p: Vector3, radius?: number) => boolean;

// MumbaiPawn's acceleration, braking and air control, in metres and seconds.
// Restore only the velocity that actually travelled so a blocked run doesn't
// build up speed against a parked car. Arena dodges keep their own timing.
export function createLocomotion() {
  const probe = new Vector3();
  let vx = 0,
    vz = 0;
  function move(p: Vector3, dx: number, dz: number, clear: Clear) {
    probe.set(p.x + dx, p.y, p.z + dz);
    if (!clear(probe)) return false;
    p.x = probe.x;
    p.z = probe.z;
    return true;
  }
  return {
    reset() {
      vx = vz = 0;
    },
    /** Current ground velocity (m/s). */
    get velocity() {
      return { x: vx, z: vz };
    },
    /** Carry momentum in, e.g. out of a vault. */
    carry(x: number, z: number) {
      vx = x;
      vz = z;
    },
    step(
      root: Group,
      direction: Vector3,
      dt: number,
      sprint: boolean,
      airborne: boolean,
      clear: Clear,
      arena = false,
    ) {
      if (!(dt > 0)) return 0;
      const p = root.position,
        x = p.x,
        z = p.z;
      const speed = sprint ? 5.5 : 1.85;
      const ax = direction.x * speed - vx,
        az = direction.z * speed - vz;
      const accel = airborne ? 7.4 : direction.x || direction.z ? 18.8 : 27;
      const k = arena
        ? 1
        : Math.min(1, (accel * dt) / (Math.hypot(ax, az) || 1));
      vx += ax * k;
      vz += az * k;
      const steps = Math.ceil((Math.hypot(vx, vz) * dt) / 0.1);
      if (!steps) return 0;
      const dx = (vx * dt) / steps,
        dz = (vz * dt) / steps;
      for (let i = 0; i < steps; i++) {
        if (move(p, dx, dz, clear)) continue;
        // Sliding along either wall is still possible at a blocked corner.
        const slideX = dx && move(p, dx, 0, clear);
        const slideZ = dz && move(p, 0, dz, clear);
        if (!slideX && !slideZ) break;
      }
      vx = (p.x - x) / dt;
      vz = (p.z - z) / dt;
      // Face actual motion, retaining the intended facing against a wall.
      const distance = Math.hypot(p.x - x, p.z - z);
      if (distance || direction.x || direction.z) {
        const desired = distance
          ? Math.atan2(vx, vz)
          : Math.atan2(direction.x, direction.z);
        const delta = desired - root.rotation.y;
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
        const limit = (((airborne ? 310 : 640) * Math.PI) / 180) * dt;
        root.rotation.y += Math.max(-limit, Math.min(limit, turn));
      }
      return distance;
    },
  };
}

// The knockdown solver probes plain positions as well as Three vectors.
// Resolve directly in the ground plane, including rotated and rolling buses.
export function overlapsVehicle(point: XZ & { y?: number }, car: Vehicle) {
  const x = point.x - car.position.x,
    z = point.z - car.position.z;
  const { half = 1.19, halfWidth, parkedBus, bike } = car.userData;
  const r = (halfWidth ?? (bike ? 0.413 : 0.935)) + 0.3;
  if (
    !car.visible ||
    Math.abs(point.y! - car.position.y) > 2.2 ||
    x * x + z * z > (half + r) ** 2 + (parkedBus ? r * r : 0)
  )
    return false;
  const c = Math.cos(car.rotation.y),
    s = Math.sin(car.rotation.y);
  const side = x * c - z * s,
    end = Math.max(0, Math.abs(x * s + z * c) - half);
  return parkedBus
    ? Math.abs(side) < r && end < 1.39
    : side * side + end * end < r * r;
}
