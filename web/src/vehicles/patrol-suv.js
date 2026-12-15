// The Apollo Bunder patrol Bolero as a drivable pursuit vehicle.
//
//   const template = await patrolTemplate()   { scene } for main.js vehicle()
//   const livery = dressBeacons(root)          per copy: livery.update(time)
//
// The template shares geometry with every copy. Only the light bar gets
// its own materials, so each SUV flashes out of step with the others.
import * as T from "three";
import { policeJeep } from "../districts/gateway-police.js";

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
  const out = {};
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

export async function patrolTemplate(tx) {
  const root = policeJeep(tx ?? (await boleroTextures()), {
    wheels: true,
    beacons: true,
  });
  Object.assign(root.userData, SUV, { police: true });
  return { scene: root };
}

// Red and blue alternate in double pulses, a quarter second each side.
export function beaconLevels(t) {
  const k = ((t % 1) + 1) % 1,
    side = k < 0.5 ? 0 : 1,
    pulse = Math.sin(((k % 0.5) / 0.5) * Math.PI * 4) > 0;
  return side ? [0.08, pulse ? 6 : 0.08] : [pulse ? 6 : 0.08, 0.08];
}

/** Give one SUV copy its own light-bar materials. */
export function dressBeacons(root, phase = Math.random()) {
  const own = new Map();
  root.traverse((o) => {
    if (o.name !== "BeaconRed" && o.name !== "BeaconBlue") return;
    if (!own.has(o.material)) own.set(o.material, o.material.clone());
    o.material = own.get(o.material);
  });
  const [red, blue] = ["BeaconRed", "BeaconBlue"].map(
    (n) => root.getObjectByName(n)?.material,
  );
  return {
    update(time, on = true) {
      const [r, b] = on ? beaconLevels(time * 1.3 + phase) : [0.08, 0.08];
      if (red) red.emissiveIntensity = r;
      if (blue) blue.emissiveIntensity = b;
    },
  };
}
