import type { Object3D } from "three";
import type { Model } from "../types/people.ts";
import type { Vehicle } from "../types/vehicles.ts";

// Keep the parked examples in their original colours. Traffic shares the
// geometry and a small palette of lacquered finishes for each body style.
const colours: Record<string, number[]> = {
  Ambassador: [0x303332, 0x64827e],
  Maruti800: [0xb7382e, 0xe2d7b6],
  EvoIX: [0xeff0eb, 0x254389],
  Indica: [0x466683, 0x81353b],
  Santro: [0xe4e2d9, 0xaf3534],
  Corolla: [0xeeeae2, 0x495362],
  Octavia: [0x35363b, 0xc4c5c0],
  Nano: [0x84a94e, 0xbacecd],
  Swift: [0xb0bbc0, 0x24446b],
  WagonR: [0xe3e3df, 0x59565f],
  Esteem: [0x702a37, 0xe9e7d9],
  Thar: [0x242528, 0x51594c],
  Scorpio: [0x23242b, 0x626972],
  Padmini: [0x284358, 0xeddcb4],
  MarutiOmni: [0x9ba7ad, 0x567397],
  Bolero: [0x625d46, 0x414449],
  Innova: [0xe9e7e0, 0x3c4149],
  City: [0xe6e4de, 0x7a2430],
  Creta: [0xeceae4, 0x2b3f5c],
  Ace: [0x2c5f8c, 0xc9a02c],
  Traveller: [0xb9c0c4, 0x8ba3b4],
};

/** Half the width and half the length of the road that a vehicle takes up, m. */
export function footprint({ userData: u }: Pick<Vehicle, "userData">) {
  const half = u.half ?? 1.19,
    wide = u.halfWidth ?? (u.bike ? 0.39 : half < 0.9 ? 0.69 : 0.85);
  return { wide, long: half + (u.model || u.bike ? wide : 0.935) };
}

export function regionalFleet(scene: Object3D) {
  const parked: Record<string, Model> = {},
    variants: Record<string, Model[]> = {};
  for (const root of scene.children) {
    const name = root.userData.model;
    const model = { scene: root } as Model;
    parked[name] = model;
    variants[name] = [model];
    for (const tint of colours[name] ?? []) {
      const copy = root.clone();
      const shell = copy.getObjectByName(name + "_paint")!;
      const original = shell.material;
      shell.material = original.clone();
      shell.material.onBeforeCompile = original.onBeforeCompile;
      shell.material.customProgramCacheKey = original.customProgramCacheKey;
      shell.material.color.setHex(tint);
      variants[name].push({ scene: copy } as Model);
    }
  }
  // Every other slot draws from the existing mix of Premiers, sedans and Omnis.
  const rotation = [
    "Swift",
    "Innova",
    "Maruti800",
    "Ace",
    "WagonR",
    "Creta",
    "Punjab",
    "Indica",
    "City",
    "Traveller",
    "WaterTanker",
    "Esteem",
    "Bolero",
    "Corolla",
    "FireEngine",
    "Nano",
    "Santro",
    "Ambassador",
    "Thar",
    "Octavia",
    "Konkan",
    "Scorpio",
    "EvoIX",
    "MarutiOmni",
    "Padmini",
    "Ambulance",
    "tempo",
  ];
  let next = 0;
  function trafficModel(tempo: Model): Model | undefined {
    const slot = next++;
    if (slot % 2) return;
    const index = slot / 2;
    const round = Math.floor(index / rotation.length);
    const name = rotation[index % rotation.length];
    if (name === "tempo") return tempo;
    const list = variants[name];
    return list[round % list.length];
  }
  return { parked, trafficModel };
}
