// Archimedes for whatever is lying about: bumpers, crates, fruit, splinters.
//
// Each body is held up at four points, by the weight of the water each of them
// displaces, so it rolls with a wave and rights itself. Wood and fruit float,
// metal goes down at the speed where drag matches its weight.

import type { Loose, Space } from "./space.ts";
import type { RigidBody } from "@dimforge/rapier3d-compat";

const G = 9.81;
/** Density against water's, hollows included. */
export const FLOAT: Record<string, number> = {
  wood: 0.58,
  plastic: 0.4,
  fruit: 0.86,
  panel: 1.35,
  metal: 1.9,
  stone: 2.4,
  glass: 2.4,
};
const AWAKE = 45; // m from the player within which flotsam keeps bobbing

interface Surface {
  /** Height of the moving surface, or null where there is no water. */
  height(x: number, z: number): number | null;
  slope(x: number, z: number, out: { x: number; z: number }): unknown;
  /** Something broke the surface at `speed` m/s. */
  enter(x: number, z: number, mass: number, speed: number, r: number): void;
  /** Something at the surface is moving up (+) or down. */
  stir(x: number, z: number, r: number, speed: number): void;
}

const CORNERS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export function createBuoyancy(space: Space, water: Surface) {
  const tilt = { x: 0, z: 0 },
    at = { x: 0, y: 0, z: 0 },
    impulse = { x: 0, y: 0, z: 0 },
    where = { x: 0, y: 0, z: 0 };
  const afloat = new WeakMap<Loose, boolean>();

  /** One physics substep for one body. */
  function hold(thing: Loose, dt: number) {
    const body: RigidBody = thing.body;
    space.at(body, at);
    const level = water.height(at.x, at.z);
    if (level === null || at.y - thing.reach > level) {
      afloat.set(thing, false);
      return;
    }
    const v = body.linvel(),
      mass = body.mass();
    // Flat things displace all their water within a fraction of their length.
    const half = Math.min(0.3, Math.max(0.035, 0.45 * thing.reach));
    if (afloat.get(thing) === false && v.y < -0.7)
      water.enter(at.x, at.z, mass, Math.hypot(v.x, v.y, v.z), thing.reach);
    afloat.set(thing, true);
    water.slope(at.x, at.z, tilt);
    const q = body.rotation(),
      arm = thing.reach > 0.16 ? 0.55 * thing.reach : 0,
      lift = (G * mass * dt) / (thing.float ?? 0.6) / CORNERS.length;
    let wet = 0;
    for (const [a, , c] of CORNERS) {
      // The corner's offset from the centre, turned with the body.
      const lx = a * arm,
        lz = c * arm;
      const tx = 2 * q.y * lz,
        ty = 2 * (q.z * lx - q.x * lz),
        tz = -2 * q.y * lx;
      const ox = lx + q.w * tx + (q.y * tz - q.z * ty),
        oy = q.w * ty + (q.z * tx - q.x * tz),
        oz = lz + q.w * tz + (q.x * ty - q.y * tx);
      const surface = level + tilt.x * ox + tilt.z * oz,
        under = Math.min(
          1,
          Math.max(0, (surface - (at.y + oy) + half) / (2 * half)),
        );
      if (!under) continue;
      wet += under / CORNERS.length;
      // Pressure acts square to the surface, so it slides off a crest.
      impulse.x = -tilt.x * lift * under;
      impulse.y = lift * under;
      impulse.z = -tilt.z * lift * under;
      const t = body.translation();
      where.x = t.x + ox;
      where.y = t.y + oy;
      where.z = t.z + oz;
      if (arm) body.applyImpulseAtPoint(impulse, where, true);
      else body.applyImpulse(impulse, true);
    }
    if (!wet) return;
    // Drag: viscous when slow, with the square of the speed when fast. Small
    // things have more skin for their weight.
    const speed = Math.hypot(v.x, v.y, v.z),
      rough = 0.9 / Math.max(0.12, thing.reach),
      k =
        mass * (1 - Math.exp(-dt * wet * (1.4 + Math.min(40, rough * speed))));
    impulse.x = -v.x * k;
    impulse.y = -v.y * k;
    impulse.z = -v.z * k;
    body.applyImpulse(impulse, true);
    const spin = body.angvel(),
      slow = Math.exp(-dt * wet * 2.6);
    spin.x *= slow;
    spin.y *= slow;
    spin.z *= slow;
    body.setAngvel(spin, true);
  }

  return {
    hold,
    /** Once a frame: what floats near the player keeps moving, and is felt. */
    update(x: number, z: number) {
      for (const thing of space.loose) {
        if (!afloat.get(thing)) continue;
        space.at(thing.body, at);
        if (Math.hypot(at.x - x, at.z - z) > AWAKE) continue;
        const level = water.height(at.x, at.z);
        if (level === null || at.y < level - thing.reach - 0.1) continue;
        if ((thing.float ?? 0.6) < 1) thing.body.wakeUp();
        const v = thing.body.linvel().y;
        if (Math.abs(v) > 0.12) water.stir(at.x, at.z, thing.reach, v);
      }
    },
  };
}
