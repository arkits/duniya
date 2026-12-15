// Temple hall layout as plain data, in arena-local metres (x right, y up,
// z toward the entrance; the boss faces +z). No three.js here: the builder in
// environment.ts turns this into meshes, and the walk rules below are shared
// with the unit tests.

export const HALL = Object.freeze({
  halfWidth: 13, // inner rock walls at x = ±13
  front: 16, // entrance wall (behind the spawn)
  back: -27, // sanctum wall
  ceiling: 7.4, // underside of the aisle ceiling
  naveCeiling: 10.5, // rough rock vault over the nave
  water: 0.34, // water surface height over the flooded floor
  basinHalf: 7.6, // flooded floor between the pillar rows
  stepRise: 0.3,
  steps: 4, // steps up to the side platforms
  stepRun: 0.55,
});

export const PLATFORM = HALL.stepRise * HALL.steps; // side platform height

// Two rows of carved pillars flanking the flooded nave.
export const PILLAR = Object.freeze({
  x: 6.3,
  zs: [10.5, 4.5, -1.5, -7.5, -13.5, -19.5],
  base: 1.75, // plinth width
  shaft: 1.3, // shaft width
  height: 6.5, // to the underside of the beam
  radius: 0.95, // collision radius
});

export const BOSS = Object.freeze({
  x: 0,
  z: -2.0,
  scale: 3, // model is built at 1.86 m
  radius: 2.1, // collision radius while she lives
});

export const SPAWN = Object.freeze({
  x: -1.49,
  z: 4.22,
  yaw: 0.005,
  pitch: -0.17,
});

// Wall torches on the inner faces of the pillars, braziers on the platforms.
export const TORCHES = PILLAR.zs
  .filter((_, i) => i % 2 === 0 || i === 3)
  .flatMap((z) => [
    { x: -PILLAR.x + PILLAR.shaft / 2 + 0.1, y: 3.4, z, side: 1 },
    { x: PILLAR.x - PILLAR.shaft / 2 - 0.1, y: 3.4, z, side: -1 },
  ]);

export const BRAZIERS = [
  { x: -10.6, z: -4.5 },
  { x: 10.6, z: -4.5 },
  { x: -10.6, z: 7.5 },
  { x: 10.6, z: 7.5 },
  { x: -3.2, z: -15.2, inWater: true },
  { x: 3.6, z: -15.2, inWater: true },
];

// Shrine doorways cut into the side walls, each with a seated deity relief.
export const SHRINES = [-16.5, -10.5, -4.5, 7.5].flatMap((z) => [
  { x: -HALL.halfWidth, z, facing: 1 },
  { x: HALL.halfWidth, z, facing: -1 },
]);

// The sanctum at the back: a large relief niche under a shaft of daylight.
export const SANCTUM = Object.freeze({ z: HALL.back, width: 7, height: 6.2 });
export const SKYLIGHT = Object.freeze({ x: 0, z: -8.5, radius: 2.35 });

// Small deterministic generator for placement jitter (roots, rubble).
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

export function roots(count = 34, seed = 5) {
  const r = rng(seed);
  return Array.from({ length: count }, () => {
    const aisle = r() < 0.65;
    const side = r() < 0.5 ? -1 : 1;
    const x = aisle
      ? side * (PILLAR.x + (r() - 0.5) * 1.4)
      : (r() - 0.5) * 2 * (PILLAR.x - 1.5);
    const top = aisle ? HALL.ceiling : HALL.naveCeiling - 1.5;
    return {
      x,
      z: HALL.back + 3 + r() * (HALL.front - HALL.back - 6),
      top,
      length: 1.2 + r() * (aisle ? 3.2 : 2.2),
      sway: r() * Math.PI * 2,
      strands: 1 + Math.floor(r() * 3),
    };
  });
}

/** Walkable ground height (floor under the water, steps, platforms). */
export function floorHeight(x: number, z: number) {
  void z;
  const a = Math.abs(x);
  if (a <= HALL.basinHalf) return 0;
  const step = Math.ceil((a - HALL.basinHalf) / HALL.stepRun);
  return Math.min(HALL.steps, step) * HALL.stepRise;
}

/** May a body of radius r stand at (x, z)? */
export function walkable(x: number, z: number, r: number, bossAlive = true) {
  if (Math.abs(x) > HALL.halfWidth - 0.6 - r) return false;
  if (z > HALL.front - 0.6 - r || z < HALL.back + 1.2 + r) return false;
  for (const pz of PILLAR.zs)
    for (const px of [-PILLAR.x, PILLAR.x])
      if (Math.hypot(x - px, z - pz) < PILLAR.radius + r) return false;
  for (const b of BRAZIERS)
    if (Math.hypot(x - b.x, z - b.z) < 0.55 + r) return false;
  if (bossAlive && Math.hypot(x - BOSS.x, z - BOSS.z) < BOSS.radius + r)
    return false;
  return true;
}

/** Wading depth at a point (0 on dry stone). */
export const waterDepth = (x: number, z: number) =>
  Math.max(0, HALL.water - floorHeight(x, z));
