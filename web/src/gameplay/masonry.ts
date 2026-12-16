// Walls that show what hit them. A car driven into a building, or a tank
// going up beside one, knocks plaster and brick out of it: a scar stays on
// the wall and the rubble lies at its foot. The wall itself stands.
//
//   const masonry = createMasonry({ scene, cast, ground, breakables, onHit });
//   masonry.knock(impact)          a vehicle hit something (damage.ts)
//   masonry.blast(x, y, z, reach)  an explosion
//   masonry.clear()

import * as T from "three";
import { createScars } from "../render/scars.ts";
import type { createBreakables } from "../physics/breakables.ts";
import type { CityCast } from "../types/shooting.ts";
import type { Impact } from "../types/vehicles.ts";

const HARD = 4.5; // m/s lost against a wall before any of it comes off
const SPAN = 0.35; // m either side of the blow that has to be wall too
const FLAT = 0.07; // m the surface may stray from flat between them
const AGAIN = 0.4; // s before the same stretch gives way again

const PLASTER = new T.Color(0x9c907f),
  BRICK = new T.Color(0x6b483a);

export function createMasonry({
  scene,
  cast,
  ground,
  breakables,
  onHit = () => {},
}: {
  scene: T.Object3D;
  /** Finds the walls alone: no vehicles, people or street furniture. */
  cast: CityCast;
  ground: (x: number, z: number) => number;
  breakables: Pick<ReturnType<typeof createBreakables>, "crumble">;
  onHit?: (point: T.Vector3, normal: T.Vector3, force: number) => void;
}) {
  const scars = createScars(scene);
  const from = new T.Vector3(),
    to = new T.Vector3(),
    side = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  // The first question makes the cast index the scenery, which takes a while:
  // ask it now and not in the middle of a crash.
  cast(from.set(0, 900, 0), to.set(0, 901, 0));
  let last = { x: 0, z: 0, t: -Infinity };

  function probe(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    reach: number,
  ) {
    from.set(x, y, z);
    to.set(x + dx * reach, y, z + dz * reach);
    const hit = cast(from, to);
    return hit?.kind === "wall" ? hit.point : null;
  }

  /** Where the way from (x, y, z) along (dx, dz) ends at a flat wall. */
  function wallAt(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    reach: number,
  ) {
    const point = probe(x, y, z, dx, dz, reach);
    if (!point) return null;
    side.set(-dz, 0, dx).multiplyScalar(SPAN);
    const left = probe(x - side.x, y, z - side.z, dx, dz, reach + 1),
      right = probe(x + side.x, y, z + side.z, dx, dz, reach + 1);
    if (!left || !right) return null; // a post or a corner
    a.subVectors(right, left);
    const normal = new T.Vector3(-a.z, 0, a.x).normalize();
    if (normal.x * dx + normal.z * dz > 0) normal.negate();
    if (Math.abs(b.subVectors(point, left).dot(normal)) > FLAT) return null;
    if (normal.x * dx + normal.z * dz > -0.35) return null; // a graze
    return { point, normal };
  }

  function wound(
    { point, normal }: { point: T.Vector3; normal: T.Vector3 },
    force: number, // 0..1
    speed: number,
  ) {
    const size = 0.7 + 1.5 * force;
    scars.wall(point, normal, size);
    const tint = Math.random() < 0.5 ? BRICK : PLASTER;
    breakables.crumble(
      point,
      normal,
      speed,
      Math.round(3 + 9 * force),
      0.1 + 0.16 * force,
      tint,
    );
    onHit(point, normal, force);
  }

  return {
    scars,
    knock(e: Impact) {
      if (!e.wall || e.loss < HARD) return false;
      const now = performance.now() / 1000;
      if (now - last.t < AGAIN && Math.hypot(e.x - last.x, e.z - last.z) < 2)
        return false;
      const l = Math.hypot(e.nx, e.nz) || 1,
        nx = e.nx / l,
        nz = e.nz / l;
      const wall = wallAt(e.x + nx, e.y + 0.15, e.z + nz, -nx, -nz, 2.4);
      if (!wall) return false;
      last = { x: e.x, z: e.z, t: now };
      const heft = e.root.userData.bike ? 0.35 : 1;
      wound(wall, heft * Math.min(1, (e.loss - HARD + 2) / 16), e.loss);
      return true;
    },
    blast(x: number, y: number, z: number, reach: number) {
      const road = ground(x, z),
        normal = new T.Vector3(
          ground(x - 1, z) - ground(x + 1, z),
          2,
          ground(x, z - 1) - ground(x, z + 1),
        ).normalize();
      // Not under a bridge it happened on top of, nor up in the air.
      if (Math.abs(road - y) < 1.2)
        scars.soot(a.set(x, road, z).clone(), normal, reach * 0.95);
      const found: T.Vector3[] = [];
      for (let i = 0; i < 12; i++) {
        const turn = (i / 12) * 2 * Math.PI,
          wall = wallAt(
            x,
            y + 0.9,
            z,
            Math.cos(turn),
            Math.sin(turn),
            0.6 * reach,
          );
        if (!wall || found.some((p) => p.distanceTo(wall.point) < 2.2))
          continue;
        found.push(wall.point);
        const gap = Math.hypot(wall.point.x - x, wall.point.z - z);
        wound(wall, Math.max(0.15, 1 - gap / (0.6 * reach)), 9);
      }
      return found.length;
    },
    clear: scars.clear,
  };
}
