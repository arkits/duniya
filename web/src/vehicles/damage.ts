import { Matrix4, Vector3 } from "three";
import { unroll } from "../physics/rollover.ts";
import { righten } from "../physics/tipping.ts";
import { restoreCoats } from "./coats.ts";
import { restoreGlass } from "./glass.ts";
import { blowPanels, clearPanels, shedWheel, wearPanels } from "./panels.ts";
import { checkIgnition, clearFire } from "./fire.ts";
import {
  boundsIn,
  freeShape,
  measure,
  ownShape,
  placed,
  smoothOver,
} from "./shell.ts";
import { stalled } from "../physics/flotation.ts";
import type { Impact } from "../types/vehicles.ts";
import type { Mesh } from "three";
import type { BufferGeometry } from "three";
import type {
  Parts,
  Vehicle,
  VehicleData,
  Wheel,
  XZ,
} from "../types/vehicles.ts";

type Part = "front" | "rear" | "left" | "right" | "roof" | "engine";

// Vehicle damage: dented geometry plus a per-part condition model.
//
// Damage belongs to the physical vehicle, not the driving session. Geometry
// stays shared across the fleet until the first dent in a particular panel.
//
// root.userData.damage   0..1 overall wear (what the impulse solver charges).
// root.userData.parts    per-part wear, 0..1, created on the first hit:
//   front, rear, left, right   body panels (local -Z is the nose)
//   roof                       crushed when a car lands on it
//   engine                     under the bonnet (behind the cab on an auto,
//                              mid-frame on a two-wheeler)
//   wheels                     [{ key, x, z, damage, lost }] in body space; key
//                              is F/R + L/R ("FL", "RR", or "F"/"R" on a
//                              centre-line wheel). A bent wheel that keeps
//                              being hit comes off its hub: lost
//
// condition(root) turns parts into handling: engine power and top speed,
// steering pull and wobble from bent wheels, and grip.
//
// wreck(root) is what is left when the tank goes up (fire.ts): every panel
// off, the body burst outward, a wheel or two gone.
//
// onImpact(fn) reports every noticeable hit (sparks, debris, camera shake):
//   fn({ root, x, y, z, nx, nz, loss, amount, kind })
// with the strike point in world space and (nx, nz) pointing into the
// vehicle. kind is "hit", or "tip" when a two-wheeler goes over.

const listeners: Set<(e: Impact) => void> = new Set();
export function onImpact(fn: (e: Impact) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function emitImpact(event: Impact) {
  for (const fn of listeners) fn(event);
}

const originals: WeakMap<Vehicle, Map<Mesh, BufferGeometry>> = new WeakMap();
export function repair(root: Vehicle) {
  const saved = originals.get(root);
  if (saved)
    for (const [mesh, geometry] of saved) {
      freeShape(mesh.geometry);
      mesh.geometry = geometry;
    }
  originals.delete(root);
  clearPanels(root);
  clearFire(root);
  unroll(root);
  if (root.userData.tip) righten(root);
  restoreGlass(root);
  restoreCoats(root);
  delete root.userData.flood;
  delete root.userData.soaked;
  delete root.userData.afloat;
  delete root.userData.damage;
  delete root.userData.parts;
}

const SHEAR = 1.7; // wear, of 1 for a ruined wheel, at which it comes off
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sizeOf = (data: VehicleData) => {
  const half = data.half ?? 1.19;
  return {
    half,
    width: data.halfWidth ?? (data.bike ? 0.39 : half < 1 ? 0.69 : 0.94),
    nose: half + (data.model ? data.halfWidth : data.bike ? 0.413 : 0.935)!,
  };
};

// Wheel positions in body space, from the model's Wheel* nodes when it has
// them, otherwise from the capsule size.
function wheelsOf(root: Vehicle): Wheel[] {
  const data = root.userData,
    { half, width } = sizeOf(data);
  const found: Map<string, XZ & { key: string; n?: number }> = new Map();
  if ((root as Partial<Vehicle>).traverse) {
    root.updateWorldMatrix(true, true);
    const toBody = (data.rollBody ?? root).matrixWorld.clone().invert(),
      p = new Vector3();
    root.traverse((o) => {
      if (!o.name?.startsWith("Wheel") || o === root) return;
      // Only the outermost Wheel node of a nested hierarchy.
      for (let q = o.parent; q && q !== root; q = q.parent)
        if (q.name?.startsWith("Wheel")) return;
      p.setFromMatrixPosition(o.matrixWorld).applyMatrix4(toBody);
      const key =
        (p.z < 0 ? "F" : "R") +
        (Math.abs(p.x) < 0.15 ? "" : p.x < 0 ? "L" : "R");
      const w = found.get(key);
      if (w) {
        w.x = (w.x * w.n! + p.x) / (w.n! + 1);
        w.z = (w.z * w.n! + p.z) / (w.n! + 1);
        w.n!++;
      } else found.set(key, { key, x: p.x, z: p.z, n: 1 });
    });
  }
  if (!found.size) {
    const z = data.bike ? half + 0.2 : half + 0.08;
    if (data.bike)
      for (const [key, s] of [
        ["F", -1],
        ["R", 1],
      ] as const)
        found.set(key, { key, x: 0, z: s * z });
    else
      for (const [key, sx, sz] of [
        ["FL", -1, -1],
        ["FR", 1, -1],
        ["RL", -1, 1],
        ["RR", 1, 1],
      ] as const)
        found.set(key, { key, x: sx * (width - 0.16), z: sz * z });
  }
  return [...found.values()].map(({ key, x, z }) => ({ key, x, z, damage: 0 }));
}

export function partsOf(root: Vehicle): Parts {
  const data = root.userData;
  return (data.parts ??= {
    front: 0,
    rear: 0,
    left: 0,
    right: 0,
    roof: 0,
    engine: 0,
    wheels: wheelsOf(root),
  });
}

type Side = "front" | "rear" | "left" | "right";

// Spread `amount` of wear over the parts around a strike at body-space
// (x, z).
function wearParts(root: Vehicle, amount: number, x: number, z: number) {
  const data = root.userData,
    parts = partsOf(root),
    { width, nose } = sizeOf(data);
  const u = Math.max(-1, Math.min(1, z / nose)),
    v = Math.max(-1, Math.min(1, x / width));
  const w = {
    front: Math.max(0, -u - 0.2),
    rear: Math.max(0, u - 0.2),
    left: Math.max(0, -v - 0.3),
    right: Math.max(0, v - 0.3),
  };
  const sum = w.front + w.rear + w.left + w.right || 1;
  for (const k in w)
    parts[k as Side] = clamp01(
      parts[k as Side] + (2.2 * amount * w[k as Side]) / sum,
    );
  // The engine sits in the nose, behind the cab of an auto rickshaw, and
  // mid-frame on a bike where any hit can reach it.
  const engineShare =
    data.riderPose === "cart"
      ? 0
      : data.bike
        ? 0.45
        : data.auto ||
            data.model === "Nano" ||
            (!data.model && (data.half ?? 1.19) < 0.9)
          ? w.rear / sum
          : w.front / sum;
  const engine = parts.engine + 1.5 * amount * engineShare;
  parts.engine = clamp01(engine);
  // Punishment past a dead engine: what sets it alight (fire.ts).
  if (engine > 1) parts.overkill = (parts.overkill ?? 0) + engine - 1;
  for (const wheel of parts.wheels) {
    const d = ((x - wheel.x) ** 2 + (z - wheel.z) ** 2) / 0.95 ** 2;
    if (d >= 1 || wheel.lost) continue;
    wheel.wear = (wheel.wear ?? wheel.damage) + 2.6 * amount * (1 - d);
    wheel.damage = clamp01(wheel.wear);
    // Never the last two: something has to hold the car up.
    if (
      wheel.wear > SHEAR &&
      !data.bike &&
      parts.wheels.filter((w) => !w.lost).length > 2
    )
      shedWheel(root, wheel, sideways(root, wheel.x, 1.5 + Math.random()));
  }
}

// Off the side of the body it was on, in the world.
function sideways(root: Vehicle, x: number, speed: number) {
  const s = Math.sign(x) * speed,
    yaw = root.rotation?.y ?? 0;
  return {
    x: Math.cos(yaw) * s,
    y: 0.8 + Math.random() * speed,
    z: -Math.sin(yaw) * s,
  };
}

export function wreck(root: Vehicle) {
  const data = root.userData,
    parts = partsOf(root);
  data.damage = 1;
  for (const k of ["front", "rear", "left", "right", "roof", "engine"] as const)
    parts[k] = 1;
  const saved = (mesh: Mesh) => keep(root, mesh);
  if (data.bike || !root.traverse) return;
  blowPanels(root, saved);
  const on = parts.wheels.filter((w) => !w.lost);
  for (const wheel of on) wheel.damage = 1;
  for (let n = on.length > 3 ? 2 : 1; n > 0 && on.length; n--) {
    const [wheel] = on.splice(Math.floor(Math.random() * on.length), 1);
    shedWheel(root, wheel, sideways(root, wheel.x, 3 + Math.random() * 3));
  }
  // The bonnet and roof bulge where the blast went through.
  const { nose } = sizeOf(data);
  dentBody(root, 0.55, 0, -nose * 0.6, 0, -0.4, { y: 1 });
  dentBody(root, 0.5, 0, nose * 0.35, 0, 0.3, { y: 1.1 });
}

// Scuffs that bypass the impulse model (a bike falling over).
export function scuff(root: Vehicle, part: Part, amount: number) {
  const parts = partsOf(root);
  parts[part] = clamp01(parts[part] + amount);
  root.userData.damage = clamp01((root.userData.damage ?? 0) + amount * 0.3);
}

const HEALTHY = Object.freeze({
  power: 1,
  top: 1,
  pull: 0,
  wobble: 0,
  grip: 1,
});

// Handling consequences of the current parts.
export function condition(root: Vehicle) {
  const now = dryCondition(root);
  // A drowned engine turns nothing.
  return stalled(root.userData) ? { ...now, power: 0 } : now;
}
function dryCondition(root: Vehicle) {
  const data = root.userData,
    parts = data?.parts;
  if (!parts) {
    const d = data?.damage ?? 0;
    return d ? { ...HEALTHY, power: 1 - 0.68 * d, top: 1 - 0.51 * d } : HEALTHY;
  }
  // A burning engine is dead; the car only rolls.
  if (data.fire) return { ...HEALTHY, power: 0, top: 0.01, grip: 0.9 };
  const e = parts.engine;
  let pull = 0,
    worst = 0,
    sum = 0,
    lost = 0;
  for (const w of parts.wheels) {
    // A bent wheel drags: the car pulls toward that side (+ is left).
    const lever = w.key[0] === "F" ? 1 : 0.45;
    if (w.x) pull += Math.sign(-w.x) * w.damage ** 1.5 * lever;
    worst = Math.max(worst, w.damage);
    sum += w.damage;
    if (w.lost) lost++;
  }
  const mean = parts.wheels.length ? sum / parts.wheels.length : 0;
  // A bare hub drags along the road: it still moves, but not far or straight.
  return {
    power:
      Math.max(0.12, 1 - 0.8 * e ** 1.2) * (1 - 0.25 * mean) * 0.75 ** lost,
    top: Math.max(0.25, 1 - 0.6 * e) * (1 - 0.3 * worst) * 0.6 ** lost,
    pull: 0.09 * pull * (1 + 0.5 * lost),
    wobble: worst > 0.25 ? (worst - 0.25) / 0.75 : 0,
    grip: 1 - (data.bike ? 0.4 : 0.28) * mean,
  };
}

// Loss of speed normal to the contact in m/s. nx,nz point INTO the vehicle.
// For wall contacts, locate the strike at the support point of its capsule.
// `at` places a strike off the usual bumper height: { y } in body space,
// roof: true to crush downward from the top, ground: true when the road
// is what hit it (sparks at road level), wall: true for a wall whose contact
// point is known.
/**
 * @param cx contact point in the world; left out for walls
 */
export function damageVehicle(
  root: Vehicle,
  loss: number,
  nx: number,
  nz: number,
  cx?: number,
  cz?: number,
  at: {
    y?: number;
    roof?: boolean;
    ground?: boolean;
    wall?: boolean;
  } | null = null,
) {
  if (!(loss > 1.4)) return;
  const data = root.userData;
  const c = Math.cos(root.rotation?.y ?? 0),
    s = Math.sin(root.rotation?.y ?? 0);
  const dx = c * nx - s * nz,
    dz = s * nx + c * nz;
  const { half, width } = sizeOf(data);
  const px = root.position?.x ?? 0,
    pz = root.position?.z ?? 0;
  const x = cx == null ? -dx * width : c * (cx - px) - s * (cz! - pz);
  const z =
    cz == null
      ? -dz * width - Math.sign(dz) * half
      : s * (cx! - px) + c * (cz - pz);
  const previous = data.damage ?? 0;
  const raw = loss > 2.6 ? (loss - 2.6) ** 1.35 / 65 : 0,
    amount = Math.min(1 - previous, raw);
  emitImpact({
    root,
    kind: "hit",
    x: px + c * x + s * z,
    y: (root.position?.y ?? 0) + (at?.ground ? 0.12 : data.bike ? 0.55 : 0.5),
    z: pz - s * x + c * z,
    nx,
    nz,
    loss,
    amount,
    wall: at ? !!at.wall : cx == null,
  });
  if (raw <= 0) return;
  // Parts keep wearing after the body as a whole is written off.
  if (at?.roof) {
    const parts = partsOf(root);
    parts.roof = clamp01(parts.roof + 2.2 * raw);
    // A roof corner also folds the pillar on that side.
    wearParts(root, raw * 0.4, x, z);
  } else wearParts(root, raw, x, z);
  if (amount > 0) {
    data.damage = previous + amount;
    if ((root as Partial<Vehicle>).traverse)
      dentBody(root, amount, x, z, dx, dz, at);
  }
  // Bumpers and doors hang loose, then tear away.
  if ((root as Partial<Vehicle>).traverse && !data.bike)
    wearPanels(root, raw, x, z, nx, nz, (mesh) => keep(root, mesh));
  // A wrecked engine catches fire.
  checkIgnition(root);
}

// Copy a mesh's geometry before its first change, for repair().
function keep(root: Vehicle, mesh: Mesh) {
  const saved = originals.get(root) ?? new Map();
  originals.set(root, saved);
  if (saved.has(mesh)) return;
  saved.set(mesh, mesh.geometry);
  mesh.geometry = ownShape(mesh.geometry);
}

function dentBody(
  root: Vehicle,
  amount: number,
  x: number,
  z: number,
  dx: number,
  dz: number,
  at: { y?: number; roof?: boolean; ground?: boolean } | null,
) {
  const data = root.userData,
    { half } = sizeOf(data);
  const reach = data.bike ? 0.72 : half < 1 ? 1.03 : 1.45,
    hy = at?.y ?? 0.68;
  root.updateWorldMatrix(true, true);
  // Body space is the roll group's when the car lies on its side or roof.
  const local = (data.rollBody ?? root).matrixWorld.clone().invert(),
    middle = new Vector3(x, hy, z),
    p = new Vector3(),
    // A roof blow spreads along the car.
    far = at?.roof ? 2 * reach : reach;
  function dent(mesh: Vehicle) {
    if (
      mesh.name.startsWith("Wheel") ||
      mesh.name === "Rider" ||
      mesh.isSkinnedMesh ||
      mesh.userData.bullock ||
      mesh.userData.panel
    )
      return;
    if (mesh.isMesh && mesh.material.isMeshStandardMaterial) {
      const toBody = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
      if (boundsIn(mesh.geometry, toBody).distanceToPoint(middle) < far)
        press(mesh as Vehicle & Mesh, toBody);
    }
    for (const child of mesh.children) dent(child);
  }
  function press(mesh: Mesh, toBody: Matrix4) {
    const all = placed(mesh.geometry, toBody),
      back = toBody.clone().invert();
    let moved: Uint8Array | null = null;
    for (let i = 0, k = 0; k < all.length; i++, k += 3) {
      const px = all[k],
        py = all[k + 1],
        pz = all[k + 2];
      const d =
        ((px - x) ** 2 +
          (at?.roof ? 0.25 : 1) * (pz - z) ** 2 +
          (py - hy) ** 2) /
        reach ** 2;
      if (d >= 1 || py < 0.13) continue;
      if (!moved) {
        keep(root, mesh);
        moved = new Uint8Array(all.length / 3);
      }
      // Shared coordinates at UV seams must receive identical displacements.
      // Panels crumple: the push follows the impact, with a ripple so a
      // flat panel buckles instead of moving as one sheet.
      const crush = reach * 0.5 * amount * (1 - d) ** 2;
      const rise = at?.roof
        ? -crush * (0.8 + 0.2 * Math.sin(9 * pz))
        : crush * (0.2 + 0.2 * Math.sin(23 * py + 6 * pz));
      const ripple = 0.75 + 0.25 * Math.sin(17 * px + 11 * pz + 7 * py);
      p.set(
        px + dx * crush * ripple,
        py + rise,
        pz + dz * crush * ripple,
      ).applyMatrix4(back);
      mesh.geometry.attributes.position.setXYZ(i, p.x, p.y, p.z);
      moved[i] = 1;
    }
    if (!moved) return;
    mesh.geometry.attributes.position.needsUpdate = true;
    smoothOver(mesh.geometry, moved);
    measure(mesh.geometry);
  }
  dent(root);
}
