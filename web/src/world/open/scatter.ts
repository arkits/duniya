// Vegetation and street furniture derived from the land cover and the
// streets so they cost nothing in the download. Plain data, no three.js; the
// same tile always gives the same trees.
import { STAND } from "../vada-pav.ts";
import { inDistrict } from "./district-layout.ts";
import { CELL, CELLS, COVER, FOOTPATH, isOpen } from "./geo.ts";
import { coverAt, groundAt } from "./tile.ts";
import { gardenTrees, inGrounds } from "./landmarks.ts";
import { onLanding } from "./pier-layout.ts";
import { forestDepth } from "./planting.ts";
import { finish } from "./steps.ts";
import { KERB, atCrossing, localStreet } from "./streets.ts";
import { onWalk } from "./walks.ts";
import type {
  Furniture,
  LampPost,
  Streets,
  Tile,
  Tree,
} from "../../types/open-world.ts";
import type { XZ } from "../../types/vehicles.ts";
import type { Street, StreetPoint } from "../../types/streets.ts";

export const LAMPS = 36; // metres between pairs of street lamps, one on each kerb
const SLOT = LAMPS / 6; // two extra pitches between each lamp and tree
const SHIFTS = [0, 1, -1, 2, -2, 3, -3]; // slots a lamp may move, to clear a junction

export function hash(a: number, b: number, salt = 0) {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ salt;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DENSITY: Record<number, number> = {
  [COVER.forest]: 0.6,
  [COVER.park]: 0.2,
  [COVER.beach]: 0.17,
  [COVER.urban]: 0.11,
  [COVER.mangrove]: 0.22,
};

// Width along the street, depth into the footpath, height. The shelter's
// footprint covers the seat and backboard, leaving room beneath the canopy.
const FURNITURE = {
  pottery: [2.19, 1.04, 2.43],
  books: [2.08, 1, 2.43],
  fish: [2.11, 1.04, 2.43],
  shelter: [3.6, 0.76, 2.65],
  kiosk: [2.15, 1.04, 2.42],
  cart: [2.04, 1, 2.65],
  juice: [2.2, 1, 2.44],
  vadapav: [STAND.w, STAND.d, STAND.h],
  papers: [1.99, 0.84, 2.47],
  postbox: [0.62, 0.62, 1.55],
  bench: [1.95, 0.62, 0.88],
  bins: [1.14, 0.54, 1.08],
  cabinet: [1.34, 0.56, 1.48],
};

// On the outer edge of the pavement, facing the street. Check the
// whole footprint so a long bench won't hang over a bend or face a junction.
function furnitureAt(
  tile: Tile,
  streets: Streets,
  street: Street,
  n: number,
  p: StreetPoint,
  side: number,
  blocked: (x: number, z: number, margin: number) => boolean,
): Furniture | null {
  const s = n * SLOT;
  if (s < 12 || street.length - s < 12) return null;
  const sin = p.dz * side,
    cos = -p.dx * side;
  const verge = street.half + FOOTPATH;
  const i = Math.round((p.x - sin * (verge + 5) - tile.ox) / CELL);
  const j = Math.round((p.z - cos * (verge + 5) - tile.oz) / CELL);
  if (i < 0 || i > CELLS || j < 0 || j > CELLS) return null;
  const cover = tile.cover[coverAt(i, j)];
  const urban = cover === COVER.urban;
  const promenade = cover === COVER.beach || cover === COVER.park;
  // Keep the original lamp and tree pitches everywhere. Between them,
  // give busy local streets short runs of traders on the same pavement.
  const extra = n % 3 !== 0;
  if (extra && !urban) return null;
  const pitch = extra ? -n : n / 3;
  const bazaar = extra && hash(street.id, Math.floor(n / 6), 27) < 0.36;
  const chance = hash(street.id, pitch, 20);
  const market =
    localStreet(street) && (urban || promenade) && (bazaar || chance > 0.81);
  const regular = chance <= (urban ? 0.87 : 0.49);
  if (!regular && !market) return null;
  const roll = hash(street.id, pitch, 21);
  let kind: keyof typeof FURNITURE;
  if (!extra && regular && street.class !== 2 && roll < 0.115) kind = "shelter";
  else if (market) {
    // More fish stalls on the coast, book tables in town, pottery at either.
    const coastal =
      cover === COVER.beach ||
      [
        [-8, 0],
        [8, 0],
        [0, -8],
        [0, 8],
      ].some(([di, dj]) => {
        const a = i + di,
          b = j + dj;
        if (a < 0 || a > CELLS || b < 0 || b > CELLS) return false;
        const land = tile.cover[coverAt(a, b)];
        return (
          land === COVER.sea || land === COVER.beach || land === COVER.mangrove
        );
      });
    kind =
      roll < (coastal ? 0.72 : 0.22)
        ? "fish"
        : roll < (coastal ? 0.91 : 0.58)
          ? "pottery"
          : "books";
  } else if (street.class !== 2 && (urban || promenade) && roll < 0.253)
    kind = "cart";
  else if (street.class !== 2 && urban && roll < 0.4) kind = "kiosk";
  else if (street.class !== 2 && urban && roll < 0.493) kind = "papers";
  else if (street.class !== 2 && (urban || promenade) && roll < 0.57)
    kind = "juice";
  else if (street.class !== 2 && urban && roll < 0.63) kind = "postbox";
  else kind = roll < 0.767 ? "bench" : roll < 0.89 ? "bins" : "cabinet";
  // A vada pav is never far off: among the market stalls, and in place of some
  // benches and bins along the big roads, where nobody else sells food.
  const plain = kind === "bench" || kind === "bins" || kind === "cabinet";
  if (
    (market || (plain && urban)) &&
    hash(street.id, pitch, 22) <
      (market ? 0.16 : street.class === 2 ? 0.4 : 0.1)
  )
    kind = "vadapav";
  const [w, d, h] = FURNITURE[kind],
    off = verge - 0.18 - d / 2;
  const x = p.x - sin * off,
    z = p.z - cos * off,
    y = p.y + KERB;
  if (
    !isOpen(x, z) ||
    streets.paved(x, z, street, FOOTPATH + w / 2) ||
    blocked(x, z, d / 2)
  )
    return null;
  for (const u of [-w / 2, 0, w / 2]) {
    for (const v of [-d / 2, 0, d / 2]) {
      const a = x + cos * u + sin * v,
        b = z - sin * u + cos * v;
      const on = streets.surfaceAt(a, b);
      if (
        !on?.kerb ||
        on.street !== street ||
        Math.abs(on.y - y) > 0.09 ||
        on.edge > FOOTPATH - 1.55 ||
        Math.abs(y - groundAt(tile, a, b)) > 1.4 ||
        blocked(a, b, 0.1)
      )
        return null;
    }
  }
  return {
    kind,
    x,
    y,
    z,
    sin,
    cos,
    yaw: Math.atan2(sin, cos),
    w,
    d,
    h,
    variant: hash(street.id, pitch, 0x275ad3),
  };
}

/** Those with room beside every electricity pole (wires.ts). */
export const offPoles = <P extends XZ>(posts: P[], poles: XZ[]) =>
  posts.filter((p) => poles.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 2));

/**
 * @param blocked true inside a building
 * @returns trees have { x, y, z, size,
 *   tone, wild }; posts have { x, y, z, yaw }, facing the carriageway
 */
export function scatter(...args: Parameters<typeof scattering>) {
  return finish(scattering(...args));
}
/** The same in steps of a millisecond or so. */
export function* scattering(
  tile: Tile,
  streets: Streets,
  key: string,
  blocked: (x: number, z: number, margin: number) => boolean,
): Generator<
  void,
  { trees: Tree[]; posts: LampPost[]; furniture: Furniture[] }
> {
  const trees = gardenTrees(tile).filter((t) => !streets.surfaceAt(t.x, t.z)),
    posts: LampPost[] = [],
    furniture: Furniture[] = [];
  for (let j = 0; j < CELLS; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < CELLS; i++) {
      const cover = tile.cover[coverAt(i, j)],
        gi = tile.tx * CELLS + i,
        gj = tile.tz * CELLS + j;
      const forest = cover === COVER.forest;
      const deep = forest
        ? forestDepth(tile.ox + i * CELL, tile.oz + j * CELL)
        : 0;
      if (hash(gi, gj) > (DENSITY[cover] ?? 0)) continue;
      const x = tile.ox + (i + 0.15 + 0.7 * hash(gi, gj, 1)) * CELL,
        z = tile.oz + (j + 0.15 + 0.7 * hash(gi, gj, 2)) * CELL;
      if (
        !isOpen(x, z) ||
        streets.surfaceAt(x, z) ||
        inGrounds(x, z, 2.6) ||
        inDistrict(x, z, 1.2) ||
        blocked(x, z, 2.6)
      )
        continue;
      const y = groundAt(tile, x, z);
      if (y < -0.5) continue;
      const palm =
        cover === COVER.beach ||
        (cover === COVER.park && hash(gi, gj, 9) < 0.22) ||
        (cover === COVER.urban && hash(gi, gj, 9) < 0.14);
      trees.push({
        x,
        y,
        z,
        size:
          cover === COVER.mangrove
            ? 1.5 + hash(gi, gj, 3)
            : // Old growth around the Aarey road closes over it.
              (2.6 + 1.7 * hash(gi, gj, 3)) * (1 + 0.7 * deep),
        tone: hash(gi, gj, 4),
        wild: forest,
        palm,
        mangrove: cover === COVER.mangrove,
      });
    }
  }
  const p = {} as StreetPoint,
    foot = {} as StreetPoint,
    before = {} as StreetPoint,
    after = {} as StreetPoint;
  /** The way across has to stay open, also where the street bends. */
  const besideCrossing = (street: Street, x: number, z: number) =>
    street.crossings.some((s) => {
      const q = streets.along(street, s, before),
        dx = x - q.x,
        dz = z - q.z;
      return (
        Math.abs(dx * q.dz - dz * q.dx) < street.half + FOOTPATH &&
        Math.abs(dx * q.dx + dz * q.dz) < 2.5
      );
    });
  /** A lamp `n` slots along a street, or as near to it as one can stand. */
  function light(street: Street, n: number, side: number, signed: boolean) {
    for (const by of SHIFTS) {
      const s = (n + by) * SLOT,
        first = signed && !by; // these stand wherever the street allows
      if (s < 0 || s > street.length) continue;
      if (atCrossing(street, s, 3.5)) continue;
      streets.along(street, s, foot);
      const off = (street.half + 0.6) * side,
        x = foot.x - foot.dz * off,
        z = foot.z + foot.dx * off;
      if (!isOpen(x, z) || streets.paved(x, z, street, 1)) continue;
      if (!first) {
        // A corner is the kerb of the other street too, crossings and all.
        const on = streets.surfaceAt(x, z);
        if (on?.street && besideCrossing(on.street, x, z)) continue;
        // Entrances and the walks round the sights stay open.
        if (
          inGrounds(x, z, 1.2) ||
          inDistrict(x, z, 1.2) ||
          onLanding(x, z, 1.2) ||
          onWalk(x, z, 0.6)
        )
          continue;
      }
      // Two streets share a corner. One lamp there is enough.
      if (posts.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 49)) return;
      raise(street, n + by, side, first, x, z);
      return;
    }
  }
  function raise(
    street: Street,
    n: number,
    side: number,
    signed: boolean,
    x: number,
    z: number,
  ) {
    const s = n * SLOT;
    // Hang a plate on the first lamp past a junction, then every 144 m.
    const sign =
      signed &&
      foot.y - groundAt(tile, x, z) <= 1.5 &&
      localStreet(street) &&
      (n % 24 === 6 || atCrossing(street, s, 29));
    const a = Math.max(0, s - 5),
      b = Math.min(street.length, s + 5);
    streets.along(street, a, before);
    streets.along(street, b, after);
    posts.push({
      district: sign ? streets.district(x, z) : -1,
      x,
      y: foot.y + 0.14,
      z,
      yaw: Math.atan2(foot.dz * side, -foot.dx * side),
      rise: (side * (before.y - after.y)) / (b - a || 1),
    });
  }
  for (const { street, k } of streets.inTile(key)) {
    if (street.span) continue;
    yield;
    const from = street.s[k],
      to = street.s[k + 1];
    const local = localStreet(street);
    for (let n = Math.ceil(from / SLOT); n * SLOT < to; n++) {
      const extra = n % 3 !== 0;
      if (extra && !local) continue;
      const s = n * SLOT,
        side = Math.floor(n / 6) % 2 ? 1 : -1,
        lamp = n % 6 === 0;
      if (lamp) light(street, n, side, true);
      // Across from the tree that stands halfway to the next pair.
      if (n % 3 === 0) light(street, n, -side, false);
      // Leave both landings open, including the tactile strip.
      if (atCrossing(street, s, 3.5)) continue;
      streets.along(street, s, p);
      const off = (street.half + 2.42) * side,
        x = p.x - p.dz * off,
        z = p.z + p.dx * off;
      const prop = furnitureAt(tile, streets, street, n, p, -side, blocked);
      if (
        prop &&
        !inGrounds(prop.x, prop.z, prop.w / 2) &&
        !inDistrict(prop.x, prop.z, prop.w / 2) &&
        !onLanding(prop.x, prop.z, prop.w / 2) &&
        !furniture.some(
          (q) =>
            (q.x - prop.x) ** 2 + (q.z - prop.z) ** 2 <
            ((q.w + prop.w) / 2 + 0.7) ** 2,
        )
      ) {
        if (prop.kind === "shelter")
          prop.district = streets.district(prop.x, prop.z);
        furniture.push(prop);
      }
      if (lamp) continue;
      if (extra && (n % 3 !== 2 || s < 12 || street.length - s < 12)) continue;
      if (!isOpen(x, z) || streets.paved(x, z, street, 1)) continue;
      const bridge = p.y - groundAt(tile, x, z) > 1.5;
      if (!bridge && street.half < 11) {
        const on = streets.surfaceAt(x, z);
        if (
          !on?.kerb ||
          on.street !== street ||
          on.edge > 0.94 ||
          inDistrict(x, z, 1.2) ||
          inGrounds(x, z, 1.2) ||
          onLanding(x, z, 1.2) ||
          blocked(x, z, 0.5)
        )
          continue;
        const i = Math.round((x - tile.ox) / CELL),
          j = Math.round((z - tile.oz) / CELL);
        const urban =
          i >= 0 &&
          j >= 0 &&
          i <= CELLS &&
          j <= CELLS &&
          tile.cover[coverAt(i, j)] === COVER.urban;
        if (extra && !urban) continue;
        if (hash(street.id, n) > (local && urban ? 0.82 : 0.55)) continue;
        trees.push({
          x,
          y: p.y + 0.14,
          z,
          size: 2.7 + 1 * hash(street.id, n, 5),
          tone: hash(street.id, n, 6),
          wild: false,
        });
      }
    }
  }
  return { trees, posts, furniture };
}
