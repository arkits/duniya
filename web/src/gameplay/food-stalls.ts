// Everywhere in the city that sells something to eat or drink: the carts and
// stands of the two yards (physics/props.ts), which can be smashed, and the
// ones that are built into a place.
//
//   const stalls = createFoodStalls([yard, open.yard])
//   stalls.near(p)   -> the nearest one within reach of somebody at p, or null

import { MENU, layout } from "../districts/chowpatty.ts";
import { CARTS } from "../districts/gateway.ts";
import { DISHES } from "./stomach.ts";
import { counter } from "../world/open/cafe-layout.ts";
import { handcarts, shores } from "../world/open/district-layout.ts";
import { createGrid } from "../physics/grid.ts";
import {
  onApproach,
  stalls as approachStalls,
} from "../world/open/approaches.ts";
import { STALL, marketStalls, station } from "../world/open/station-layout.ts";
import { CHOWPATTY, GATEWAY, toMapX, toMapZ } from "../world/sites.ts";
import type { Dish, DishName } from "./stomach.ts";
import type { Prop, Yard } from "../physics/props.ts";
import type { Frame } from "../world/sites.ts";

export interface FoodStall {
  dish: Dish;
  x: number;
  z: number;
  yaw: number;
  /** Footprint along its own axes, and how tall it is. */
  w: number;
  d: number;
  h: number;
  /** The street furniture it is, if it is any. */
  prop?: Prop;
}
export const REACH = 1.4; // m from its edge

/** What a piece of street furniture sells, or null if one can't eat it. */
export function dishOf({ kind, variant }: Prop): DishName | null {
  if (kind === "vadapav") return "vadapav";
  if (kind === "juice") return "sugarcane";
  if (kind === "kiosk") return variant < 0.5 ? "chai" : "orange";
  if (kind !== "cart") return null;
  // The Fort's carts all sell fruit. Elsewhere it is coconuts, flowers or soda.
  if (variant === undefined) return "fruit";
  return variant < 1 / 3 ? "coconut" : variant < 2 / 3 ? null : "soda";
}

const CHOWPATTY_MENU: Record<string, DishName> = {
  bhaji: "bhaji",
  bhel: "bhel",
  gola: "gola",
  kulfi: "kulfi",
  puri: "puri",
  sev: "sev",
  vada: "vadapav",
  corn: "corn",
  falooda: "falooda",
  sandwich: "sandwich",
  chai: "chai",
  dosa: "dosa",
  ragda: "ragda",
  coco: "coconut",
  paan: "paan",
  juice: "juice",
};

/** The stalls that are part of a place, on the map. */
function builtIn() {
  const all: FoodStall[] = [];
  function add(
    name: DishName,
    frame: Frame,
    [x, z, w, d]: number[],
    turn = 0,
    h = 2.3,
  ) {
    all.push({
      dish: DISHES[name],
      x: toMapX(frame, x, z),
      z: toMapZ(frame, x, z),
      yaw: frame.yaw + turn,
      w,
      d,
      h,
    });
  }
  for (const s of layout.stalls)
    add(CHOWPATTY_MENU[MENU[s.menu][4]], CHOWPATTY, [-15.1, s.z, 1.7, s.W]);
  for (const c of layout.corn) add("corn", CHOWPATTY, [c.x, c.z, 1.5, 1]);
  for (const [x, z, yaw] of CARTS)
    add("chai", GATEWAY, [x, z, 1.8, 1.1], yaw, 2.2);
  // The boards say bhel puri or kala khatta gola (open/district-props.ts).
  for (const { site, x, z, i, beach } of handcarts)
    if (beach) add(i % 2 && i % 3 ? "gola" : "bhel", site, [x, z, 1.47, 2.57]);
    else add(i % 2 ? "sandwich" : "vadapav", site, [x, z, 1.59, 3.95], 0, 1.4);
  const shore = shores.find((s) => s.id === "carter")!;
  add("juice", shore, [counter.u, counter.v, counter.w, counter.d], 0, 1.6);
  for (const s of marketStalls)
    // Clothes on some of them (open/station-yard.ts).
    if (s.i === 3 || s.i === 13 || s.i % 5 !== 3)
      add(s.i % 5 === 4 ? "farsan" : "fruit", station, [
        s.u,
        s.v,
        STALL.d,
        STALL.w,
      ]);
  for (const [i, { id, u, v }] of approachStalls.entries()) {
    if (id !== "bandraStation") continue; // the others sell candles
    const at = onApproach(id, u, v);
    const dish = DISHES[i % 2 && i % 3 ? "gola" : "bhel"];
    all.push({ ...at, dish, w: 1.3, d: 2.52, h: 2.3 });
  }
  return all;
}

/** m from a point to the edge of a stall, 0 inside it. */
export function distanceTo(
  { x, z, yaw, w, d }: Pick<FoodStall, "x" | "z" | "yaw" | "w" | "d">,
  p: { x: number; z: number },
) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    dx = p.x - x,
    dz = p.z - z;
  return Math.hypot(
    Math.max(0, Math.abs(dx * c - dz * s) - w / 2),
    Math.max(0, Math.abs(dx * s + dz * c) - d / 2),
  );
}

export function createFoodStalls(yards: readonly Yard[]) {
  const fixed = createGrid<FoodStall>(16);
  const all = builtIn();
  for (const stall of all) fixed.insert(stall, stall.x, stall.z);
  const known = new WeakMap<Prop, FoodStall>();
  function sold(prop: Prop) {
    let stall = known.get(prop);
    const name = stall ? null : dishOf(prop);
    if (name) {
      const { x, z, yaw, w, d, h } = prop;
      stall = { dish: DISHES[name], x, z, yaw, w, d, h, prop };
      known.set(prop, stall);
    }
    return stall;
  }
  return {
    /** The built-in ones. */
    all,
    near(p: { x: number; y: number; z: number }, reach = REACH) {
      let best: FoodStall | null = null,
        least = reach;
      const consider = (stall: FoodStall) => {
        const gap = distanceTo(stall, p);
        if (gap >= least) return;
        least = gap;
        best = stall;
      };
      const { x, y, z } = p,
        r = reach + 2.5;
      for (const yard of yards)
        yard.near(x - r, z - r, x + r, z + r, (prop) => {
          if (prop.broken || Math.abs(prop.y - y) > 1) return;
          const stall = sold(prop);
          if (stall) consider(stall);
        });
      fixed.query(x - r, z - r, x + r, z + r, consider);
      return best as FoodStall | null;
    },
  };
}
