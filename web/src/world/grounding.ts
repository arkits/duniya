import { SEAWALL } from "../districts/seawall.ts";
import { shopAt, hasShopCrates } from "./shop-layout.ts";
import { pavements, kerbs } from "./fort-perimeter.ts";
import { COLUMNS, FORT, ROWS } from "./fort-plan.ts";
import type { Object3D } from "three";
import type { Prop } from "../physics/props.ts";
import type { Exits } from "./fort-perimeter.ts";
// Walkable heights and low street furniture, derived from the geometry in world.ts.
// No three.js or DOM needed for groundHeight / solidAt, so the module is usable in
// tests and in traffic/walker logic. world.ts stays the visual source of truth;
// grounding.test.mjs builds the real scene and checks these tables against it.

// Highest top a foot may step onto. Everything that rises above it near the ground
// is an obstacle (solidAt), not a surface.
export const STEP = 0.3;

type Rect = [x: number, z: number, w: number, d: number];
type Surface = [
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  top: number,
  kind: string,
];
const surfaces: Surface[] = []; // [x0, x1, z0, z1, top, kind]
interface Solid {
  prop?: Prop | null;
  box?: number[];
  y0: number;
  y1: number;
  kind: string;
  x?: number;
  z?: number;
  r?: number;
}

const solids: Solid[] = []; // { box: [x0, x1, z0, z1], y0, y1, kind, prop } | { x, z, r, y0, y1, kind, prop }

const rect = (
  x: number,
  z: number,
  w: number,
  d: number,
  top: number,
  kind: string,
) => surfaces.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, top, kind]);
const solidBox = (
  x: number,
  z: number,
  w: number,
  d: number,
  y0: number,
  y1: number,
  kind: string,
) =>
  solids.push({
    box: [x - w / 2, x + w / 2, z - d / 2, z + d / 2],
    y0,
    y1,
    kind,
  });
const solidPole = (x: number, z: number, r: number, y1: number, kind: string) =>
  solids.push({ x, z, r, y0: 0, y1, kind });

for (const i of COLUMNS)
  for (const j of ROWS) {
    const x = i * 72 + 36,
      z = j * 84 + 42;
    rect(x, z, 56, 68, 0.109, "sidewalk"); // box(x, .054, z, 56, .11, 68)
    for (const s of [-1, 1]) {
      // Yellow/black curb strips: 0.29 wide, top at 0.2.
      rect(x + s * 28, z, 0.29, 68, 0.2, "curb");
      rect(x, z + s * 34, 56, 0.29, 0.2, "curb");
    }
    for (let k = 0; k < 4; k++)
      for (let l = 0; l < 5; l++) {
        const a = x - 18 + k * 12,
          b = z - 24 + l * 12;
        for (const [valid, r] of [
          [k === 0, -Math.PI / 2],
          [k === 3, Math.PI / 2],
          [l === 0, Math.PI],
          [l === 4, 0],
        ] as const) {
          if (!valid) continue;
          const sin = Math.round(Math.sin(r)),
            cos = Math.round(Math.cos(r));
          // world.ts face(u, v, t, w, h, d): local x = w (along the facade), z = d.
          const face = (u: number, t: number, w: number, d: number): Rect => [
            a + sin * t + cos * u,
            b + cos * t - sin * u,
            cos ? w : d,
            cos ? d : w,
          ];
          for (const u of [-3, 3]) {
            const shop = shopAt(i, j, k, l, r, u);
            for (const side of [-1, 1]) {
              const trim = face(u + side * 2.81, 6.053, 0.15, 0.095);
              solidBox(...trim, 0.145, 2.815, "shop frame");
            }
            const [sx, sz, sw, sd] = face(u, 6.28, 5.72, 0.58);
            rect(sx, sz, sw, sd, 0.2465, "step"); // shop threshold step
            if (hasShopCrates(shop))
              for (let q = 0; q < 3; q++) {
                // Produce crates plus their front slats (t 6.11 .. 6.845).
                const [cx, cz, cw, cd] = face(
                  u - 2.25 + q * 0.67,
                  6.4775,
                  0.64,
                  0.735,
                );
                solidBox(cx, cz, cw, cd, 0.23, 0.69, "crate");
              }
          }
          for (const u of [-5.91, 0, 5.91]) {
            const [px, pz, pw, pd] = face(u, 6.07, 0.15, 0.29);
            solidBox(px, pz, pw, pd, 0, 2.8, "pillar");
          }
          const [dx, dz, dw, dd] = face(-5.68, 6.11, 0.095, 0.16);
          solidBox(dx, dz, dw, dd, 0, 9, "drainpipe");
        }
      }
  }

// The pavement round the outside, laid again once the exits are open.
function lay(exits?: Exits) {
  for (const slab of pavements(exits))
    rect(...(slab as Rect), 0.109, "sidewalk");
  for (const strip of kerbs(exits)) rect(...(strip as Rect), 0.2, "curb");
}
const inner = surfaces.length;
lay();
let outer = surfaces.length;

// Promenade deck (top 0.131) with 1 cm grout lines (top 0.1395) every metre; the
// lines are treated as the deck top so feet never dip into them.
for (const side of [-1, 1]) {
  const length = FORT.z1;
  rect(-10.6, (side * length) / 2, 5.3, length, 0.131, "promenade");
  rect(-10.53, (side * length) / 2, 4.8, length, 0.1395, "promenade");
  rect(-8, (side * length) / 2, 0.32, length, 0.199, "curb");
}
solidBox(
  -13,
  (SEAWALL[0] + SEAWALL[1]) / 2,
  0.75,
  SEAWALL[1] - SEAWALL[0],
  0,
  0.94,
  "seawall",
);

for (const i of ROWS) {
  const z = i * 84 + 11;
  solidPole(8.3, z, 0.099, 6, "sign pole");
  for (let n = 0; n < 3; n++)
    solidPole(8.22, z + 5 + n * 21, 0.07, 7.25, "wire pole");
  for (let k = 0; k < 3; k++) {
    const b = z + k * 18 + 6;
    // Legs, slats and backrest span x -12.06 .. -11.52, z b-1 .. b+1, seat at 0.6.
    solidBox(-11.789, b, 0.539, 2, 0.1, 1.11, "bench");
  }
}

// Uniform grid so per-frame queries touch a handful of entries.
const CELL = 8;
const grid = <S>(list: S[], bounds: (item: S) => Surface | number[]) => {
  const cells = new Map<number, number[]>();
  list.forEach((item, index) => {
    const [x0, x1, z0, z1] = bounds(item) as number[];
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const key = cx * 4096 + cz;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(index);
      }
  });
  return cells;
};
/**
 * Benches and signs break like the rest of the street's furniture: tie each
 * to the prop that draws it, so neither blocks the way once it has.
 */
export function tieSolids(props: Prop[]) {
  for (const s of solids) {
    if (s.kind !== "bench" && s.kind !== "sign pole") continue;
    const x = s.box ? (s.box[0] + s.box[1]) / 2 : s.x,
      z = s.box ? (s.box[2] + s.box[3]) / 2 : s.z;
    s.prop = props.find((p) => Math.hypot(p.x - x!, p.z - z!) < 0.2) ?? null;
  }
}
const solidBounds = (s: Solid) =>
  s.box ?? [s.x! - s.r!, s.x! + s.r!, s.z! - s.r!, s.z! + s.r!];
let surfaceGrid = grid(surfaces, (s) => s);
const solidGrid = grid(solids, solidBounds);
let stamp = 0;
// Opening the exits adds a few strips; leave room for them.
const seen = new Uint32Array(Math.max(surfaces.length + 64, solids.length));
/** Cut the outer pavement and kerb where streets leave the Fort grid. */
export function openExits(exits: Exits) {
  const rest = surfaces.splice(inner).slice(outer - inner);
  lay(exits);
  outer = surfaces.length;
  surfaces.push(...rest);
  surfaceGrid = grid(surfaces, (s) => s);
}
function near(
  cells: Map<number, number[]>,
  x: number,
  z: number,
  radius: number,
  visit: (index: number) => boolean | void,
) {
  stamp++;
  for (
    let cx = Math.floor((x - radius) / CELL);
    cx <= Math.floor((x + radius) / CELL);
    cx++
  )
    for (
      let cz = Math.floor((z - radius) / CELL);
      cz <= Math.floor((z + radius) / CELL);
      cz++
    ) {
      const list = cells.get(cx * 4096 + cz);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const index = list[i];
        if (seen[index] === stamp) continue;
        seen[index] = stamp;
        if (visit(index)) return true;
      }
    }
  return false;
}
const overlaps = (
  box: Surface | number[],
  x: number,
  z: number,
  radius: number,
) => {
  const dx = Math.max(box[0] - x, 0, x - box[1]),
    dz = Math.max(box[2] - z, 0, z - box[3]);
  return dx * dx + dz * dz <= radius * radius;
};

/**
 * Height of the highest walkable surface under a foot disc of `radius` at (x, z).
 * Road level is 0, sidewalks 0.109, curbs 0.2, promenade 0.14, shop steps 0.2465.
 * Using the whole disc means a foot that overhangs a curb stands on it instead of
 * sinking into its side. Pass radius 0 for a point sample (e.g. a wheel contact).
 */
export function groundHeight(x: number, z: number, radius = 0.19) {
  let top = 0;
  near(surfaceGrid, x, z, radius, (index) => {
    const s = surfaces[index];
    if (s[4] > top && overlaps(s, x, z, radius)) top = s[4];
    return false;
  });
  return top;
}

/** Name of the highest surface under the disc ("road" when on the street). */
export function surfaceKind(x: number, z: number, radius = 0.19) {
  let top = 0,
    kind = "road";
  near(surfaceGrid, x, z, radius, (index) => {
    const s = surfaces[index];
    if (s[4] > top && overlaps(s, x, z, radius)) [top, kind] = [s[4], s[5]];
    return false;
  });
  return kind;
}

/**
 * True when a body of `radius` at (x, z) would intersect street furniture that
 * canMove() in world.ts does not know about: benches, produce crates, the
 * seawall, sign and wire poles, shopfront pillars and drainpipes. Lamp posts,
 * palms and building footprints stay with canMove(). `y`/`height` give the
 * vertical span of the body (feet .. head) so a jump can clear a bench.
 */
export function solidAt(
  x: number,
  z: number,
  radius = 0.19,
  y = 0,
  height = 1.75,
) {
  return near(solidGrid, x, z, radius, (index) => {
    const s = solids[index];
    if (s.prop?.broken) return false;
    if (y >= s.y1 || y + height <= s.y0) return false;
    if (s.box) return overlaps(s.box, x, z, radius);
    return (x - s.x!) ** 2 + (z - s.z!) ** 2 < (radius + s.r!) ** 2;
  });
}

// A player who has cleared a crate can land on its lid. Only consider tops
// already below the soles, so walking into the side never snaps them upward.
export function furnitureHeight(
  x: number,
  z: number,
  radius: number,
  feet: number,
) {
  let top = 0;
  near(solidGrid, x, z, radius, (index) => {
    const s = solids[index];
    if (
      s.box &&
      !s.prop?.broken &&
      s.y1 <= feet &&
      s.y1 > top &&
      overlaps(s.box, x, z, radius)
    )
      top = s.y1;
    return false;
  });
  return top;
}

// Parkour (player/vault.ts): the top of a low obstacle a runner can vault
// under a disc at (x, z). Benches, crates and the seawall qualify; anything
// that rises above VAULT_TOP (pillars, poles, shop frames) returns Infinity,
// and open ground returns 0.
export const VAULT_TOP = 1.35;
export function ledgeTop(x: number, z: number, radius = 0.3) {
  let top = 0;
  near(solidGrid, x, z, radius, (index) => {
    const s = solids[index];
    if (s.prop?.broken) return false;
    const hit = s.box
      ? overlaps(s.box, x, z, radius)
      : (x - s.x!) ** 2 + (z - s.z!) ** 2 < (radius + s.r!) ** 2;
    if (!hit) return false;
    if (!s.box || s.y1 > VAULT_TOP || s.y0 > 0.5) {
      top = Infinity;
      return true;
    }
    top = Math.max(top, s.y1);
    return false;
  });
  return top;
}

// Read-only views for debugging, the minimap or tests.
export const groundSurfaces = surfaces;
export const streetSolids = solids;

// Bind-pose heights of the commuter rig (public/commuter.glb) above its soles.
const ANKLE = 0.126,
  TOE = 0.042;
const feetCache = new WeakMap<Object3D, [bone: Object3D, height: number][]>();

/**
 * Height in world units of the lowest sole of an animated character above
 * `root`'s origin, from its foot bones after the mixer has posed them. Negative when the current
 * clip pushes a foot below the root (idle about -1.3 cm, walk -1.8 cm, run -2.4 cm).
 * Call after mixer.update(); updates world matrices of `root`.
 * Returns 0 if the rig has no recognisable foot bones.
 */
export function soleOffset(root: Object3D) {
  let bones = feetCache.get(root)!;
  if (!bones) {
    bones = [];
    root.traverse((o) => {
      const m = /(Left|Right)(Foot|ToeBase)$/.exec(o.name);
      if (m && o.isBone) bones.push([o, m[2] === "Foot" ? ANKLE : TOE]);
    });
    feetCache.set(root, bones);
  }
  if (!bones.length) return 0;
  root.updateMatrixWorld(true);
  const e = root.matrixWorld.elements,
    scale = Math.hypot(e[4], e[5], e[6]),
    base = e[13];
  let lowest = Infinity;
  for (const [bone, height] of bones)
    lowest = Math.min(lowest, bone.matrixWorld.elements[13] - height * scale);
  return lowest - base;
}
