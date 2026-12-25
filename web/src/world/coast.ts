// Where a person, a car or a swimmer may go, and how high the ground is: asks
// the Fort, the hand-built waterfronts (sites.ts) and the streamed map, each
// for its own ground.
import { SEA_LEVEL } from "../render/atmosphere.ts";
import { WALL_FACE, armourHeight, onArmour } from "../districts/seawall.ts";
import { DECK, DECK_HALF } from "../districts/sealink.ts";
import { GATEWAY, SEA_LINK, siteAt, toSiteX, toSiteZ } from "./sites.ts";
import type { OpenWorld } from "../types/open-world.ts";
import type { Point, XZ } from "../types/vehicles.ts";

/** A waterfront that answers for its own ground, in points of the map. */
interface Waterfront {
  height(x: number, z: number): number;
  clear(x: number, z: number, r?: number): boolean;
  swim(x: number, z: number, r?: number): boolean;
}
type Sites = Partial<Record<"chowpatty" | "gateway", Waterfront>>;

// A car can bump up a kerb (0.2), so it can reach the lamps, carts and benches
// that break. The steps of the shops (0.25) keep it out of the shopfronts.
const KERB = 0.21;
const WALL = -13; // the Fort's seawall
const WADE = 0.45; // deepest water to stand in
const BED = -2.6; // under the jetty and the boats

/** The hand-built place a point is in, the deck of the sea link included. */
export function locationAt(x: number, z: number) {
  const site = siteAt(x, z);
  if (site || z > -2900 || z < -3900) return site;
  const u = toSiteX(SEA_LINK, x, z);
  return u > DECK.x0 &&
    u < DECK.x1 &&
    Math.abs(toSiteZ(SEA_LINK, x, z)) < DECK_HALF
    ? "sealink"
    : null;
}
// `open` (world/open/) answers for everywhere the hand-built places do not.
export function waterfront(
  sites: Sites,
  city: {
    height: (x: number, z: number, r: number, feet?: number) => number;
    clear: (q: { x: number; z: number; y?: number }, r: number) => boolean;
  },
  open: OpenWorld | null = null,
) {
  const at = (x: number, z: number) => {
    const key = siteAt(x, z);
    return key && sites[key];
  };
  // `feet` picks between a footbridge and the ground under it. A radius of 0 is
  // a boot, which finds the treads of its steps.
  function height(x: number, z: number, r = 0.19, feet?: number) {
    const site = at(x, z);
    if (site) return site.height(x, z);
    if (onArmour(x, z)) return armourHeight(x);
    if (open?.covers(x, z)) return open.height(x, z, feet, r === 0);
    return city.height(x, z, r, feet);
  }
  /** The railings of a waterfront, for someone on the street beside it. */
  function fenced(x: number, z: number, r: number) {
    const u = toSiteX(GATEWAY, x, z),
      v = toSiteZ(GATEWAY, x, z);
    return (
      u > -101 - r &&
      u < -12 + r &&
      v > -246 - r &&
      v < -23 + r &&
      !!sites.gateway &&
      !sites.gateway.swim(x, z, r)
    );
  }
  function clear(q: XZ & Partial<Point>, r: number, drive = false) {
    const { x, z } = q,
      site = at(x, z);
    if (site) return !drive && site.clear(x, z, r);
    if (onArmour(x, z))
      return !drive && x < -WALL_FACE - r && armourHeight(x) > SEA_LEVEL - WADE;
    if (open?.covers(x, z)) return open.clear(q, r, drive) && !fenced(x, z, r);
    return city.clear(q, r) && (!drive || city.height(x, z, r) <= KERB);
  }
  // --- The water -----------------------------------------------------------
  /** Still level of the water drawn over a point, above the ground or not. */
  function plane(x: number, z: number) {
    if (siteAt(x, z)) return SEA_LEVEL;
    if (open?.covers(x, z)) return open.lake(x, z) ?? SEA_LEVEL;
    return x < WALL ? SEA_LEVEL : null;
  }
  /** The natural ground: the bed, where there is water. */
  function floor(x: number, z: number) {
    const key = siteAt(x, z);
    if (key) {
      const top = height(x, z);
      if (key === "chowpatty" || top > SEA_LEVEL + 0.05) return top;
      return Math.min(BED, open?.ground(x, z) ?? BED);
    }
    if (onArmour(x, z)) return armourHeight(x);
    return open?.covers(x, z) ? open.ground(x, z) : height(x, z);
  }
  /** What someone falling through a point lands on, down to the bed. */
  const footing = (x: number, z: number, r = 0.19, feet?: number) =>
    siteAt(x, z) ? floor(x, z) : height(x, z, r, feet);
  /** Nothing in the way of a swimmer. Says nothing about the depth. */
  function swim(q: XZ & Partial<Point>, r: number) {
    const { x, z } = q,
      site = at(x, z);
    if (site) return site.swim(x, z, r);
    if (onArmour(x, z)) return x < -WALL_FACE - r;
    return (
      !!open?.covers(x, z) && open.clear(q, r, false, true) && !fenced(x, z, r)
    );
  }
  /** The same for a car: out over the beach and the quays and into the water. */
  function ford(q: XZ & Partial<Point>, r: number) {
    const { x, z, y } = q,
      site = at(x, z);
    if (site)
      // Not up the steps or back over the edge of the quay.
      return (
        footing(x, z, 0) <= (y ?? Infinity) + 0.45 &&
        (site.clear(x, z, r) || swim(q, r))
      );
    if (onArmour(x, z)) return false;
    if (open?.covers(x, z))
      return open.clear(q, r, true, true) && !fenced(x, z, r);
    return clear(q, r, true);
  }
  return { height, clear, plane, floor, footing, swim, ford };
}
