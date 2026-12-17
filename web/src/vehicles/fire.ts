// Engine fires.
//
// A destroyed engine that keeps taking hits (parts.overkill, wear beyond a
// fully wrecked engine, reaching IGNITE; see damage.ts) smokes hard
// for a few seconds, then catches. The fire grows, burns for a while and
// dies back to a smoulder, and the body chars black as it goes. A burning
// vehicle's engine is dead (condition() in damage.ts gives no power). Once
// the flames have had time to reach the tank it blows up, once.
//
// root.userData.fire = { t, heat, char, fuse, blown }
//   t      seconds since the engine was wrecked
//   heat   0..1 flame size now (0 while it is only smoking)
//   char   0..1 how blackened the bodywork is
//   fuse   t at which the tank goes; Infinity with nothing in it to burn
//   blown  it has gone
//
//   checkIgnition(root)    after damage: start the countdown if wrecked
//   ignite(root)           set it alight whatever state the engine is in
//   stepFire(root, dt)     advance one vehicle's fire; returns its state
//   clearFire(root)        put it out and restore the paint (repair)
//   engineAt(root, out)    body-space engine position (Vector3-like)
//   onExplosion(fn)        fn(root) when a tank goes up

import * as T from "three";
import { keepCoat } from "./coats.ts";
import type { Vehicle } from "../types/vehicles.ts";

// A dead engine has to keep being hit to catch: this much wear past
// fully wrecked, from one huge smash or more hits on a dead engine.
export const IGNITE = 1.5;
const SMOULDER_IN = 3; // s of thick smoke before flames
const GROW = 4, // s to full blaze
  BLAZE = 28, // s at full blaze
  DIE = 14; // s burning down to a smoulder
const FUSE = [10, 17]; // s from a wrecked engine to the tank going up
const CHARRED = new T.Color(0x16130f);

const listeners = new Set<(root: Vehicle) => void>();
export function onExplosion(fn: (root: Vehicle) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function engineAt(root: T.Object3D, out: T.Vector3) {
  const data = root.userData,
    half = data.half ?? 1.19;
  const rear = data.auto || (!data.bike && half < 0.9);
  out.x = 0;
  out.y = data.bike ? 0.55 : 0.9;
  out.z = data.bike ? 0 : rear ? half + 0.25 : -(half + 0.4);
  return out;
}

export function checkIgnition(root: Vehicle) {
  if ((root.userData.parts?.overkill ?? 0) < IGNITE) return false;
  return ignite(root);
}

export function ignite(root: Vehicle) {
  if (root.userData.riderPose === "cart") return false;
  const data = root.userData;
  if (data.fire || data.parkedBus) return false;
  data.fire = {
    t: 0,
    heat: 0,
    char: 0,
    fuse: data.bicycle
      ? Infinity
      : FUSE[0] + Math.random() * (FUSE[1] - FUSE[0]),
    blown: false,
  };
  return true;
}

// Flame size over the fire's life.
function heatAt(t: number) {
  const s = t - SMOULDER_IN;
  if (s <= 0) return 0;
  if (s < GROW) return s / GROW;
  if (s < GROW + BLAZE) return 1;
  return Math.max(0.12, 1 - (s - GROW - BLAZE) / DIE);
}

/** The paint of a mesh as it was before the fire reached it. */
interface Paint {
  color: T.Color;
  roughness: number;
  metalness: number;
  emissive: number;
}
// By mesh rather than on the material: a pane shot while it burns gets another
// copy, and a material's userData only clones what JSON can hold.
const paints = new WeakMap<Vehicle, Map<T.Object3D, Paint>>();

function scorch(root: Vehicle, char: number) {
  let saved = paints.get(root);
  if (!saved) paints.set(root, (saved = new Map()));
  (function walk(o: T.Object3D) {
    // Whoever is aboard gets out with their own colours.
    if (o.name === "Rider") return;
    for (const child of o.children) walk(child);
    if (!o.isMesh || o.userData.groundShadow) return;
    const m = o.material;
    if (!m?.isMeshStandardMaterial || Array.isArray(m)) return;
    let base = saved.get(o);
    if (!base) {
      base = {
        color: m.color.clone(),
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissiveIntensity ?? 1,
      };
      saved.set(o, base);
      if (keepCoat(root, o)) {
        // clone() leaves the shader edits behind.
        const copy = m.clone();
        copy.onBeforeCompile = m.onBeforeCompile;
        copy.customProgramCacheKey = m.customProgramCacheKey;
        o.material = copy;
      }
    }
    blacken(o.material, base, char);
  })(root);
}

function blacken(m: T.MeshStandardMaterial, base: Paint, char: number) {
  m.color.copy(base.color).lerp(CHARRED, char);
  m.roughness = base.roughness + (1 - base.roughness) * char;
  m.metalness = base.metalness * (1 - char);
  // Glass and lamps stop shining.
  m.emissiveIntensity = base.emissive * (1 - 0.5 * char);
}

export function stepFire(root: Vehicle, dt: number) {
  const f = root.userData.fire;
  if (!f) return null;
  f.t += dt;
  f.heat = heatAt(f.t);
  if (!f.blown && f.t >= f.fuse) {
    f.blown = true;
    for (const fn of listeners) fn(root);
  }
  // The paint blisters and chars while it burns hot, at once in a blast.
  const char = f.blown
    ? 1
    : Math.min(1, Math.max(0, (f.t - SMOULDER_IN - 2) / 20));
  if (char - f.char > 0.02 || (char === 1 && f.char < 1)) {
    f.char = char;
    if ((root as Partial<Vehicle>).traverse) scorch(root, char);
  }
  return f;
}

export function clearFire(root: Vehicle) {
  for (const [mesh, base] of paints.get(root) ?? [])
    blacken(mesh.material, base, 0);
  paints.delete(root);
  if (root.userData) delete root.userData.fire;
}
