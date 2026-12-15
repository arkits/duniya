import { isOpen } from "./open/geo.ts";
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
  return { height, clear };
}
