// Girgaon Chowpatty: the evening beach at the head of Back Bay.
//
// Metres, on its own axes (world/sites.ts lays them along the real shore): x
// runs from the open sea (-80) to the seawall (-13), z from 12 to 239. The
// seawall at x = -13 has two openings, z 80..88 and 164..172, where the beach
// promenade meets the paving along the road
// at y = 0.14. Yaw follows the chase camera: yaw 0 faces -Z, forward is
// (-sin yaw, 0, -cos yaw).
//
// The pure half of this module (heights, layout, collision) has no DOM or GPU
// dependency, so chowpatty.test.mjs exercises it in Node. createChowpatty()
// builds the visuals from the same layout so they can never drift apart.
import { SAND_PRINTS } from "../render/sand.ts";
import { finished } from "../render/texture-budget.ts";
import { marketLight } from "../render/market-light.ts";
import { bufferSize } from "../render/buffer-size.ts";
import * as T from "three";
import { BUBBLES } from "./tetrapod.ts";
import {
  beachTracks,
  SWASH,
  washHeight,
  WAKES,
  SHORE_REFLECTIONS,
} from "./chowpatty-tracks.ts";
import { TWILIGHT, CITY_REFLECTIONS } from "../render/coastal-water.ts";
import { WATER_GLSL, waterUniforms } from "../render/water-surface.ts";
import { palmFrond } from "../world/trees.ts";
import { windDepth, windMaterial } from "../render/breeze.ts";
import { createCarouselHorses } from "./chowpatty-horses.ts";
import { addShelf, stocktake } from "../physics/shelves.ts";
import type { Stuff } from "../physics/shelves.ts";
import {
  COUNTER_HEIGHT,
  createVendorModels,
  paintDish,
} from "./chowpatty-vendors.ts";
import {
  kerbScatter,
  kerbShopping,
  stallCrates,
  rugs,
  weaveRugs,
} from "./chowpatty-detail.ts";
import { cookingSteam, steamSource } from "./chowpatty-steam.ts";
import { createSkyGrade } from "./chowpatty-sky.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { patchShader } from "../render/patch-shader.ts";
import { seeThrough } from "../render/see-through.ts";
import { siteGLSL } from "../render/site-glsl.ts";
import { CHOWPATTY } from "../world/sites.ts";
import type { XZ } from "../types/vehicles.ts";

export const SEA_Y = -1.55;
export const BOUNDS = Object.freeze({ x0: -80, x1: -13, z0: 12, z1: 239 });
export const GAPS = Object.freeze([
  Object.freeze([80, 88]),
  Object.freeze([164, 172]),
]);
export const WALL_X = -13.31; // beach-side face of the seawall
const WALL_INSIDE = -12.69;
const PROMENADE = { x1: 1, z0: 14, z1: 237 }; // paving behind the wall
export const KERB_X = -21.15; // seaward edge of the paved stall promenade
export const STEP = 0.28; // tallest kerb a walker may step down/up
export const WADE = 0.45; // deepest water a walker may stand in
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// ---------------------------------------------------------------- terrain
/** Promenade paving: 0.14 at the seawall, falling 4 mm/m towards the sand. */
export const plazaY = (x: number) => 0.14 + (Math.min(x, -13) + 13) * 0.004;

/** x where the still sea (SEA_Y) meets the sand, curving inshore at both ends. */
export function shoreX(z: number) {
  const open =
    -58 + 2.6 * Math.sin(z * 0.043 + 0.6) + 1.4 * Math.sin(z * 0.11 + 2.1);
  const inner = Math.min(sstep(10, 48, z), sstep(241, 203, z));
  return lerp(-35, open, inner);
}
function dunes(x: number, z: number) {
  return (
    0.09 *
      Math.sin(x * 0.29 + Math.sin(z * 0.061) * 2.2) *
      Math.sin(z * 0.19 + x * 0.05) +
    0.05 * Math.sin(x * 0.83 + z * 0.37) +
    0.035 * Math.sin(z * 0.71 - x * 0.4)
  );
}
/** Sand surface (also the sea bed offshore). */
export function sandY(x: number, z: number) {
  const u = KERB_X - x;
  const dry = -0.13 - 0.011 * u + dunes(x, z) * sstep(0.5, 7, u);
  const face = SEA_Y + (x - shoreX(z)) * 0.058;
  let y = Math.max(smin(dry, face, 0.8), -3.3);
  const e = Math.max(14 - z, z - 237, 0); // ends dive under the water
  return y - e * e * 0.035;
}
/** Walkable height in metres at (x, z). */
export function beachHeight(x: number, z: number) {
  return x > KERB_X ? plazaY(x) : sandY(x, z);
}
function kerbLift(z: number) {
  const stone = BOUNDS.z0 + Math.floor((z - BOUNDS.z0) / 1.2) * 1.2;
  return 0.035 + 0.012 * Math.sin(stone * 12.9898);
}
const kerbDrop = (z: number) => plazaY(KERB_X) - sandY(KERB_X - 0.25, z);

// ---------------------------------------------------------------- layout
export const MENU = [
  ["PAV BHAJI", "पाव भाजी", "#f4c21b", "#c3261b", "bhaji"],
  ["BHEL PURI", "भेळ पुरी", "#ffe14a", "#b81f2c", "bhel"],
  ["ICE GOLA", "बर्फ गोळा", "#2e8ee8", "#ffffff", "gola"],
  ["KULFI", "कुल्फी", "#e8f4ff", "#1b4d9e", "kulfi"],
  ["PANI PURI", "पाणी पुरी", "#f37021", "#fff6d0", "puri"],
  ["SEV PURI", "शेव पुरी", "#ffd23f", "#1f6b2c", "sev"],
  ["VADA PAV", "वडा पाव", "#d9261c", "#ffe066", "vada"],
  ["BHUTTA", "भुट्टा", "#2f8f3a", "#ffe15c", "corn"],
  ["FALOODA", "फालूदा", "#ff5fa2", "#ffffff", "falooda"],
  ["SANDWICH", "सँडविच", "#1d6fd6", "#ffe14a", "sandwich"],
  ["CUTTING CHAI", "कटिंग चहा", "#7a3b16", "#ffd98a", "chai"],
  ["MYSORE DOSA", "म्हैसूर डोसा", "#ffcf3d", "#8a1f11", "dosa"],
  ["RAGDA PATTICE", "रगडा पॅटिस", "#e0482a", "#fff2c4", "ragda"],
  ["NARIYAL PANI", "नारळ पाणी", "#1f8a4c", "#fff7d6", "coco"],
  ["MASALA PAAN", "मसाला पान", "#0f6e3a", "#ffd84a", "paan"],
  ["FRESH JUICE", "ताजा ज्यूस", "#ff9f1c", "#2a1a6e", "juice"],
];
const TARPS = [
  0x345586, 0xb75a38, 0xd09d45, 0x396b99, 0xac4333, 0x407969, 0xbd7238,
  0x714b78,
];

export interface Stall {
  z: number;
  W: number;
  reverse: boolean;
  menu: number;
  tarp: number;
  body: number;
  seed: number;
  /** Where its side stock stands. */
  stockZ?: number;
}

interface Mat {
  x: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  col: number;
}

interface Boat {
  x: number;
  z: number;
  yaw: number;
  len: number;
  col: number;
}

function buildLayout() {
  let seed = 20251213;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const L = {
    stalls: [] as Stall[],
    lamps: [] as { z: number }[],
    benches: [] as { z: number }[],
    palms: [] as XZ[],
    bins: [] as XZ[],
    sellers: [] as { x: number; z: number; kind: string }[],
    mats: [] as Mat[],
    // Clear stretches between the lamps and benches, facing the water.
    kerbSeats: [123.25, 74.65, 146.95, 196.2].map((z) =>
      [0, 0.87].map((offset, i) => {
        const centre = z + offset;
        return {
          x: KERB_X + 0.02,
          z: centre,
          yaw: -Math.PI / 2 + (i ? -0.25 : 0.28),
          lift: kerbLift(centre),
        };
      }),
    ),
    boats: [] as Boat[],
    circles: [] as number[][], // [x, z, r]
    boxes: [] as number[][], // [x0, x1, z0, z1]
    people: [] as { x: number; z: number; yaw: number; role: string }[],
    lights: [] as number[][], // [x, y, z, radius, r, g, b]
    wheel: { x: -33.5, z: 38, r: 7.6 },
    carousel: { x: -30.5, z: 63, r: 4.4 },
    tents: [
      { x: -26.5, z: 22.5, w: 3.6, color: 0xd8342a },
      { x: -40.5, z: 55, w: 3.4, color: 0x2a6fd8 },
      { x: -26, z: 76, w: 3.2, color: 0xf0b21c },
    ],
    tower: { x: -42, z: 128 },
    warnings: [
      { x: -36, z: 112 },
      { x: -38, z: 186 },
    ],
    corn: [
      { x: -23.4, z: 147.5 },
      { x: -23.2, z: 196 },
    ],
  };
  const freeOfGaps = (z: number, pad: number) =>
    !GAPS.some(([a, b]) => z > a - pad && z < b + pad);
  // Stall rows against the seawall, facing the sea (-X).
  let menu = 0;
  for (const [a, b] of [
    [20, 74],
    [93, 159],
    [177, 233],
  ]) {
    let z = a + rnd() * 1.5;
    while (true) {
      const W = 2.6 + rnd() * 0.8;
      if (z + W > b) break;
      // Keep the tall ice shaver on the far side as people approach from
      // the promenade entrance. The other displays alternate by row.
      const kind = MENU[menu % MENU.length][4];
      const s: Stall = {
        z: z + W / 2,
        W,
        reverse: kind !== "gola" && Math.floor(menu / MENU.length) % 2 === 1,
        menu: menu++ % MENU.length,
        tarp: TARPS[Math.floor(rnd() * TARPS.length)],
        body: [0x2a62c4, 0xd8a21e, 0xc4362c, 0x2f8a52, 0xe8e2d0, 0x3a3f8f][
          Math.floor(rnd() * 6)
        ],
        seed: rnd(),
      };
      L.stalls.push(s);
      // Keep side stock out of the through lane, next to its own counter.
      const stock = { falooda: -0.84, chai: -0.67, coco: 0.78 }[kind];
      if (stock != null) {
        s.stockZ = s.z + (s.reverse ? -stock : stock);
        L.boxes.push([-16.75, -15.95, s.stockZ - 0.42, s.stockZ + 0.42]);
      }
      L.boxes.push([-15.95, -14.25, s.z - W / 2 + 0.05, s.z + W / 2 - 0.05]);
      for (const side of [-1, 1]) {
        L.circles.push([-16.85, s.z + side * (W / 2 + 0.05), 0.09]);
        L.circles.push([-13.95, s.z + side * (W / 2 + 0.05), 0.09]);
      }
      L.lights.push([-16.3, 2.25, s.z, 7.5, 1.0, 0.62, 0.3]);
      z += W + 0.9 + rnd() * 1.7;
    }
  }
  // Lamp posts with festoon lights between them, benches and bins on the kerb.
  for (let z = 15; z < 238; z += 17) {
    if (!freeOfGaps(z, 1.5)) continue;
    L.lamps.push({ z });
    L.circles.push([-20.75, z, 0.2]);
    L.lights.push([-20.75 + 1.45, 7.7, z, 15, 1.0, 0.78, 0.5]);
    L.lights.push([-20.75 - 1.45, 7.7, z, 15, 1.0, 0.78, 0.5]);
  }
  for (let i = 0; i < L.lamps.length - 1; i++) {
    const z = (L.lamps[i].z + L.lamps[i + 1].z) / 2;
    if (!freeOfGaps(z, 2.5) || L.lamps[i + 1].z - L.lamps[i].z > 20) continue;
    if (i % 2 === 0) {
      L.benches.push({ z });
      L.boxes.push([-20.65, -19.95, z - 1.05, z + 1.05]);
    } else {
      L.bins.push({ x: -20.35, z });
      L.circles.push([-20.35, z, 0.3]);
    }
  }
  for (const z of [56, 93, 104, 117, 141, 178, 189, 214, 228]) {
    const x = -22.6 - rnd() * 1.6;
    if (z === 117 || z === 104) continue;
    L.palms.push({ x, z });
    L.circles.push([x, z, 0.32]);
  }
  // Gateway arch pillars flank each seawall opening.
  for (const [a, b] of GAPS)
    for (const z of [a - 0.55, b + 0.55])
      L.boxes.push([-14.25, WALL_X, z - 0.5, z + 0.5]);
  // Rides and the lifeguard post.
  L.boxes.push([-38.6, -28.4, 33.0, 43.0]); // giant wheel fence
  L.circles.push([L.carousel.x, L.carousel.z, L.carousel.r + 0.35]);
  for (const t of L.tents)
    L.boxes.push([
      t.x - t.w / 2 - 0.1,
      t.x + t.w / 2 + 0.1,
      t.z - t.w / 2 - 0.1,
      t.z + t.w / 2 + 0.1,
    ]);
  L.boxes.push([
    L.tower.x - 1.4,
    L.tower.x + 1.4,
    L.tower.z - 1.4,
    L.tower.z + 1.4,
  ]);
  for (const w of L.warnings) L.circles.push([w.x, w.z, 0.12]);
  for (const c of L.corn)
    L.boxes.push([c.x - 0.75, c.x + 0.75, c.z - 0.5, c.z + 0.5]);
  L.lights.push([L.wheel.x, 9, L.wheel.z, 22, 1.0, 0.45, 0.85]);
  L.lights.push([L.carousel.x, 4, L.carousel.z, 12, 1.0, 0.7, 0.35]);
  for (const t of L.tents) L.lights.push([t.x, 2.6, t.z, 8, 1.0, 0.66, 0.35]);
  L.lights.push([-23.3, 1.1, 147.5, 4, 1.0, 0.35, 0.08]);
  L.lights.push([-23.1, 1.1, 196, 4, 1.0, 0.35, 0.08]);
  // Beached fishing boats.
  for (const [x, z, yaw, len, col] of [
    [-49.5, 203, 0.35, 7.4, 0x1e64b0],
    [-47.2, 214.5, -0.25, 6.4, 0xc43a26],
    [-50.5, 98, 0.1, 6.8, 0x248a5a],
  ]) {
    L.boats.push({ x, z, yaw, len, col });
    for (const t of [-0.32, 0, 0.32])
      L.circles.push([
        x - Math.sin(yaw) * t * len,
        z - Math.cos(yaw) * t * len,
        1.05,
      ]);
  }
  // Balloon and toy sellers.
  for (const [x, z, kind] of [
    [-31.8, 106, "balloon"],
    [-27.5, 151, "balloon"],
    [-19.4, 205.5, "pinwheel"],
    [-31, 92, "balloon"],
    [-19.6, 153.8, "pinwheel"],
  ] as [x: number, z: number, kind: string][]) {
    L.sellers.push({ x, z, kind });
    L.circles.push([x, z, 0.35]);
  }
  // Family mats on the sand.
  for (let i = 0; i < 26; i++) {
    const z = 20 + rnd() * 212,
      x = -25 - rnd() * 18;
    if (!clearWith(L, x, z, 1.4)) continue;
    L.mats.push({
      x,
      z,
      yaw: rnd() * Math.PI,
      w: 1.6 + rnd() * 0.6,
      d: 1.2 + rnd() * 0.4,
      col: Math.floor(rnd() * 5),
    });
  }
  L.mats.push({ x: -29.2, z: 125.7, yaw: 1.27, w: 2.1, d: 1.76, col: 1 });
  // People for the walker system.
  const spaced = (x: number, z: number) =>
    L.people.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > 0.81);
  const add = (x: number, z: number, yaw: number, role: string) => {
    if (clearWith(L, x, z, 0.35) && spaced(x, z))
      L.people.push({ x, z, yaw, role });
  };
  for (const s of L.stalls) {
    // Work by the mixing bowl, clear of the towers of bhel jars and
    // the ice shaver. The whole display flips on the return row.
    const side = s.reverse ? -1 : 1;
    const opening = {
      bhel: 0.73,
      sev: 0.53,
      gola: 0.67,
      chai: 0.33,
      puri: 0.38,
    }[MENU[s.menu][4]];
    const drift = rnd() - 0.5;
    add(
      -13.8,
      s.z + (opening == null ? drift * 0.6 : side * opening + drift * 0.12),
      Math.PI / 2,
      "vendor",
    );
    const n = 1 + Math.floor(rnd() * 2);
    for (let k = 0; k < n; k++)
      add(
        -17.35 - rnd() * 0.9,
        s.z + (rnd() - 0.5) * s.W,
        -Math.PI / 2 + (rnd() - 0.5) * 0.8,
        "customer",
      );
  }
  const quota = (
    n: number,
    role: string,
    pick: () => [x: number, z: number, yaw: number],
  ) => {
    const start = L.people.length;
    for (let k = 0; k < n * 6 && L.people.length - start < n; k++)
      add(...pick(), role);
  };
  quota(18, "promenade", () => [
    -17.8 - rnd() * 2.2,
    16 + rnd() * 220,
    rnd() < 0.5 ? 0 : Math.PI,
  ]);
  for (const m of L.mats) {
    for (let i = 0; i < 3; i++) {
      const a = m.yaw + (2 * Math.PI * i) / 3 + 0.65;
      add(m.x + Math.sin(a) * 0.97, m.z + Math.cos(a) * 0.97, a, "picnic");
    }
  }
  quota(18, "beach", () => [
    -23 - rnd() * 24,
    16 + rnd() * 220,
    rnd() * Math.PI * 2,
  ]);
  quota(12, "surf", () => {
    const z = 30 + rnd() * 190;
    return [shoreX(z) + 0.6 + rnd() * 4, z, rnd() * Math.PI * 2];
  });
  return L;
}

// Out here rather than in clearWith(): V8 kept throwing its optimised code away
// over the destructuring, and the crowd asks dozens of times a frame.
const { x0, z0, z1 } = BOUNDS;
// Collision against the boundary, water, kerb drops and layout obstacles.
function clearWith(
  L: ReturnType<typeof buildLayout>,
  x: number,
  z: number,
  r: number,
) {
  if (z - r < z0 || z + r > z1 || x - r < x0) return false;
  if (x - r > WALL_INSIDE) return true; // on the promenade
  if (x + r > WALL_X && !inGap(z, r)) return false;
  if (x > -12.7) return true;
  if (sandY(x, z) < SEA_Y - WADE && x < KERB_X) return false;
  if (Math.abs(x - KERB_X) < r + 0.12 && kerbDrop(z) > STEP) return false;
  return !hits(L, x, z, r);
}

function inGap(z: number, r: number) {
  for (let i = 0; i < GAPS.length; i++)
    if (z - r >= GAPS[i][0] && z + r <= GAPS[i][1]) return true;
  return false;
}

// By index: taking each of a hundred lists apart made half a megabyte of
// garbage a frame.
function hits(
  { circles, boxes }: ReturnType<typeof buildLayout>,
  x: number,
  z: number,
  r: number,
) {
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i],
      dx = c[0] - x,
      dz = c[1] - z,
      d = r + c[2];
    if (dx * dx + dz * dz < d * d) return true;
  }
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x > b[0] - r && x < b[1] + r && z > b[2] - r && z < b[3] + r)
      return true;
  }
  return false;
}

/** Anything solid standing in the water, for someone swimming past it. */
function swimWith(
  L: ReturnType<typeof buildLayout>,
  x: number,
  z: number,
  r: number,
) {
  return x + r <= KERB_X && !hits(L, x, z, r);
}

// The breakers of the surf mesh below, so that what floats there rides them.
const breaker = (o: number, z: number, t: number) => {
  const ph =
    o * 0.83 -
    t * 1.26 +
    Math.sin(z * 0.099) * 1.55 +
    Math.sin(z * 0.24 + t * 0.34) * 0.6 +
    Math.sin(z * 0.59 - o * 0.23 + t * 0.47) * 0.26 +
    0.12 * Math.sin(z * 1.91 + t * 0.53) +
    0.42 * Math.sin(o * 0.49 + z * 0.17 - t * 0.43);
  return (
    (0.5 + 0.5 * Math.sin(ph)) ** 5 *
    sstep(-21, -9, o) *
    (1 - sstep(-2.5, 0.5, o))
  );
};
/** m seaward of which the surf mesh has faded into the open sea. */
const SURF = -22;
/** How far the surf mesh, rather than the open sea, draws the water: 0..1. */
export function surfCover(x: number, z: number) {
  const o = x - shoreX(z);
  return z < 1 || z > 250 || o > 6 ? 0 : sstep(SURF, -15, o);
}
/** Height of the breaking surf at a point of the beach. */
export function surfLevel(x: number, z: number, t: number) {
  const o = x - shoreX(z);
  const sea =
    SEA_Y +
    0.055 +
    breaker(o, z, t) * 0.46 +
    0.03 * Math.sin(o * 1.7 + z * 0.6 + t * 1.4) +
    0.012 * Math.sin(o * 4.1 - z * 2.3 + t * 2.6);
  return lerp(sea, SEA_Y + washHeight(z, t), sstep(-2.5, 0.5, o));
}

export const layout = buildLayout();
/** True when a walker of radius r may stand at (x, z). */
export const beachClear = (x: number, z: number, r = 0.3) =>
  clearWith(layout, x, z, r);
export const SPAWN = Object.freeze({ x: -23.33, z: 132.6, yaw: 0.049 });

// ===================================================================== visuals
const V = T.Vector3,
  Q = T.Quaternion,
  pi = Math.PI;

/** Merge [geometry, colour, matrix?] parts into one vertex-coloured geometry. */
function compound(
  parts: [T.BufferGeometry, T.ColorRepresentation, T.Matrix4?][],
) {
  const c = new T.Color();
  return mergeGeometries(
    parts.map(([g, color, m]) => {
      g = g.index ? g.toNonIndexed() : g.clone();
      if (m) g.applyMatrix4(m);
      c.set(color);
      const n = g.attributes.position.count,
        a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute("color", new T.BufferAttribute(a, 3));
      for (const k of Object.keys(g.attributes))
        if (!["position", "normal", "uv", "color"].includes(k))
          g.deleteAttribute(k);
      return g;
    }),
  );
}
const mtx = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) =>
  new T.Matrix4().compose(
    new V(x, y, z),
    new Q().setFromEuler(new T.Euler(rx, ry, rz)),
    new V(s, s, s),
  );

function canvasTexture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = finished(new T.CanvasTexture(c));
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Shader snippet shared by sand and paving: warm pools from many fake lights.
const POOL_COUNT = layout.lights.length;
const POOL_PARS = `
uniform vec4 poolPos[${POOL_COUNT}];
uniform vec3 poolCol[${POOL_COUNT}];
uniform float night;
varying vec3 vWorld; // on the beach's own axes
${siteGLSL(CHOWPATTY)}
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
float fbm3(vec2 p){return vn(p)*.55+vn(p*2.13+5.)*.3+vn(p*4.7+9.)*.15;}
vec3 pools(vec3 p, vec3 n){
  vec3 s=vec3(0.);
  for(int i=0;i<${POOL_COUNT};i++){
    vec3 d=poolPos[i].xyz-p;
    float r=poolPos[i].w;
    float l2=dot(d,d);
    if(l2>r*r) continue;
    float w=1.-l2/(r*r);
    s+=poolCol[i]*w*w*max(dot(n,d*inversesqrt(l2)),0.)*(r*r*.14)/(l2+1.);
  }
  return s*night;
}`;

function worldVarying(shader: T.WebGLProgramParametersWithUniforms) {
  shader.vertexShader =
    `varying vec3 vWorld;\n${siteGLSL(CHOWPATTY)}\n` +
    patchShader(shader.vertexShader, [
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
      vec4 wp4=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp4=instanceMatrix*wp4;
      #endif
      vWorld=toSite((modelMatrix*wp4).xyz);`,
    ]);
}

interface Balloon {
  group: T.Group;
  mesh: T.InstancedMesh<T.BufferGeometry, T.MeshPhysicalMaterial>;
  index: number;
  local: T.Vector3;
  matrix: T.Matrix4;
  color: number;
  radius: number;
  regrow: number;
}

interface Spin {
  obj?: T.Group;
  axis?: string;
  rate?: number;
  yaw?: number;
  angle?: number;
  updateHorses?: (time: number) => void;
  after?: (angle: number) => void;
  flag?: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
}

export async function createChowpatty(scene: T.Scene, dusk: number) {
  const L = layout;
  const loader = new T.TextureLoader();
  const load = async (n: string, srgb = true, rep = true) => {
    const t = await loader.loadAsync("/chowpatty/" + n + ".jpg");
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    if (rep) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  const loadShared = async (n: string) => {
    const t = await loader.loadAsync("/" + n);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const [sandMap, sandN, paveMap, paveN, tarpMap, grimeMap, frondMap, barkMap] =
    await Promise.all([
      load("footprints"),
      load("sand_n", false),
      load("paving"),
      load("paving_n", false),
      load("tarp"),
      load("grime"),
      loadShared("frond.png"),
      loadShared("palm.jpg"),
    ]);
  barkMap.wrapT = T.RepeatWrapping;

  const root = new T.Group();
  root.name = "chowpatty";
  root.position.set(CHOWPATTY.x, 0, CHOWPATTY.z);
  root.rotation.y = CHOWPATTY.yaw;
  root.updateMatrixWorld();
  scene.add(root);
  const afterglow = { value: dusk ?? (await loadShared("twilight.jpg")) };
  const uniforms = {
    time: { value: 0 },
    night: { value: 1 },
    poolPos: { value: [] as T.Vector4[] },
    poolCol: { value: [] as T.Vector3[] },
  };
  for (let i = 0; i < POOL_COUNT; i++) {
    const l = L.lights[i];
    uniforms.poolPos.value.push(
      l
        ? new T.Vector4(l[0], l[1], l[2], l[3])
        : new T.Vector4(0, -99, 0, 0.01),
    );
    uniforms.poolCol.value.push(
      l
        ? new V(l[4], l[5], l[6]).multiplyScalar(l[1] < 3 ? 1.04 : 1.86)
        : new V(),
    );
  }
  let glowyId = 0;
  const glowy = (
    mat: T.MeshStandardMaterial,
    ground?: (shader: T.WebGLProgramParametersWithUniforms) => void,
    poolExposure = "1.",
  ) => {
    const key = "chowpatty-" + (ground ? "g" + glowyId++ : "pool");
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      worldVarying(shader);
      shader.fragmentShader = POOL_PARS + "\n" + shader.fragmentShader;
      if (ground) ground(shader);
      shader.fragmentShader = patchShader(shader.fragmentShader, [
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*${poolExposure}*pools(vWorld,siteDir(inverseTransformDirection(normal,viewMatrix)));`,
      ]);
    };
    return mat;
  };

  // ------------------------------------------------------------ batching
  const batches = new Map<
    string,
    {
      geo: T.BufferGeometry;
      mat: T.Material;
      items: [T.Matrix4, T.Color][];
      shadow: boolean;
      wares: boolean;
    }
  >();
  // What can be shot off a stall goes in batches of its own, which stay whole
  // (render/culling.ts).
  const stock = stocktake<{ batch: string; index: number }>(),
    stocked: {
      center: T.Vector3;
      radius: number;
      wares: ReturnType<typeof stock.take>["wares"];
    }[] = [];
  let ware = false;
  const loose = (stuff: Stuff, draw: () => void, string?: number) => {
    ware = true;
    stock.ware(stuff, draw, string);
    ware = false;
  };
  const dummy = new T.Object3D();
  function put(
    geo: T.BufferGeometry,
    mat: T.Material,
    pos: T.Vector3,
    rot: T.Quaternion | number | T.Euler,
    scale: T.Vector3 | number,
    color: number | T.Color = 0xffffff,
    shadow = true,
  ) {
    const key = geo.uuid + mat.uuid + ware;
    if (!batches.has(key))
      batches.set(key, { geo, mat, items: [], shadow, wares: ware });
    if (ware) stock.note({ batch: key, index: batches.get(key)!.items.length });
    dummy.position.copy(pos);
    if (rot instanceof Q) dummy.quaternion.copy(rot);
    else if (rot instanceof T.Euler) dummy.rotation.copy(rot);
    else dummy.rotation.set(0, rot || 0, 0);
    if (typeof scale === "number") dummy.scale.setScalar(scale);
    else dummy.scale.copy(scale);
    dummy.updateMatrix();
    batches.get(key)!.items.push([dummy.matrix.clone(), new T.Color(color)]);
  }
  const BOX = new T.BoxGeometry(),
    RBOX = new RoundedBoxGeometry(1, 1, 1, 2, 0.08),
    CYL = new T.CylinderGeometry(0.5, 0.5, 1, 14),
    CYL6 = new T.CylinderGeometry(0.5, 0.5, 1, 7),
    CONE = new T.ConeGeometry(0.5, 1, 14),
    SPH = new T.SphereGeometry(0.5, 14, 10),
    BULB = new T.SphereGeometry(0.5, 7, 5),
    TORUS = new T.TorusGeometry(0.5, 0.06, 6, 24),
    PLANE = new T.PlaneGeometry(1, 1);
  const std = (o: T.MeshStandardMaterialParameters) =>
    new T.MeshStandardMaterial({ roughness: 0.75, ...o });
  const M = {
    paint: glowy(std({ map: grimeMap, color: 0xb6aa99, roughness: 0.65 })),
    wood: glowy(std({ map: grimeMap, roughness: 0.85 })),
    steel: std({ color: 0xc9ccd0, metalness: 0.85, roughness: 0.28 }),
    dark: glowy(std({ color: 0x2b2a28, metalness: 0.5, roughness: 0.55 })),
    plastic: std({ roughness: 0.57 }),
    stone: glowy(std({ map: paveMap, color: 0xb9b3a8, roughness: 0.82 })),
    cloth: glowy(std({ map: tarpMap, side: T.DoubleSide, roughness: 0.83 })),
    food: std({ roughness: 0.6 }),
    glass: new T.MeshPhysicalMaterial({
      color: 0xdfefff,
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      metalness: 0,
      depthWrite: false,
    }),
    bulb: new T.MeshBasicMaterial({ color: new T.Color(1, 1, 1) }),
    rock: glowy(std({ map: grimeMap, color: 0x6d675f, roughness: 0.92 })),
    kerb: glowy(
      std({ normalMap: sandN, color: 0xb7ada2, roughness: 0.85 }),
      (shader) => {
        shader.fragmentShader = patchShader(shader.fragmentShader, [
          "#include <color_fragment>",
          `#include <color_fragment>
        // Dark water marks along the foot of each stone, worn pale lips
        // and grit trapped in the recessed ends of each course.
        vec2 stoneUV=vec2(vWorld.z,vWorld.y+vWorld.x);
        float aggregate=vn(stoneUV*104.);
        float stain=fbm3(stoneUV*5.);
        float block=(vWorld.z-${BOUNDS.z0.toFixed(1)})/1.2;
        float groove=abs(fract(block+.0083)-.5);
        float joint=smoothstep(.452,.5,groove+.013*(aggregate-.5));
        float lip=smoothstep(.098,.137,vWorld.y+.047*(stain-.5)+.022*(aggregate-.5));
        float dry=smoothstep(-.14,.066,vWorld.y+.135*(stain-.5));
        diffuseColor.rgb*=.62+.48*aggregate+.34*stain+.22*vn(vec2(floor(block),7.));
        diffuseColor.rgb*=mix(vec3(.38,.32,.30),vec3(1.),dry)*(1.-.52*joint);
        diffuseColor.rgb+=vec3(.058,.048,.034)*lip*(1.-joint);
      `,
        ]);
      },
    ),
  };
  M.cloth.emissive = new T.Color(0xff9a40);
  M.cloth.emissiveIntensity = 0.0; // set by night
  const beam = (
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    color: number | T.Color,
    mat = M.dark,
    geo = CYL6,
  ) => {
    const d = new V().subVectors(b, a),
      l = d.length();
    put(
      geo,
      mat,
      a.clone().addScaledVector(d, 0.5),
      new Q().setFromUnitVectors(new V(0, 1, 0), d.normalize()),
      new V(r * 2, l, r * 2),
      color,
    );
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number | T.Color,
    mat = M.paint,
    rot = 0,
    geo = BOX as T.BufferGeometry,
  ) => put(geo, mat, new V(x, y, z), rot, new V(w, h, d), color);

  // Bulbs + soft glow sprites (one draw call each).
  const bulbs = []; // [x, y, z, r, color, size, group?]
  const bulb = (p: T.Vector3, color = 0xffc46b, size = 1, r = 0.045) =>
    bulbs.push([p.x, p.y, p.z, r, color, size]);
  const halos: number[][] = [];
  const tmp2 = new T.Vector2();
  const glowMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      night: uniforms.night,
      time: uniforms.time,
      scale: { value: 800 },
    },
    vertexShader: `attribute vec3 tint;attribute float size;varying vec3 vTint;varying float haze;uniform float scale,time;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
      float phase=dot(position,vec3(13.,3.,7.));
      float tw=.96+.04*sin(time*3.2+phase)*sin(time*.91+phase*.3);
      // Negative sizes are soft pools of mist with no filament.
      haze=step(size,0.);
      float px=abs(size)*scale/max(.1,-mv.z);
      vTint=tint*tw*min(1.,px/3.)*1.32;
      if(haze>.5)vTint*=smoothstep(1.,4.,-mv.z)*(.95+.05*sin(.7*time+phase));
      gl_PointSize=clamp(px*1.8,6.,mix(180.,420.,haze));}`,
    fragmentShader: `varying vec3 vTint;varying float haze;uniform float night;
      void main(){vec2 c=gl_PointCoord-.5;float d=length(c)*2.;if(d>1.)discard;
      float g=exp(-d*d*5.)*.105+exp(-d*d*24.)*.54+exp(-d*d*130.)*.48;
      if(haze>.5)g=.056*exp(-d*d*4.5)*(1.-d*d);
      gl_FragColor=vec4(vTint*g*night,1.);}`,
  });
  const glows: T.Points[] = [];
  function glowPoints(list: number[][]) {
    const g = new T.BufferGeometry(),
      pos = [],
      tint = [],
      size = [];
    const c = new T.Color();
    for (const [x, y, z, , color, s] of list) {
      pos.push(x, y, z);
      c.set(color);
      tint.push(c.r, c.g, c.b);
      size.push(s * 0.42);
    }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("tint", new T.Float32BufferAttribute(tint, 3));
    g.setAttribute("size", new T.Float32BufferAttribute(size, 1));
    const p = new T.Points(g, glowMat);
    g.computeBoundingSphere();
    g.boundingSphere!.radius += 12; // a halo is wider than its lamp
    p.onBeforeRender = (r, _s, cam) => {
      glowMat.uniforms.scale.value =
        bufferSize(r, tmp2).y /
        (2 * Math.tan((((cam as T.PerspectiveCamera).fov || 50) * pi) / 360));
    };
    p.renderOrder = 5;
    glows.push(p);
    return p;
  }
  function bulbMesh(list: number[][], mat = M.bulb) {
    const m = new T.InstancedMesh(BULB, mat, list.length);
    const c = new T.Color();
    list.forEach(([x, y, z, r, color], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(r * 2);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, c.set(color).multiplyScalar(2.4));
    });
    return m;
  }

  const tracks = beachTracks({
    time: uniforms.time,
    sea: SEA_Y,
    kerb: KERB_X,
    sandY,
  });
  root.add(tracks.prints, tracks.spray);

  // ------------------------------------------------------------ sand terrain
  {
    const x0 = -92,
      x1 = KERB_X + 0.3,
      z0 = 0,
      z1 = 251,
      nx = Math.ceil((x1 - x0) / 0.5),
      nz = Math.ceil((z1 - z0) / 0.75);
    const g = new T.PlaneGeometry(1, 1, nx, nz);
    const pos = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = lerp(x0, x1, pos.getX(i) + 0.5),
        z = lerp(z1, z0, pos.getY(i) + 0.5);
      // the strip under the kerb hugs the paving so no gap shows
      const y =
        x > KERB_X - 0.05
          ? Math.min(sandY(KERB_X, z), plazaY(KERB_X) - 0.25)
          : sandY(x, z);
      pos.setXYZ(i, x, y, z);
      uv.setXY(i, x / 6.7, z / 6.7);
    }
    g.computeVertexNormals();
    const sand = glowy(
      std({
        map: sandMap,
        normalMap: sandN,
        normalScale: new T.Vector2(0.24, 0.24),
        roughness: 0.96,
        color: 0xffffff,
      }),
      (shader) => {
        Object.assign(shader.uniforms, tracks.reflections, { afterglow });
        shader.fragmentShader = patchShader(
          shader.fragmentShader,
          [
            "#include <shadowmap_pars_fragment>",
            "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>",
          ],
          [
            "#include <map_fragment>",
            `#include <map_fragment>
            {
              vec2 p=vWorld.xz;
              float big=texture2D(map,p*.031+.37).g;
              float mid=texture2D(map,p*.083).r;grit=diffuseColor.r;
              // Keep noisy grains subordinate to the ripples and footfalls.
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.49,.32,.175),.52);
              diffuseColor.rgb*=vec3(.99,1.04,1.08)*(.96+.43*big*mid);
              float berm=1.-smoothstep(.12,.52,abs(vWorld.x+21.23)+.14*(vn(p*11.)-.5));
              diffuseColor.rgb*=1.-.62*berm;
              // Soft contact under the bags, even without shadow maps.
              if(abs(p.x-(${(KERB_X - 1.07).toFixed(2)}))<.45){
                float bagDist=1.;
                ${L.kerbSeats.map(([a, b]) => `bagDist=min(bagDist,abs(p.y-${((a.z + b.z) / 2).toFixed(3)}));`).join("\n")}
                vec2 offset=vec2((p.x-(${(KERB_X - 1.09).toFixed(2)}))*1.85,bagDist);
                diffuseColor.rgb*=.32+.68*smoothstep(.18,.48,length(offset));
              }
              // trampled darker band near the promenade
              float trod=1.-smoothstep(1.,9.,(${KERB_X.toFixed(2)})-vWorld.x);
              float phase=p.x*29.+p.y*5.+7.*vn(p*.92)+3.*vn(p*2.);
              float ridges=sin(phase)+.27*sin(phase*2.);
              wind=(1.-trod)*(1.-smoothstep(.03,.16,length(fwidth(p))))*
                smoothstep(.25,.72,vn(p*.51))*ridges;
              diffuseColor.rgb*=(1.-.14*trod)*(1.+.042*wind);
              // trodden footprints: soft pits with a raised rim, densest on
              // the dry sand, fading out where the swash smooths the beach
              float fpFade=1.-smoothstep(.05,.2,length(fwidth(p)));
              foot=fpFade>0.?footprints(p)*fpFade:vec3(0.);
              // dusk: the warm albedo reads greyer and darker under the sky
              float lum=dot(diffuseColor.rgb,vec3(.3,.55,.15));
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lum)*vec3(.96,.98,1.07),.17*night)*(1.-.09*night);
              // damp band: darker, cooler, smoother for ~9 m above the waterline
              float sx=mix(-35.,-58.+2.6*sin(p.y*.043+.6)+1.4*sin(p.y*.11+2.1),min(smoothstep(10.,48.,p.y),1.-smoothstep(203.,241.,p.y)));
              float damp=1.-smoothstep(1.,9.5+2.*fbm3(p*.21),vWorld.x-sx);
              damp*=.75+.25*fbm3(p*.9);
              diffuseColor.rgb*=mix(vec3(1.),vec3(.68,.66,.64),damp);dampR=damp;
              float swash=${SEA_Y.toFixed(2)}+washHeight(p.y,time);
              wet=1.-smoothstep(swash-.02,swash+.55,vWorld.y);
              foot*=1.-max(wet,damp*.8);
              // The edge facing the lamps catches a lip of light. Shallow
              // creases survive ambient fill even between two pools of light.
              diffuseColor.rgb*=1.+.79*clamp(foot.x,-.86,.35);
              float sheen=1.-smoothstep(swash-.02,swash+.12,vWorld.y);
              diffuseColor.rgb*=mix(vec3(1.),vec3(.52,.5,.47),wet);
              diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.75,.85,.9),sheen*.5);
            }`,
          ],
          [
            "#include <roughnessmap_fragment>",
            "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,wet*wet);roughnessFactor=min(roughnessFactor,mix(1.,.55,dampR));",
          ],
          [
            "#include <normal_fragment_maps>",
            `#include <normal_fragment_maps>
            {
              normal=normalize(mix(normal,nonPerturbedNormal,.88*wet)+
                (viewMatrix*vec4(mapDir(vec3(-foot.y*.052+wind*.08*(1.-dampR),0.,-foot.z*.052)),0.)).xyz);
            }`,
          ],
          [
            "#include <opaque_fragment>",
            `if(dampR>.01 && night>.01){
              vec3 eye=normalize(toSite(cameraPosition)-vWorld);
              float ripple=vn(vWorld.xz*vec2(14.,5.));
              vec3 n=normalize(vec3(.05*(ripple-.5)-.058,1.,.024*(grit-.5)));
              vec3 reflected=reflect(-eye,n);
              float film=night*(.56*wet+.44*dampR*dampR);
              float fresnel=pow(1.-clamp(dot(eye,n),0.,1.),3.);
              vec3 sheen=twilight(mapDir(reflected))*vec3(.49,.51,.57);
              sheen+=cityReflections(mapDir(eye),(ripple-.5)*.33,ripple)*.75;
              outgoingLight=mix(outgoingLight,sheen,film*(.27+.66*fresnel));
              outgoingLight*=mix(1.,silhouettes(vWorld,reflected,ripple-.5),film);
            }
            #include <opaque_fragment>`,
          ],
          [
            "void main() {",
            `${TWILIGHT}
            ${CITY_REFLECTIONS}
            ${SHORE_REFLECTIONS}
            ${SWASH}
            uniform float time;
            ${SAND_PRINTS}
            void main() {
            float wet=0.,dampR=0.,wind=0.,grit=0.;vec3 foot=vec3(0.);`,
          ],
        );
      },
      // The nearest lamp throws a shadow across the sand. Other bulbs
      // still contribute a little warm light inside that silhouette.
      "mix(.25,.74,getShadowMask())",
    );
    const mesh = new T.Mesh(g, sand);
    mesh.receiveShadow = true;
    mesh.name = "chowpatty-sand";
    root.add(mesh);
    const scatter = new T.Mesh(
      mergeGeometries([
        kerbScatter(KERB_X, sandY, BOUNDS.z0, BOUNDS.z1),
        kerbShopping(L.kerbSeats, sandY),
      ]),
      glowy(std({ vertexColors: true, side: T.DoubleSide, roughness: 0.93 })),
    );
    scatter.name = "chowpatty-windrows";
    scatter.receiveShadow = true;
    root.add(scatter);
  }

  // ------------------------------------------------------------ promenade paving + kerb
  {
    const z0 = BOUNDS.z0,
      z1 = BOUNDS.z1;
    const g = new T.PlaneGeometry(1, 1, 4, 60);
    const pos = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = lerp(KERB_X, WALL_X + 0.02, pos.getX(i) + 0.5),
        z = lerp(z1, z0, pos.getY(i) + 0.5);
      pos.setXYZ(i, x, plazaY(x), z);
      uv.setXY(i, x / 3.4, z / 3.4);
    }
    g.computeVertexNormals();
    const pave = glowy(
      std({ map: paveMap, normalMap: paveN, roughness: 0.74, color: 0xb8b2a8 }),
      (shader) => {
        shader.fragmentShader = patchShader(
          shader.fragmentShader,
          [
            "#include <map_fragment>",
            `#include <map_fragment>
          {
            vec2 p=vWorld.xz;
            float n=fbm3(p*vec2(.45,.3));
            float grime=fbm3(p*1.7+3.);
            // Sand and wear fill the sharpest seams between slabs.
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.18,.14),.18+.22*n);
            diffuseColor.rgb*=.51+.53*grime;
            // red clay pavers under the cart row, oily and darker
            float row=smoothstep(-17.6,-17.3,vWorld.x);
            vec2 bp=vec2(vWorld.x*4.2,vWorld.z*2.1+step(.5,fract(vWorld.x*2.1))*.5);
            vec2 bf=abs(fract(bp)-.5);
            float joint=smoothstep(.43,.48,max(bf.x*1.,bf.y));
            vec3 brick=vec3(.42,.2,.14)*(.8+.4*hh(floor(bp)))*(1.-.45*joint);
            diffuseColor.rgb=mix(diffuseColor.rgb,brick*(.8+.4*fbm3(p*.8)),row);
            diffuseColor.rgb*=mix(1.,.86,smoothstep(-16.6,-14.,vWorld.x)); // oily ground under the carts
            float coarse=fbm3(p*vec2(.81,.54)+vec2(.12,-1.));
            // Runoff follows the kerb and the strip below the counters.
            float gutter=1.-smoothstep(.08,1.32,min(abs(p.x+20.63),abs(p.x+17.46)));
            float film=.58*n+.32*coarse+.10*vn(p*6.)+.105*gutter;
            puddle=smoothstep(.58,.635,film);
            damp=smoothstep(.395,.605,film);
            diffuseColor.rgb*=1.-.31*damp-.42*puddle;
            // sand blown onto the slabs near the kerb
            float drift=(1.-smoothstep(.2,1.6,vWorld.x-(${KERB_X.toFixed(2)})))*texture2D(map,p*.3).g;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.5,.36),clamp(drift*.84,0.,.58)*(1.-puddle));
          }`,
          ],
          [
            "#include <roughnessmap_fragment>",
            "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor-.34*damp,.105,puddle);",
          ],
          [
            "#include <normal_fragment_maps>",
            "#include <normal_fragment_maps>\nnormal=normalize(mix(normal,normalize(vNormal),.55*damp+.42*puddle));",
          ],
          [
            "#include <aomap_fragment>",
            // a puddle at dusk mirrors the dark street, not the bright zenith
            "#include <aomap_fragment>\nreflectedLight.indirectSpecular*=mix(1.,.22,puddle*night);reflectedLight.indirectDiffuse*=1.-.35*puddle;",
          ],
          [
            "#include <opaque_fragment>",
            `
            vec3 eyeDir=normalize(toSite(cameraPosition)-vWorld);
            vec3 gloss=reflect(-eyeDir,vec3(0.,1.,0.));
            vec2 noiseUV=vWorld.xz*vec2(13.,6.);
            float breakup=fbm3(noiseUV);
            vec2 jit=vec2((breakup-.5)*.45,(vn(noiseUV*3.)-.5)*.53);
            vec2 gd=normalize(gloss.xz+1e-4);
            vec3 ripple=vec3(0.);
            if(damp>.01 && night>.01){
              for(int i=0;i<${POOL_COUNT};i++){
                if(poolPos[i].w>16.)continue;
                float hgt=poolPos[i].y-vWorld.y;
                vec2 mirror=vWorld.xz+gloss.xz*(hgt/max(.12,gloss.y))+jit*(.5+.15*hgt);
                vec2 delta=mirror-poolPos[i].xz;
                // streaks stretch towards the viewer like real wet-street glints
                float al=dot(delta,gd), ac=dot(delta,vec2(-gd.y,gd.x));
                float sc=1./(1.+.35*hgt);
                float f=(ac*ac*5.+al*al*.035)*sc*sc;
                float streak=.09/(.45+f)+2.25*exp(-f*6.);
                ripple+=poolCol[i]*vec3(1.,.71,.49)*streak*(hgt>3.?.55:.8);
              }
            }
            outgoingLight+=night*(.15*damp+.65*puddle)*ripple*(.18+1.42*breakup);
            #include <opaque_fragment>`,
          ],
          ["void main() {", "void main() {\nfloat puddle=0.,damp=0.;"],
        );
      },
    );
    const mesh = new T.Mesh(g, pave);
    mesh.receiveShadow = true;
    mesh.name = "chowpatty-promenade";
    root.add(mesh);
    // The walk behind the seawall, down to a kerb at the garden.
    {
      const { x1, z0: a, z1: b } = PROMENADE,
        walk = new T.PlaneGeometry(1, 1, 2, 60),
        p = walk.attributes.position,
        w = walk.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const x = lerp(WALL_X, x1, p.getX(i) + 0.5),
          z = lerp(b, a, p.getY(i) + 0.5);
        p.setXYZ(i, x, plazaY(x), z);
        w.setXY(i, x / 3.4, z / 3.4);
      }
      walk.computeVertexNormals();
      const paving = new T.Mesh(walk, pave);
      paving.receiveShadow = true;
      root.add(paving);
      for (let z = a; z < b; z += 1.2) {
        const len = Math.min(1.18, b - z);
        box(x1, -0.2, z + len / 2, 0.3, 0.74, len, 0xcfc8bc, M.kerb, 0, RBOX);
      }
      for (const z of [a, b])
        box(
          (WALL_X + x1) / 2,
          -0.24,
          z,
          x1 - WALL_X,
          0.74,
          0.3,
          0xcfc8bc,
          M.kerb,
        );
      let from: number = z0;
      for (const [open, close] of [...GAPS, [z1, z1]]) {
        const mid = (from + open) / 2,
          long = open - from;
        box(-13, 0.36, mid, 0.58, 0.96, long, 0x94877a, M.stone);
        box(-13, 0.88, mid, 0.75, 0.12, long, 0xe3d4b8, M.stone);
        from = close;
      }
    }
    // Granite kerb stones with tiny irregularities, painted black/yellow by the gaps.
    for (let z = z0; z < z1; z += 1.2) {
      const len = Math.min(1.18, z1 - z),
        bottom =
          Math.min(sandY(KERB_X - 0.3, z + 0.6), plazaY(KERB_X) - 0.2) - 0.15,
        top = plazaY(KERB_X) + kerbLift(z + len / 2);
      const near = GAPS.some(([a, b]) => z > a - 7 && z < b + 6);
      const tone = near
        ? Math.floor(z / 1.2) % 2
          ? 0xe8b923
          : 0x262626
        : 0xcfc8bc;
      box(
        KERB_X + 0.02,
        (top + bottom) / 2,
        z + len / 2,
        0.34,
        top - bottom,
        len,
        tone,
        M.kerb,
        0,
        RBOX,
      );
    }
    // Railings where the sand falls away too steeply to step down (near the ends).
    for (let z = z0; z < z1; z += 2) {
      if (kerbDrop(z + 1) <= STEP) continue;
      const y = plazaY(KERB_X);
      beam(
        new V(KERB_X + 0.1, y, z),
        new V(KERB_X + 0.1, y + 1.05, z),
        0.03,
        0x3a3d3f,
        M.steel,
      );
      beam(
        new V(KERB_X + 0.1, y + 1.0, z),
        new V(KERB_X + 0.1, y + 1.0, z + 2),
        0.03,
        0x3a3d3f,
        M.steel,
      );
      beam(
        new V(KERB_X + 0.1, y + 0.5, z),
        new V(KERB_X + 0.1, y + 0.5, z + 2),
        0.02,
        0x3a3d3f,
        M.steel,
      );
    }
    // End walls: the promenade stops at a parapet over rocks at both ends.
    for (const [z, s] of [
      [z0, -1],
      [z1, 1],
    ]) {
      box(
        (KERB_X + WALL_X) / 2,
        -1.1,
        z + s * 0.25,
        WALL_X - KERB_X + 0.4,
        2.5,
        0.5,
        0x8d857a,
        M.stone,
      );
      box(
        (KERB_X + WALL_X) / 2,
        0.62,
        z + s * 0.25,
        WALL_X - KERB_X + 0.5,
        0.95,
        0.42,
        0xa59d90,
        M.stone,
        0,
        RBOX,
      );
    }
  }

  // ------------------------------------------------------------ surf
  const surfMat = new T.MeshStandardMaterial({
    color: 0x6f9aa0,
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    // Occlude the back of a crest when looking along the foreshore.
    depthWrite: true,
    // The open sea tints its sky reflection down; match it so the surf
    // band doesn't read as a pale sheet laid over the water.
    envMapIntensity: 0.62,
  });
  {
    const nz = 400,
      nx = 72;
    const g = new T.PlaneGeometry(1, 1, nx, nz);
    const pos = g.attributes.position;
    const off = new Float32Array(pos.count),
      ground = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getX(i) + 0.5,
        z = lerp(250, 1, pos.getY(i) + 0.5),
        o = lerp(-22, 6, Math.pow(t, 0.8)),
        x = shoreX(z) + o;
      pos.setXYZ(i, x, SEA_Y, z);
      off[i] = o;
      ground[i] = sandY(x, z);
    }
    g.setAttribute("off", new T.BufferAttribute(off, 1));
    g.setAttribute("ground", new T.BufferAttribute(ground, 1));
    g.computeVertexNormals();
    surfMat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, tracks.reflections, { afterglow });
      shader.uniforms.steps = tracks.steps;
      Object.assign(shader.uniforms, waterUniforms);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        `attribute float off;attribute float ground;uniform float time;varying float vOff;varying float vDepth;varying vec3 vW;varying float vCrest;
        float swell(float o,float z,float t){
          float ph=o*.83-t*1.26+sin(z*.099)*1.55+sin(z*.24+t*.34)*.6+sin(z*.59-o*.23+t*.47)*.26;
          ph+=.12*sin(z*1.91+t*.53)+.42*sin(o*.49+z*.17-t*.43);
          float c=pow(.5+.5*sin(ph),5.);
          float zone=smoothstep(-21.,-9.,o)*(1.-smoothstep(-2.5,.5,o));
          return c*zone;
        }
        ${SWASH}
        ${siteGLSL(CHOWPATTY)}
        ${WATER_GLSL}
        // Ripples from whoever wades here (water-surface.ts).
        vec4 stirred(vec3 w){
          if(!inSquare(w))return vec4(0.);
          vec2 uv=squareUv(w.xz);
          return ripplesAt(uv)*squareFade(uv);
        }
        float surfY(float o,float z,float t){
          float sea=${SEA_Y.toFixed(2)}+.055+swell(o,z,t)*.46+.03*sin(o*1.7+z*.6+t*1.4)+.012*sin(o*4.1-z*2.3+t*2.6);
          return mix(sea,${SEA_Y.toFixed(2)}+washHeight(z,t),smoothstep(-2.5,.5,o));
        }\n` + shader.vertexShader;
      shader.vertexShader = patchShader(
        shader.vertexShader,
        [
          "#include <beginnormal_vertex>",
          `float zz=position.z;
          float yC=surfY(off,zz,time)+stirred(toMap(vec3(position.x,${SEA_Y.toFixed(2)},zz))).x;
          float yA=surfY(off+.35,zz,time),yB=surfY(off,zz+.35,time);
          vec3 objectNormal=normalize(vec3(-(yA-yC)/.35,1.,-(yB-yC)/.35));
          #ifdef USE_TANGENT
          vec3 objectTangent=vec3(1.,0.,0.);
          #endif`,
        ],
        [
          "#include <begin_vertex>",
          `// Keep the fading rim above the triangulated beach. Its coverage
          // still comes from the physical water depth below.
          float fringe=.032*(1.-smoothstep(.0,.07,yC-ground));
          vec3 transformed=vec3(position.x,yC+fringe,position.z);
          vOff=off;vDepth=yC-ground;vCrest=swell(off,zz,time);vW=transformed;`,
        ],
      );
      shader.fragmentShader =
        `${TWILIGHT}
        ${CITY_REFLECTIONS}
        ${WAKES}
        ${SHORE_REFLECTIONS}
        ${siteGLSL(CHOWPATTY)}
        ${WATER_GLSL}
        uniform float time,night;varying float vOff;varying float vDepth;varying vec3 vW;varying float vCrest;
        float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
        float lace(vec2 p){return n2(p)*.55+n2(p*2.3+7.)*.3+n2(p*5.1)*.15;}
        ${BUBBLES}\n` + shader.fragmentShader;
      shader.fragmentShader = patchShader(
        shader.fragmentShader,
        [
          "#include <color_fragment>",
          `#include <color_fragment>
          float depth=vDepth+.055*(lace(vW.xz*1.38+time*.29)-.5);
          float cover=smoothstep(-.008,.024,depth);
          vec2 fp=vW.xz*vec2(1.3,.55)+vec2(time*.06,0.);
          float l=lace(fp*2.2+lace(fp)*.8-vec2(.48*time,0.));
          // bubble lattice: foam is cells of air, not streaks
          vec2 bp=vW.xz*vec2(5.9,4.8)+vec2(-time*.67,0.)+l*2.3;
          float span=length(fwidth(bp));
          float cells=mix(awCells(bp),.24,smoothstep(.12,.69,span));
          float fine=mix(awCells(bp*2.7+3.1),.24,smoothstep(.05,.26,span));
          // A narrow broken rim catches the sky along the run-up. Leave a
          // second, softer patch of bubbles where the water drains back.
          float rim=1.-smoothstep(.008,.034,abs(depth-.026));
          float scallop=smoothstep(.21,.61,l+.22*(fine-.5));
          float edge=(1.-smoothstep(.019,.082,depth))*cover;
          float crest=smoothstep(.12,.74,vCrest)*smoothstep(.24,.57,l);
          float trail=smoothstep(.15,.55,vCrest)*smoothstep(.5,.74,l)*mix(.35,1.,cells);
          float sheet=crest*mix(.59,.94,fine);
          float foam=clamp(max(edge*smoothstep(.31,.63,l)*mix(.91,1.31,fine),max(sheet,trail)),0.,1.);
          // receding swash leaves a lace of bubbles on the shallows
          foam=max(foam,(1.-smoothstep(.0,.3,depth))*cover*cells*smoothstep(.45,.7,l)*.55);
          foam=max(foam,rim*scallop*(.52+.48*cells)*cover);
          foam*=smoothstep(-21.,-14.,vOff);
          vec3 wake=stepWaves(vW.xz,time);
          foam=max(foam,wake.z*(.36+.64*cells));
          vec4 stir=vec4(0.);
          vec3 there=toMap(vec3(vW.x,${SEA_Y.toFixed(2)},vW.z));
          if(inSquare(there)){
            vec2 sq=squareUv(there.xz);
            stir=ripplesAt(sq)*squareFade(sq);
            stir.yz=siteDir(vec3(stir.y,0.,stir.z)).xz;
          }
          foam=max(foam,smoothstep(.06,.7,stir.w*(.5+l))*mix(.45,1.,cells)*cover);
          float shallow=1.-smoothstep(0.,.9,vDepth);
          // sunlit turquoise over the sand, deepening offshore; suspended sand
          // browns the water where the waves stir the bed
          vec3 deepC=vec3(.05,.16,.18),midC=vec3(.12,.30,.29),sandC=vec3(.36,.42,.33);
          diffuseColor.rgb=mix(deepC,midC,1.-smoothstep(.5,1.6,vDepth));
          diffuseColor.rgb=mix(diffuseColor.rgb,sandC,shallow*shallow);
          diffuseColor.rgb*=1.+.18*(l-.5);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.95,.93),foam);
          // Fade to the wet sand on the landward side of the sea plane.
          float veil=mix(.53,1.,1.-smoothstep(.02,.92,vOff));
          veil*=1.-.85*bodySight(toMap(vW),normalize(toMap(vW)-cameraPosition));
          diffuseColor.a=cover*mix(veil*smoothstep(-22.,-15.,vOff),1.,foam);
          if(diffuseColor.a<.004)discard;
          `,
        ],
        [
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=mix(.06,.8,foam);",
        ],
        [
          "#include <opaque_fragment>",
          `// Roll the dusk reflection over the face of each wave. Keep
          // the blue underside visible where the crest folds towards us.
          vec3 eye=normalize(toSite(cameraPosition)-vW);
          vec3 surface=siteDir(inverseTransformDirection(normal,viewMatrix));
          vec2 waveUV=vW.xz*vec2(3.4,1.6)-vec2(.97,.25)*time;
          float ripple=n2(waveUV+l*.4);
          vec2 slope=vec2(ripple-.5,n2(waveUV*1.5+1.7)-.5);
          slope+=wake.xy*1.12-stir.yz*3.4;
          surface=normalize(surface+vec3(slope.x,0.,slope.y)*.19);
          vec3 reflected=reflect(-eye,surface);
          reflected.y=max(.012,reflected.y);
          float graze=pow(1.-clamp(dot(eye,surface),0.,1.),4.);
          vec3 horizon=twilight(mapDir(normalize(reflected)))*vec3(.38,.49,.59);
          vec3 body=mix(vec3(.008,.018,.033),vec3(.094,.071,.059),shallow);
          vec3 water=mix(body,horizon,.28+.67*graze);
          water+=cityReflections(mapDir(eye),slope.x*.45+surface.x,ripple);
          if(vOff> -5.)water*=silhouettes(vW,reflected,slope.x);
          vec3 froth=mix(vec3(.128,.126,.147),vec3(.28,.249,.226),.36*l+.4*vCrest+.24*fine);
          outgoingLight=mix(outgoingLight,mix(water,froth,foam),night*.95);
          #include <opaque_fragment>`,
        ],
      );
    };
    const mesh = new T.Mesh(g, surfMat);
    mesh.renderOrder = 2;
    mesh.name = "chowpatty-surf";
    root.add(mesh);
  }

  // ------------------------------------------------------------ signs atlas
  const CELL_W = 1024,
    CELL_H = 240,
    SIGN_COLS = 2,
    extra = [
      ["GIRGAON CHOWPATTY", "गिरगाव चौपाटी", "#0b3d6e", "#ffd23f", "arch"],
      ["GIANT WHEEL", "जायंट व्हील  ₹50", "#7a1fa2", "#ffe14a", "wheel"],
      ["LIFEGUARD", "जीवरक्षक", "#d62828", "#ffffff", "guard"],
      ["DANGER · NO SWIMMING", "धोका · पोहू नका", "#f2c200", "#111111", "warn"],
    ];
  const allSigns = MENU.concat(extra),
    rows = Math.ceil(allSigns.length / SIGN_COLS);
  const bhaji = await load("bhaji");
  const signTex = canvasTexture(CELL_W * SIGN_COLS, CELL_H * rows, (c) => {
    let sd = 5;
    const rr = () =>
      (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    allSigns.forEach(([en, mr, bg, fg, kind], i) => {
      const x = (i % SIGN_COLS) * CELL_W,
        y = Math.floor(i / SIGN_COLS) * CELL_H;
      c.save();
      c.translate(x, y);
      if (i === 2 || i === 0 || i === 1 || i === 15 || i === 4) {
        bg = ["#ffd21f", "#ffcf2e", "#ffe04a", "#ffc21a", "#ffd84a"][i % 5];
        fg = i === 2 ? "#1d3f9e" : "#c3161b";
      }
      const g = c.createLinearGradient(0, 0, 0, CELL_H);
      g.addColorStop(0, bg);
      g.addColorStop(1, shadeHex(bg, -0.28));
      c.fillStyle = g;
      c.fillRect(0, 0, CELL_W, CELL_H);
      // painted border and rivets
      c.strokeStyle = fg;
      c.lineWidth = 10;
      c.strokeRect(12, 12, CELL_W - 24, CELL_H - 24);
      c.fillStyle = "#0004";
      for (const px of [28, CELL_W - 28])
        for (const py of [28, CELL_H - 28]) c.fillRect(px - 5, py - 5, 10, 10);
      const plates = !["arch", "warn", "guard", "wheel"].includes(kind);
      if (plates && kind !== "bhaji") {
        for (const px of [118, CELL_W - 118])
          paintDish(c, kind, px, CELL_H / 2);
      }
      if (kind === "bhaji") {
        const img = bhaji.image;
        for (const px of [118, CELL_W - 118]) {
          c.save();
          c.beginPath();
          c.arc(px, CELL_H / 2, 85, 0, 2 * Math.PI);
          c.clip();
          c.drawImage(
            img,
            0,
            img.height * 0.185,
            img.width * 0.354,
            img.height * 0.56,
            px - 88,
            33,
            176,
            176,
          );
          c.restore();
        }
      }
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = fg;
      c.strokeStyle = "#0007";
      c.lineWidth = 8;
      const maxW = plates ? CELL_W - 420 : CELL_W - 90;
      c.font = `900 ${kind === "warn" ? 74 : 104}px Impact, "Arial Black", "Helvetica Neue", sans-serif`;
      c.strokeText(en, CELL_W / 2, CELL_H * 0.4, maxW);
      c.fillText(en, CELL_W / 2, CELL_H * 0.4, maxW);
      c.font = `700 54px "Kohinoor Devanagari", "Devanagari Sangam MN", "Noto Sans Devanagari", "Mangal", sans-serif`;
      c.lineWidth = 6;
      c.strokeText(mr, CELL_W / 2, CELL_H * 0.78, maxW);
      c.fillText(mr, CELL_W / 2, CELL_H * 0.78, maxW);
      c.globalCompositeOperation = "multiply";
      c.globalAlpha = 0.32;
      c.drawImage(grimeMap.image, 0, 0, CELL_W, CELL_H);
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 0.3;
      for (let k = 0; k < 900; k++) {
        c.fillStyle = k % 3 ? "#442002" : "#ecdba8";
        const pos = rr();
        c.fillRect(
          rr() * CELL_W,
          (pos > 0.5 ? 1 : -1) * Math.pow(rr(), 4) * 55 +
            (pos > 0.5 ? 0 : CELL_H),
          1 + rr() * 7,
          1 + rr() * 3,
        );
      }
      c.restore();
    });
  });
  const signMat = new T.MeshStandardMaterial({
    map: signTex,
    color: 0xf2e6d8,
    emissiveMap: signTex,
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
    roughness: 0.67,
  });
  const signGeos: T.BufferGeometry[] = [];
  function sign(
    i: number,
    center: T.Vector3,
    yaw: number,
    w: number,
    h: number,
  ) {
    const g = new T.PlaneGeometry(w, h);
    const u0 = (i % SIGN_COLS) / SIGN_COLS,
      v0 = 1 - (Math.floor(i / SIGN_COLS) + 1) / rows;
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++)
      uv.setXY(k, u0 + uv.getX(k) / SIGN_COLS, v0 + uv.getY(k) / rows);
    g.rotateY(yaw);
    g.translate(center.x, center.y, center.z);
    signGeos.push(g);
  }
  const signIndex = (kind: string) =>
    MENU.length + extra.findIndex((e) => e[4] === kind);

  // ------------------------------------------------------------ canopy geometry
  // Sagging tarp from the back (x=0,y=0) to the front (x=-1,y=-1 in units), z in [-0.5,0.5].
  const awning = seeThrough(windMaterial(glowy(M.cloth.clone())));
  const canopyGeo = (() => {
    const g = new T.PlaneGeometry(1, 1, 10, 8);
    const flex = [];
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5,
        v = p.getY(i) + 0.5; // u across width (z), v back->front
      const sag =
        Math.sin(u * pi) * Math.sin(v * pi) * 0.12 +
        Math.sin(u * pi * 4) * 0.015 * v;
      flex.push(0.061 * Math.sin(pi * u) * Math.sin(pi * v));
      p.setXYZ(i, -v, v * 0.45 - sag, u - 0.5);
    }
    g.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
    g.computeVertexNormals();
    return g;
  })();
  const valanceGeo = (() => {
    const g = new T.PlaneGeometry(1, 1, 24, 2);
    const flex = [];
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i) + 0.5;
      const scallop =
        v < 0.01 ? 0.25 * Math.abs(Math.sin((u + 0.5) * pi * 6)) : 0;
      flex.push(0.076 * (1 - v) ** 2);
      p.setXYZ(i, 0, v - 1 + scallop, u);
    }
    g.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
    g.computeVertexNormals();
    return g;
  })();

  // ------------------------------------------------------------ stalls
  const model = createVendorModels(glowy);
  const counters: T.Group[] = [];
  const hotSurfaces = [];
  const lightSpots: T.Vector3[] = []; // candidates for the few real point lights
  for (const s of L.stalls) {
    const { z, W } = s;
    const y0 = plazaY(-15);
    const kind = MENU[s.menu][4];
    let sd = Math.floor(s.seed * 1e6) + 1;
    const r = () =>
      (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    const booth = s.seed > 0.5;
    if (booth) {
      box(-15.1, y0 + 0.307, z, 1.47, 0.551, W - 0.46, s.body, M.paint);
      for (const side of [-1, 1]) {
        box(
          -15.1,
          y0 + 0.065,
          z + side * (W / 2 - 0.244),
          1.52,
          0.105,
          0.087,
          0x684634,
          M.wood,
        );
        for (const h of [0.15, 0.493])
          box(-15.842, y0 + h, z, 0.03, 0.04, W - 0.45, 0xdba245, M.paint);
        box(
          -15.86,
          y0 + 0.317,
          z + side * (W - 0.47) * 0.25,
          0.026,
          0.246,
          (W - 0.68) / 2,
          0x5e3a27,
          M.wood,
        );
      }
    } else {
      // wheels
      for (const side of [-1, 1]) {
        const wz = z + side * (W / 2 - 0.12);
        put(
          TORUS,
          M.dark,
          new V(-15.1, y0 + 0.33, wz),
          0,
          new V(0.66, 0.66, 1.6),
          0x222222,
        );
        for (let k = 0; k < 6; k++)
          put(
            BOX,
            M.dark,
            new V(-15.1, y0 + 0.33, wz),
            new T.Euler(0, 0, (k * pi) / 6),
            new V(0.62, 0.018, 0.018),
            0x444444,
            false,
          );
        put(
          CYL,
          M.dark,
          new V(-15.1, y0 + 0.33, wz),
          new T.Euler(pi / 2, 0, 0),
          new V(0.08, 0.12, 0.08),
          0x333333,
        );
      }
      beam(
        new V(-15.1, y0 + 0.33, z - W / 2 + 0.12),
        new V(-15.1, y0 + 0.33, z + W / 2 - 0.12),
        0.025,
        0x333333,
      );
    }
    const crates = plazaY(-15.62);
    stallCrates(s, crates, box, (draw) => loose("wood", draw));
    stocked.push({
      center: new V(-15.62, crates + 0.2, z),
      radius: 1.4,
      wares: stock.take().wares,
    });
    // cart body: chassis, painted box with panels, steel counter
    box(-15.1, y0 + 0.58, z, 1.62, 0.06, W - 0.3, 0x2a2a2a, M.dark);
    const top = y0 + COUNTER_HEIGHT;
    const panel = COUNTER_HEIGHT - 0.65;
    const mid = y0 + 0.6 + panel * 0.5;
    box(-15.1, mid, z, 1.5, panel, W - 0.4, s.body, M.paint, 0, RBOX);
    box(-15.1, top - 0.025, z, 1.66, 0.05, W - 0.26, 0xd9dde0, M.steel);
    box(-15.92, top - 0.035, z, 0.05, 0.08, W - 0.26, 0xb0b4b8, M.steel);
    // front panel sign
    sign(s.menu, new V(-15.865, mid, z), -pi / 2, W - 0.7, panel - 0.012);
    // canopy posts (bamboo/steel), tarp, valance
    for (const side of [-1, 1]) {
      beam(
        new V(-16.85, y0, z + side * (W / 2 + 0.05)),
        new V(-16.85, y0 + 3.2, z + side * (W / 2 + 0.05)),
        0.035,
        0x8a7a5a,
        M.wood,
      );
      beam(
        new V(-13.95, y0, z + side * (W / 2 + 0.05)),
        new V(-13.95, y0 + 2.92, z + side * (W / 2 + 0.05)),
        0.035,
        0x8a7a5a,
        M.wood,
      );
    }
    beam(
      new V(-16.85, y0 + 3.12, z - W / 2 - 0.05),
      new V(-16.85, y0 + 3.12, z + W / 2 + 0.05),
      0.03,
      0x555555,
      M.dark,
    );
    // the awning pitches up towards the customers so its lit underside shows
    const tw = 3.9,
      th = 0.38 / 0.45 / tw;
    put(
      canopyGeo,
      awning,
      new V(-13.75, y0 + 2.94, z),
      0,
      new V(tw, th * tw, W + 0.55),
      s.tarp,
    );
    // scalloped valance along the back and sides of the canopy
    const val = s.tarp;
    for (const side of [-1, 1])
      put(
        valanceGeo,
        awning,
        new V(-15.7, y0 + 3.1, z + side * (W / 2 + 0.27)),
        new T.Euler(0.0, pi / 2, -0.097, "ZXY"),
        new V(1, 0.26, 3.9),
        val,
      );
    // banner across the front, on a dark backing board, between the posts
    const bw = W + 0.05,
      bh = 0.62;
    box(-16.9, y0 + 2.73, z, 0.06, bh + 0.08, bw + 0.08, 0x1a1a1a, M.dark);
    sign(s.menu, new V(-16.94, y0 + 2.73, z), -pi / 2, bw, bh);
    sign(s.menu, new V(-16.86, y0 + 2.73, z), pi / 2, bw, bh);
    // bulbs on drop cords under the banner
    const nb = s.seed < 0.33 ? 3 : s.seed < 0.7 ? 4 : 5;
    for (let k = 0; k < nb; k++) {
      const bz = z - W / 2 + 0.25 + (k * (W - 0.5)) / (nb - 1);
      const by = y0 + 2.2 - (k % 2) * 0.07;
      beam(
        new V(-16.7, y0 + 2.42, bz),
        new V(-16.7, by, bz),
        0.004,
        0x111111,
        M.dark,
        CYL6,
      );
      if (nb === 3) {
        put(
          CONE,
          M.paint,
          new V(-16.7, by + 0.044, bz),
          0,
          new V(0.31, 0.153, 0.31),
          s.body,
        );
        put(
          CYL,
          M.steel,
          new V(-16.7, by - 0.029, bz),
          0,
          new V(0.31, 0.012, 0.31),
        );
      }
      bulb(
        new V(-16.7, by - 0.05, bz),
        nb === 4 ? 0xffebd4 : 0xffd39b,
        1.5,
        0.055,
      );
    }
    beam(
      new V(-16.7, y0 + 2.42, z - W / 2),
      new V(-16.7, y0 + 2.42, z + W / 2),
      0.008,
      0x111111,
      M.dark,
    );
    bulb(new V(-15.1, y0 + 2.7, z), 0xfff0d0, 1.3, 0.06);
    // A wider amber halo under the awning surrounds the individual lamps.
    halos.push([-16.75, y0 + 2.05, z, 0, 0xffb368, -5.8]);
    lightSpots.push(new V(-15.72, y0 + 2.13, z));
    const counter = model(kind);
    counter.rotation.y = -pi / 2;
    counter.scale.x = s.reverse ? -1 : 1;
    counter.position.set(-15.1, top, z);
    root.add(counter);
    counters.push(counter);
    addShelf(
      counter,
      model.shelf(kind, counter, [
        new T.Matrix4()
          .makeScale(1.66, COUNTER_HEIGHT, W - 0.26)
          .setPosition(-15.1, y0 + COUNTER_HEIGHT / 2, z)
          .premultiply(root.matrixWorld),
      ]),
    );
    const steam = steamSource(counter, kind);
    if (steam) hotSurfaces.push(steam);
    // Leave some counters clear for customers on foot.
    const sx = -17.25 - r() * 0.5,
      sz = z + (r() - 0.5) * W;
    if (r() < 0.6) stool(sx, sz, r() < 0.5 ? 0x1565c0 : 0xc62828);
    // Side rails and diagonal awning braces.
    for (const side of [-1, 1]) {
      const end = z + side * (W * 0.5 - 0.16);
      beam(
        new V(-16.85, y0 + 3.17, end),
        new V(-13.95, y0 + 2.9, end),
        0.03,
        0xc09e77,
        M.wood,
      );
      beam(
        new V(-16.85, y0 + 2.45, end),
        new V(-16.12, y0 + 3.1, end),
        0.022,
        0x93805c,
        M.wood,
      );
      box(-15.12, mid, end, 1.39, panel, 0.042, 0x44372d, M.wood);
      for (const h of [-0.103, 0, 0.103])
        box(
          -15.12,
          mid + h,
          end + side * 0.028,
          1.31,
          0.087,
          0.04,
          s.body,
          M.paint,
        );
      box(-16.94, y0 + 3.06, end, 0.08, 0.035, 0.08, 0x554737, M.steel);
    }
    for (const h of [2.42, 3.05])
      box(-16.98, y0 + h, z, 0.055, 0.033, W + 0.15, 0x654220, M.wood);
    if (s.seed > 0.58) {
      // Marigold toran with alternating gold and orange flowers.
      const count = Math.ceil(W / 0.073);
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const y = y0 + 2.41 - 0.189 * Math.abs(Math.sin(3 * pi * t));
        // Tied up where its three swags meet, so each falls on its own.
        loose(
          "fruit",
          () =>
            put(
              BULB,
              M.food,
              new V(-16.93, y, z + W * (t - 0.5)),
              r(),
              new V(0.096, 0.101, 0.094),
              i % 5 < 3 ? 0xffb20a : 0xef540b,
              false,
            ),
          Math.min(2, Math.floor(3 * t)),
        );
      }
      stocked.push({
        center: new V(-16.93, y0 + 2.32, z),
        radius: W / 2 + 0.3,
        wares: stock.take().wares,
      });
    }
  }
  function stool(x: number, z: number, color: number) {
    const y = beachHeight(x, z);
    // Hollow injection-moulded stools, four splayed legs with low bracing.
    const tint = new T.Color(color).multiplyScalar(0.6);
    box(x, y + 0.421, z, 0.338, 0.05, 0.338, tint, M.plastic, 0.0, RBOX);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1])
        beam(
          new V(x + sx * 0.16, y, z + sz * 0.16),
          new V(x + sx * 0.124, y + 0.406, z + sz * 0.124),
          0.023,
          tint,
          M.plastic,
        );
      box(x + sx * 0.15, y + 0.12, z, 0.024, 0.04, 0.298, tint, M.plastic);
      box(x, y + 0.12, z + sx * 0.15, 0.298, 0.04, 0.024, tint, M.plastic);
    }
  }

  // ------------------------------------------------------------ lamp posts + festoons
  const armCurve = new T.CubicBezierCurve3(
    new V(0, 6.8, 0),
    new V(0, 7.9, 0),
    new V(0.6, 8.0, 0),
    new V(1.45, 7.85, 0),
  );
  const ARM = new T.TubeGeometry(armCurve, 12, 0.055, 6, false);
  const POLE = new T.CylinderGeometry(0.07, 0.13, 1, 10);
  for (const { z } of L.lamps) {
    const x = -20.75,
      y = plazaY(x);
    put(POLE, M.dark, new V(x, y + 3.6, z), 0, new V(1, 7.2, 1), 0x3d4144);
    put(
      CYL,
      M.dark,
      new V(x, y + 0.35, z),
      0,
      new V(0.34, 0.7, 0.34),
      0x2f3335,
    );
    for (const s of [0, pi]) {
      put(ARM, M.dark, new V(x, y, z), s, 1, 0x3d4144);
      const hx = x + (s ? -1.45 : 1.45);
      put(
        RBOX,
        M.dark,
        new V(hx, y + 7.82, z),
        0,
        new V(0.62, 0.14, 0.3),
        0x34383b,
      );
      put(
        PLANE,
        M.bulb,
        new V(hx, y + 7.745, z),
        new T.Euler(pi / 2, 0, 0),
        new V(0.5, 0.2, 1),
        0xffe2b0,
        false,
      );
      bulbs.push([hx, y + 7.72, z, 0, 0xffd9a0, 4.5]);
    }
  }
  // Festoon strings: lamp to lamp along the promenade, sagging catenaries.
  function festoon(
    a: T.Vector3,
    b: T.Vector3,
    sag: number,
    spacing: number,
    colors: number[],
  ) {
    const n = Math.max(2, Math.round(a.distanceTo(b) / spacing));
    let prev = a;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const p = new V().lerpVectors(a, b, t);
      p.y -= sag * 4 * t * (1 - t);
      beam(prev, p, 0.006, 0x111111, M.dark, CYL6);
      if (colors === warm && k % 4 === 2)
        halos.push([p.x, p.y - 0.15, p.z, 0, 0xffad54, -3.7]);
      if (k < n)
        bulb(
          p.clone().add(new V(0, -0.06, 0)),
          colors[k % colors.length],
          0.9,
          0.05,
        );
      prev = p;
    }
  }
  const warm = [0xffc875, 0xffd28a, 0xffbf66];
  for (let i = 0; i < L.lamps.length - 1; i++) {
    const a = L.lamps[i].z,
      b = L.lamps[i + 1].z;
    if (b - a > 20) continue;
    festoon(new V(-20.75, 6.3, a), new V(-20.75, 6.3, b), 0.9, 0.7, warm);
  }
  // Lower strands pick out the promenade from the sand.
  for (let i = 1; i < L.lamps.length; i++) {
    const a = L.lamps[i - 1].z,
      b = L.lamps[i].z;
    if (b - a <= 20)
      festoon(new V(-20.76, 4.9, a), new V(-20.76, 4.9, b), 1.16, 0.72, warm);
  }
  // Strings from the lamps back over the stalls to wall-top masts.
  for (const { z } of L.lamps) {
    if (!L.stalls.some((s) => Math.abs(s.z - z) < 9)) continue;
    const mast = new V(-13.5, 4.4, z + 4);
    beam(new V(-13.5, plazaY(-13.5), z + 4), mast, 0.04, 0x3a3a3a, M.dark);
    festoon(new V(-20.75, 6.0, z), mast, 0.7, 0.65, warm);
    festoon(
      mast,
      new V(-20.75, 6.0, z + 8.5 < 238 ? z + 8.5 : z),
      0.7,
      0.65,
      warm,
    );
  }

  // ------------------------------------------------------------ gateway arches at the openings
  GAPS.forEach(([a, b]) => {
    const x = -13.75,
      y = plazaY(x);
    for (const z of [a - 0.55, b + 0.55]) {
      box(x, y + 2.6, z, 0.75, 5.2, 0.75, 0xe9dcc2, M.paint, 0, RBOX);
      box(x, y + 0.25, z, 0.95, 0.5, 0.95, 0x9d958a, M.paint, 0, RBOX);
      box(x, y + 5.3, z, 0.9, 0.25, 0.9, 0xd9cdb5, M.paint, 0, RBOX);
      for (let k = 0; k < 5; k++)
        bulb(new V(x - 0.4, y + 0.9 + k * 1.0, z), 0xffd28a, 1, 0.05);
    }
    box(
      x,
      y + 5.6,
      (a + b) / 2,
      0.55,
      1.4,
      b - a + 2.2,
      0x0b3d6e,
      M.paint,
      0,
      RBOX,
    );
    const w = b - a + 1.4,
      h = w * (CELL_H / CELL_W) * 1.5;
    sign(
      signIndex("arch"),
      new V(x - 0.29, y + 5.6, (a + b) / 2),
      -pi / 2,
      w,
      Math.min(h, 1.3),
    );
    sign(
      signIndex("arch"),
      new V(x + 0.29, y + 5.6, (a + b) / 2),
      pi / 2,
      w,
      Math.min(h, 1.3),
    );
    for (let k = 0; k <= 14; k++) {
      const z = a - 1 + ((b - a + 2) * k) / 14;
      bulb(
        new V(x - 0.3, y + 6.38, z),
        [0xff4d4d, 0xffd84d, 0x4dff88, 0x4dc3ff][k % 4],
        1.1,
        0.06,
      );
      bulb(
        new V(x + 0.3, y + 6.38, z),
        [0xff4d4d, 0xffd84d, 0x4dff88, 0x4dc3ff][k % 4],
        1.1,
        0.06,
      );
    }
  });

  // ------------------------------------------------------------ benches, bins
  for (const { z } of L.benches) {
    const x = -20.3,
      y = plazaY(x);
    for (const s of [-0.85, 0.85])
      box(x, y + 0.22, z + s, 0.5, 0.44, 0.12, 0x3a3a3a, M.dark);
    for (let k = 0; k < 4; k++)
      box(x - 0.18 + k * 0.12, y + 0.46, z, 0.1, 0.05, 2.0, 0x8a5a32, M.wood);
    for (let k = 0; k < 2; k++)
      box(
        x - 0.27,
        y + 0.62 + k * 0.16,
        z,
        0.05,
        0.1,
        2.0,
        0x8a5a32,
        M.wood,
        0,
      );
  }
  for (const { x, z } of L.bins) {
    const y = plazaY(x);
    put(CYL, M.paint, new V(x, y + 0.45, z), 0, new V(0.5, 0.9, 0.5), 0x3f5345);
    for (const h of [0.045, 0.13, 0.63, 0.83])
      put(
        CYL,
        M.steel,
        new V(x, y + h, z),
        0,
        new V(0.516, 0.026, 0.516),
        0x928574,
      );
    for (let k = 0; k < 18; k++) {
      const a = (k * pi) / 9;
      box(
        x + Math.cos(a) * 0.25,
        y + 0.424,
        z + Math.sin(a) * 0.25,
        0.019,
        0.69,
        0.019,
        0x455e55,
        M.paint,
        a,
      );
    }
    put(
      CYL,
      M.dark,
      new V(x, y + 0.92, z),
      0,
      new V(0.54, 0.05, 0.54),
      0x1b3d1d,
    );
  }

  // ------------------------------------------------------------ palms
  {
    const frond = palmFrond();
    const leaf = glowy(
      new T.MeshStandardMaterial({
        map: frondMap,
        side: T.DoubleSide,
        alphaTest: 0.32,
        roughness: 0.8,
      }),
    );
    windMaterial(leaf);
    const trunk = new T.CylinderGeometry(0.13, 0.22, 1, 12, 30);
    const tp = trunk.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const t = tp.getY(i) + 0.5;
      tp.setX(i, tp.getX(i) + 0.9 * t * t);
    }
    trunk.computeVertexNormals();
    barkMap.repeat.set(1, 6);
    const bark = glowy(
      new T.MeshStandardMaterial({
        map: barkMap,
        bumpMap: barkMap,
        bumpScale: 0.035,
        roughness: 0.94,
      }),
    );
    let sd = 31;
    const r = () =>
      (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (const { x, z } of L.palms) {
      const y = sandY(x, z),
        h = 6.5 + r() * 3.5,
        bend = pi + (r() - 0.5) * 1.4; // lean towards the sea
      put(trunk, bark, new V(x, y + h / 2, z), bend, new V(1, h, 1), 0xe1d5c4);
      put(
        CYL,
        M.rock,
        new V(x, y + 0.05, z),
        0,
        new V(0.9, 0.2, 0.9),
        0x7a6a55,
      );
      const cx = x + 0.9 * Math.cos(bend),
        cz = z - 0.9 * Math.sin(bend);
      for (let i = 0; i < 22; i++)
        put(
          frond,
          leaf,
          new V(cx, y + h - 0.07, cz),
          new Q().setFromEuler(
            new T.Euler(
              (i / 22 - 0.61) * 1.38,
              i * 2.4,
              r() * 0.5 - 0.25,
              "YXZ",
            ),
          ),
          new V(1.5, 1.4, 3 + r() * 1.9),
          [0xb3c6a4, 0x94ab8c, 0xd8d3b0, 0xb6c397][i % 4],
        );
      for (let k = 0; k < 5; k++)
        put(
          SPH,
          M.food,
          new V(
            cx + Math.cos(k * 1.3) * 0.22,
            y + h - 0.35,
            cz + Math.sin(k * 1.3) * 0.22,
          ),
          0,
          0.2,
          0x5a6b2a,
        );
    }
  }

  // ------------------------------------------------------------ giant wheel
  const spin: Spin[] = []; // { obj, rate }
  const cabins: { angle: number }[] = [];
  let wheelBulbs: T.InstancedMesh<T.BufferGeometry, T.MeshBasicMaterial>;
  {
    const { x, z, r: R } = L.wheel;
    const gy = sandY(x, z);
    const hub = new V(x, gy + R + 2.3, z); // the lowest cabin clears the deck
    const yaw = 0.45; // axle direction tilt from Z towards X so the face catches the camera
    const axis = new V(Math.sin(yaw), 0, Math.cos(yaw));
    const side = new V(Math.cos(yaw), 0, -Math.sin(yaw)); // in the wheel plane, horizontal
    // A-frames on both sides of the wheel
    for (const s of [-1, 1]) {
      const c = hub.clone().addScaledVector(axis, s * 1.25);
      for (const l of [-1, 1]) {
        const foot = new V(x, gy - 0.1, z)
          .addScaledVector(axis, s * 2.1)
          .addScaledVector(side, l * 4.2);
        beam(foot, c, 0.14, 0xe8e8e8, M.paint);
        beam(
          new V().lerpVectors(foot, c, 0.35),
          new V().lerpVectors(
            new V(x, gy - 0.1, z)
              .addScaledVector(axis, s * 2.1)
              .addScaledVector(side, -l * 4.2),
            c,
            0.35,
          ),
          0.06,
          0xe8e8e8,
          M.paint,
        );
        for (let k = 1; k < 10; k++)
          bulb(
            new V()
              .lerpVectors(foot, c, k / 10)
              .addScaledVector(axis, s * 0.16),
            0xffe08a,
            0.9,
            0.05,
          );
      }
    }
    beam(
      hub.clone().addScaledVector(axis, -1.5),
      hub.clone().addScaledVector(axis, 1.5),
      0.16,
      0x9aa0a6,
      M.steel,
    );
    // base platform, boarding deck with stairs, ticket booth, fence
    const base = new V(x, gy, z);
    box(x, gy + 0.2, z, 9, 0.4, 4.5, 0x7a7065, M.stone, yaw);
    const deck = base
      .clone()
      .addScaledVector(axis, 0)
      .addScaledVector(side, 0)
      .add(new V(0, 0.6, 0));
    box(deck.x, gy + 0.62, deck.z, 3.2, 0.12, 2.4, 0x6a4a2a, M.wood, yaw);
    const booth = new V(-30.3, sandY(-30.3, 35.2), 35.2);
    box(
      booth.x,
      booth.y + 1.1,
      booth.z,
      1.6,
      2.2,
      1.4,
      0xd8342a,
      M.paint,
      0,
      RBOX,
    );
    box(booth.x, booth.y + 2.3, booth.z, 2.0, 0.12, 1.8, 0xf2c21b, M.paint);
    sign(
      signIndex("wheel"),
      new V(booth.x - 0.81, booth.y + 1.75, booth.z),
      -pi / 2,
      1.4,
      0.5,
    );
    bulb(new V(booth.x - 0.95, booth.y + 2.15, booth.z), 0xfff0d0, 1.6, 0.06);
    const fence = [
      [-38.6, 33],
      [-28.4, 33],
      [-28.4, 43],
      [-38.6, 43],
    ];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = fence[i],
        [bx, bz] = fence[(i + 1) % 4];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 1.2);
      for (let k = 0; k <= n; k++) {
        const fx = lerp(ax, bx, k / n),
          fz = lerp(az, bz, k / n),
          fy = sandY(fx, fz);
        beam(
          new V(fx, fy - 0.1, fz),
          new V(fx, fy + 0.95, fz),
          0.025,
          0xdddddd,
          M.steel,
        );
        if (k < n) {
          const nx = lerp(ax, bx, (k + 1) / n),
            nz = lerp(az, bz, (k + 1) / n);
          beam(
            new V(fx, fy + 0.9, fz),
            new V(nx, sandY(nx, nz) + 0.9, nz),
            0.02,
            0xdddddd,
            M.steel,
          );
          beam(
            new V(fx, fy + 0.45, fz),
            new V(nx, sandY(nx, nz) + 0.45, nz),
            0.015,
            0xdddddd,
            M.steel,
          );
        }
      }
    }
    // rotating part, built in local space (wheel plane = XY, axle = Z)
    const wheel = new T.Group();
    wheel.position.copy(hub);
    wheel.rotation.order = "YXZ";
    wheel.rotation.y = yaw;
    const wb = new Map<
      string,
      {
        geo: T.BufferGeometry;
        mat: T.MeshStandardMaterial;
        items: [T.Matrix4, T.Color][];
      }
    >();
    const wput = (
      geo: T.BufferGeometry,
      mat: T.MeshStandardMaterial,
      p: T.Vector3,
      q: T.Quaternion,
      s: T.Vector3,
      color: number,
    ) => {
      const key = geo.uuid + mat.uuid;
      if (!wb.has(key)) wb.set(key, { geo, mat, items: [] });
      dummy.position.copy(p);
      dummy.quaternion.copy(q);
      dummy.scale.copy(s);
      dummy.updateMatrix();
      wb.get(key)!.items.push([dummy.matrix.clone(), new T.Color(color)]);
    };
    const wbeam = (
      a: T.Vector3,
      b: T.Vector3,
      r: number,
      color: number,
      mat = M.paint,
    ) => {
      const d = new V().subVectors(b, a),
        l = d.length();
      wput(
        CYL6,
        mat,
        a.clone().addScaledVector(d, 0.5),
        new Q().setFromUnitVectors(new V(0, 1, 0), d.normalize()),
        new V(r * 2, l, r * 2),
        color,
      );
    };
    const RIM = new T.TorusGeometry(R, 0.08, 6, 96);
    const wheelLights = [];
    const N = 16;
    for (const s of [-0.85, 0.85]) {
      wput(RIM, M.paint, new V(0, 0, s), new Q(), new V(1, 1, 1), 0xf2f2f2);
      wput(
        new T.TorusGeometry(R * 0.55, 0.05, 6, 64),
        M.paint,
        new V(0, 0, s),
        new Q(),
        new V(1, 1, 1),
        0xe0e0e0,
      );
      for (let i = 0; i < N; i++) {
        const a = (i / N) * pi * 2,
          a2 = ((i + 0.5) / N) * pi * 2;
        const rim = new V(Math.cos(a) * R, Math.sin(a) * R, s);
        wbeam(new V(0, 0, s * 0.3), rim, 0.035, 0xeeeeee);
        wbeam(
          rim,
          new V(Math.cos(a2) * R * 0.55, Math.sin(a2) * R * 0.55, s),
          0.025,
          0xdddddd,
        );
        for (let k = 1; k <= 6; k++)
          wheelLights.push(
            new V(
              Math.cos(a) * R * (k / 6.5),
              Math.sin(a) * R * (k / 6.5),
              s * 1.06,
            ),
          );
      }
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * pi * 2;
        wheelLights.push(
          new V(Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1), s * 1.06),
        );
      }
    }
    for (let i = 0; i < N; i++) {
      const a = (i / N) * pi * 2;
      wbeam(
        new V(Math.cos(a) * R, Math.sin(a) * R, -0.85),
        new V(Math.cos(a) * R, Math.sin(a) * R, 0.85),
        0.04,
        0xcccccc,
        M.steel,
      );
    }
    wput(
      CYL,
      M.steel,
      new V(0, 0, 0),
      new Q().setFromEuler(new T.Euler(pi / 2, 0, 0)),
      new V(0.9, 1.0, 0.9),
      0xaaaaaa,
    );
    for (const { geo, mat, items } of wb.values()) {
      const m = new T.InstancedMesh(geo, mat, items.length);
      items.forEach(([mm, c], i) => {
        m.setMatrixAt(i, mm);
        m.setColorAt(i, c);
      });
      m.castShadow = true;
      wheel.add(m);
    }
    const wl = wheelLights.map((p) => [p.x, p.y, p.z, 0.06, 0xffffff, 1]);
    wheelBulbs = bulbMesh(wl);
    wheel.add(wheelBulbs);
    const wglow = glowPoints(wl);
    wheel.add(wglow);
    wheelBulbs.userData.glow = wglow;
    wheelBulbs.userData.base = wheelLights;
    root.add(wheel);
    spin.push({ obj: wheel, axis: "z", rate: 0.07, yaw, angle: 0 });
    // gondolas hang from the rim between the two rims and stay upright
    const cabCols = [
      0xe53935, 0xfdd835, 0x1e88e5, 0x43a047, 0xfb8c00, 0x8e24aa,
    ];
    const cabGeo = compound([
      [
        new T.CylinderGeometry(0.62, 0.5, 0.75, 12, 1, true),
        0xffffff,
        mtx(0, -1.1, 0),
      ],
      [new T.CylinderGeometry(0.5, 0.5, 0.06, 12), 0x333333, mtx(0, -1.47, 0)],
      [new T.ConeGeometry(0.75, 0.42, 12), 0xffffff, mtx(0, -0.2, 0)],
      [new T.CylinderGeometry(0.025, 0.025, 1.0), 0xbbbbbb, mtx(0, -0.5, 0)],
      [new T.CylinderGeometry(0.03, 0.03, 1.7), 0xbbbbbb, mtx(0, 0, 0, pi / 2)],
      [
        new T.CylinderGeometry(0.035, 0.035, 0.55, 6),
        0xbbbbbb,
        mtx(0.6, -1.1, 0),
      ],
      [
        new T.CylinderGeometry(0.035, 0.035, 0.55, 6),
        0xbbbbbb,
        mtx(-0.6, -1.1, 0),
      ],
    ]);
    const cabMesh = new T.InstancedMesh(
      cabGeo,
      glowy(
        std({
          map: grimeMap,
          vertexColors: true,
          side: T.DoubleSide,
          roughness: 0.5,
        }),
      ),
      N,
    );
    cabMesh.castShadow = true;
    cabMesh.frustumCulled = false;
    for (let i = 0; i < N; i++) {
      cabMesh.setColorAt(i, new T.Color(cabCols[i % cabCols.length]));
      cabins.push({ angle: (i / N) * pi * 2 });
    }
    root.add(cabMesh);
    const placeCabins = (rot: number) => {
      cabins.forEach((cb, i) => {
        const a = cb.angle + rot;
        const local = new V(Math.cos(a) * R, Math.sin(a) * R, 0).applyAxisAngle(
          new V(0, 1, 0),
          yaw,
        );
        dummy.position.copy(hub).add(local);
        dummy.rotation.set(0, yaw, Math.sin(a * 3 + rot * 9) * 0.03);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        cabMesh.setMatrixAt(i, dummy.matrix);
      });
      cabMesh.instanceMatrix.needsUpdate = true;
    };
    placeCabins(0);
    spin[spin.length - 1].after = placeCabins;
    lightSpots.push(hub.clone().add(new V(0, -R + 0.5, 0)));
  }

  // ------------------------------------------------------------ carousel
  {
    const { x, z, r: R } = L.carousel;
    const gy = sandY(x, z);
    box(
      x,
      gy + 0.15,
      z,
      R * 2 + 0.4,
      0.3,
      R * 2 + 0.4,
      0x6f6a62,
      M.stone,
      0,
      new T.CylinderGeometry(0.5, 0.5, 1, 32),
    );
    const rot = new T.Group();
    rot.position.set(x, gy + 0.3, z);
    const stripes = canvasTexture(512, 64, (c) => {
      for (let i = 0; i < 16; i++) {
        c.fillStyle = i % 2 ? "#f4f0e6" : "#d1262b";
        c.fillRect(i * 32, 0, 32, 64);
      }
    });
    const stripeMat = glowy(
      std({ map: stripes, side: T.DoubleSide, roughness: 0.6 }),
    );
    stripeMat.emissive = new T.Color(0xff9a40);
    stripeMat.emissiveMap = stripes;
    stripeMat.emissiveIntensity = 0.12;
    const roof = new T.Mesh(
      new T.ConeGeometry(R + 0.4, 2.0, 32, 1, true),
      stripeMat,
    );
    roof.position.y = 4.4;
    const skirt = new T.Mesh(
      new T.CylinderGeometry(R + 0.4, R + 0.4, 0.55, 32, 1, true),
      stripeMat,
    );
    skirt.position.y = 3.15;
    const deck = new T.Mesh(
      new T.CylinderGeometry(R, R, 0.16, 32),
      std({ color: 0x7a3b1a, map: grimeMap }),
    );
    deck.position.y = 0.08;
    const pole = new T.Mesh(
      new T.CylinderGeometry(0.45, 0.45, 3.4, 16),
      std({ color: 0xf2c21b, map: grimeMap, metalness: 0.4, roughness: 0.4 }),
    );
    pole.position.y = 1.8;
    const finial = new T.Mesh(new T.SphereGeometry(0.25, 12, 8), M.steel);
    finial.position.y = 5.5;
    for (const m of [roof, skirt, deck, pole])
      ((m.castShadow = true), (m.receiveShadow = true));
    rot.add(roof, skirt, deck, pole, finial);
    const updateHorses = createCarouselHorses(rot, R);
    const cl = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * pi * 2;
      cl.push([
        Math.cos(a) * (R + 0.42),
        2.88,
        Math.sin(a) * (R + 0.42),
        0.055,
        [0xffd25e, 0xff6b6b, 0xfff2cc][i % 3],
        1.2,
      ]);
      if (i % 2 === 0)
        cl.push([
          Math.cos(a) * (R + 0.2) * 0.5,
          5.1,
          Math.sin(a) * (R + 0.2) * 0.5,
          0.05,
          0xffd25e,
          1,
        ]);
    }
    rot.add(bulbMesh(cl), glowPoints(cl));
    root.add(rot);
    spin.push({ obj: rot, axis: "y", rate: -0.45, updateHorses });
    lightSpots.push(new V(x, gy + 3, z));
  }

  // ------------------------------------------------------------ fair tents
  for (const t of L.tents) {
    const gy = sandY(t.x, t.z);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        beam(
          new V(t.x + (sx * t.w) / 2, gy - 0.1, t.z + (sz * t.w) / 2),
          new V(t.x + (sx * t.w) / 2, gy + 2.4, t.z + (sz * t.w) / 2),
          0.04,
          0xdddddd,
          M.steel,
        );
    put(
      new T.ConeGeometry(0.5, 1, 4, 1, true),
      M.cloth,
      new V(t.x, gy + 3.0, t.z),
      pi / 4,
      new V(t.w * 1.42, 1.3, t.w * 1.42),
      t.color,
    );
    box(
      t.x,
      gy + 0.45,
      t.z - t.w / 2 + 0.35,
      t.w - 0.3,
      0.9,
      0.6,
      0xe8e2d0,
      M.paint,
      0,
      RBOX,
    );
    for (let k = 0; k < 10; k++) {
      put(
        SPH,
        M.plastic,
        new V(
          t.x - t.w / 2 + 0.4 + (k % 5) * ((t.w - 0.8) / 4),
          gy + 1.0 + Math.floor(k / 5) * 0.25,
          t.z - t.w / 2 + 0.35,
        ),
        0,
        0.2,
        [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047][k % 4],
      );
    }
    for (let k = 0; k < 4; k++) {
      const a = new V(
        t.x + ((k % 2 ? 1 : -1) * t.w) / 2,
        gy + 2.4,
        t.z + ((k < 2 ? -1 : 1) * t.w) / 2,
      );
      const b = new V(
        t.x + (((k + 1) % 2 ? 1 : -1) * t.w) / 2,
        gy + 2.4,
        t.z + ((k < 2 ? -1 : 1) * t.w) / 2,
      );
      if (k % 2 === 0)
        festoon(a, b, 0.25, 0.4, [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff]);
    }
    lightSpots.push(new V(t.x, gy + 2.3, t.z));
  }

  // ------------------------------------------------------------ bhutta roasters (glowing coals)
  for (const c of L.corn) {
    const gy = sandY(c.x, c.z);
    const brazier = model("roaster");
    brazier.position.set(c.x, gy, c.z);
    brazier.rotation.y = c.z > 160 ? pi : 0;
    root.add(brazier);
    addShelf(brazier, model.shelf("roaster", brazier, []));
    hotSurfaces.push(steamSource(brazier, "roaster"));
    lightSpots.push(new V(c.x, gy + 1.56, c.z));
    bulbs.push([c.x, gy + 0.75, c.z, 0, 0xff6a1a, 3.2]);
  }

  root.add(cookingSteam(hotSurfaces, uniforms.time));
  // ------------------------------------------------------------ lifeguard tower + warning sign
  {
    const { x, z } = L.tower,
      gy = sandY(x, z);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        beam(
          new V(x + sx * 1.2, gy - 0.2, z + sz * 1.2),
          new V(x + sx * 0.9, gy + 3.2, z + sz * 0.9),
          0.07,
          0xd32f2f,
          M.paint,
        );
    for (const h of [1.1, 2.2])
      for (let k = 0; k < 4; k++) {
        const a = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        const [ax, az] = a[k],
          [bx, bz] = a[(k + 1) % 4];
        const s = 1.2 - (h / 3.2) * 0.3;
        beam(
          new V(x + ax * s, gy + h, z + az * s),
          new V(x + bx * s, gy + h, z + bz * s),
          0.04,
          0xf2f2f2,
          M.paint,
        );
      }
    box(x, gy + 3.25, z, 2.2, 0.12, 2.2, 0x6a4a2a, M.wood);
    box(x, gy + 4.0, z, 1.6, 1.3, 1.6, 0xf2c21b, M.plastic, 0, RBOX);
    box(x - 0.81, gy + 4.35, z, 0.02, 0.4, 1.2, 0x223344, M.glass);
    box(x, gy + 4.75, z, 2.3, 0.1, 2.3, 0xd32f2f, M.paint);
    sign(signIndex("guard"), new V(x - 0.81, gy + 4.05, z), -pi / 2, 1.5, 0.42);
    beam(
      new V(x + 0.8, gy + 4.8, z + 0.8),
      new V(x + 0.8, gy + 6.6, z + 0.8),
      0.025,
      0xcccccc,
      M.steel,
    );
    const flag = new T.Mesh(
      new T.PlaneGeometry(1.0, 0.6, 10, 4),
      new T.MeshStandardMaterial({
        color: 0xd32f2f,
        side: T.DoubleSide,
        roughness: 0.7,
      }),
    );
    flag.position.set(x + 0.8, gy + 6.25, z + 1.3);
    flag.rotation.y = pi / 2;
    root.add(flag);
    flag.userData.base = flag.geometry.attributes.position.array.slice();
    spin.push({ flag });
    for (const { x: wx, z: wz } of L.warnings) {
      const wy = sandY(wx, wz);
      beam(
        new V(wx, wy - 0.3, wz),
        new V(wx, wy + 2.2, wz),
        0.05,
        0x777777,
        M.steel,
      );
      box(wx - 0.06, wy + 2.0, wz, 0.05, 0.62, 1.7, 0x222222, M.dark);
      sign(
        signIndex("warn"),
        new V(wx - 0.09, wy + 2.0, wz),
        -pi / 2,
        1.62,
        0.56,
      );
    }
  }

  // ------------------------------------------------------------ boats
  const boatGeo = (() => {
    const segs = 16,
      ring = 10,
      pos = [],
      col = [],
      idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs,
        w = Math.pow(Math.sin(t * pi), 0.55) * 0.5 + 0.02,
        sheer = 0.55 + 0.35 * Math.pow(Math.abs(t - 0.45) * 2, 2.2);
      for (let j = 0; j <= ring; j++) {
        const a = (j / ring) * pi; // 0..pi: port gunwale -> keel -> starboard gunwale
        const x = Math.cos(a) * w,
          y = sheer - Math.sin(a) * (0.55 + 0.1 * Math.sin(t * pi));
        pos.push(x, y, t - 0.5);
        const band =
          y > sheer - 0.12
            ? [0.95, 0.95, 0.92]
            : y > sheer - 0.25
              ? [0.85, 0.15, 0.12]
              : y > 0.12
                ? [1, 1, 1]
                : [0.15, 0.15, 0.17];
        col.push(...band);
      }
    }
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < ring; j++) {
        const a = i * (ring + 1) + j,
          b = a + ring + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  })();
  const hullMat = glowy(
    std({
      vertexColors: true,
      map: grimeMap,
      side: T.DoubleSide,
      roughness: 0.7,
    }),
  );
  const floaters: { g: T.Group; ph: number }[] = [];
  const boat = (
    x: number,
    z: number,
    yaw: number,
    len: number,
    color: number,
    afloat: boolean,
  ) => {
    const g = new T.Group();
    const hull = new T.Mesh(boatGeo, hullMat);
    hull.scale.set(len * 0.16, 0.9, len);
    hull.castShadow = hull.receiveShadow = true;
    const stripe = new T.Mesh(
      new T.BoxGeometry(0.02, 0.12, len * 0.8),
      std({ color }),
    );
    for (const s of [-1, 1]) {
      const st = stripe.clone();
      st.position.set(s * len * 0.083, 0.6, 0);
      g.add(st);
    }
    for (let k = -1; k <= 1; k++) {
      const thwart = new T.Mesh(
        new T.BoxGeometry(len * 0.15, 0.05, 0.22),
        M.wood,
      );
      thwart.material = M.wood;
      thwart.position.set(0, 0.48, k * len * 0.2);
      g.add(thwart);
    }
    const mast = new T.Mesh(new T.CylinderGeometry(0.05, 0.06, 3.2), M.wood);
    mast.position.set(0, 1.9, len * 0.12);
    const pennant = new T.Mesh(
      new T.PlaneGeometry(0.6, 0.35),
      new T.MeshStandardMaterial({ color: 0xff7f11, side: T.DoubleSide }),
    );
    pennant.position.set(0, 3.3, len * 0.12 - 0.3);
    pennant.rotation.y = pi / 2;
    g.add(hull, mast, pennant);
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    if (afloat) {
      g.position.y = SEA_Y - 0.2;
      floaters.push({ g, ph: x * 0.3 + z });
    } else {
      g.position.y = sandY(x, z) - 0.05;
      g.rotation.z = 0.12;
    }
    root.add(g);
  };
  for (const b of L.boats) boat(b.x, b.z, b.yaw, b.len, b.col, false);
  for (const [x, z, yaw] of [
    [-84, 148, 0.6],
    [-91, 176, -0.4],
    [-79, 203, 1.2],
    [-96, 112, 0.2],
  ])
    boat(x, z, yaw, 7, 0x1e64b0, true);

  // ------------------------------------------------------------ sellers: balloons and pinwheels
  const bobbers: { g: T.Object3D; ph: number }[] = [];
  // Every balloon is a shootable target; the seller blows up a fresh one
  // a while after it pops.
  const balloons: Balloon[] = [];
  const BALLOON_REGROW = 18;
  for (const s of L.sellers) {
    const gy = beachHeight(s.x, s.z);
    beam(
      new V(s.x, gy, s.z),
      new V(s.x, gy + 2.0, s.z),
      0.025,
      0x8a6a3a,
      M.wood,
    );
    const g = new T.Group();
    g.position.set(s.x, gy + 2.0, s.z);
    let sd = Math.floor(s.x * -100 + s.z);
    const r = () =>
      (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (s.kind === "balloon") {
      const balloonMat = new T.MeshPhysicalMaterial({
        roughness: 0.25,
        clearcoat: 1,
        clearcoatRoughness: 0.15,
        vertexColors: false,
      });
      const inst = new T.InstancedMesh(
        new T.SphereGeometry(0.5, 16, 12),
        balloonMat,
        16,
      );
      const lines = [];
      for (let k = 0; k < 16; k++) {
        const p = new V((r() - 0.5) * 1.1, 0.4 + r() * 1.0, (r() - 0.5) * 1.1);
        dummy.position.copy(p);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.34, 0.42, 0.34);
        dummy.updateMatrix();
        inst.setMatrixAt(k, dummy.matrix);
        const tint = [
          0xff1744, 0xffea00, 0x2979ff, 0x00e676, 0xff4081, 0xff9100, 0xd500f9,
        ][k % 7];
        inst.setColorAt(k, new T.Color(tint));
        balloons.push({
          group: g,
          mesh: inst,
          index: k,
          local: p.clone(),
          matrix: dummy.matrix.clone(),
          color: tint,
          radius: 0.23,
          regrow: 0,
        });
        lines.push(0, 0, 0, p.x, p.y - 0.21, p.z);
      }
      inst.castShadow = true;
      const lg = new T.BufferGeometry();
      lg.setAttribute("position", new T.Float32BufferAttribute(lines, 3));
      g.add(
        inst,
        new T.LineSegments(
          lg,
          new T.LineBasicMaterial({
            color: 0x777777,
            transparent: true,
            opacity: 0.6,
          }),
        ),
      );
    } else {
      const pins = new T.InstancedMesh(
        new T.ConeGeometry(0.16, 0.05, 4),
        new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.4 }),
        14,
      );
      pins.userData.list = [];
      for (let k = 0; k < 14; k++) {
        pins.setColorAt(
          k,
          new T.Color([0xff1744, 0xffea00, 0x2979ff, 0x00e676][k % 4]),
        );
        pins.userData.list.push({
          p: new V((r() - 0.5) * 0.7, -0.4 + r() * 0.8, (r() - 0.5) * 0.7),
          a: r() * 3,
          w: 2 + r() * 4,
        });
      }
      g.add(pins);
      g.userData.pins = pins;
    }
    root.add(g);
    bobbers.push({ g, ph: s.x + s.z });
  }

  // ------------------------------------------------------------ mats, bags, slippers, litter
  {
    const patt = canvasTexture(480, 336 * rugs.length, weaveRugs);
    const matMat = glowy(
      std({
        map: patt,
        roughness: 0.95,
        side: T.DoubleSide,
      }),
    );
    const matGeos = [];
    const MAT = new T.PlaneGeometry(1, 1, 24, 18);
    MAT.rotateX(-pi / 2);
    let sd = 101;
    const r = () =>
      (sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (const m of L.mats) {
      // sample the terrain at the corners so the mat drapes
      const g = MAT.clone();
      const p = g.attributes.position;
      const c = Math.cos(m.yaw),
        s = Math.sin(m.yaw);
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i) * m.w,
          lz = p.getZ(i) * m.d;
        const wx = m.x + lx * c + lz * s,
          wz = m.z - lx * s + lz * c;
        const uv = g.attributes.uv;
        const edge = Math.max(Math.abs(lx / m.w), Math.abs(lz / m.d));
        const hem = T.MathUtils.smoothstep(edge, 0.36, 0.5);
        const folds =
          0.006 * Math.sin(23 * lx + 3 * lz) + 0.004 * Math.sin(31 * lz + wx);
        p.setXYZ(
          i,
          wx,
          sandY(wx, wz) + 0.019 + folds * (0.44 + hem) + hem * 0.009,
          wz,
        );
        uv.setY(i, 1 - (m.col + 0.01 + 0.98 * (1 - uv.getY(i))) / rugs.length);
      }
      g.computeVertexNormals();
      matGeos.push(g);
      const onSand = (x: number, z: number) => {
        const wx = m.x + x * c + z * s,
          wz = m.z - x * s + z * c;
        return new V(wx, sandY(wx, wz), wz);
      };
      // Worn overnight bag with a stitched pocket and two webbing handles.
      const bag = onSand(m.w * 0.35, 0);
      const canvas = [0x905539, 0x4d5663, 0xa0743f][m.col % 3];
      const atBag = (x: number, y: number, z: number) =>
        new V(bag.x + c * x + s * z, bag.y + y, bag.z - s * x + c * z);
      put(
        RBOX,
        M.cloth,
        atBag(0, 0.159, 0),
        m.yaw,
        new V(0.361, 0.268, 0.196),
        canvas,
      );
      put(
        RBOX,
        M.cloth,
        atBag(0.18, 0.134, 0),
        m.yaw,
        new V(0.036, 0.15, 0.16),
        0x64412c,
      );
      put(
        RBOX,
        M.cloth,
        atBag(0, 0.292, 0),
        m.yaw,
        new V(0.29, 0.012, 0.016),
        0x30211a,
      );
      for (const side of [-1, 1]) {
        put(
          TORUS,
          M.cloth,
          atBag(0, 0.292, side * 0.082),
          m.yaw,
          new V(0.17, 0.197, 0.14),
          0x382b21,
        );
        for (const dx of [-0.084, 0.084])
          put(
            BOX,
            M.cloth,
            atBag(dx, 0.17, side * 0.099),
            m.yaw,
            new V(0.023, 0.251, 0.009),
            0x493021,
          );
      }
      // A stacked dabba, lid clips, a cup, and a plate of fruit.
      const tiffin = onSand(0.35, -0.07);
      const tin = (
        v: T.Vector3,
        y: number,
        d: number,
        h: number,
        color: number,
      ) =>
        put(
          CYL,
          M.steel,
          new V(v.x, v.y + y, v.z),
          m.yaw,
          new V(d, h, d),
          color,
        );
      tin(tiffin, 0.124, 0.164, 0.198, 0xd1d4da);
      for (const y of [0.083, 0.151, 0.222])
        tin(tiffin, y, 0.175, 0.012, 0xffffff);
      for (const side of [-1, 1])
        put(
          BOX,
          M.steel,
          new V(tiffin.x + 0.084 * side, tiffin.y + 0.14, tiffin.z),
          0,
          new V(0.01, 0.185, 0.024),
          0xbbbbbb,
        );
      put(
        TORUS,
        M.steel,
        new V(tiffin.x, tiffin.y + 0.229, tiffin.z),
        m.yaw,
        new V(0.076, 0.057, 0.084),
        0xdddddd,
      );
      const cup = onSand(0.44, 0.12);
      tin(cup, 0.083, 0.077, 0.117, 0xe3e3e3);
      tin(cup, 0.142, 0.083, 0.007, 0xffffff);
      const plate = onSand(0.235, 0.135);
      tin(plate, 0.04, 0.201, 0.026, 0xf3e5d3);
      for (let k = 0; k < 3; k++)
        put(
          SPH,
          M.food,
          new V(
            plate.x + 0.046 * Math.cos(k * 2.1),
            plate.y + 0.089,
            plate.z + 0.046 * Math.sin(k * 2.1),
          ),
          0,
          0.085,
          k === 1 ? 0x99a741 : 0xf09b33,
        );
      for (let k = 0; k < 2; k++) {
        const base = onSand(-m.w * 0.5 - 0.24, (k - 0.5) * 0.16);
        const yaw = m.yaw + pi / 2 + (r() - 0.5) * 0.38;
        const sole = [0x335378, 0x893132, 0x352e29][m.col % 3];
        put(
          RBOX,
          M.plastic,
          base.clone().add(new V(0, 0.016, 0)),
          yaw,
          new V(0.102, 0.023, 0.26),
          sole,
        );
        const toe = base
          .clone()
          .add(new V(Math.sin(yaw) * 0.078, 0.063, Math.cos(yaw) * 0.078));
        for (const side of [-1, 1])
          beam(
            toe,
            base
              .clone()
              .add(
                new V(
                  Math.cos(yaw) * side * 0.047,
                  0.024,
                  -Math.sin(yaw) * side * 0.047,
                ),
              ),
            0.009,
            0x915d36,
            M.plastic,
          );
      }
    }
    const mats = new T.Mesh(mergeGeometries(matGeos), matMat);
    mats.receiveShadow = true;
    root.add(mats);
    // Shell chips and pebbles accumulate at the high-tide line and against the kerb.
    for (let i = 0; i < 2200; i++) {
      const z = 14 + r() * 220,
        x =
          i % 4 ? -21.31 - 2.95 * Math.pow(r(), 3) : shoreX(z) + 4.3 + 5 * r();
      const w = 0.008 + 0.069 * r() * r();
      put(
        BULB,
        M.food,
        new V(x, sandY(x, z) + 0.007, z),
        r() * 5,
        new V(w, 0.47 * w, w * 1.6),
        [0x74684f, 0x837450, 0xa89772, 0xcacab5, 0x393328][i % 5],
        false,
      );
    }
    // litter: paper plates, cups, wrappers near the stalls and on the sand
    const LIT = new T.CircleGeometry(0.5, 7);
    LIT.rotateX(-pi / 2);
    for (let i = 0; i < 520; i++) {
      const onPlaza = i < 240;
      const z = 14 + r() * 223,
        x = onPlaza ? -16.9 - r() * 4.1 : -21.5 - Math.pow(r(), 1.6) * 22;
      if (!onPlaza && x < shoreX(z) + 6) continue;
      const y = beachHeight(x, z) + 0.012;
      const kind = r();
      put(
        LIT,
        M.plastic,
        new V(x, y, z),
        new T.Euler(0, r() * 6, (r() - 0.5) * 0.4),
        new V(kind < 0.4 ? 0.144 : 0.078, 1, kind < 0.4 ? 0.144 : 0.14),
        kind < 0.4
          ? 0xf2efe6
          : [0xd32f2f, 0x1e88e5, 0xfdd835, 0xffffff, 0x43a047][i % 5],
        false,
      );
    }
    // a football and a sandcastle by the water
    put(
      SPH,
      M.plastic,
      new V(-55, sandY(-55, 150) + 0.11, 150),
      0,
      0.22,
      0xf5f5f5,
    );
    for (const [x, z] of [
      [-49, 141],
      [-52, 178],
    ]) {
      const y = sandY(x, z);
      put(
        CONE,
        M.food,
        new V(x, y + 0.18, z),
        0,
        new V(0.8, 0.4, 0.8),
        0xb59468,
      );
      for (let k = 0; k < 4; k++)
        put(
          CYL,
          M.food,
          new V(
            x + Math.cos(k * 1.57) * 0.45,
            y + 0.16,
            z + Math.sin(k * 1.57) * 0.45,
          ),
          0,
          new V(0.22, 0.32, 0.22),
          0xb08f62,
        );
    }
  }

  // Dark contact beneath the carts and seats. These soft shadows also work for
  // the distant stalls where real point lights have been culled.
  const contacts = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 63);
    g.addColorStop(0, "#0c0604e5");
    g.addColorStop(0.44, "#0c06049a");
    g.addColorStop(1, "#0c060400");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const shade = new T.MeshBasicMaterial({
    map: contacts,
    transparent: true,
    depthWrite: false,
  });
  const contact = (x: number, z: number, w: number, d: number) =>
    put(
      PLANE,
      shade,
      new V(x, plazaY(x) + 0.012, z),
      new T.Euler(-pi / 2, 0, 0.004, "ZXY"),
      new V(w, d, 1),
      0xffffff,
      false,
    );
  for (const s of L.stalls) {
    contact(-15.3, s.z, 3.64, s.W * 1.68);
    if (s.stockZ != null) contact(-16.33, s.stockZ, 1.43, 1.42);
    for (const j of [-1, 1])
      contact(-16.85, s.z + j * (s.W * 0.5 + 0.05), 0.58, 0.59);
  }
  for (const { z } of L.bins) contact(-20.35, z, 1.35, 1.45);
  for (const { z } of L.benches) contact(-20.3, z, 1.54, 3.45);
  for (const { x, z } of L.corn)
    put(
      PLANE,
      shade,
      new V(x, sandY(x, z) + 0.019, z),
      new T.Euler(-pi / 2, 0, 0),
      new V(2.25, 1.48, 1),
      0xffffff,
      false,
    );
  // ------------------------------------------------------------ assemble batches
  const drawn = new Map<string, T.InstancedMesh>();
  for (const [key, { geo, mat, items, shadow, wares }] of batches) {
    const m = new T.InstancedMesh(geo, mat, items.length);
    items.forEach(([mm, c], i) => {
      m.setMatrixAt(i, mm);
      m.setColorAt(i, c);
    });
    if (geo.attributes.flex) m.customDepthMaterial = windDepth;
    m.castShadow = shadow && geo !== PLANE;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    if (wares) m.userData.whole = m.userData.wares = true;
    root.add(m);
    drawn.set(key, m);
  }
  for (const { center, radius, wares } of stocked)
    if (wares.length)
      addShelf(root, {
        sphere: new T.Sphere(center, radius).applyMatrix4(root.matrixWorld),
        wares: wares.map(({ marks, ...about }) => ({
          ...about,
          pieces: marks.map(({ batch, index }) => ({
            mesh: drawn.get(batch)!,
            index,
          })),
        })),
        fixed: [],
      });
  {
    const g = mergeGeometries(signGeos);
    const m = new T.Mesh(g, signMat);
    m.name = "chowpatty-signs";
    root.add(m);
  }
  root.add(bulbMesh(bulbs), glowPoints([...bulbs, ...halos]));
  const skyGrade = createSkyGrade(uniforms);
  root.add(skyGrade);

  // A handful of real lights follow the camera to the nearest stalls/rides so
  // nearby carts, people and tarps get genuine local lighting. They belong to
  // the scene, not to the beach: hiding the beach from afar would change the
  // number of lights, and with it recompile every material in the city.
  const real: T.PointLight[] = [];
  for (let i = 0; i < 4; i++) {
    const l = new T.PointLight(0xffb56b, 0, 13, 1.6);
    l.name = "Chowpatty light";
    scene.add(l);
    real.push(l);
  }
  const cam = new V(SPAWN.x, 2, SPAWN.z);
  const sandMesh = root.getObjectByName("chowpatty-sand")!;
  sandMesh.onBeforeRender = (_r, _s, camera) =>
    root.worldToLocal(cam.copy(camera.position));

  let flutter = 0,
    chase = 0;
  function update(dt: number, time: number) {
    tracks.reflections.visitorCount.value = 0;
    uniforms.time.value = time;
    tracks.updateSpray();
    const k = uniforms.night.value;
    skyGrade.visible = k > 0.3;
    for (const p of glows) p.userData.sight = k > 0.1 ? Infinity : 400;
    awning.emissiveIntensity = M.cloth.emissiveIntensity = 0.014 * k;
    signMat.emissiveIntensity = 0.05 + 0.32 * k;
    for (const s of spin) {
      if (s.flag) {
        const p = s.flag.geometry.attributes.position,
          b = s.flag.userData.base;
        for (let i = 0; i < p.count; i++) {
          const x = b[i * 3] + 0.5;
          p.setZ(i, Math.sin(x * 5 - time * 7 + b[i * 3 + 1] * 2) * 0.09 * x);
        }
        p.needsUpdate = true;
        continue;
      }
      if (s.axis === "z") {
        s.angle! += s.rate! * dt;
        s.obj!.rotation.set(0, s.yaw!, s.angle!);
        s.after?.(s.angle!);
        continue;
      }
      s.obj!.rotation.y += s.rate! * dt;
      s.updateHorses!(time);
    }
    for (const { g, ph } of floaters) {
      g.position.y = SEA_Y - 0.2 + Math.sin(time * 1.1 + ph) * 0.12;
      g.rotation.z = Math.sin(time * 0.9 + ph) * 0.06;
      g.rotation.x = Math.sin(time * 0.7 + ph * 1.3) * 0.04;
    }
    for (const b of balloons) {
      if (!b.regrow || (b.regrow -= dt) > 0) continue;
      b.regrow = 0;
      b.mesh.setMatrixAt(b.index, b.matrix);
      b.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const { g, ph } of bobbers) {
      g.rotation.z = Math.sin(time * 1.3 + ph) * 0.06;
      g.rotation.x = Math.sin(time * 1.1 + ph * 0.7) * 0.05;
      const pins = g.userData.pins;
      if (pins) {
        pins.userData.list.forEach(
          (q: { p: T.Vector3; a: number; w: number }, i: number) => {
            q.a += q.w * dt;
            dummy.position.copy(q.p);
            dummy.rotation.set(pi / 2, 0, q.a);
            dummy.scale.setScalar(1);
            dummy.updateMatrix();
            pins.setMatrixAt(i, dummy.matrix);
          },
        );
        pins.instanceMatrix.needsUpdate = true;
      }
    }
    // chasing colour pattern on the giant wheel
    chase += dt;
    if (wheelBulbs && chase > 0.12) {
      chase = 0;
      flutter++;
      const c = new T.Color();
      const base = wheelBulbs.userData.base;
      const pal = [0xff3d6e, 0xffd23d, 0x3dd8ff, 0x7dff6b, 0xff8a3d, 0xc86bff];
      for (let i = 0; i < base.length; i++) {
        const p = base[i];
        const ring = Math.round(Math.hypot(p.x, p.y) * 2);
        const on = (ring + flutter) % 6;
        c.set(
          pal[(Math.floor(flutter / 25) + (on < 3 ? 0 : 3)) % 6],
        ).multiplyScalar(on === 0 ? 3.2 : 1.8);
        wheelBulbs.setColorAt(i, c);
      }
      wheelBulbs.instanceColor!.needsUpdate = true;
      const glow = wheelBulbs.userData.glow.geometry.attributes.tint;
      for (let i = 0; i < base.length; i++) {
        wheelBulbs.getColorAt(i, c);
        glow.setXYZ(i, c.r / 3, c.g / 3, c.b / 3);
      }
      glow.needsUpdate = true;
    }
    for (const cart of counters)
      cart.visible = cart.position.distanceToSquared(cam) < 55 * 55;
    // nearest light spots get the real point lights
    lightSpots.sort(
      (a, b) => a.distanceToSquared(cam) - b.distanceToSquared(cam),
    );
    // The last light fades to zero where two candidates swap rank.
    const cutoff = lightSpots[real.length].distanceTo(cam);
    // Off from far away: every surface in the city pays for a light that is on.
    const power =
      7.1 *
      k *
      (1 - T.MathUtils.smoothstep(lightSpots[0].distanceTo(cam), 300, 400));
    real.forEach((l, i) => {
      const s = lightSpots[i];
      root.localToWorld(l.position.copy(s));
      l.intensity =
        power * T.MathUtils.smoothstep(cutoff - s.distanceTo(cam), 0, 2.5);
    });
  }
  update(0, 0);

  return {
    height: beachHeight,
    crowdLight: marketLight(L.lights, uniforms.night),
    reflectVisitor: tracks.reflectVisitor,
    footfall: tracks.step,
    waterLevel: (_x: number, z: number) => tracks.waterLevel(z),
    splash: tracks.splash,
    playerFootfalls: tracks.playerFootfalls,
    clear: beachClear,
    swim: (x: number, z: number, r: number) => swimWith(layout, x, z, r),
    update,
    spawn: { ...SPAWN },
    people: L.people.map((p) => ({ ...p })),
    // Crowd spawn data: picnic mats to seat families on, balloon sellers' poles.
    kerbSeats: L.kerbSeats,
    mats: L.mats.map((m) => ({ ...m })),
    sellers: L.sellers.map((s) => ({ ...s })),
    group: root,
    /** Live balloons for the shot cast: world centre, radius and pop(). */
    *targets() {
      if (!root.visible) return;
      for (const b of balloons) {
        if (b.regrow) continue;
        b.group.updateWorldMatrix(true, false);
        yield {
          kind: "balloon" as const,
          center: b.local.clone().applyMatrix4(b.group.matrixWorld),
          radius: b.radius,
          color: b.color,
          ref: b,
        };
      }
    },
    pop(b: Balloon) {
      if (b.regrow) return false;
      b.regrow = BALLOON_REGROW;
      dummy.scale.setScalar(0);
      dummy.position.set(0, 0, 0);
      dummy.updateMatrix();
      b.mesh.setMatrixAt(b.index, dummy.matrix);
      b.mesh.instanceMatrix.needsUpdate = true;
      return true;
    },
    /** 0 = daylight (no glow), 1 = full dusk/night glow. */
    setNight(v: number) {
      uniforms.night.value = clamp(v, 0, 1);
    },
  };
}

function shadeHex(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) =>
    clamp(Math.round(((n >> s) & 255) * (1 + f)), 0, 255);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
