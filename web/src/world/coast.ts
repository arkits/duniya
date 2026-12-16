import { isOpen } from "./open/geo.ts";
import { SEA_LEVEL } from "../render/atmosphere.ts";
import { ARMOUR_Z, beachHeight } from "../districts/chowpatty.ts";
import { CAUSEWAYS } from "../districts/sealink.ts";
import type { OpenWorld } from "../types/open-world.ts";
import type { Point, XZ } from "../types/vehicles.ts";

/** Where the water's edge districts stand in for the city. */
type Sites = Partial<Record<"sealink" | "chowpatty" | "gateway", any>>;
// World-space openings shared by the rendered promenade and collision geometry.
export const gates = [-168, -84, 84, 168];
export const walls = [
  [-269.5, -172],
  [-164, -88],
  [-80, -9],
  [9, 80],
  [88, 164],
  [172, 269.5],
];
// A car can bump up a kerb (0.2), so it can reach the lamps, carts and benches
// that break. The steps of the shops (0.25) keep it out of the shopfronts.
const KERB = 0.21;
export const bridgeEntry = (x: number, z: number) =>
  x <= -7 && Math.abs(z) <= 9;
export function locationAt(x: number, z: number) {
  if (x >= -13 || isOpen(x, z)) return null;
  if (Math.abs(z) <= 11) return "sealink";
  return z > 0 ? "chowpatty" : "gateway";
}
// `open` (world/open/) answers for everywhere the hand-built places do not.
export function waterfront(
  sites: Sites,
  city: {
    height: (x: number, z: number, r: number) => number;
    clear: (q: { x: number; z: number; y?: number }, r: number) => boolean;
  },
  open: OpenWorld | null = null,
) {
  function height(x: number, z: number, r = 0.19) {
    if (open?.covers(x, z)) return open.height(x, z);
    const site = sites[locationAt(x, z)!];
    if (site) return site.height(x, z);
    if (bridgeEntry(x, z))
      return x <= -8 && sites.sealink ? sites.sealink.height(x, z) : 0;
    return city.height(x, z, r);
  }
  function clear(q: XZ & Partial<Point>, r: number, drive = false) {
    const { x, z } = q;
    if (open?.covers(x, z)) return open.clear(q, r, drive);
    if (x <= -8 && Math.abs(z) <= 11 && sites.sealink)
      return sites.sealink.clear(x, z, r);
    if (x < -12.3) {
      if (drive) return false;
      const site = sites[z > 0 ? "chowpatty" : "gateway"];
      if (!site) return false;
      const gate = gates.some((g) => Math.abs(z - g) < 4 - r);
      if (x > -13 - r) return gate;
      return site.clear(x, z, r);
    }
    if (bridgeEntry(x, z) && Math.abs(z) < 9 - r && sites.sealink) return true;
    return city.clear(q, r) && (!drive || city.height(x, z, r) <= KERB);
  }
  // --- The water -----------------------------------------------------------
  /** Still level of the water drawn over a point, above the ground or not. */
  function plane(x: number, z: number) {
    if (open?.covers(x, z)) return open.lake(x, z) ?? SEA_LEVEL;
    return x < WALL ? SEA_LEVEL : null;
  }
  /** The natural ground: the bed, where there is water. */
  function floor(x: number, z: number) {
    if (open?.covers(x, z)) return open.ground(x, z);
    if (x >= WALL) return height(x, z);
    return bayFloor(x, z, (u, v) => sites.gateway?.height(u, v) ?? -Infinity);
  }
  /** What someone falling through a point lands on, down to the bed. */
  function footing(x: number, z: number, r = 0.19) {
    if (x >= WALL || open?.covers(x, z) || Math.abs(z) <= 11)
      return height(x, z, r);
    return floor(x, z);
  }
  /** Nothing in the way of a swimmer. Says nothing about the depth. */
  function swim(q: XZ & Partial<Point>, r: number) {
    const { x, z } = q;
    if (open?.covers(x, z)) return open.clear(q, r, false, true);
    if (x > WALL - r || x < REACH.x0 || z < REACH.z0 || z > REACH.z1)
      return false;
    // The bridge's piers stand too close together, and its causeway has rock
    // armour down both sides.
    if (Math.abs(z) < (x > ARMOUR.x ? ARMOUR.z : 11) + r) return false;
    return !!sites[z > 0 ? "chowpatty" : "gateway"]?.swim(x, z, r);
  }
  /** The same for a car: out over the beach and the quays and into the water. */
  function ford(q: XZ & Partial<Point>, r: number) {
    const { x, z, y } = q;
    if (open?.covers(x, z)) return open.clear(q, r, true, true);
    if (Math.abs(z) <= 11) return clear(q, r, true);
    // Through the openings in the seawall.
    if (x > -13 - r && x < -11.5)
      return gates.some((g) => Math.abs(z - g) < 4 - r);
    if (x >= -12.3) return clear(q, r, true);
    const site = sites[z > 0 ? "chowpatty" : "gateway"];
    // Not up the steps or back over the edge of the quay.
    if (!site || footing(x, z, 0) > (y ?? Infinity) + 0.45) return false;
    return site.clear(x, z, r) || swim(q, r);
  }
  return { height, clear, plane, floor, footing, swim, ford };
}

const WALL = -13; // the seawall's far side
// As far out as anyone can swim in the bay.
const REACH = { x0: -430, z0: -900, z1: 620 };
const ARMOUR = { x: CAUSEWAYS[0][0] - 6, z: ARMOUR_Z };
/**
 * The bed of the bay west of the Fort. The beach slopes on out from where its
 * sand is drawn. `quay` gives the Gateway's paving, or its water level.
 */
export function bayFloor(
  x: number,
  z: number,
  quay: (x: number, z: number) => number,
) {
  // Sand ripples on a bed nobody drew.
  const deep =
    -6.2 -
    0.5 * Math.sin(x * 0.043 + 1.3 * Math.sin(z * 0.031)) -
    0.12 * Math.sin(x * 0.31 + z * 0.17);
  if (z > 0) {
    if (Math.abs(z) < ARMOUR_Z && x > ARMOUR.x) return SEA_LEVEL - 0.4;
    if (z > 250) return Math.max(-5 - 0.02 * (z - 250), deep);
    const sand = Math.max(beachHeight(x, z), -6),
      out = Math.min(1, Math.max(0, (-92 - x) / 75));
    return sand + (Math.min(sand, deep) - sand) * out;
  }
  if (Math.abs(z) < ARMOUR_Z && x > ARMOUR.x) return SEA_LEVEL - 0.4;
  const top = quay(x, z);
  return top > SEA_LEVEL + 0.05 ? top : Math.max(-5.4, deep);
}
