// Where the hand-built waterfront places stand in the city. Each is modelled
// in its own frame, with the city behind it towards +x and the water towards
// -x. This is how the frames sit on the map. Shared by the bake and the game,
// so it has no three.js or DOM.

/** A place's own axes on the map: turned by `yaw`, then moved to (x, z). */
export interface Frame {
  x: number;
  z: number;
  /** As three's rotation.y. */
  yaw: number;
  cos: number;
  sin: number;
}
type Rect = readonly [x0: number, x1: number, z0: number, z1: number];

const frame = (x: number, z: number, yaw: number): Frame =>
  Object.freeze({ x, z, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) });

export const toMapX = (f: Frame, x: number, z: number) =>
  f.x + x * f.cos + z * f.sin;
export const toMapZ = (f: Frame, x: number, z: number) =>
  f.z - x * f.sin + z * f.cos;
export const toSiteX = (f: Frame, x: number, z: number) =>
  (x - f.x) * f.cos - (z - f.z) * f.sin;
export const toSiteZ = (f: Frame, x: number, z: number) =>
  (x - f.x) * f.sin + (z - f.z) * f.cos;

// The Gateway faces the harbour across Apollo Bunder. Half a turn exactly, so
// that its boxes stay square to the axes.
export const GATEWAY: Frame = Object.freeze({
  x: 318,
  z: 319,
  yaw: Math.PI,
  cos: -1,
  sin: 0,
});
// Girgaum Chowpatty lies along the head of Back Bay and looks south-west.
export const CHOWPATTY = frame(-520, -777.5, (78 * Math.PI) / 180);
// The cable-stayed spans of the sea link, on the straight between Worli and
// Bandra. Its -x runs north.
export const SEA_LINK = frame(-405.6, -3032.8, Math.atan2(-0.97048, -0.24118));

// What each covers, in its own frame: the ground the streamed map leaves to it.
export const GATEWAY_LAND: readonly Rect[] = Object.freeze([
  [-100, -13, -178, -24],
  [-60, -13, -245, -178],
] as Rect[]);
export const CHOWPATTY_LAND: Rect = Object.freeze([-90, 1, 14, 237] as Rect);

/** Water off the Gateway with its jetty and the boats moored along the quay. */
export const GATEWAY_BAY: readonly Rect[] = Object.freeze([
  [-128, -100, -250, -20],
  [-100, -60, -250, -178],
] as Rect[]);

const within = (r: Rect, x: number, z: number) =>
  x > r[0] && x < r[1] && z > r[2] && z < r[3];

/** The place whose ground a point of the map is on. */
export function siteAt(x: number, z: number): "gateway" | "chowpatty" | null {
  // Rule out nearly everywhere first. Both lie in the south.
  if (z < -900 || z > 600 || x < -700 || x > 450) return null;
  if (z > 320) {
    const u = toSiteX(GATEWAY, x, z),
      v = toSiteZ(GATEWAY, x, z);
    for (const r of GATEWAY_LAND) if (within(r, u, v)) return "gateway";
    for (const r of GATEWAY_BAY) if (within(r, u, v)) return "gateway";
  }
  if (
    z < -480 &&
    within(CHOWPATTY_LAND, toSiteX(CHOWPATTY, x, z), toSiteZ(CHOWPATTY, x, z))
  )
    return "chowpatty";
  return null;
}

/** Metres from a point in a place's frame to the edge of one of its rects. */
export const gapTo = ([x0, x1, z0, z1]: Rect, x: number, z: number) =>
  Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

/** How much of a place's own light reaches a point: 1 on its ground. */
const reach = (gap: number, far: number) => {
  const t = Math.max(0, 1 - gap / far);
  return t * t * (3 - 2 * t);
};
/** Where the hand-built waterfronts set the light (render/atmosphere.ts). */
export function siteLight(x: number, z: number) {
  const gap = (f: Frame, r: Rect) =>
    gapTo(r, toSiteX(f, x, z), toSiteZ(f, x, z));
  return {
    /** The beach, where it is evening. */
    night: reach(gap(CHOWPATTY, [-120, -21, 44, 207]), 72),
    bridge: reach(gap(SEA_LINK, [-775, -40, -11, 11]), 60),
    harbour: reach(gap(GATEWAY, [-128, -30, -230, -40]), 56),
  };
}

/** What the wrapped place must answer for, on its own axes. */
interface Grounds {
  height(x: number, z: number): number;
  clear(x: number, z: number, r?: number): boolean;
  swim?(x: number, z: number, r?: number): boolean;
  waterLevel?(x: number, z: number): number;
  splash?(x: number, z: number, scale: number): unknown;
  feedPigeons?(x: number, z: number): void;
  reflectVisitor?(x: number, y: number, z: number, height: number): void;
  footfall?(
    walker: any,
    side: number,
    x: number,
    z: number,
    yaw: number,
    scale: number,
  ): void;
  update(dt: number, time: number, player?: any): void;
  spawn: { x: number; z: number; yaw: number };
}

/**
 * A hand-built place as the rest of the city meets it: the same answers to
 * points of the map. `local` is the place on its own axes, for laying it out.
 */
export function onMap<P extends Grounds>(frame: Frame, local: P) {
  const u = (x: number, z: number) => toSiteX(frame, x, z),
    v = (x: number, z: number) => toSiteZ(frame, x, z),
    { spawn } = local;
  return {
    ...local,
    frame,
    local,
    height: (x: number, z: number) => local.height(u(x, z), v(x, z)),
    clear: (x: number, z: number, r?: number) =>
      local.clear(u(x, z), v(x, z), r),
    swim: (x: number, z: number, r?: number) =>
      local.swim!(u(x, z), v(x, z), r),
    waterLevel: (x: number, z: number) =>
      local.waterLevel?.(u(x, z), v(x, z)) ?? -Infinity,
    splash: (x: number, z: number, scale: number) =>
      local.splash?.(u(x, z), v(x, z), scale),
    feedPigeons: (x: number, z: number) =>
      local.feedPigeons?.(u(x, z), v(x, z)),
    reflectVisitor: (x: number, y: number, z: number, height: number) =>
      local.reflectVisitor?.(u(x, z), y, v(x, z), height),
    footfall: (
      walker: any,
      side: number,
      x: number,
      z: number,
      yaw: number,
      scale: number,
    ) =>
      local.footfall?.(walker, side, u(x, z), v(x, z), yaw - frame.yaw, scale),
    update: (dt: number, time: number, at?: { x: number; z: number }) =>
      local.update(dt, time, at && { x: u(at.x, at.z), z: v(at.x, at.z) }),
    spawn: {
      x: toMapX(frame, spawn.x, spawn.z),
      z: toMapZ(frame, spawn.x, spawn.z),
      yaw: spawn.yaw + frame.yaw,
    },
  };
}
