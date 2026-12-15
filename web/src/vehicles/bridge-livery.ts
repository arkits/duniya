// Liveries for Sea Link through traffic: some Omni vans become white Mumbai
// Police patrol vans with a red/blue light bar that flashes.
//
//   const livery = dressBridgeVehicle(root, index)   // null when unchanged
//   const livery = dressPatrol(root)                 // always, for an Omni
//   livery.update(time)
import * as T from "three";
import type { Vehicle } from "../types/vehicles.ts";

export const POLICE_EVERY = 5; // every n-th Omni on the bridge is a patrol van
const OMNI_HEIGHT = 1.91; // main.ts tags Omni vans with this height

/** Pure rule: is the n-th Omni (0-based) a patrol van? */
export function isPatrol(omniIndex: number) {
  return omniIndex % POLICE_EVERY === 1;
}

let omnis = 0;
const red = new T.MeshStandardMaterial({
    color: 0x400404,
    emissive: 0xff1a10,
    emissiveIntensity: 0,
    roughness: 0.3,
  }),
  blue = new T.MeshStandardMaterial({
    color: 0x040a40,
    emissive: 0x1a40ff,
    emissiveIntensity: 0,
    roughness: 0.3,
  }),
  base = new T.MeshStandardMaterial({ color: 0x1a1b1d, roughness: 0.5 }),
  stripe = new T.MeshStandardMaterial({ color: 0x1b3f8f, roughness: 0.45 });

export function dressBridgeVehicle(root: Vehicle) {
  if (!root?.isObject3D || root.userData.height !== OMNI_HEIGHT) return null;
  if (!root.getObjectByName("Omni")?.geometry) return null;
  if (!isPatrol(omnis++)) return null;
  return dressPatrol(root);
}

/** Dress any Omni van as a patrol van (the pursuit fleet uses this). */
export function dressPatrol(root: Vehicle) {
  const shell = root?.getObjectByName?.("Omni")?.geometry;
  if (!shell) return null;
  root.userData.police = true;
  root.traverse((o) => {
    if (!o.isMesh || o.material?.name !== "OmniPaint") return;
    const paint = o.material;
    o.material = paint.clone();
    o.material.onBeforeCompile = paint.onBeforeCompile;
    o.material.customProgramCacheKey = paint.customProgramCacheKey;
    o.material.map = null;
    o.material.color.set(0xeeeeea);
  });
  const carrier = root.getObjectByName("RoofRack");
  if (carrier) carrier.visible = false;
  // Fit the light bar and stripes to the shell in local space. Mirrors,
  // ground shadows and the van's road heading must not move the stripes.
  shell.computeBoundingBox();
  const top = shell.boundingBox.max.y;
  const bar = new T.Group();
  const add = (
    mat: T.MeshStandardMaterial,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    bar.add(m);
    return m;
  };
  // Local axes: x across, z along the van (front towards -z).
  add(base, 1.05, 0.07, 0.26, 0, 0.035, 0);
  add(red, 0.46, 0.09, 0.22, -0.26, 0.11, 0);
  add(blue, 0.46, 0.09, 0.22, 0.26, 0.11, 0);
  bar.position.set(0, top - 0.01, -0.2);
  root.add(bar);
  // Blue band along both flanks.
  const half = 0.772;
  for (const s of [-1, 1]) {
    const band = new T.Mesh(new T.PlaneGeometry(2.6, 0.12), stripe);
    band.position.set(s * half, 0.82, 0);
    band.rotation.y = (s * Math.PI) / 2;
    root.add(band);
  }
  const phase = Math.random() * 2;
  return {
    update(t: number) {
      const k = ((t + phase) * 2.6) % 2,
        on = (x: number) => (Math.sin(x * Math.PI * 4) > 0 ? 5 : 0.1);
      red.emissiveIntensity = k < 1 ? on(k) : 0.1;
      blue.emissiveIntensity = k >= 1 ? on(k) : 0.1;
    },
  };
}
