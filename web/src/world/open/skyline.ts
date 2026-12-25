// The skyline is planned once per tile, before either level of detail is
// drawn. Use the baked plots, not the set of neighbours currently loaded.
import { CELL, COVER, FOOTPATH, STYLE, TILE, isOpen } from "./geo.ts";
import { onForecourt } from "./petrol.ts";
import { inStore } from "./gun-stores.ts";
import { inGrounds } from "./landmarks.ts";
import { inDistrict } from "./district-layout.ts";
import { hash } from "./scatter.ts";
import { coverAt, groundAt, heightAt } from "./tile.ts";
import { corridors } from "./transmission.ts";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import type { Box, Streets, Tile } from "../../types/open-world.ts";
import type { XZ } from "../../types/vehicles.ts";

const distance = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
const roll = (p: XZ, salt: number) =>
  hash(Math.round(p.x * 10), Math.round(p.z * 10), salt);

function frame(x: number, y: number, z: number, yaw: number) {
  return { x, y, z, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
}
function shift(p: ReturnType<typeof frame>, u: number, v: number) {
  return {
    ...p,
    x: p.x + u * p.cos + v * p.sin,
    z: p.z - u * p.sin + v * p.cos,
  };
}
const lines = corridors.map((line) =>
  line.map(([x, y, z], i) => {
    const a = line[Math.max(0, i - 1)],
      b = line[Math.min(line.length - 1, i + 1)];
    // Crossarms run along local X, the line follows local Z.
    return frame(x, y, z, Math.atan2(b[0] - a[0], b[2] - a[2]));
  }),
);
const pylons = lines.flatMap((line) =>
  line.map((p, i) => ({ ...p, next: line[i + 1] })),
);

function atStreet(b: Box, streets: Streets) {
  // Only use a roof with its front actually facing the road.
  const p = shift(b, 0, b.d / 2 + 8);
  return streets.paved(p.x, p.z);
}

// Include the frame, lamps, catwalks and concrete feet in the ground
// projection. Both placement paths keep this box inside the owning tile.
function dryFootprint(tile: Tile, p: ReturnType<typeof frame>, width: number) {
  const c = Math.abs(p.cos),
    s = Math.abs(p.sin);
  const half = width / 2 + 0.16,
    depth = 1.34;
  const dx = c * half + s * depth,
    dz = s * half + c * depth;
  const x0 = p.x - dx,
    x1 = p.x + dx,
    z0 = p.z - dz,
    z1 = p.z + dz;
  // The rendered lake rectangles can extend beyond the nearest cover sample.
  if (
    tile.lakes.some((l) => x0 <= l.x1 && x1 >= l.x0 && z0 <= l.z1 && z1 >= l.z0)
  )
    return false;
  const endX = Math.ceil((x1 - tile.ox) / CELL),
    endZ = Math.ceil((z1 - tile.oz) / CELL);
  for (let j = Math.floor((z0 - tile.oz) / CELL); j <= endZ; j++)
    for (let i = Math.floor((x0 - tile.ox) / CELL); i <= endX; i++) {
      const land = tile.cover[coverAt(i, j)];
      if (
        land === COVER.sea ||
        land === COVER.lake ||
        tile.heights[heightAt(i, j)] <= SEA_LEVEL
      )
        return false;
    }
  return true;
}

export function skyline(tile: Tile, streets: Streets) {
  const inside = (p: XZ, margin = 0) =>
    p.x >= tile.ox + margin &&
    p.z >= tile.oz + margin &&
    p.x < tile.ox + TILE - margin &&
    p.z < tile.oz + TILE - margin;
  const towers = pylons.filter((p) => inside(p));
  const spans = pylons.filter((p) => p.next && inside(p, -220));
  function beneathLines(p: XZ) {
    return spans.some((t) => {
      const dx = t.next.x - t.x,
        dz = t.next.z - t.z;
      const f = Math.min(
        1,
        Math.max(
          0,
          ((p.x - t.x) * dx + (p.z - t.z) * dz) / (dx * dx + dz * dz),
        ),
      );
      return Math.hypot(p.x - t.x - dx * f, p.z - t.z - dz * f) < 20;
    });
  }
  const solids: Box[] = towers.map((p) => ({ ...p, w: 5.8, d: 5.8, h: 42 }));
  const sites = new Set<Box>();
  /** Buildings with a hoarding on the roof. */
  const crowned = new Set<Box>();
  const boards: (ReturnType<typeof frame> & {
    width: number;
    lift: number;
    ad: number;
    roof: boolean;
  })[] = [];
  const spaced = (p: XZ, r: number) => boards.every((q) => distance(p, q) > r);
  function board(
    p: ReturnType<typeof frame>,
    width: number,
    lift: number,
    roof: boolean,
  ) {
    if (!dryFootprint(tile, p, width)) return false;
    let ad = Math.floor(roll(p, 456) * 12);
    for (
      let i = 0;
      i < 12 && boards.some((q) => q.ad === ad && distance(q, p) < 225);
      i++
    )
      ad = (ad + 5) % 12;
    boards.push({ ...p, width, lift, roof, ad });
    if (!roof)
      for (const s of [-1, 1]) {
        const foot = shift(p, s * width * 0.31, 0);
        solids.push({ ...foot, y: p.y - 1.5, w: 1.35, d: 1.75, h: lift + 1.5 });
      }
    else
      for (const s of [-1, 1])
        solids.push({
          ...shift(p, s * width * 0.31, 0),
          w: 0.52,
          d: 0.72,
          h: lift,
        });
    solids.push({
      ...p,
      y: p.y + lift,
      w: width,
      d: 0.68,
      h: width * 0.59,
      overhead: true,
    });
    return true;
  }
  // Tall, two-sided displays angled across the verge for both directions of
  // travel. Reserve the full panel width, beyond the walking lane. The inset
  // also keeps buildings from adjacent tiles out of the clearance check.
  function verge(p: ReturnType<typeof frame>, width: number) {
    if (
      !inside(p, 41) ||
      (tile.petrol && onForecourt(tile.petrol, p.x, p.z, width / 2 + 2)) ||
      inStore(p.x, p.z, width / 2 + 2) ||
      !spaced(p, 88) ||
      !isOpen(p.x, p.z) ||
      inDistrict(p.x, p.z, 14) ||
      inGrounds(p.x, p.z, 14) ||
      towers.some((t) => distance(p, t) < 18)
    )
      return false;
    const y = groundAt(tile, p.x, p.z);
    if (y < 0 || Math.abs(p.y - y) > 2) return false;
    for (let i = -5; i <= 5; i++) {
      const a = shift(p, (width * i) / 10, 0);
      const land =
        tile.cover[
          coverAt(
            Math.round((a.x - tile.ox) / CELL),
            Math.round((a.z - tile.oz) / CELL),
          )
        ];
      if (
        !isOpen(a.x, a.z) ||
        (land !== COVER.urban &&
          (i === 0 || (land !== COVER.park && land !== COVER.forest))) ||
        streets.paved(a.x, a.z, null, FOOTPATH + 2.1) ||
        Math.abs(groundAt(tile, a.x, a.z) - y) > 1
      )
        return false;
    }
    for (const b of tile.buildings) {
      const x = p.x - b.x,
        z = p.z - b.z;
      if (Math.abs(x) > 43 || Math.abs(z) > 43) continue;
      const c = Math.abs(b.cos * p.cos + b.sin * p.sin),
        s = Math.abs(b.cos * p.sin - b.sin * p.cos);
      if (
        Math.abs(x * p.cos - z * p.sin) <
          (width + b.w * c + b.d * s) / 2 + 1.5 &&
        Math.abs(x * p.sin + z * p.cos) < (b.w * s + b.d * c) / 2 + 2 &&
        Math.abs(x * b.cos - z * b.sin) < (b.w + width * c) / 2 + 2 &&
        Math.abs(x * b.sin + z * b.cos) < (b.d + width * s) / 2 + 2
      )
        return false;
    }
    return board({ ...p, y }, width, 5.8 + roll(p, 72) * 2.8, false);
  }
  for (const { street, k } of streets.inTile(tile.tx + "_" + tile.tz)) {
    const step = [32, 18, 12][street.class];
    for (
      let n = Math.ceil(street.s[k] / step);
      n * step < street.s[k + 1];
      n++
    ) {
      const p = streets.along(street, n * step);
      const width = 14 + street.class * 1.5 + hash(street.id, n, 39) * 3;
      const sign = hash(street.id, n, 42) < 0.5 ? 1 : -1;
      // Try a shallower angle on narrow verges.
      for (const turn of [0.57, 1.05]) {
        if (
          [sign, -sign].some((side) => {
            const off =
              side *
              (street.half + FOOTPATH + width * Math.cos(turn) * 0.5 + 2.7);
            const yaw = Math.atan2(p.dx, p.dz) + side * turn;
            return verge(
              frame(p.x - p.dz * off, p.y, p.z + p.dx * off, yaw),
              width,
            );
          })
        )
          break;
      }
    }
  }
  for (const b of tile.buildings) {
    if (b.w < 12 || inGrounds(b.x, b.z, 2) || inDistrict(b.x, b.z, 2)) continue;
    if (
      b.w >= 14 &&
      b.h >= 17 &&
      (b.style === STYLE.tower || b.style === STYLE.flats) &&
      roll(b, 84) < (b.style === STYLE.tower ? 0.094 : 0.018) &&
      sites.size < 5 &&
      [...sites].every((q) => distance(b, q) > 82)
    ) {
      sites.add(b);
      continue;
    }
    if (
      b.h > 25 ||
      b.style === STYLE.bungalow ||
      roll(b, 35) > 0.65 ||
      !inside(b, 24) ||
      !spaced(b, 87) ||
      !atStreet(b, streets)
    )
      continue;
    const width = Math.min(b.w - 0.6, 14 + roll(b, 789) * 7);
    // Draw the legs in front of the stairwell, with a slight turn toward traffic.
    const p = shift(b, 0, b.d * 0.19);
    if (beneathLines(p)) continue;
    const yaw =
      b.yaw + (b.tint % 2 ? 1 : -1) * Math.min(0.66, (b.d * 0.54) / width);
    board(frame(p.x, b.y + b.h, p.z, yaw), width, 3.3, true);
    crowned.add(b);
  }
  return { boards, sites, crowned, towers, solids };
}
