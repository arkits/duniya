// A car off its wheels: rolling, on its side or on its roof.
//
// rollKick(root, dv)   how a sideways velocity change dv (m/s, toward local +X
//                      when positive) trips the car over its far wheels, as
//                      { side, rate, lift }: the way it goes over, roll rate
//                      (rad/s) and upward speed (m/s). Null when it only skids.
// rollGroup(root)      the group that holds the vehicle's parts and is posed by
//                      the solver while the car is loose
// unroll(root)         put the body back upright (repair, recycle)
// rolled(root)         true while not on its wheels
//
// The tumbling itself is rigid-body simulation (solver.ts, hull.ts). The root
// keeps following the ground with a heading, because traffic, cameras and
// collision queries all read it, and the "Roll" group carries the rest of the
// pose. root.userData.roll is { side, angle, done }: side 1 when leaning
// toward local +X, angle 0 upright, π/2 on its side, π on its roof, done once
// it lies still.

import { rollShape } from "./hull.ts";
import type { Object3D } from "three";
import type { Vehicle } from "../types/vehicles.ts";

export const ROLL_DV = 5; // m/s sideways change that lifts a car

export function rolled(root: Vehicle) {
  return !!root.userData.roll;
}

export function rollKick(root: Vehicle, dv: number) {
  const u = root.userData;
  if (u.bike || u.parkedBus || (u.half ?? 1.19) > 3) return null;
  if (!(Math.abs(dv) > ROLL_DV)) return null;
  // Trip about the far sill: the kick's moment arm is the centre of mass
  // height, over the inertia about that sill. The tyres scrub off a share.
  const { w, H, hc } = rollShape(root),
    inertia = w * w + hc * hc + (4 * w * w + H * H) / 12,
    rate = (0.6 * (Math.abs(dv) - ROLL_DV * 0.4) * hc) / inertia;
  return { side: dv < 0 ? -1 : 1, rate, lift: rate * w * 0.6 };
}

export function rollGroup(root: Vehicle) {
  let g = root.userData.rollBody;
  if (!g) {
    g = new (root.constructor as typeof Object3D)();
    g.name = "Roll";
    root.userData.rollBody = g;
  }
  if (g.parent !== root) root.add(g);
  // Keep ground shadows on the road; everything else (late additions such
  // as a rider too) rolls with the body.
  if (root.children.length > 1)
    for (const o of Array.from(root.children))
      if (o !== g && !o.userData.groundShadow) g.add(o);
  return g;
}

export function unroll(root: Vehicle) {
  const g = root.userData?.rollBody;
  if (g) {
    for (const o of Array.from(g.children)) root.add(o);
    g.removeFromParent();
    delete root.userData.rollBody;
  }
  if (root.userData?.roll) delete root.userData.roll;
  for (const o of root.children ?? [])
    if (o.userData.groundShadow) o.visible = true;
}
