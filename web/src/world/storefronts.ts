// What stands at street level: which shop a point on a wall belongs to. The
// Fort's shops are noted as they are built. The streamed city paints its
// shops in a shader (world/open/mesh.ts). How it lays them out is written
// here twice, side by side: SHOP_BAYS for the shader and cityFront() for
// everything else. storefronts.test.mjs runs one against the other.
//
//   const fronts = createFronts();
//   fronts.add(a, b, yaw, u, shop)   while the Fort is built
//   fronts.at(point)                 the shop there, or null
//   cityFront(building, point)       the same for a building of the open map
//   SHOP_BAYS                        GLSL: oBays, oStorey, oShop, oTint
//   washOf(tint)                     what oTint() wants to know

import { Color } from "three";
import { STYLE } from "./open/geo.ts";
import type { Box } from "../types/open-world.ts";
import type { Point } from "../types/vehicles.ts";

export type Trade =
  | "chai"
  | "fruit"
  | "chemist"
  | "repair"
  | "cloth"
  | "books"
  | "grocer"
  | "flowers"
  | "shutter"
  | "glass";
export interface Front {
  trade: Trade;
  key: string; // tells one shop from the next
  x: number; // the middle of its opening, on the wall
  z: number;
  half: number; // m from there to either side
  paint: Color | null; // of a shutter
}

// The order of the sheet /shops/frontages.webp.
const SHEET: Trade[] = [
  "chai",
  "fruit",
  "chemist",
  "repair",
  "cloth",
  "books",
  "grocer",
  "flowers",
  "shutter",
  "shutter",
  "glass",
  "shutter",
];
// Two closed shops in each set. Match fragments to the painted door.
const SHUTTERS = [
  0x274c40, 0xa65523, 0x812457, 0x255686, 0x427a79, 0xbba489, 0x27394d,
  0x687075,
];
const BAY = 4.8, // m, about
  STOREY = 3.5, // m, unless the building is lower
  EAVES = 0.15; // m, what then stays above the shops
// Coprime steps along the sheet vary the order without repeats on a frontage.
const STEPS = [1, 3, 7, 9];
const SHOPS = 10, // at the start of the sheet
  PANE = 10, // on it
  SHUTTER = 11;
// The paint on a building: a cosine each for red, green and blue.
const WASH = [
  [0.95, 1, 0.02],
  [0.9, 1.3, 0.12],
  [0.8, 1.7, 0.28],
];

const f = (v: number) => (Number.isInteger(v) ? `${v}.` : `${v}`);
export const SHOP_BAYS = /* glsl */ `
float oBays(float wide){return max(1.,floor(wide/${f(BAY)}+.5));}
float oStorey(float height){return min(${f(STOREY)},height-${f(EAVES)});}
// The shop at bay (0 to bays) of a wall facing \`side\`, as its place on the
// sheet; -1 where the wall is plain.
float oShop(float style,float seed,float bay,float bays,vec3 side){
  float tint=floor(seed*255.+.5);
  float stride=seed<.25?${f(STEPS[0])}:seed<.5?${f(STEPS[1])}:seed<.75?${f(STEPS[2])}:${f(STEPS[3])};
  float place=floor(min(bay,bays-.001));
  float lot=tint+place*stride;
  float id=mod(lot,${f(SHOPS)});
  bool front=side.z>.5;
  if(style<1.5)return front?id:side.z<-.5?${f(SHUTTER)}:-1.;
  if(style<2.5)return !front||mod(lot,4.)<3.?${f(PANE)}:id;
  if(style<3.5)return front&&mod(place+tint,3.)<2.?id:-1.;
  if(style<4.5)return front&&mod(lot,2.)<1.?${f(SHUTTER)}:-1.;
  return -1.;
}
float oWash(float t,float wall,float k,float shift){
  return mix(wall,.8+.25*cos(6.2832*(t*k+shift)),.55);
}
vec3 oTint(float t){
  return vec3(${WASH.map((w) => `oWash(t,${w.map(f).join()})`).join()});
}`;

/** The fractional wash in the third channel of a building's instance colour. */
export const washOf = (tint: number) => ((tint / 255) * 13.7) % 1;
const paintOf = (tint: number) =>
  WASH.map(
    ([wall, k, shift]) =>
      wall +
      (0.8 + 0.25 * Math.cos(2 * Math.PI * (washOf(tint) * k + shift)) - wall) *
        0.55,
  );

/** What the paint does to a photographed wall, as red, green and blue shares. */
export const wallWash = (tint: number) =>
  paintOf(tint).map((c) => 0.32 + 0.68 * 1.18 * c);

/** Whether a bay along the front of a shed has a door to drive in at. */
export const shedDoor = (tint: number, bay: number) =>
  shopAt(STYLE.shed, tint, bay, 1) >= 0;
export const bays = (wide: number) => Math.max(1, Math.floor(wide / BAY + 0.5));

/** oShop(), for a wall whose normal has this z in the building's frame. */
function shopAt(style: number, tint: number, bay: number, nz: number) {
  const seed = tint / 255,
    stride = STEPS[seed < 0.25 ? 0 : seed < 0.5 ? 1 : seed < 0.75 ? 2 : 3],
    lot = tint + bay * stride,
    front = nz > 0;
  if (style <= STYLE.flats) return front ? lot % SHOPS : nz ? SHUTTER : -1;
  if (style === STYLE.tower) return !front || lot % 4 < 3 ? PANE : lot % SHOPS;
  if (style === STYLE.shanty)
    return front && (bay + tint) % 3 < 2 ? lot % SHOPS : -1;
  return front && lot % 2 < 1 ? SHUTTER : -1;
}

export function cityFront(b: Box, { x, y, z }: Point): Front | null {
  const { style, tint = 0 } = b;
  if (style == null || style >= STYLE.bungalow || b.tile?.skyline?.sites.has(b))
    return null;
  const storey = Math.min(STOREY, b.h - EAVES);
  if (y - b.y > storey) return null;
  const dx = x - b.x,
    dz = z - b.z,
    u = dx * b.cos - dz * b.sin,
    v = dx * b.sin + dz * b.cos;
  // The wall it lies on, as its normal in the building's own frame.
  const end = b.w / 2 - Math.abs(u) < b.d / 2 - Math.abs(v),
    nx = end ? Math.sign(u) || 1 : 0,
    nz = end ? 0 : Math.sign(v) || 1;
  const across = u * nz - v * nx,
    wide = Math.floor((end ? b.d : b.w) * 2 + 0.5) / 2,
    bays = Math.max(1, Math.floor(wide / BAY + 0.5)),
    bay = Math.min(
      bays - 1,
      Math.max(0, Math.floor((across / wide + 0.5) * bays)),
    ),
    id = shopAt(style, tint, bay, nz);
  if (id < 0) return null;
  const trade = SHEET[id],
    middle = ((bay + 0.5) / bays - 0.5) * wide;
  // Back from along the wall to the world.
  const cu = nz * middle + (nx * b.w) / 2,
    cv = -nx * middle + (nz * b.d) / 2;
  let paint: Color | null = null;
  if (trade === "shutter") {
    const [red, green, blue] = paintOf(tint);
    paint = new Color(
      id === SHUTTER
        ? 0x5f788c
        : SHUTTERS[2 * (Math.floor(tint / 10) % 4) + id - 8],
    );
    paint.setRGB(paint.r * red, paint.g * green, paint.b * blue);
  }
  return {
    trade,
    key: [b.x, b.z, nx, nz, bay].join(),
    x: b.x + cu * b.cos + cv * b.sin,
    z: b.z - cu * b.sin + cv * b.cos,
    half: (0.47 * wide) / bays,
    paint,
  };
}

const OPENING = { out: 6, half: 2.75, top: 3 }; // m, in architecture.ts

export function createFronts() {
  const list: (Front & { yaw: number })[] = [];
  return {
    list,
    add(a: number, b: number, yaw: number, u: number, shop: number) {
      const x = a + Math.sin(yaw) * OPENING.out + Math.cos(yaw) * u,
        z = b + Math.cos(yaw) * OPENING.out - Math.sin(yaw) * u;
      list.push({
        trade: SHEET[shop],
        key: `fort ${x.toFixed(1)} ${z.toFixed(1)}`,
        x,
        z,
        yaw,
        half: OPENING.half,
        paint: null,
      });
    },
    at({ x, y, z }: Point): Front | null {
      if (y > OPENING.top) return null;
      for (const front of list) {
        const dx = x - front.x,
          dz = z - front.z,
          s = Math.sin(front.yaw),
          c = Math.cos(front.yaw);
        if (
          Math.abs(dx * s + dz * c) < 0.4 &&
          Math.abs(dx * c - dz * s) < front.half
        )
          return front;
      }
      return null;
    },
  };
}
