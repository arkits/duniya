// Engine fires.
//
// A destroyed engine that keeps taking hits (parts.overkill, wear beyond a
// fully wrecked engine, reaching IGNITE; see damage.js) smokes hard
// for a few seconds, then catches. The fire grows, burns for a while and
// dies back to a smoulder, and the body chars black as it goes. A burning
// vehicle's engine is dead (condition() in damage.js gives no power).
//
// root.userData.fire = { t, heat, char }
//   t      seconds since the engine was wrecked
//   heat   0..1 flame size now (0 while it is only smoking)
//   char   0..1 how blackened the bodywork is
//
//   checkIgnition(root)    after damage: start the countdown if wrecked
//   stepFire(root, dt)     advance one vehicle's fire; returns its state
//   clearFire(root)        put it out and restore the paint (repair)
//   engineAt(root, out)    body-space engine position (Vector3-like)

import * as T from "three";

// A dead engine has to keep being hit to catch: this much wear past
// fully wrecked, from one huge smash or more hits on a dead engine.
export const IGNITE = 1.5;
const SMOULDER_IN = 3; // s of thick smoke before flames
const GROW = 4, // s to full blaze
  BLAZE = 28, // s at full blaze
  DIE = 14; // s burning down to a smoulder
const CHARRED = new T.Color(0x16130f);

export function engineAt(root, out) {
  const data = root.userData,
    half = data.half ?? 1.19;
  const rear = data.auto || (!data.bike && half < 0.9);
  out.x = 0;
  out.y = data.bike ? 0.55 : 0.9;
  out.z = data.bike ? 0 : rear ? half + 0.25 : -(half + 0.4);
  return out;
}

export function checkIgnition(root) {
  const data = root.userData;
  if (data.fire || data.parkedBus) return false;
  if ((data.parts?.overkill ?? 0) < IGNITE) return false;
  data.fire = { t: 0, heat: 0, char: 0 };
  return true;
}

// Flame size over the fire's life.
function heatAt(t) {
  const s = t - SMOULDER_IN;
  if (s <= 0) return 0;
  if (s < GROW) return s / GROW;
  if (s < GROW + BLAZE) return 1;
  return Math.max(0.12, 1 - (s - GROW - BLAZE) / DIE);
}

const paints = new WeakMap(); // root -> Map(mesh -> original material)

function scorch(root, char) {
  let saved = paints.get(root);
  if (!saved) paints.set(root, (saved = new Map()));
  root.traverse((o) => {
    if (!o.isMesh || o.userData.groundShadow || o.name === "Rider") return;
    const m = o.material;
    if (!m?.isMeshStandardMaterial || Array.isArray(m)) return;
    if (!saved.has(o)) {
      saved.set(o, m);
      o.material = m.clone();
      o.material.userData.base = {
        color: m.color.clone(),
        roughness: m.roughness,
        metalness: m.metalness,
        emissive: m.emissiveIntensity ?? 1,
      };
    }
    const base = o.material.userData.base;
    if (!base) return;
    o.material.color.copy(base.color).lerp(CHARRED, char);
    o.material.roughness = base.roughness + (1 - base.roughness) * char;
    o.material.metalness = base.metalness * (1 - char);
    // Glass and lamps stop shining.
    if (o.material.emissive)
      o.material.emissiveIntensity = base.emissive * (1 - 0.5 * char);
  });
}

export function stepFire(root, dt) {
  const f = root.userData.fire;
  if (!f) return null;
  f.t += dt;
  f.heat = heatAt(f.t);
  // The paint blisters and chars while it burns hot.
  const char = Math.min(1, Math.max(0, (f.t - SMOULDER_IN - 2) / 20));
  if (char - f.char > 0.02 || (char === 1 && f.char < 1)) {
    f.char = char;
    if (root.traverse) scorch(root, char);
  }
  return f;
}

export function clearFire(root) {
  const saved = paints.get(root);
  if (saved)
    for (const [mesh, material] of saved) {
      mesh.material.dispose();
      mesh.material = material;
    }
  paints.delete(root);
  if (root.userData) delete root.userData.fire;
}
