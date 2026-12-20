// Stable patches along the gutter, sampled only on streets near the player.
// A slot belongs to the segment containing its centre, even across tile seams.
import { HALF } from "./fort-plan.ts";
import { airportDistance } from "./open/airport-layout.ts";
import { districts, juhu } from "./open/district-layout.ts";
import { isOpen, TILE, tileKey } from "./open/geo.ts";
import { LANDMARKS } from "./open/landmarks.ts";
import { hash } from "./open/scatter.ts";
import { atCrossing, atGrade } from "./open/streets.ts";
import { roadWearAt } from "./road-bumps.ts";
import { CHOWPATTY, GATEWAY, toMapX, toMapZ, type Frame } from "./sites.ts";
import type { Streets } from "../types/open-world.ts";
import type { Segment, Street } from "../types/streets.ts";
import type { XZ } from "../types/vehicles.ts";

export const alley = districts.find((s) => s.id === "dharavi")!;
const visitors = [
  { x: toMapX(GATEWAY, -65, -125), z: toMapZ(GATEWAY, -65, -125) },
  { x: toMapX(CHOWPATTY, -18, 125), z: toMapZ(CHOWPATTY, -18, 125) },
  juhu,
  ...LANDMARKS.filter((s) =>
    ["basilica", "hajiAli", "pagoda", "planetarium", "kanheri"].includes(s.id),
  ).map((s) => s.sight),
];
const influence = (x: number, z: number, p: XZ, radius: number) =>
  Math.max(0, 1 - ((x - p.x) ** 2 + (z - p.z) ** 2) / radius ** 2);

// The beach and market fronts have more passing trade than their surrounding
// neighbourhood. Keep the airport and major through routes relatively clear.
export function litterDensity(places: Streets["places"], x: number, z: number) {
  if (airportDistance(x, z) > -25) return 0.04;
  let traffic =
    Math.max(0, 1 - Math.abs(x) / 55) *
    Math.max(0, 1 - Math.max(0, Math.abs(z) - 170) / 70);
  for (const p of visitors)
    traffic = Math.max(traffic, influence(x, z, p, 210));
  const wear = Math.max(roadWearAt(places, x, z), influence(x, z, alley, 265));
  return Math.max(0.1 + 0.85 * wear, 0.75 * traffic);
}

// 0..15 are cells in litter.webp, followed by solid, life-sized props.
// Skip the devotional poster. Paper scraps and foil occur more than full bags.
export const BOTTLE = 16,
  CUP = 17,
  CAN = 18,
  SACK = 19;
const loose = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15];
const scraps = [...loose, 12, 13, 14, BOTTLE, CUP, CAN];
const takeaway = [0, 1, 2, 3, 6, 10, 11, 13, 14, 15, BOTTLE, CUP, CUP, CAN];
const spacing = 2.5; // metres between potential patches on each side
export interface LitterPiece extends XZ {
  kind: number;
  yaw: number;
  size: number;
  street: Street | null;
  paving?: number;
}

export function scatterLitter(
  streets: Streets,
  at: XZ,
  radius: number,
  put: (p: LitterPiece) => void,
) {
  const near = (x: number, z: number, r: number) =>
    (x - at.x) ** 2 + (z - at.z) ** 2 <= r * r;
  function patch(
    id: number,
    slot: number,
    x: number,
    z: number,
    dx: number,
    dz: number,
    density: number,
    street: Street | null,
    food: boolean,
    paving?: number,
  ) {
    const rnd = (i: number) => hash(id, slot, Math.imul(i, 0x9e3779b9));
    // Loose scraps between the wheels, past the parked cars. Keep some
    // of these on even the best maintained routes.
    if (street && rnd(5) < 0.39 + 0.61 * density) {
      const half = street.fort ? HALF : street.half;
      const n = 2 + Math.floor(rnd(6) * (5 + 3 * density));
      for (let i = 0; i < n; i++) {
        const k = 256 + 5 * i;
        const side = half * (0.25 + 0.75 * rnd(k)),
          along = 2 * spacing * (rnd(k + 1) - 0.5);
        const u = x + dx * along - dz * side,
          v = z + dz * along + dx * side;
        if (near(u, v, radius) && (street.fort || isOpen(u, v)))
          put({
            x: u,
            z: v,
            kind: loose[Math.floor(rnd(k + 2) * loose.length)],
            street,
            yaw: rnd(k + 3) * Math.PI * 2,
            size: 0.92 + 0.58 * rnd(k + 4),
          });
      }
    }
    if (rnd(1) > 0.14 + 0.86 * density) return;
    const large = !food && density > 0.48 && rnd(2) < 0.22 * density;
    const count = large ? 28 : 5 + Math.floor(rnd(3) * (8 + 12 * density));
    const kinds = food ? takeaway : scraps;
    for (let i = 0; i < count; i++) {
      const k = 10 + i * 6;
      // Larger piles get extra scraps without multiplying the solid props.
      const mix = i < 9 ? kinds : loose;
      const kind =
        large && (i === 0 || (i === 1 && rnd(k) < 0.55))
          ? SACK
          : mix[Math.floor(rnd(k) * mix.length)];
      const along =
        kind === SACK
          ? i * 0.51 + rnd(7) * 1.7 - 0.85
          : (rnd(k + 1) - 0.5) * (large ? 2.4 : 4);
      // Some loose pieces have blown out of the gutter into the lanes.
      const across =
        kind === SACK
          ? 0.31 + 0.23 * rnd(k + 1)
          : 0.18 + rnd(k + 2) ** 2 * (street ? 4.9 : food ? 3.5 : 2.2);
      const u = x + dx * along - dz * across,
        v = z + dz * along + dx * across;
      if (!near(u, v, radius) || (street && !street.fort && !isOpen(u, v)))
        continue;
      put({
        x: u,
        z: v,
        kind,
        street,
        paving,
        yaw: rnd(k + 3) * 2 * Math.PI,
        size: 0.76 + rnd(k + 4) * 0.55,
      });
    }
  }
  function segment({ street: s, k }: Segment) {
    if (s.span || !atGrade(s) || !near(s.x[k], s.z[k], radius + 30)) return;
    const half = s.fort ? HALF : s.half;
    for (
      let slot = Math.ceil(s.s[k] / spacing);
      slot * spacing < s.s[k + 1];
      slot++
    ) {
      const t = slot * spacing;
      if (t < 10 || t > s.length - 10 || atCrossing(s, t, 3)) continue;
      const { x, z, dx, dz } = streets.along(s, t);
      if (!near(x, z, radius + half + 2)) continue;
      // The fruit carts line both sides of the central market avenue.
      const market = s.fort && x === 72 && Math.abs(dz) > 0.99;
      const density = market
        ? 0.65
        : litterDensity(streets.places, x, z) *
          (s.fort ? 1 : [1, 0.83, 0.4][s.class]);
      for (const side of [-1, 1])
        patch(
          s.id,
          side * slot,
          x + dz * half * side,
          z - dx * half * side,
          dx * side,
          dz * side,
          density,
          s,
          market,
        );
    }
  }
  const reach = radius + 30;
  for (let i = Math.floor((at.x - reach) / TILE); i * TILE <= at.x + reach; i++)
    for (
      let j = Math.floor((at.z - reach) / TILE);
      j * TILE <= at.z + reach;
      j++
    ) {
      const key = tileKey(i, j);
      for (const p of streets.inTile(key)) segment(p);
      for (const p of streets.fortIn(key)) segment(p);
    }
  // Hand-built lanes and the food-cart rows on the promenades.
  function row(
    id: number,
    f: Frame,
    u: number,
    start: number,
    end: number,
    side: number,
    density = f === alley ? 0.98 : 0.74,
  ) {
    if (
      !near(
        f.x,
        f.z,
        radius + Math.max(Math.abs(start), Math.abs(end)) + Math.abs(u) + 4,
      )
    )
      return;
    for (let v = start; v <= end; v += 2) {
      const x = toMapX(f, u, v),
        z = toMapZ(f, u, v);
      if (near(x, z, radius + 5))
        patch(
          -id,
          v,
          x,
          z,
          side * f.sin,
          side * f.cos,
          density,
          null,
          f !== alley,
          f === alley ? alley.y - 0.0315 : undefined,
        );
    }
  }
  row(1, alley, -2.48, -21, 21, -1);
  row(2, alley, 2.48, -19, 22, 1);
  row(3, juhu, 3, -34, 34, 1);
  row(4, CHOWPATTY, -21, 25, 221, -1);
  row(5, CHOWPATTY, -12, 22, 226, -1);
  row(6, GATEWAY, -98, -138, -32, -1);
  row(7, GATEWAY, -83, -126, -78, 1);
  row(8, GATEWAY, -55, -147, -64, -1);
  // The crowds spill off the paved stall rows onto the sand and plaza.
  row(9, CHOWPATTY, -21.4, 25, 221, 1, 0.42);
  row(10, juhu, -3, -34, 34, 1, 0.42);
  row(11, GATEWAY, -91, -134, -60, 1, 0.46);
}
