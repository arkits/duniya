// Layout of the Tempest arena as plain data: a night-time seafront crescent
// in a monsoon storm. Arena-local metres (origin = descriptor origin), +y up.
// Polar placements are around the bay centre COAST (see fight.ts): radius r,
// angle a (radians, a = PI is the stretch of wall in front of the spawn).
// No three.js import; the builders in environment.ts turn this into meshes.
import { COAST, CONFIG } from "./fight.ts";
import { rng } from "./noise.ts";

export const ORIGIN = Object.freeze({ x: 22000, z: 0 });
export const SEA_LEVEL = -1.6;

// Radii (distance from the bay centre). The sea is inside COAST.r.
export const RINGS = Object.freeze({
  wall: COAST.r, // promenade face of the sea wall
  wallSea: COAST.r - 0.75, // sea face of the parapet
  walk: COAST.r + 22, // promenade inner kerb / lamp line
  road: COAST.r + 38, // far kerb of the road, building line starts beyond
});
export const WALL_TOP = 0.62; // parapet height above the promenade
export const ARC = Object.freeze({ from: Math.PI * 0.86, to: Math.PI * 1.42 });

export const polar = (r: number, a: number) => ({
  x: COAST.cx + r * Math.cos(a),
  z: COAST.cz + r * Math.sin(a),
});
export const toPolar = (x: number, z: number) => ({
  r: Math.hypot(x - COAST.cx, z - COAST.cz),
  a: Math.atan2(z - COAST.cz, x - COAST.cx),
});

export const BOSS = Object.freeze({ ...CONFIG.boss, scale: 1.1 });

// Spawn on the promenade a few metres from the wall, looking past the
// titan towards the far curve of lights (matches the concept framing).
export const SPAWN = Object.freeze({
  x: 4.2,
  z: 8,
  yaw: -0.405,
  pitch: -0.036,
});

// Walkable band: between the wall and the far kerb of the road, within the arc.
export const WALK = Object.freeze({
  rMin: RINGS.wall + 0.42,
  rMax: RINGS.road - 0.5,
  aMin: Math.PI * 0.9,
  aMax: Math.PI * 1.12,
});

// Street lamps along the inner kerb, every ~26 m, arms reaching seaward.
export function lamps() {
  const list = [];
  const step = 26 / RINGS.walk;
  for (let a = ARC.from; a < ARC.to; a += step)
    list.push({ ...polar(RINGS.walk, a), a, height: 8.6, reach: 2.4 });
  return list;
}

// Lamps that get a real point light: the ones framing the fight zone.
export const LIT_LAMPS = 4;

// Concrete tetrapods heaped along the sea side of the wall.
export function tetrapods(seed = 11) {
  const r = rng(seed),
    list = [];
  for (let a = ARC.from; a < Math.PI * 1.3; a += 1.3 / RINGS.wall) {
    const rows = 1 + Math.floor(r() * 2.2);
    for (let k = 0; k < rows; k++) {
      const p = polar(
        RINGS.wallSea - 1.0 - k * 1.8 - r() * 1.0,
        a + (r() - 0.5) * 0.002,
      );
      list.push({
        ...p,
        y: -1.0 + r() * 1.0 - k * 0.8,
        scale: 0.6 + r() * 0.35,
        rot: [r() * 6.28, r() * 6.28, r() * 6.28],
      });
    }
  }
  // a few heaved up into the breaches, sitting proud of the wall line
  for (const [z0, z1] of WALL_BREAKS)
    for (let k = 0; k < 2; k++) {
      const z = z0 + (z1 - z0) * (0.25 + 0.5 * k);
      list.push({
        ...polar(RINGS.wallSea - 0.6 - k * 1.2, zToAngle(z)),
        y: -0.63 - k * 0.49,
        scale: 0.73,
        rot: [r() * 6.28, r() * 6.28, r() * 6.28],
      });
    }
  return list;
}

// Broken parapet slabs and chunks tossed onto the promenade by the sea.
export function debris(seed = 5) {
  const r = rng(seed),
    list = [];
  for (let i = 0; i < 40; i++) {
    const a = Math.PI * (0.96 + r() * 0.12);
    const p = polar(RINGS.wall + 0.6 + r() * r() * 7, a);
    list.push({
      ...p,
      size: [0.25 + r() * 0.8, 0.08 + r() * 0.18, 0.2 + r() * 0.6],
      rot: [r() * 0.4, r() * 6.28, r() * 0.4],
    });
  }
  return list;
}

// City blocks behind the road: a low front row of older blocks and
// taller residential towers behind, lit windows. Far ones across the bay.
export function buildings(seed = 3) {
  const r = rng(seed),
    list = [];
  const row = (
    r0: number,
    depth: number,
    hMin: number,
    hMax: number,
    gap: number,
    aFrom: number,
    aTo: number,
  ) => {
    let a = aFrom;
    while (a < aTo) {
      const w = 14 + r() * 22;
      const rr = r0 + r() * depth;
      const h = hMin + r() * r() * (hMax - hMin);
      list.push({
        ...polar(rr + w / 2, a),
        a,
        w,
        d: 12 + r() * 14,
        h,
        hue: r(),
        lit: 0.06 + r() * 0.18,
        seed: Math.floor(r() * 1000),
      });
      a += (w + gap + r() * gap) / rr;
    }
  };
  row(RINGS.road + 8, 6, 14, 30, 3, ARC.from, ARC.to + 0.12);
  row(RINGS.road + 60, 60, 29, 78, 10, ARC.from + 0.05, ARC.to + 0.2);
  row(RINGS.road + 220, 260, 40, 170, 16, Math.PI * 1.2, Math.PI * 1.55);
  // Staggered residential towers above the low seafront blocks.
  for (const [z, h, w] of [
    [-138, 32, 16],
    [-205, 31, 17],
    [-267, 63, 21],
    [-332, 51, 18],
    [-428, 48, 25],
  ]) {
    const a = zToAngle(z);
    list.push({
      ...polar(RINGS.road + 45, a),
      a,
      h,
      w,
      d: 16,
      hue: r(),
      lit: 0.22,
      seed: Math.floor(r() * 1000),
    });
  }
  return list;
}

interface Part {
  y: number;
  d: number;
  h: number;
  w: number;
  kind: number;
  x: number;
  z: number;
  a: number;
  hue: number;
  lit: number;
  seed: number;
}

// Facades (0), concrete setbacks and service cores (1), red obstruction
// lights (2) share one instance buffer, including in the puddle reflection.
export function skyline(seed = 3) {
  const parts: Part[] = [];
  for (const b of buildings(seed)) {
    const block = (
      y: number,
      d: number,
      h: number,
      w: number,
      kind: number,
      along = 0,
      depth = 0,
    ) => {
      parts.push({
        ...b,
        y,
        d,
        h,
        w,
        kind,
        x: b.x + Math.cos(b.a) * depth - Math.sin(b.a) * along,
        z: b.z + Math.sin(b.a) * depth + Math.cos(b.a) * along,
      });
    };
    block(0, b.d, b.h, b.w, 0);
    const side = b.seed % 2 ? 1 : -1;
    const width = b.w * (0.17 + (b.seed % 7) * 0.03);
    const offset = side * (b.w - width) * 0.34;
    const roof = b.h + 1.3 + b.h * 0.042;
    block(b.h, b.d * 0.54, roof - b.h, width, 1, offset);
    if (b.h < 25) continue;
    block(
      0,
      b.d * 0.3,
      b.h * 0.82,
      b.w * 0.28,
      0,
      side * b.w * 0.32,
      -b.d * 0.54,
    );
    block(b.h - 0.6, b.d + 0.65, 0.65, b.w + 0.65, 1);
    if (b.h > 42 && b.seed % 3 !== 0) {
      block(roof, 0.26, 3.6, 0.26, 1, offset);
      block(roof + 3.6, 0.52, 0.52, 0.52, 2, offset);
    }
  }
  return parts;
}

// Where storms have smashed the parapet (arena-local z ranges near the spawn).
export const WALL_BREAKS = Object.freeze([
  [-33, -28.5],
  [2.1, 6.6],
  [13, 15.5],
]);
export const zToAngle = (z: number) => Math.PI - Math.asin(z / COAST.r);

// Ambient wave crashes against the wall (arena-local z of each crash spot).
export const CRASH_SPOTS = Object.freeze([-60, -42, -28, -16, -5, 6, 18, 30]);
