// Walls that show what hit them. A car driven into a building, or a tank
// going up beside one, knocks plaster and brick out of it: a scar stays on
// the wall and the rubble lies at its foot. The wall itself stands.
// A shop front gives way as what it is: shutters buckle, panes star, and an
// open shop's stock lands on the pavement until there is none left.
//
//   const masonry = createMasonry({ scene, cast, ground, breakables, frontAt,
//                                   onHit });
//   masonry.knock(impact)          a vehicle hit something (damage.ts)
//   masonry.blast(x, y, z, reach)  an explosion
//   masonry.clear()

import * as T from "three";
import { createScars } from "../render/scars.ts";
import type { createBreakables } from "../physics/breakables.ts";
import type { Spec } from "../physics/props.ts";
import type { Mark } from "../render/scars.ts";
import type { Front, Trade } from "../world/storefronts.ts";
import { goodsOf, rubbleOf } from "./shop-goods.ts";
import type { CityCast } from "../types/shooting.ts";
import type { Impact } from "../types/vehicles.ts";

const HARD = 4.5; // m/s lost against a wall before any of it comes off
const SPAN = 0.35; // m either side of the blow that has to be wall too
const FLAT = 0.07; // m the surface may stray from flat between them
const AGAIN = 0.4; // s before the same stretch gives way again

const MARKS: Partial<Record<Trade, [Mark, Spec["stuff"]]>> = {
  shutter: ["shutter", "metal"],
  glass: ["glass", "glass"],
};
const SOLD = 0.45; // share of the stock still there after each blow

export function createMasonry({
  scene,
  cast,
  ground,
  breakables,
  frontAt = () => null,
  onHit = () => {},
}: {
  scene: T.Object3D;
  /** Finds the walls alone: no vehicles, people or street furniture. */
  cast: CityCast;
  ground: (x: number, z: number) => number;
  breakables: Pick<ReturnType<typeof createBreakables>, "spill">;
  /** The shop whose front is there (world/storefronts.ts). */
  frontAt?: (point: T.Vector3) => Front | null;
  onHit?: (
    point: T.Vector3,
    normal: T.Vector3,
    force: number,
    stuff: Spec["stuff"],
  ) => void;
}) {
  const scars = createScars(scene),
    left = new Map<string, number>(); // share of its stock a shop still has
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
    const size = 0.7 + 1.5 * force,
      front = frontAt(point);
    if (!front) {
      scars.wall(point, normal, size);
      breakables.spill(point, normal, speed, rubbleOf(force), {
        wide: 0.2 + 0.3 * force,
        low: -0.3,
        high: 0.9,
      });
      onHit(point, normal, force, "stone");
      return;
    }
    // Keep the mark between the shop's pillars.
    const [mark, stuff] = MARKS[front.trade] ?? ["counter", "wood"],
      wide = Math.min(
        (mark === "shutter" ? 1.6 : 1.2) * size,
        1.5 * front.half,
      );
    side.set(-normal.z, 0, normal.x);
    const along = (point.x - front.x) * side.x + (point.z - front.z) * side.z,
      room = Math.max(0, front.half - 0.65 * wide);
    a.copy(point).addScaledVector(
      side,
      Math.max(-room, Math.min(room, along)) - along,
    );
    scars.wall(a, normal, wide, mark);
    const stock = left.get(front.key) ?? 1,
      goods = goodsOf(front, force);
    left.set(front.key, stock * SOLD);
    breakables.spill(
      a,
      normal,
      speed,
      goods.slice(0, Math.ceil(goods.length * stock)),
      // Off the shelves, over the counter.
      { wide: 0.5 + force, low: 0.1, high: 1.2 },
    );
    onHit(point, normal, force, stuff);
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
    clear() {
      scars.clear();
      left.clear();
    },
  };
}
