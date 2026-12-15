// Trees and street lamps for a tile, derived from the land cover and the
// streets so they cost nothing in the download. Plain data, no three.js; the
// same tile always gives the same trees.
import { CELL, CELLS, COVER, isOpen } from "./geo.js";
import { coverAt, groundAt } from "./tile.js";

export const LAMPS = 36; // metres between street lamps, on alternate sides

export function hash(a, b, salt = 0) {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ salt;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const DENSITY = {
  [COVER.forest]: 0.6,
  [COVER.park]: 0.2,
  [COVER.urban]: 0.06,
  [COVER.mangrove]: 0.22,
};

/**
 * @param {(x, z, margin) => boolean} blocked true inside a building
 * @returns {{ trees: object[], posts: object[] }} trees have { x, y, z, size,
 *   tone, wild }; posts have { x, y, z, yaw }, facing the carriageway
 */
export function scatter(tile, streets, key, blocked) {
  const trees = [],
    posts = [];
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const cover = tile.cover[coverAt(i, j)],
        gi = tile.tx * CELLS + i,
        gj = tile.tz * CELLS + j;
      if (hash(gi, gj) > (DENSITY[cover] ?? 0)) continue;
      const x = tile.ox + (i + 0.15 + 0.7 * hash(gi, gj, 1)) * CELL,
        z = tile.oz + (j + 0.15 + 0.7 * hash(gi, gj, 2)) * CELL;
      if (!isOpen(x, z) || streets.surfaceAt(x, z) || blocked(x, z, 2.6))
        continue;
      const y = groundAt(tile, x, z);
      if (y < -0.5) continue;
      const wild = cover === COVER.forest;
      trees.push({
        x,
        y,
        z,
        size:
          cover === COVER.mangrove
            ? 1.5 + hash(gi, gj, 3)
            : 2.6 + 1.7 * hash(gi, gj, 3),
        tone: hash(gi, gj, 4),
        wild,
      });
    }
  const p = {};
  for (const { street, k } of streets.inTile(key)) {
    const from = street.s[k],
      to = street.s[k + 1];
    for (let n = Math.ceil(from / (LAMPS / 2)); n * (LAMPS / 2) < to; n++) {
      streets.along(street, n * (LAMPS / 2), p);
      const side = (n >> 1) % 2 ? 1 : -1,
        lamp = n % 2 === 0,
        off = (street.half + (lamp ? 0.6 : 1.9)) * side,
        x = p.x - p.dz * off,
        z = p.z + p.dx * off;
      if (!isOpen(x, z) || streets.paved(x, z, street, 1)) continue;
      const bridge = p.y - groundAt(tile, x, z) > 1.5;
      if (lamp)
        posts.push({
          x,
          y: p.y + 0.14,
          z,
          yaw: Math.atan2(p.dz * side, -p.dx * side),
        });
      else if (!bridge && hash(street.id, n) < 0.55 && street.half < 11)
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
  return { trees, posts };
}
