// The roofs of the baked buildings, as details.ts and mesh.ts draw them.
import { STYLE } from "./geo.ts";
import { hash } from "./scatter.ts";
import { fitter, type Roof } from "../roofs.ts";
import type { Box, Tile } from "../../types/open-world.ts";

export const rollOf = (b: Box) => (k: number) =>
  hash(Math.round(b.x * 10), Math.round(b.z * 10), k);

/** Whether a building has a tiled roof in place of a terrace. */
export function hipped(b: Box, tile: Tile) {
  if (b.style! > STYLE.flats || b.h > 20 || tile.skyline?.crowned.has(b))
    return false;
  const t = rollOf(b)(77);
  return t < (b.style === STYLE.heritage ? 0.42 : b.h < 14 ? 0.24 : 0);
}

/** The head of the stairs on a terrace, or the lift room of a tall tower. */
export function stairHead(b: Box) {
  if (b.style === STYLE.tower)
    return b.h > 34
      ? { u: 0, v: 0, w: b.w * 0.6, d: b.d * 0.6, h: 4 + (6 * b.tint!) / 255 }
      : null;
  const s = b.tint! % 2 ? 1 : -1;
  return { u: b.w * 0.24 * s, v: -b.d * 0.2, w: 3.4, d: 4, h: 2.7 };
}
/** The wall round a terrace, in metres above the building. */
export const parapetOf = (b: Box) => 0.7 + 0.45 * rollOf(b)(60);
/** The sheet on posts that some terraces have. */
export function rainSheet(b: Box) {
  if (rollOf(b)(64) >= 0.42) return null;
  return {
    u: (b.tint! % 2 ? 1 : -1) * b.w * 0.22,
    v: b.d * 0.24,
    long: Math.min(5.4, b.w * 0.36),
    deep: Math.min(4, b.d * 0.3),
  };
}
/** Water tanks, the second on larger houses only. */
export function tanksOf(b: Box) {
  const side = b.tint! % 2 ? 1 : -1,
    u = -side * b.w * 0.22,
    v = b.d * 0.22;
  return b.w > 17 ? [u, u - side * 2.1].map((x) => ({ u: x, v })) : [{ u, v }];
}

const SLAB = 0.15; // m, the finish of a terrace
const pitched = (b: Box, rise: number): Roof => {
  const { fittings, put } = fitter(b, b.y + b.h);
  put(0, 0, b.w * 0.6, b.d * 0.6, rise);
  return { y: b.y + b.h + 0.15, flat: false, fittings };
};

const known = new WeakMap<Box, Roof>();
export function roofOf(b: Box): Roof {
  let roof = known.get(b);
  if (!roof) known.set(b, (roof = survey(b, b.tile!)));
  return roof;
}
function survey(b: Box, tile: Tile): Roof {
  const { w, d, h, style } = b,
    top = b.y + h;
  if (style === STYLE.bungalow) return pitched(b, 1.4);
  if (style === STYLE.shed) return pitched(b, 1.6);
  // Loose sheets, and the bristling columns of an unfinished frame.
  if (style === STYLE.shanty) return pitched(b, 0.3);
  if (tile.skyline?.sites.has(b)) return pitched(b, 2.3);
  if (hipped(b, tile)) return pitched(b, 1 + 0.09 * Math.min(w, d));
  const head = stairHead(b);
  if (style === STYLE.tower) {
    const { fittings, put } = fitter(b, top);
    if (head) put(head.u, head.v, head.w, head.d, head.h, -0.3, true);
    return { y: top, flat: true, fittings };
  }
  const { fittings, put, parapet } = fitter(b, top);
  parapet(w + 0.04, d + 0.04, parapetOf(b));
  if (head) put(head.u, head.v, head.w, head.d, head.h);
  // A hoarding stands where these would.
  if (!tile.skyline?.crowned.has(b)) {
    const sheet = rainSheet(b);
    if (sheet)
      put(sheet.u, sheet.v, sheet.long + 0.3, sheet.deep + 0.4, 2.5, 2.1);
  }
  tanksOf(b).forEach(({ u, v }, i) =>
    i ? put(u, v, 1.3, 1.3, 1.46) : put(u, v, 1.93, 1.93, 1.95),
  );
  return { y: top + SLAB, flat: true, fittings };
}
