// The one rigid-body world that crashed vehicles, torn-off parts and spilled
// fruit share, so that each of them can hit the others.
//
//   const space = createSpace({ ground, clear });   see terrain.js
//   space.follow(x, z)        keep the simulation's origin near the action
//   const body = space.add(desc, x, y, z)           RigidBodyDesc at a world point
//   space.place(body, x, y, z), space.at(body, out) world-space position
//   space.loose.add(thing)    something light lying about: { body, reach }.
//                             Vehicles near one are simulated with it.
//   space.remove(thing)
//   space.step(dt, { before, after })   advance in steps of about 1/120 s
//
// The map is 15 km long. Rapier stores positions as 32-bit floats, so
// bodies are kept relative to an origin that moves along with the player.

import RAPIER from "./rapier.js";
import { createTerrain } from "./terrain.js";

const RATE = 120; // steps per second
const DRIFT = 600; // m from the origin before it moves
const DROWNED = -15; // m below the ground: nothing to hold it up

export function createSpace(
  /** @type {{ ground?: (x: number, z: number) => number, clear?: any }} */
  { ground = () => 0, clear = null } = {},
) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const origin = { x: 0, z: 0 };
  const terrain = createTerrain(world, { ground, clear, origin });
  const loose = new Set();
  const p = { x: 0, y: 0, z: 0 };

  const space = {
    world,
    terrain,
    loose,
    ground,
    clear,
    origin,
    add(desc, x, y, z) {
      return world.createRigidBody(
        desc.setTranslation(x - origin.x, y, z - origin.z),
      );
    },
    place(body, x, y, z, wake = true) {
      p.x = x - origin.x;
      p.y = y;
      p.z = z - origin.z;
      body.setTranslation(p, wake);
    },
    at(body, out) {
      body.translation(out);
      out.x += origin.x;
      out.z += origin.z;
      return out;
    },
    follow(x, z) {
      if (Math.abs(x - origin.x) < DRIFT && Math.abs(z - origin.z) < DRIFT)
        return;
      const nx = Math.round(x),
        nz = Math.round(z),
        dx = origin.x - nx,
        dz = origin.z - nz;
      terrain.clear();
      world.forEachRigidBody((body) => {
        const t = body.translation();
        t.x += dx;
        t.z += dz;
        body.setTranslation(t, false);
      });
      origin.x = nx;
      origin.z = nz;
    },
    remove(thing) {
      if (loose.delete(thing)) world.removeRigidBody(thing.body);
    },
    /** Is anything loose still moving? */
    get restless() {
      for (const { body } of loose) if (!body.isSleeping()) return true;
      return false;
    },
    step(
      dt,
      /** @type {{ before?: (h: number) => void, after?: (h: number) => void }} */
      { before, after } = {},
    ) {
      for (const thing of loose) {
        if (thing.body.isSleeping()) continue;
        space.at(thing.body, p);
        terrain.cover(p.x, p.z, thing.reach + 0.5);
        // Off the edge of the world: leave it there.
        if (p.y < DROWNED + Math.max(-30, ground(p.x, p.z))) thing.body.sleep();
      }
      const n = Math.max(1, Math.round(dt * RATE)),
        h = dt / n;
      world.timestep = h;
      for (let i = 0; i < n; i++) {
        before?.(h);
        world.step();
        after?.(h);
      }
      terrain.expire(dt);
    },
    free() {
      loose.clear();
      world.free();
    },
  };
  return space;
}
