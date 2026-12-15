// Layout of the derelict mill hall as plain data (arena-local metres, y up).
// The player enters at +z and looks down the hall toward -z, where the
// demon waits. No three.js here: the builder in environment.ts turns these
// numbers into meshes, and an engine port can read them directly.

export const HALL = {
  minX: -17,
  maxX: 17,
  minZ: -50,
  maxZ: 28,
  wallHeight: 17, // eaves
  ridge: 22.5, // truss apex
  gallery: { y: 8.4, inner: 11.4, depth: 0.45 }, // side mezzanines
  bay: 6, // column / truss spacing along z
  firstBay: -46,
  lastBay: 26,
};

export const BOSS_START = { x: -0.6, z: -1.2 };
export const SPAWN = { x: 0.6, z: 9.2, yaw: 0.35, pitch: -0.15 };

/** z positions of the column / truss bays. */
export function bays(hall = HALL) {
  const out = [];
  for (let z = hall.firstBay; z <= hall.lastBay + 1e-6; z += hall.bay)
    out.push(z);
  return out;
}

/** Free-standing columns along the gallery edges (x, z). */
export function columns(hall = HALL) {
  const out = [];
  for (const z of bays(hall))
    for (const side of [-1, 1]) out.push({ x: side * hall.gallery.inner, z });
  return out;
}

// Which trusses survive. Broken ones keep only their stubs at the walls,
// which opens the roof over the arena floor like the reference.
export const BROKEN_TRUSSES = new Set([-16, -10, 2, 8]);
// Fraction of roof sheeting left between each pair of trusses, per side.
export const ROOF_LEFT = 0.32;

// Old machinery under the galleries: flywheel frames, looms, a boiler drum.
interface Placed {
  x: number;
  z: number;
}
export type Machine = Placed &
  (
    | { kind: "flywheel"; r: number; facing: number }
    | { kind: "loom"; w: number; d: number; h: number }
    | { kind: "boiler"; r: number; length: number }
  );
export const MACHINES: Machine[] = [
  { kind: "flywheel", x: -13.8, z: 5.5, r: 2.2, facing: 0 },
  { kind: "flywheel", x: 14.2, z: -8.5, r: 1.9, facing: Math.PI },
  { kind: "loom", x: -14, z: -14, w: 3.2, d: 5, h: 2.2 },
  { kind: "loom", x: -14, z: -26, w: 3.2, d: 5, h: 2.2 },
  { kind: "loom", x: 14.2, z: -22, w: 3.2, d: 5, h: 2.2 },
  { kind: "boiler", x: 14, z: 12, r: 1.3, length: 5.5 },
  { kind: "loom", x: 14.3, z: -34, w: 3, d: 6, h: 2.6 },
  { kind: "flywheel", x: -14.2, z: -38, r: 1.6, facing: 0 },
];

export const BARRELS = [
  { x: 9.6, z: 1.2, tipped: false },
  { x: 10.3, z: 0.4, tipped: false },
  { x: 9.2, z: -0.3, tipped: true },
  { x: -9.8, z: -12.5, tipped: false },
  { x: -10.4, z: -11.6, tipped: false },
  { x: 10.1, z: -19, tipped: true },
  { x: 10.4, z: 14.5, tipped: false },
  { x: 9.7, z: 15.3, tipped: false },
  { x: -9.6, z: 17.5, tipped: false },
  { x: -10, z: -31, tipped: true },
];

// Rubble heaps and fallen roof members (x, z, radius / length, angle).
export const RUBBLE = [
  { x: 7.8, z: -12, r: 2.4 },
  { x: -6.5, z: -22, r: 2.8 },
  { x: 4, z: -30, r: 2 },
  { x: -8.6, z: 2.5, r: 1.3 },
  { x: 8.6, z: 8, r: 1.2 },
  { x: -3, z: -38, r: 3 },
];
export const FALLEN_BEAMS = [
  { x: 6.5, z: -13, length: 9, angle: 0.5, lean: 0.35 },
  { x: -5.6, z: -23, length: 11, angle: -0.8, lean: 0.25 },
  { x: 1, z: -33, length: 8, angle: 1.4, lean: 0.15 },
];

// Small fires burning on the wet floor (radius scales the flames).
export const FIRES = [
  { x: 2.23, z: 2.83, size: 0.69, light: true },
  { x: -4.41, z: 1.32, size: 0.87, light: true },
  { x: 10.6, z: -3.5, size: 0.55, light: false },
  { x: -7.5, z: -9, size: 0.85, light: false },
  { x: 3, z: -24, size: 1.1, light: true },
  { x: -9, z: 12, size: 0.5, light: false },
  { x: 8.8, z: -28, size: 0.6, light: false },
];

// Standing water. Ellipses (x, z, rx, rz, angle) baked into the floor mask.
export const PUDDLES = [
  { x: 0, z: 2, rx: 5.5, rz: 3.2, a: 0.2 },
  { x: 0.7, z: 7.06, rx: 3.63, rz: 1.32, a: -0.38 },
  { x: -2.3, z: 5.71, rx: 1.64, rz: 0.8, a: 0.07 },
  { x: -4.5, z: 8.5, rx: 3.2, rz: 1.8, a: -0.4 },
  { x: 5.5, z: 10, rx: 2.4, rz: 1.5, a: 0.6 },
  { x: -2, z: -8, rx: 4.5, rz: 2.6, a: 0.1 },
  { x: 6, z: -5, rx: 2.6, rz: 1.6, a: -0.3 },
  { x: -6, z: -16, rx: 3.5, rz: 2.2, a: 0.5 },
  { x: 2.5, z: -18, rx: 4.2, rz: 2.4, a: -0.2 },
  { x: -1, z: -28, rx: 5, rz: 3, a: 0.3 },
  { x: 6.5, z: 19, rx: 3, rz: 2, a: 0.1 },
  { x: -6, z: 20, rx: 2.5, rz: 1.6, a: -0.5 },
];

/** Circles and boxes the player cannot walk through (arena-local). */
export function obstacles() {
  const circles = [
    ...columns().map((c) => ({ x: c.x, z: c.z, r: 0.5 })),
    ...BARRELS.map((b) => ({ x: b.x, z: b.z, r: b.tipped ? 0.7 : 0.45 })),
    ...RUBBLE.map((r) => ({ x: r.x, z: r.z, r: r.r * 0.7 })),
  ];
  const boxes = MACHINES.map((m) =>
    m.kind === "loom"
      ? { x: m.x, z: m.z, hx: m.w / 2, hz: m.d / 2 }
      : m.kind === "boiler"
        ? { x: m.x, z: m.z, hx: m.r, hz: m.length / 2 }
        : { x: m.x, z: m.z, hx: 0.9, hz: m.r + 0.3 },
  );
  return { circles, boxes };
}

/** True when a body of radius r at (x, z) is on open floor. */
export function walkable(
  x: number,
  z: number,
  r = 0.32,
  hall = HALL,
  obs = obstacles(),
) {
  if (
    x < hall.minX + 0.6 + r ||
    x > hall.maxX - 0.6 - r ||
    z < hall.minZ + 0.6 + r ||
    z > hall.maxZ - 0.6 - r
  )
    return false;
  for (const c of obs.circles)
    if (Math.hypot(x - c.x, z - c.z) < c.r + r) return false;
  for (const b of obs.boxes)
    if (Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r)
      return false;
  return true;
}

/** Puddle depth mask 0..1 at (x, z): 1 in the middle of standing water. */
export function wetness(x: number, z: number) {
  let w = 0;
  for (const p of PUDDLES) {
    const c = Math.cos(p.a),
      s = Math.sin(p.a);
    const dx = x - p.x,
      dz = z - p.z;
    const u = (dx * c + dz * s) / p.rx,
      v = (-dx * s + dz * c) / p.rz;
    w = Math.max(w, 1 - Math.hypot(u, v));
  }
  return Math.min(1, Math.max(0, w * 3));
}
