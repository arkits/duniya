// People with a place of their own around the district pins: stallholders and
// their customers, the estate watchman, auto drivers between fares, couples at
// the lake railing. Plain positions; crowd.ts spawns them with everyone else.
import {
  cafe,
  CHAIR,
  CHAIR_GAP,
  counter,
  tables,
} from "../world/open/cafe-layout.ts";
import {
  approaches,
  stalls,
  gardenSeats,
  flowerSeats,
} from "../world/open/approaches.ts";
import {
  beachShops,
  districts,
  juhu,
  shores,
  lamps,
} from "../world/open/district-layout.ts";
import { lakeWalk, lakeSeats, pier } from "../world/open/pier-layout.ts";
import { bandra } from "../world/open/footbridges.ts";
import {
  buses,
  ranks,
  marketStalls,
  STALL,
} from "../world/open/station-layout.ts";
import { shopkeeper } from "../world/open/gun-store-layout.ts";
import { fromStore, gunStores } from "../world/open/gun-stores.ts";

export type Folk = {
  x: number;
  z: number;
  yaw: number;
  role:
    | "vendor"
    | "ordering"
    | "idle"
    | "group"
    | "watchman"
    | "sightseer"
    | "driver"
    | "passenger"
    | "shopper";
  /** Who they are serving or being served by, as an index into the list. */
  server?: number;
  /** Behind the counter of a gun store. */
  keeper?: boolean;
  /** Friends who share a label stand and talk. */
  circle?: string;
};

// Families arrive abreast, a child between two adults. After the first
// stretch they turn and stroll around their own patch of sand.
export function beachFamilies() {
  const at = (u: number, v: number) => ({
    x: juhu.x + u * juhu.cos + v * juhu.sin,
    z: juhu.z - u * juhu.sin + v * juhu.cos,
  });
  return [
    [-0.35, 14, 1],
    [-10.6, 8, 1],
    [-5.4, -15, -1],
  ].map(([u, v, dir]) => ({
    yaw: juhu.yaw + (dir < 0 ? Math.PI : 0),
    members: [1, 0, -1].map((side) => ({
      ...at(u + side * dir * 0.65, v),
      child: side === 0,
      female: side === 0 ? undefined : side === dir,
    })),
    target: at(u - 0.9, v + dir * 12),
    home: { ...at(u - 1.1, v + dir * 4), r: 3.2 },
  }));
}

export function districtFolk(): Folk[] {
  const folk: Folk[] = [];
  function add(
    id: string,
    u: number,
    v: number,
    yaw: number,
    role: Folk["role"],
    more: Partial<Folk> = {},
  ) {
    const s =
      approaches.get(id) ??
      (id === pier.id ? pier : districts.find((s) => s.id === id)!);
    const cos = Math.cos(s.yaw),
      sin = Math.sin(s.yaw);
    folk.push({
      x: s.x + u * cos + v * sin,
      z: s.z - u * sin + v * cos,
      yaw: s.yaw + yaw,
      role,
      ...more,
    });
    return folk.length - 1;
  }
  const circle = (
    id: string,
    u: number,
    v: number,
    n: number,
    label: string,
    role: Folk["role"] = "group",
  ) => {
    for (let k = 0; k < n; k++) {
      const a = k * ((Math.PI * 2) / n) + u;
      const r = n > 2 ? 0.68 : 0.5;
      add(id, u + Math.sin(a) * r, v + Math.cos(a) * r, a + Math.PI, role, {
        circle: label,
      });
    }
  };
  for (const s of marketStalls) {
    const facing = (s.side * Math.PI) / 2,
      counter = STALL.d / 2;
    const server = add(
      "borivali",
      s.u - s.side * (counter + 0.42),
      s.v + (s.i % 3) * 0.3 - 0.3,
      facing,
      "vendor",
    );
    const at = (gap: number, off: number, role: Folk["role"], more = {}) =>
      add(
        "borivali",
        s.u + s.side * (counter + gap),
        s.v + off,
        -facing + off * s.side * 0.2,
        role,
        more,
      );
    if (s.i % 5 !== 4) at(0.62, (s.i % 3) * 0.3 - 0.1, "ordering", { server });
    if (s.i % 2 === 0) at(0.7, s.i % 4 ? 1.15 : -1.2, "shopper");
    if (s.i % 4 === 1) at(0.86, -1.1, "shopper");
  }
  // A staggered line curves round the front of the bus. Leave the
  // crossing free for people coming from the shops and the bridge.
  const bus = buses[0],
    rank = ranks[0];
  for (const [i, [du, dv, yaw]] of [
    [-1.95, 3.65, 2.8],
    [-1.84, 4.55, -3],
    [-1.21, 5.16, -2.46],
    [-0.27, 5.35, -1.68],
    [0.78, 5.27, -1.25],
    [1.73, 5.49, -1.79],
  ].entries())
    add(
      "borivali",
      bus.u + du,
      bus.v + dv,
      yaw,
      i === 2 ? "shopper" : "passenger",
    );
  circle(
    "borivali",
    rank.u + 0.4,
    rank.stops[0] + 2.25,
    3,
    "front rank",
    "driver",
  );
  circle("borivali", -22.4, -11.2, 3, "drivers", "driver");
  circle("borivali", -21.8, -24.5, 2, "drivers by the bus", "driver");
  circle("borivali", -24.6, -1.4, 3, "stairs");
  for (const [i, v] of [11.3, 10.23, 9.28, 8.31].entries())
    add(
      "borivali",
      -25.2 + 0.14 * (i % 2),
      v,
      i === 0 ? -1.75 : -0.21,
      i === 1 ? "shopper" : "passenger",
    );
  circle("borivali", -34.4, 24, 2, "shops");
  circle("borivali", -35, -13, 3, "shops further on");

  // The watchman stands beside the open leaf of the gate, facing the road.
  add("malabar", 10.9, -4.6, -Math.PI / 2 - 0.15, "watchman");
  circle("malabar", 9.4, -14.5, 2, "evening walkers");

  circle("aarey", 12.5, 2.9, 2, "dairy");
  add("aarey", 17.1, 15.2, -2.4, "idle"); // with the cattle

  // Evening company along the sea walls.
  for (const [id, u, spots] of [
    ["carter", -14.75, [-31, -7, -13, 3, 9, 21]],
    ["worli", -16.95, [-26, -15, -4, 8, 14]],
  ] as [string, number, number[]][])
    for (const [i, v] of spots.entries())
      if (i % 3 === 2) circle(id, u + 0.85, v, 3, id + v);
      else
        for (const k of [0, 1])
          add(id, u, v + k * 0.66, -Math.PI / 2 + (k - 0.5) * 0.5, "idle");

  // Stop to frame a water view between the lamps.
  add("carter", -14.62, -16.1, -1.18, "sightseer");
  add("worli", -16.8, 20.4, -2.01, "sightseer");
  add("powai", -10.5, -lakeWalk.depth + 0.88, Math.PI - 0.24, "sightseer");
  // The juice counter and the pavement outside the Carter Road cafés.
  for (const [i, v] of [-1.1, 0.9].entries()) {
    const server = add(
      "carter",
      (counter.u + counter.w / 2 + cafe.front) / 2 + 0.08,
      counter.v + v,
      -Math.PI / 2,
      "vendor",
    );
    add("carter", counter.u - 0.95, counter.v + v, Math.PI / 2, "ordering", {
      server,
    });
    if (i) add("carter", counter.u - 1.3, counter.v + v + 1, 1.2, "idle");
  }
  circle("carter", 10.7, -10.2, 3, "outside the café");
  add("carter", 10.4, 3, -1.2, "idle");

  const rail = -lakeWalk.depth + 0.72;
  for (const [u, n] of [
    [-5.6, 2],
    [-17.2, 2],
    [-27.4, 1],
    [-33.8, 2],
    [-45, 2],
    [10.6, 1],
  ])
    for (let k = 0; k < n; k++)
      add("powai", u + k * 0.62, rail, Math.PI - 0.25 + k * 0.5, "idle");
  for (const { id, u, v } of stalls) {
    const side = Math.sign(u),
      yaw = (side * Math.PI) / 2;
    const server = add(id, u + side * 1.05, v, -yaw, "vendor");
    add(id, u - side * 1.1, v + 0.19, yaw, "ordering", { server });
  }
  for (const { side, v } of flowerSeats)
    add("hajiAli", side * 1.49, v + 0.51, side * 1.99, "idle");
  circle("hajiAli", 5.7, 13, 3, "shrine entrance");
  circle("hajiAli", -4.8, 15, 3, "island steps");
  for (const side of [-1, 1])
    add("planetarium", side * 2.29, 30.05, -side * 0.24, "watchman");
  circle("planetarium", -2.6, 23.6, 3, "planetarium visitors");
  circle("bandraStation", 4.75, 37, 3, "commuters");
  circle("bandraStation", -3.69, 21, 2, "waiting for the train");
  circle("basilica", -3.48, 43, 3, "after Mass");
  circle("pagoda", 3.11, 73, 3, "pagoda garden");
  add("pagoda", -3.31, 56, 2.96, "sightseer");
  add("gilbert", 2.52, 47, -2.93, "sightseer");
  add("kanheri", -2.3, 22, 2.95, "sightseer");
  for (const [i, { x, z }] of beachShops.entries()) {
    add("juhu", x - 1.6, z - 0.72, 1.28, "shopper");
    if (i % 2 === 0) add("juhu", x - 1.64, z + 0.24, 1.77, "idle");
  }
  // Browse the open shelves between the griddles, leaving the middle
  // of the alley to the stream of walkers.
  for (const [side, v] of [
    [1, 18.6],
    [-1, 10.4],
    [1, 2.15],
    [-1, -5.9],
    [1, -14.4],
  ])
    add("dharavi", side * 2.72, v, side * 1.75, "shopper");
  circle("dharavi", -2.35, 18.25, 2, "pottery");
  for (const [u, n] of [
    [-42, 3],
    [-9, 2],
    [12, 3],
    [40, 2],
  ])
    circle("bandraStation", u, -10.3, n, "waiting for the train");
  for (const s of gunStores.values()) {
    const { x, z } = fromStore(s, shopkeeper.x, 0, shopkeeper.z);
    folk.push({
      x,
      z,
      yaw: s.yaw + shopkeeper.yaw,
      role: "vendor",
      keeper: true,
    });
  }
  return folk;
}

// Local seat centres are a little forward of the backrest. On the high
// coping friends face inland, with their feet clear of the water side.
export function promenadeSeats() {
  const groups: {
    x: number;
    z: number;
    yaw: number;
    lift: number;
    wall: boolean;
    lookSide: number;
  }[][] = [];
  function sit(
    site: Pick<typeof pier, "yaw" | "x" | "z">,
    u: number,
    v: number,
    yaw: number,
    lift: number,
    pair: boolean,
    wall = false,
  ) {
    const c = Math.cos(site.yaw),
      s = Math.sin(site.yaw);
    groups.push(
      (pair ? [-1, 1] : [0]).map((side) => {
        const dx = u + side * 0.405 * Math.cos(yaw),
          dz = v - side * 0.405 * Math.sin(yaw);
        return {
          x: site.x + dx * c + dz * s,
          z: site.z - dx * s + dz * c,
          yaw: site.yaw + yaw - side * 0.1,
          lift,
          wall,
          lookSide: -side,
        };
      }),
    );
  }
  for (const side of [-1, 1]) sit(bandra, side * 13, 8.435, 0, 0.603, true);
  for (const { side, v } of flowerSeats)
    sit(
      approaches.get("hajiAli")!,
      side * 2.5,
      v,
      (-side * Math.PI) / 2,
      0.55,
      false,
    );
  for (const { side, v } of gardenSeats)
    if (side === 1 || v === 65)
      sit(
        approaches.get("pagoda")!,
        side * 4.68,
        v,
        (-side * Math.PI) / 2,
        0.5,
        v !== 43,
      );
  for (const shore of shores) {
    for (const [i, lamp] of lamps.slice(0, -1).entries()) {
      if (i === 1) continue;
      sit(shore, -shore.edge - 1.32, lamp + 7, -Math.PI / 2, 0.549, i !== 2);
    }
    for (const z of shore.id === "carter" ? [-24.5, 15] : [-10, 24])
      sit(shore, -shore.edge - 6.56, z, Math.PI / 2, 0.739, true, true);
  }
  for (const [i, x] of lakeSeats.entries())
    if (i !== 1) sit(pier, x, -1.29, Math.PI, 0.49, i % 2 === 0);
  // Regulars at the café tables, across from each other.
  const { x, z, cos, sin, yaw } = shores.find((s) => s.id === "carter")!;
  for (const t of tables)
    groups.push(
      t.seats.map((side) => {
        const v = t.v + side * CHAIR_GAP;
        return {
          x: x + t.u * cos + v * sin,
          z: z - t.u * sin + v * cos,
          yaw: yaw + (side > 0 ? Math.PI : 0),
          lift: CHAIR,
          wall: false,
          lookSide: 0,
        };
      }),
    );
  return groups;
}
