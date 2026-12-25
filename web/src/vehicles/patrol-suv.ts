// The Apollo Bunder patrol Bolero as a drivable pursuit vehicle.
//
//   const template = await patrolTemplate()   { scene } for main.ts vehicle()
//   const livery = dressBeacons(root)          per copy: livery.update(time)
//                                              (a fire engine has them too)
//
// The template shares geometry with every copy. Only the light bar gets
// its own materials, so each SUV flashes out of step with the others.
import * as T from "three";
import { policeJeep } from "../districts/gateway-police.ts";

// Body measured from policeJeep(): bumpers at z = +-1.91, flanks at
// x = +-0.89, roof light bar at 2.01 m, hubs 2.73 m apart. The capsule
// radius is the half width, so half + halfWidth reaches the bumpers.
export const SUV = Object.freeze({
  model: "PatrolSUV",
  halfWidth: 0.89,
  half: 1.04,
  height: 2.01,
  wheelbase: 2.73,
  mass: 1750,
  doorZ: -0.32, // front doors, driver on +x (right-hand drive)
});

const TEXTURES = {
  boleroNose: "/gateway/bolero-nose.webp",
  boleroSide: "/gateway/bolero-side.webp",
  boleroRim: "/gateway/bolero-rim.webp",
  boleroRear: "/gateway/bolero-rear.webp",
};

/** The same painted panels as the Gateway jeep; missing ones stay plain. */
export async function boleroTextures(loader = new T.TextureLoader()) {
  const out: Record<string, T.Texture<HTMLImageElement>> = {};
  await Promise.all(
    Object.entries(TEXTURES).map(([key, url]) =>
      loader.loadAsync(url).then(
        (t) => {
          t.wrapS = t.wrapT = T.RepeatWrapping;
          t.anisotropy = 8;
          t.colorSpace = T.SRGBColorSpace;
          out[key] = t;
        },
        () => {},
      ),
    ),
  );
  return out;
}

export async function patrolTemplate(tx?: Parameters<typeof policeJeep>[0]) {
  const root = policeJeep(tx ?? (await boleroTextures()), {
    wheels: true,
    beacons: true,
  });
  Object.assign(root.userData, SUV, { police: true });
  return { scene: root };
}

// Flash programmes the bar runs through, as real ones do. Each step is
// [seconds, red, blue, white]: the side lenses and the clear strobe between
// them. Every flash lasts 50 ms or more so a 30 fps frame cannot skip it.
const flashes = (n: number, on: number, off: number, ...lamps: number[]) =>
  Array.from({ length: n }, () => [
    [on, ...lamps],
    [off, 0, 0, 0],
  ]).flat();
const times = (n: number, steps: number[][]) =>
  Array.from({ length: n }, () => steps).flat();
export const PROGRAMMES = [
  // Triple bursts, side to side.
  times(3, [
    ...flashes(3, 0.06, 0.05, 1, 0, 0),
    ...flashes(3, 0.06, 0.05, 0, 1, 0),
  ]),
  // Quick wig-wag with a white pop on each change.
  times(5, [
    [0.12, 1, 0, 0],
    [0.05, 0, 0, 1],
    [0.12, 0, 1, 0],
    [0.05, 0, 0, 1],
  ]),
  // Both sides together, then a white double.
  times(3, [
    ...flashes(2, 0.08, 0.06, 1, 1, 0),
    ...flashes(2, 0.05, 0.06, 0, 0, 1),
  ]),
];
const STEPS = PROGRAMMES.flat();
const CYCLE = STEPS.reduce((t, [s]) => t + s, 0);

/**
 * [red, blue, white] brightness, 0..1, at t seconds. calm is a slow
 * cross-fade for players who ask their system for less motion.
 */
export function beaconLevels(t: number, calm = false) {
  if (calm) {
    const k = 0.5 + 0.5 * Math.sin(t * 2.4);
    return [k, 1 - k, 0];
  }
  let at = ((t % CYCLE) + CYCLE) % CYCLE;
  for (const [length, ...lamps] of STEPS) {
    if (at < length) return lamps;
    at -= length;
  }
  return [0, 0, 0];
}

const IDLE = 0.08, // emissive of an unlit lens
  LIT = 9;
const OFF = [0, 0, 0];

/** Give one SUV copy its own light-bar materials. */
export function dressBeacons(
  root: T.Object3D,
  phase: number = Math.random() * CYCLE,
) {
  const own = new Map();
  const names =
    root.userData.model === "FireEngine"
      ? ["FireBeaconLeft", "FireBeaconRight"]
      : ["BeaconRed", "BeaconBlue"];
  root.traverse((o) => {
    if (!names.includes(o.name)) return;
    if (!own.has(o.material)) own.set(o.material, o.material.clone());
    o.material = own.get(o.material);
  });
  const lenses = names.map((n) => root.getObjectByName(n)?.material);
  const calm = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")
    .matches;
  const livery = {
    levels: OFF, // [red, blue, white] this frame, for patrol-lights.ts
    update(time: number, on = true) {
      livery.levels = on ? beaconLevels(time + phase, calm) : OFF;
      for (const [i, lens] of lenses.entries())
        if (lens) lens.emissiveIntensity = IDLE + LIT * livery.levels[i];
    },
  };
  return livery;
}
