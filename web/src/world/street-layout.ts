// Pure placement rules for the Fort street dressing: projecting blade signs,
// upper-floor boards, rooftop hoardings, wall-side clutter and overhead cables.
// No three.js import, so the layout can be unit tested and exported as data
// (e.g. for a future Unreal port). Coordinates are world metres; `yaw` uses
// the same convention as world.ts (outward wall normal = [sin yaw, cos yaw]).

import type { Vehicle } from "../types/vehicles.ts";

/** A lot along a street: wall centre a, b and the way it faces. */
export interface Lot {
  i: number;
  j: number;
  k: number;
  l: number;
  a: number;
  b: number;
  yaw: number;
  style: number;
  height: number;
  levels: number;
  heritage?: boolean;
  imported?: boolean;
  /** The half of the front, by the sign of u, its projecting bays take. */
  bays?: number;
  /** How far window hoods and condensers stand out of the wall. */
  relief?: number;
  /** Tiled, so nothing can stand on it. */
  pitched?: boolean;
  [detail: string]: any;
}
export interface Slot {
  x: number;
  z: number;
  yaw: number;
  seed: number;
}

// Fictional businesses for the sign atlases. [marathi, english, background, ink]
export const BOARDS = [
  ["क्रॉफर्ड बाजार", "CRAWFORD BAZAAR", "#f2e6c8", "#7c1d16"],
  ["शांती लॉज", "SHANTI LODGE", "#1f4f8a", "#fff3d6"],
  ["डॉ. देसाई क्लिनिक", "DR. DESAI CLINIC", "#ffffff", "#0d5f43"],
  ["गणेश ज्वेलर्स", "GANESH JEWELLERS", "#7b1a1a", "#f6d36b"],
  ["प्रगती क्लासेस", "PRAGATI CLASSES", "#f6d23c", "#1b1b1b"],
  ["अमर टेलर्स", "AMAR TAILORS", "#24343f", "#f4efe2"],
  ["सोलकर चहा", "SOLKAR CHAI & VADA PAV", "#f0b41c", "#7e1b12"],
  ["न्यू इंडिया बँक", "NEW INDIA CO-OP BANK", "#0f6aa6", "#ffffff"],
  ["महालक्ष्मी स्टील", "MAHALAXMI STEEL", "#d84d1b", "#fff7e0"],
  ["फोटो स्टुडिओ", "KIRAN PHOTO STUDIO", "#2c2c2c", "#ffd24a"],
  ["साई ट्रॅव्हल्स", "SAI TOURS & TRAVELS", "#ffffff", "#c2261d"],
  ["दिलखुश हॉटेल", "DILKHUSH HOTEL", "#8d2a1b", "#ffe9b0"],
  ["ऑप्टिशियन", "VISION OPTICIANS", "#dfeef4", "#14466e"],
  ["झेरॉक्स", "XEROX · LAMINATION", "#ffe800", "#c4161c"],
  ["बॉम्बे बूट हाऊस", "BOMBAY BOOT HOUSE", "#3d2a1d", "#f3c78c"],
  ["मोबाईल गॅलरी", "MOBILE GALLERY", "#e3262b", "#ffffff"],
];
// Vertical blade signs. [stacked english, marathi strip, background, ink]
export const BLADES = [
  ["HOTEL", "हॉटेल", "#b0201a", "#fff2c4"],
  ["LODGE", "लॉज", "#1f4f8a", "#ffffff"],
  ["CLINIC", "दवाखाना", "#ffffff", "#c11d1d"],
  ["SAREES", "साड्या", "#6d1f5e", "#ffd66b"],
  ["BAR", "बार", "#151515", "#f7c845"],
  ["DENTAL", "दंत", "#eaf6f8", "#0b6c8a"],
  ["GOLD", "सोने", "#7b1a1a", "#f6d36b"],
  ["CYBER", "कॅफे", "#1d6b3a", "#ffffff"],
];
// Hoarding art (procedural). [headline, subline, sky, accent]
export const ADS = [
  ["MONSOON SALE", "UPTO 50% OFF · DADAR", "#0c5aa6", "#ffd400"],
  ["CHAMPION PAINTS", "रंग जो टिके", "#d4232b", "#ffffff"],
  ["KESARI CHAI", "हर घूँट में ताज़गी", "#f1a51b", "#5a1a0d"],
  ["SAMUDRA BANK", "HOME LOANS 8.4%", "#0d3b66", "#f4d35e"],
];

const hash = (a: number, b: number, c = 0) => {
  let h = Math.imul(a * 73856093 + 1, 2654435761) ^ Math.imul(b + 7, 19349663);
  h = Math.imul(h ^ (h >>> 15) ^ Math.imul(c + 3, 83492791), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/**
 * The half of a front to build bays on: the other one from the wall hoarding
 * where a corner lot faces a side street, and otherwise either.
 */
export function baySide({
  i,
  j,
  k,
  l,
  yaw,
}: Pick<Lot, "i" | "j" | "k" | "l" | "yaw">) {
  const cross = Math.abs(Math.sin(yaw)) < 0.5;
  if (cross && (k === 0 || k === 3))
    return (k === 3 ? -1 : 1) * Math.sign(Math.cos(yaw));
  return hash(i * 5 + k, j * 3 + l, 23) < 0.5 ? -1 : 1;
}
// Local (u along the wall, t out from the lot centre) to world.
export function toWorld(
  f: Pick<Lot, "a" | "b" | "yaw">,
  u: number,
  t: number,
): Vec2 {
  const s = Math.sin(f.yaw),
    c = Math.cos(f.yaw);
  return [f.a + s * t + c * u, f.b + c * t - s * u];
}

// Clear walking strip on each pavement, measured from the facade plane.
export const WALL_STRIP = 1.15;

export function layoutFrontage(frontage: Lot[]) {
  const blades = [],
    boards = [],
    hoardings = [],
    clutter = [];
  for (const f of frontage) {
    if (f.heritage) continue;
    const r1 = hash(f.i * 7 + f.k, f.j * 11 + f.l, Math.round(f.yaw * 10));
    const r2 = hash(f.j + 31, f.k * 5 + f.l, f.i + 9);
    const r3 = hash(f.l + 3, f.i * 13 + f.j, f.k + 17);
    // Blade signs project from the pilaster at the lot edge and from the centre.
    for (const [u, chance, salt] of f.imported
      ? []
      : [
          [5.97, 0.85, 1],
          [-0.1, 0.5, 2],
        ]) {
      const r = hash(f.i + salt, f.j * 3 + f.k, f.l * 7 + salt);
      if (r > chance) continue;
      const h = 2.6 + Math.floor(r * 9) * 0.3;
      const y = 4.15 + h / 2 + (r3 > 0.5 && f.height > 12 ? 3 : 0);
      if (y + h / 2 > f.height - 0.4) continue;
      const w = 0.95 + (salt === 1 ? 0.2 : 0);
      const [x, z] = toWorld(f, u, 6.27 + w / 2);
      blades.push({
        x,
        y,
        z,
        yaw: f.yaw + Math.PI / 2,
        w,
        h,
        id: Math.floor(hash(f.k, f.l, f.j + salt * 5) * BLADES.length),
      });
    }
    // Second-business boards above the shop fascia where no balcony hides them.
    if (!f.imported && (f.style === 0 || f.style === 2 || r1 < 0.35)) {
      for (const u of [-3, 3]) {
        const r = hash(f.i * 3 + (u > 0 ? 1 : 0), f.j + f.k * 2, f.l);
        if (r > 0.8 || (f.bays ?? 0) * u > 0) continue;
        const wide = 4.8 + Math.floor(r * 4) * 0.3;
        const [x, z] = toWorld(f, u, 6.1 + (f.relief ?? 0));
        boards.push({
          x,
          y: 4.36 + (r > 0.4 && f.style !== 1 && f.style !== 3 ? 3 : 0),
          z,
          yaw: f.yaw,
          w: wide,
          h: wide / 5.2,
          id: Math.floor(
            hash(f.l * 5 + (u > 0 ? 1 : 0), f.k, f.j * 2 + f.i) * 16,
          ),
        });
      }
    }
    // Rooftop hoardings on low lots facing a street, turned toward traffic.
    if (!f.imported && !f.pitched && f.levels === 1 && r2 < 0.42) {
      const turn = (r2 < 0.21 ? 1 : -1) * 0.42;
      const [x, z] = toWorld(f, r2 < 0.21 ? 2.2 : -2.2, 3.4);
      hoardings.push({
        x,
        y: f.height + 0.25,
        z,
        yaw: f.yaw + turn,
        w: 8.6,
        h: 3.9,
        lift: 2.3,
        id: Math.floor(r1 * (ADS.length + 4)),
      });
    }
    // Big wall hoardings on corner lots, facing traffic coming down the avenue.
    const corner = f.k === 0 || f.k === 3;
    const crossStreet = Math.abs(Math.sin(f.yaw)) < 0.5;
    if (!f.imported && corner && crossStreet && f.height > 12 && r3 < 0.8) {
      const east = f.k === 3 ? 1 : -1;
      const u = east * Math.cos(f.yaw) * 2.6;
      const [x, z] = toWorld(f, u, 6.02 + (f.relief ?? 0));
      const tall = f.height > 21 && r1 > 0.5;
      hoardings.push({
        x,
        y: 6.4 + (tall ? 6 : 0),
        z,
        yaw: f.yaw,
        w: 6.2,
        h: 4.6,
        lift: 0,
        wall: true,
        id: Math.floor(r2 * (ADS.length + 4)),
      });
    }
    // Shopkeepers stack stock and kit against the wall, inside a narrow strip.
    for (let s = 0; s < 3; s++) {
      const r = hash(f.i * 17 + s, f.j * 5 + f.l, f.k * 3 + s);
      if (r > 0.72) continue;
      const kind = [
        "crates",
        "sacks",
        "drum",
        "stools",
        "cylinders",
        "bicycle",
        "bin",
        "aboard",
        "crates",
        "scooter",
      ][Math.floor(hash(f.j, f.l * 3 + s, f.i + f.k) * 10)];
      const u = -4.6 + s * 4.6 + (r - 0.36) * 1.6;
      // The scooter's wide engine cover needs clearance from the crates.
      // Keep it close to parallel so the front wheel stays on the pavement.
      const depth =
        kind === "scooter" ? 0.57 : kind === "bicycle" ? 0.55 : 0.36;
      const [x, z] = toWorld(f, u, 6.58 + depth);
      clutter.push({
        kind,
        x,
        z,
        yaw: f.yaw + (r - 0.36) * (kind === "scooter" ? 0.12 : 0.6),
        seed: Math.floor(r * 1000),
        radius: kind === "scooter" || kind === "bicycle" ? 0 : 0.3,
      });
    }
  }
  return { blades, boards, hoardings, clutter };
}

// Overhead cable runs across each avenue: sagging spans between pole pairs at
// varying heights plus service drops from the poles into the facades.
export function cableSpans(avenues: number[], blocksZ: number[]) {
  const spans = [];
  for (const x of avenues)
    for (const z0 of blocksZ)
      for (const dz of [8, 26, 44, 61]) {
        const z = z0 + dz;
        const r = hash(x, z, 4);
        const count = 2 + Math.floor(r * 4);
        for (let n = 0; n < count; n++) {
          const top = 6.4 + hash(x + n, z, 9) * 2.4;
          spans.push({
            from: [x - 11.95, top, z + (n - count / 2) * 0.35],
            to: [x + 11.95, top - 0.3 + hash(n, z, x) * 0.6, z + r * 3 - 1.5],
            sag: 0.7 + hash(z, n, 2) * 1.5,
            width: 0.018 + (n % 3 === 0 ? 0.014 : 0),
          });
        }
      }
  return spans;
}

// Match each shop two-wheeler to a space along its kerb. Vehicles cannot
// drive on the pavement. Face with left-hand traffic and keep the junctions,
// starting taxi's departure lane and room to steer out of each bay clear.
export const parkedScooters = (frontage: Lot[], cars: Vehicle[]) =>
  kerbSpaces(frontage, cars, "scooter");
export const parkedBicycles = (frontage: Lot[], cars: Vehicle[]) =>
  kerbSpaces(frontage, cars, "bicycle");

function kerbSpaces(frontage: Lot[], cars: Vehicle[], kind: string) {
  const slots: Slot[] = [];
  for (const c of layoutFrontage(frontage).clutter) {
    if (c.kind !== kind) continue;
    const nx = Math.round(Math.sin(c.yaw)),
      nz = Math.round(Math.cos(c.yaw));
    const block = nx ? 84 : 72;
    const along = nx ? c.z : c.x;
    const start = Math.floor(along / block) * block;
    const yaw = Math.atan2(-nz, nx);
    const occupied = (x: number, z: number) =>
      cars.some(
        ({ position: p, userData: u }) =>
          Math.hypot(x - p.x, z - p.z) < 3.25 + u.half!,
      ) || slots.some((p) => Math.hypot(x - p.x, z - p.z) < 3.8);
    for (let i = 0; i < block * 2; i++) {
      const at = along + (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      if (at < start + 13 || at > start + block - 13) continue;
      const x = nx ? Math.round(c.x / 72) * 72 - nx * 6.8 : at;
      const z = nz ? Math.round(c.z / 84) * 84 - nz * 6.8 : at;
      if (Math.abs(x - 78.55) < 1 && z > -60 && z < 28) continue;
      if (occupied(x, z)) continue;
      slots.push({ x, z, yaw, seed: c.seed });
      break;
    }
  }
  return slots;
}

// Two-wheelers parked nose-out on the kerb edge of the pavement, in the gaps
// between the lamp posts, trees and carts of the market avenues.
export const BIKE_KERB = 8.62;
export function parkedBikes(avenues: number[], blocksZ: number[]) {
  const bikes = [];
  const paint = [0x1b1b1d, 0x7b1a1a, 0x1d3557, 0x9a9da0, 0x262b2f, 0x5b2333];
  for (const x0 of avenues)
    for (const z0 of blocksZ)
      for (const s of [-1, 1])
        for (const [from, n] of s > 0
          ? [
              [32.6, 3],
              [55.6, 2],
            ]
          : [
              [33, 2],
              [57.4, 2],
            ]) {
          for (let k = 0; k < n; k++) {
            const r = hash(x0 + k, z0 + from, s + 2);
            if (r < 0.22) continue;
            bikes.push({
              x: x0 + s * BIKE_KERB,
              z: z0 + from + k * 1.35,
              // Nose toward the road, angled to fit the pavement.
              yaw: (s > 0 ? Math.PI : 0) + s * (0.75 + r * 0.25),
              tint: paint[Math.floor(r * 97) % paint.length],
            });
          }
        }
  return bikes;
}
