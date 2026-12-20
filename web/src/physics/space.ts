// The one rigid-body world that crashed vehicles, torn-off parts and spilled
// fruit share, so that each of them can hit the others.
//
//   const space = createSpace({ ground, clear });   see terrain.ts
//   space.follow(x: number, z: number)        keep the simulation's origin near the action
//   const body = space.add(desc: RigidBodyDesc, x: number, y: number, z: number)           RigidBodyDesc at a world point
//   space.place(body, x, y, z), space.at(body, out) world-space position
//   space.loose.add(thing)    something light lying about: { body, reach }.
//                             Vehicles near one are simulated with it.
//   space.eachLoose(fn)       fn(x, z, moving) for each, as of the last step
//   space.remove(thing)
//   space.step(dt, { before, after })   advance in steps of about 1/120 s
//
// The map is 15 km long. Rapier stores positions as 32-bit floats, so
// bodies are kept relative to an origin that moves along with the player.

import RAPIER from "./rapier.ts";
import { createTerrain } from "./terrain.ts";
import type { Blocks } from "./terrain.ts";
import type { Point, RoadClear } from "../types/vehicles.ts";
import type { RigidBody, RigidBodyDesc } from "@dimforge/rapier3d-compat";

/** Something light lying about, such as a bumper or a piece of fruit. */
export interface Loose {
  body: RigidBody;
  /** m from its centre to its furthest corner. */
  reach: number;
  /** Density against water's (physics/buoyancy.ts). */
  float?: number;
  /** Where it was when last asked, and in which step that was. */
  seen?: { x: number; y?: number; z: number; moving: boolean; step: number };
}
export type Space = ReturnType<typeof createSpace>;

const RATE = 120; // steps per second
const DRIFT = 600; // m from the origin before it moves
const DROWNED = -15; // m below the ground: nothing to hold it up

export function createSpace({
  ground = () => 0,
  clear = null,
  wet = null,
  blocks = null,
}: {
  ground?: (x: number, z: number, feet?: number) => number;
  clear?: RoadClear["point"] | null;
  /** Where loose things may lie in the water (physics/terrain.ts). */
  wet?: RoadClear["point"] | null;
  /** Roads over roads (physics/terrain.ts). */
  blocks?: Blocks | null;
} = {}) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  // Four passes are meant for steps of 1/60 s, and these are half as long.
  world.numSolverIterations = 2;
  const origin = { x: 0, z: 0 };
  const terrain = createTerrain(world, { ground, clear, wet, blocks, origin });
  const loose = new Set<Loose>();
  const p = { x: 0, y: 0, z: 0 };
  let steps = 0;

  // Asking the engine where each thing is crosses into WebAssembly. Dozens of
  // vehicles ask about dozens of things every step, so remember the answers.
  function whereabouts(thing: Loose) {
    const a = (thing.seen ??= { x: 0, z: 0, moving: true, step: -1 });
    if (a.step === steps) return a;
    a.step = steps;
    const moving = !thing.body.isSleeping();
    // Asleep since it was last looked at: it hasn't gone anywhere.
    if (moving || a.moving) {
      space.at(thing.body, p);
      a.x = p.x;
      a.z = p.z;
      a.y = p.y;
    }
    a.moving = moving;
    return a;
  }

  const space = {
    world,
    terrain,
    loose,
    ground,
    clear,
    origin,
    /** Water holding up one loose thing, every substep. */
    soak: null as ((thing: Loose, h: number) => void) | null,
    add(desc: RigidBodyDesc, x: number, y: number, z: number) {
      return world.createRigidBody(
        desc.setTranslation(x - origin.x, y, z - origin.z),
      );
    },
    place(body: RigidBody, x: number, y: number, z: number, wake = true) {
      p.x = x - origin.x;
      p.y = y;
      p.z = z - origin.z;
      body.setTranslation(p, wake);
    },
    at(body: RigidBody, out: Point) {
      body.translation(out);
      out.x += origin.x;
      out.z += origin.z;
      return out;
    },
    follow(x: number, z: number) {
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
    eachLoose(fn: (x: number, z: number, moving: boolean) => boolean | void) {
      for (const thing of loose) {
        const a = whereabouts(thing);
        if (fn(a.x, a.z, a.moving)) return true;
      }
      return false;
    },
    remove(thing: Loose) {
      if (loose.delete(thing)) world.removeRigidBody(thing.body);
    },
    /** Is anything loose still moving? */
    get restless() {
      for (const { body } of loose) if (!body.isSleeping()) return true;
      return false;
    },
    step(
      dt: number,
      {
        before,
        after,
      }: { before?: (h: number) => void; after?: (h: number) => void } = {},
    ) {
      steps++;
      for (const thing of loose) {
        const { x, y, z, moving } = whereabouts(thing);
        // Taking the ground from under something wakes it, only for the ground
        // to be built again: keep it for whatever lies there.
        if (!moving) {
          terrain.hold(x, z, thing.reach + 0.5);
          continue;
        }
        terrain.cover(x, z, thing.reach + 0.5);
        // Off the edge of the world: leave it there.
        if (y! < DROWNED + Math.max(-30, ground(x, z))) thing.body.sleep();
      }
      const n = Math.max(1, Math.round(dt * RATE)),
        h = dt / n;
      world.timestep = h;
      for (let i = 0; i < n; i++) {
        before?.(h);
        if (space.soak)
          for (const thing of loose)
            if (thing.seen!.moving) space.soak(thing, h);
        terrain.settle();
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
