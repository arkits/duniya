import type { Object3D } from "three";
import type { Model } from "../types/people.ts";
import type { Vehicle } from "../types/vehicles.ts";

// Keep the parked examples in their original colours. Traffic shares the
// geometry and a small palette of lacquered finishes for each body style.
const colours: Record<string, number[]> = {
  Ambassador: [0x303332, 0x64827e],
  Maruti800: [0xb7382e, 0xe2d7b6],
  Nano: [0x84a94e, 0xbacecd],
  Swift: [0xb0bbc0, 0x24446b],
  WagonR: [0xe3e3df, 0x59565f],
  Esteem: [0x702a37, 0xe9e7d9],
  Thar: [0x242528, 0x51594c],
  Scorpio: [0x23242b, 0x626972],
  Padmini: [0x284358, 0xeddcb4],
  MarutiOmni: [0x9ba7ad, 0x567397],
  Bolero: [0x625d46, 0x414449],
};

// Existing traffic gaps assume a 4.25 m sedan. Keep those clearances
// for shorter vehicles and reserve the extra overhang at each end.
export function extraLength(root: Partial<Pick<Vehicle, "userData">>) {
  const u = root.userData;
  return u?.model ? Math.max(0, u.half! + u.halfWidth! - 2.125) : 0;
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
    "Maruti800",
    "WagonR",
    "Punjab",
    "Esteem",
    "Bolero",
    "WaterTanker",
    "Nano",
    "Ambassador",
    "Thar",
    "Konkan",
    "Scorpio",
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
