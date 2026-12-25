// Survey points in geographic space, dimensions in game metres. The regular
// sight pins snap to a street. The grounds here need their own viewpoints, some
// way from the end of the road (scripts/mumbai/access-roads.mjs).
import {
  csmt,
  csmtFloor,
  inTerminus,
  gradeTerminus,
  overlapsTerminus,
  terminusWalls,
} from "./csmt-layout.ts";
import {
  airportWalls,
  airportSites,
  airportDistance,
  domestic,
  international,
} from "./airport-layout.ts";
import {
  cricketGrounds,
  cricketWalls,
  gradeGround,
  shadeTrees,
} from "./cricket-layout.ts";
import { CELL, CELLS, COVER, TILE, toWorld } from "./geo.ts";
import {
  inDistrict,
  districtTrees,
  prepareDistricts,
  districtWalls,
  quayside,
} from "./district-layout.ts";
import {
  ekta,
  prepareGate,
  gateWalls,
  memorialWalls,
  memorialFloor,
} from "./ekta-layout.ts";
import { pier, pierWalls, skyline } from "./pier-layout.ts";
import { plantedTrees } from "./planting.ts";
import {
  station,
  stationSpan,
  prepareYard,
  yardWalls,
} from "./station-layout.ts";
import {
  bridgeClear,
  bridgeFloor,
  bridgeWalls,
  onRailway,
  stationFloor,
  within,
} from "./bandra-bridges.ts";
import { layTarmac, tarmacUnder } from "./juhu-airfield.ts";
import { bedUnder, layNet, onNet, railNet } from "./rail-net.ts";
import { railAt, onRails, layRails, type Footprint } from "./rail-track.ts";
import { caveWalls, stationWalls, gradeCourt } from "./precincts.ts";
import { coverAt, groundAt } from "./tile.ts";
import type { Box, Profile, Site, Tile, Tree } from "../../types/open-world.ts";

function site(
  id: string,
  name: string,
  lat: number,
  lon: number,
  {
    yard,
    view: [dx, dz],
    yaw = 0,
    lift = 0,
    wetland = 0,
    pitch = -0.18,
  }: {
    yard: number;
    view: [number, number];
    yaw?: number;
    lift?: number;
    wetland?: number;
    pitch?: number;
  },
) {
  const { x, z } = toWorld(lat, lon);
  const sight = {
    x: x + dx,
    z: z + dz,
    yaw: Math.atan2(dx, dz),
    pitch,
  };
  return {
    id,
    name,
    x,
    z,
    yard,
    sight,
    yaw,
    lift,
    wetland,
    approach: Math.hypot(dx, dz),
  };
}

// The raised walk ends at the kerb of the coastal road. Dimensions and
// grade are shared by the mesh, walking surface and map.
export const CAUSEWAY = {
  yaw: 0.8,
  start: 18,
  end: 137,
  width: 5.6,
  level: 0.48,
  rise: 1.88,
};
/** Tower centre and loudspeaker height in the island's local frame. */
export const MINARET = { x: 13, z: -3, speaker: 13.25 };
export const flowerSeats = [
  { side: -1, v: 51 },
  { side: 1, v: 49 },
  { side: -1, v: 36 },
  { side: 1, v: 27 },
  { side: 1, v: 73 },
  { side: -1, v: 95 },
];
export const island = site("hajiAli", "Haji Ali Dargah", 18.985, 72.81, {
  pitch: 0.035,
  yard: 26,
  view: [56 * Math.sin(CAUSEWAY.yaw), 56 * Math.cos(CAUSEWAY.yaw)],
  yaw: CAUSEWAY.yaw,
});
const sin = Math.sin(island.yaw),
  cos = Math.cos(island.yaw);
const PARAPET = 0.42; // m thick, all the way round
/** The deck over a point, or null. With a margin, between the parapets. */
export function islandHeight(x: number, z: number, margin = 0) {
  if (margin) margin += PARAPET;
  const dx = x - island.x,
    dz = z - island.z;
  if (dx < -30 || dx > 110 || dz < -30 || dz > 102) return null;
  const u = Math.abs(dx * cos - dz * sin),
    v = dx * sin + dz * cos;
  const { start, end, width, level, rise } = CAUSEWAY;
  if (u <= 20 - margin && Math.abs(v) <= start - margin) return level;
  if (v < start - margin || v > end || u > width / 2 - margin) return null;
  return level + (Math.max(0, v - start) * rise) / (end - start);
}

// Follow a smooth grade under the treads so walking down does not trigger
// a fall on every step. The last landing leads in through the summit rail.
export const STAIRS = {
  start: -1.07,
  end: 2.55,
  foot: -1.22,
  top: 29.87,
  inner: 19,
  outer: 22.2,
  landing: 0.21,
};
// The gap between the planters faces the stair landing.
export const summitPlanters = [2, 3, 4, 6, 7, 8, 9, 10].map((k) => {
  const a = (k * Math.PI) / 6;
  return { x: 12.4 * Math.sin(a), z: 12.4 * Math.cos(a) };
});
const hill = site("gilbert", "Gilbert Hill", 19.12083, 72.8400667, {
  yard: 26,
  view: [14, 71],
});
export function hillHeight(
  tile: Pick<Tile, "ox" | "oz" | "heights"> | null,
  x: number,
  z: number,
  margin = 0,
) {
  const dx = x - hill.x,
    dz = z - hill.z;
  if (Math.abs(dx) > 23 || Math.abs(dz) > 23 || !tile) return null;
  const r = Math.hypot(dx, dz),
    a = Math.atan2(dx, dz);
  const { start, end, foot, top, inner, outer, landing } = STAIRS;
  const base = groundAt(tile, hill.x, hill.z);
  const join = a >= end + margin / 15 && a <= end + landing - margin / 15;
  // A body stays inside the railing, except where the landing comes in.
  if (r <= (margin && !join ? 14.92 : 15.55) - margin) return base + top;
  if (
    a < start ||
    a > end + landing - margin / outer ||
    r > outer - margin ||
    (!join && r < inner + margin)
  )
    return null;
  return base + foot + (top - foot) * Math.min(1, (a - start) / (end - start));
}

export const helideck = 86.9; // m up, the top of Antilia
// Look uphill from just off Gopalrao Deshmukh Marg. Turn the
// house slightly across the approach to show the depth of the terraces.
export const antilia = site("antilia", "Antilia", 18.96809, 72.8096, {
  yaw: -0.91,
  yard: 18,
  view: [-65, 99],
  pitch: -0.2,
});

export const LANDMARKS = [
  ...cricketGrounds,
  ekta,
  antilia,
  site("planetarium", "Nehru Planetarium", 18.99009, 72.81478, {
    pitch: -0.095,
    yard: 19,
    view: [-10, 41],
    yaw: -0.48,
    lift: 0.22,
  }),
  site("basilica", "Mount Mary Basilica", 19.04657, 72.82264, {
    pitch: -0.115,
    yard: 27,
    view: [10, 67],
    lift: 0.4,
  }),
  site("terminal1", "Mumbai Airport · Terminal 1", domestic.lat, domestic.lon, {
    yaw: -Math.PI / 2,
    view: [-67, 0],
    pitch: -0.12,
    yard: 25,
  }),
  site(
    "terminal2",
    "Mumbai Airport · Terminal 2",
    international.lat,
    international.lon,
    { yaw: Math.PI, view: [96, -46], pitch: -0.24, yard: 79 },
  ),
  site("tower", "Mumbai Airport Tower", 19.09522, 72.86369, {
    pitch: -0.13,
    yard: 36,
    view: [23, -106],
    lift: 0.38,
  }),
  site("pagoda", "Global Vipassana Pagoda", 19.22806, 72.80605, {
    pitch: -0.106,
    yard: 38,
    view: [-15, 93],
    lift: 0.63,
  }),
  // Bhandup shore, facing south over the creek.
  site("creek", "Thane Creek Flamingos", 19.139564, 72.959844, {
    pitch: 0.21,
    yard: 24,
    view: [0, -16],
    wetland: 105,
  }),
  island,
  hill,
  site("bandraStation", "Bandra Railway Station", 19.054444, 72.840556, {
    pitch: -0.057,
    yard: 26,
    view: [-41, 15],
    // Square to the railway, and to the way in from the street.
    yaw: Math.atan2(-41, 15),
  }),
  site("csmt", "Chhatrapati Shivaji Maharaj Terminus", csmt.lat, csmt.lon, {
    yaw: csmt.yaw,
    view: [-34, 26],
    pitch: -0.3,
    yard: 21,
  }),
  site("kanheri", "Kanheri Caves", 19.20833, 72.90639, {
    pitch: -0.087,
    yard: 26,
    view: [0, -44],
    yaw: Math.PI,
  }),
];

const bandra = LANDMARKS.find((s) => s.id === "bandraStation")!;
/** A point in the frame of Bandra station, or null away from its bridges. */
function atBandra(x: number, z: number) {
  const dx = x - bandra.x,
    dz = z - bandra.z;
  if (Math.abs(dx) > 72 || Math.abs(dz) > 72) return null;
  const c = Math.cos(bandra.yaw),
    s = Math.sin(bandra.yaw);
  return { u: dx * c - dz * s, v: dx * s + dz * c };
}
const atTerminus = (tile: Tile) =>
  tile.tx === Math.floor(csmt.x / TILE) &&
  tile.tz === Math.floor(csmt.z / TILE);
type Ground = Tile | null;
/** Level of the station's paving. The earth under it slopes to the tracks. */
const stationLevel = (tile: Tile) =>
  tile.landmarks.find((s) => s.id === bandra.id)?.y ?? 0;
/** Paving, platform, railway ballast or quay over a point, or null. */
export function madeGround(tile: Ground, x: number, z: number) {
  return (
    platform(tile, x, z) ??
    railAt(x, z)?.bed ??
    bedUnder(x, z) ??
    tarmacUnder(x, z) ??
    quayside(x, z)
  );
}
/** Paving or platform at any station over a point, or null. */
export function platform(tile: Ground, x: number, z: number) {
  const at = tile && atBandra(x, z),
    paving = at && stationFloor(at.u, at.v);
  return paving == null
    ? (csmtFloor(x, z) ?? railNet.platformAt(x, z))
    : stationLevel(tile!) + paving;
}
/** The steps or deck of a Bandra footbridge over a point, or null. */
export function footbridge(tile: Ground, x: number, z: number, boot = false) {
  const at = tile && atBandra(x, z),
    floor = at && bridgeFloor(at.u, at.v, boot);
  return floor == null ? null : stationLevel(tile!) + floor;
}
/** The same, for someone whose feet are high enough to be standing on it. */
export function footbridgeUnder(
  tile: Ground,
  x: number,
  z: number,
  feet: number,
  boot = false,
) {
  const floor = footbridge(tile, x, z, boot);
  return within(floor, feet) ? floor : null;
}
/** `feet` is null for whoever never leaves the ground. */
export function footbridgeClear(
  tile: Ground,
  x: number,
  z: number,
  r: number,
  feet: number | null,
) {
  const at = tile && atBandra(x, z);
  if (!at) return true;
  const base = stationLevel(tile);
  return bridgeClear(
    at.u,
    at.v,
    r,
    feet === null ? null : feet - base,
    groundAt(tile, x, z) - base,
  );
}

// Reserve the forecourt and the strip between the entrance and the camera.
// Test in world space even for a neighbour's plot that crosses a tile edge.
export function inGrounds(
  x: number,
  z: number,
  r = 0,
  building: Footprint | null = null,
) {
  return airportDistance(x, z) >= -r || excludesRoad(x, z, r, building);
}
// Keep surveyed airport roads during graph construction. The airport
// reserves land for its own models but still needs these connections.
export function excludesRoad(
  x: number,
  z: number,
  r: number,
  building: Footprint | null = null,
) {
  if (memorialFloor(x, z, -r - 3) !== null) return true;
  if (building ? overlapsTerminus(building, r) : inTerminus(x, z, r))
    return true;
  const at = atBandra(x, z);
  if (
    (at && onRailway(at.u, at.v, r)) ||
    onRails(x, z, r, building) ||
    onNet(x, z, r, building) ||
    tarmacUnder(x, z, r) !== null
  )
    return true;
  return LANDMARKS.some((s) => {
    if (s === ekta) return false;
    if (s.id === "terminal1" || s.id === "terminal2") return false;
    const dx = x - s.x,
      dz = z - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < (s.yard + r) ** 2) return true;
    if (s.wetland || d2 > (1.08 * s.approach + r + 15) ** 2) return false;
    const u = s.sight.x - s.x,
      v = s.sight.z - s.z;
    const t = Math.min(1.08, Math.max(0, (dx * u + dz * v) / (u * u + v * v)));
    return (dx - u * t) ** 2 + (dz - v * t) ** 2 < (r + 8 + (1 - t) * 7) ** 2;
  });
}

// Use the world's rotated boxes for both camera and player. Overlapping
// rectangles follow a round base more closely than its bounding square.
export function foundations(s: Site): Box[] {
  const boxes: Box[] = [];
  const cos = Math.cos(s.yaw),
    sin = Math.sin(s.yaw);
  function box(
    u: number,
    v: number,
    w: number,
    d: number,
    h: number,
    yaw = s.yaw,
    bottom = s.id === "works" ? -10 : -4,
    overhead = bottom > 0,
  ) {
    boxes.push({
      x: s.x + u * cos + v * sin,
      z: s.z - u * sin + v * cos,
      y: s.y + bottom,
      h: h - bottom,
      overhead,
      w,
      d,
      yaw,
      cos: Math.cos(yaw),
      sin: Math.sin(yaw),
      landmark: true,
    });
  }
  // A ray from below can hit a ceiling without blocking the walk below it.
  function ceiling(u: number, v: number, w: number, d: number, bottom: number) {
    box(u, v, w, d, bottom + 0.4, s.yaw, bottom);
  }
  function round(x: number, z: number, r: number, h: number) {
    for (let i = 0; i < 8; i++)
      box(x, z, r * 1.97, r * 0.41, h, (Math.PI * i) / 8);
  }
  if (s.cricket) {
    cricketWalls(s.cricket, (x, z, w, d, top, angle = 0, bottom) =>
      box(x, z, w, d, top, s.yaw + angle, bottom),
    );
    return boxes;
  }

  /** Marks the last box as a roof to land and walk on. */
  function flat(profile?: Profile) {
    Object.assign(boxes.at(-1)!, { flat: true, profile });
  }

  airportWalls(s, box, flat);
  districtWalls(s.id, (u, v, w, d, top, seat) => {
    box(u, v, w, d, top);
    if (seat) boxes.at(-1)!.seat = true;
  });
  switch (s.id) {
    case "borivali":
      yardWalls(box);
      ceiling(stationSpan.x, 0, stationSpan.length, 3.9, 6);
      break;
    case "hiranandani":
    case "lakeHomes":
      for (const t of skyline) box(t.u, t.v, t.w + 5, t.w + 5, t.h);
      box(0, 11.4, 64, 18.6, 18);
      break;
    case "ekta":
      memorialWalls(box);
      break;
    case "ektaGate":
      gateWalls(box);
      break;
    case "powai":
      pierWalls(box, ceiling);
      break;
    case "bandraStation":
      stationWalls(box, ceiling);
      bridgeWalls(box, (u, v, w, d, top, bottom) =>
        box(u, v, w, d, top, s.yaw, bottom, true),
      );
      break;
    case "csmt":
      terminusWalls(box, ceiling, flat);
      break;
    case "kanheri":
      caveWalls(box, ceiling);
      break;
    case "hajiAli":
      box(0, -1, 18.4, 15.4, 16);
      round(MINARET.x, MINARET.z, 1.96, 26);
      for (const side of [-1, 1])
        for (const z of [-8, 6]) box(side * 8.48, z, 1.8, 1.8, 9);
      for (const { side, v } of flowerSeats)
        box(
          side * 1.96,
          v - 0.47,
          0.56,
          1.61,
          ((v - CAUSEWAY.start) * CAUSEWAY.rise) /
            (CAUSEWAY.end - CAUSEWAY.start) +
            0.75,
        );
      break;
    case "gilbert":
      round(0, 0, 18.4, STAIRS.top - 0.22);
      box(-4.4, 4, 6.1, 5.7, 39);
      box(4, 6, 4.42, 4.16, 37);
      for (const { x, z } of summitPlanters) box(x, z, 2.12, 2.12, 30.42);
      break;
    case "basilica":
      box(0, 0, 17.1, 33, 18);
      box(0, 13.3, 22, 8.6, 31);
      break;
    case "pagoda":
      round(0, 0, 23.3, 50);
      box(0, 22.5, 7.6, 3, 8);
      for (const side of [-1, 1]) round(side * 26.5, 12, 4.3, 12);
      break;
    case "antilia":
      box(0, 0, 22, 23, 26);
      ceiling(0, 12.8, 10, 2.6, 4);
      box(-6, -2, 9, 17, 36, s.yaw, 26);
      box(-1.5, -8.6, 14.6, 4.6, 36, s.yaw, 26);
      // The tower steps back from the pool deck, then again at the crown.
      box(-2.5, -0.5, 17, 22, 57, s.yaw, 36);
      box(0, -0.5, 22, 23, 61, s.yaw, 57);
      flat();
      box(-2, -1, 18.4, 21.4, helideck, s.yaw, 61);
      flat();
      break;
    case "planetarium":
      round(0, 0, 14.5, 20);
      for (const side of [-1, 1]) round(side * 14.2, 0, 4.7, 5);
      box(0, 13, 9, 4, 4);
      break;
    case "tower":
      round(0, 0, 14.4, 6);
      box(0, 0, 11, 11, 59);
      box(-18, 9, 32, 10.3, 10);
      for (let j = 0; j < 4; j++) box(-30 + j * 8, 3, 0.4, 0.4, 6.4);
      break;
  }
  return boxes;
}

export function prepareLandmarks(tile: Tile): Tile {
  tile.buildings = tile.buildings.filter((b) => {
    const radius = Math.hypot(b.w, b.d) / 2;
    // The map's blocks already line the railway: only what stands on it goes.
    if (inGrounds(b.x, b.z, radius, b)) return false;
    return !inDistrict(b.x, b.z, radius);
  });
  // The coarse urban mask reaches right to the water at Bhandup. Restore
  // the tidal bank, keeping the inlet and its original heights intact.
  for (const s of LANDMARKS) {
    if (
      !s.wetland ||
      Math.abs(tile.ox + TILE / 2 - s.x) > TILE / 2 + s.wetland ||
      Math.abs(tile.oz + TILE / 2 - s.z) > TILE / 2 + s.wetland
    )
      continue;
    const bank = (x: number, z: number) =>
      (x - s.x) ** 2 + (z - s.z) ** 2 < s.wetland ** 2;
    tile.buildings = tile.buildings.filter((b) => !bank(b.x, b.z));
    for (let j = 0; j <= CELLS; j++)
      for (let i = 0; i <= CELLS; i++) {
        const k = coverAt(i, j);
        if (
          bank(tile.ox + i * CELL, tile.oz + j * CELL) &&
          tile.cover[k] === COVER.urban
        )
          tile.cover[k] = COVER.mangrove;
      }
  }
  if (
    Math.floor(station.x / TILE) === tile.tx &&
    Math.floor(station.z / TILE) === tile.tz
  )
    prepareYard(tile);
  if (atTerminus(tile)) gradeTerminus(tile);
  tile.landmarks = LANDMARKS.filter(
    (s) =>
      Math.floor(s.x / TILE) === tile.tx && Math.floor(s.z / TILE) === tile.tz,
  ).map((s) => ({
    ...s,
    y:
      s === ekta
        ? ekta.y
        : s === island
          ? CAUSEWAY.level
          : groundAt(tile, s.x, s.z) + s.lift,
  }));
  for (const s of tile.landmarks) {
    if (s.cricket) gradeGround(tile, s, s.cricket);
    else gradeCourt(tile, s);
  }
  prepareGate(tile);
  layTarmac(tile);
  layNet(tile);
  layRails(tile);
  if (
    tile.tx === Math.floor(pier.x / TILE) &&
    tile.tz === Math.floor(pier.z / TILE)
  )
    tile.landmarks.push(pier);
  tile.landmarks.push(...prepareDistricts(tile), ...airportSites(tile));
  return tile;
}

// A double row frames the walk in. Assign each planting to the tile under
// its roots, since the approach may start on the other side of a tile seam.
export function gardenTrees(tile: Tile): Tree[] {
  const trees = [
    ...districtTrees(tile),
    ...plantedTrees(tile),
    ...shadeTrees(tile),
  ];
  if (atTerminus(tile))
    for (const side of [-1, 1])
      trees.push({
        x: csmt.x - 19,
        z: csmt.z + side * 22,
        y: csmt.level,
        palm: true,
        bedYaw: 0,
        size: 3.8,
        tone: 0.45,
        wild: false,
      });
  for (const s of LANDMARKS) {
    if (
      s.wetland ||
      s === island ||
      s === ekta ||
      s.id === "bandraStation" ||
      s.id === "csmt" ||
      s.id === "terminal1" ||
      s.id === "terminal2"
    )
      continue;
    const woodland = s === hill || s.id === "kanheri";
    if (
      Math.abs(s.x - tile.ox - TILE / 2) > TILE / 2 + 125 ||
      Math.abs(s.z - tile.oz - TILE / 2) > TILE / 2 + 125
    )
      continue;
    const { yaw } = s.sight;
    for (
      let along = s.yard + 1;
      along < s.approach - 3;
      along += s.id === "tower" ? 22 : 11
    ) {
      for (const side of [-1, 1]) {
        const off =
          side *
          (s.id === "planetarium"
            ? 6
            : woodland
              ? 11 + Math.sin(along) * 2
              : 8);
        const a = s.x + Math.sin(yaw) * along + Math.cos(yaw) * off;
        const b = s.z + Math.cos(yaw) * along - Math.sin(yaw) * off;
        if (
          Math.floor(a / TILE) !== tile.tx ||
          Math.floor(b / TILE) !== tile.tz
        )
          continue;
        const tone = 0.5 + 0.48 * Math.sin(along * 41 + side);
        trees.push({
          x: a,
          z: b,
          y: groundAt(tile, a, b),
          palm: !woodland,
          bedYaw: s.id === "tower" || s.id === "kanheri" ? null : yaw,
          size: 3.8 + tone,
          tone,
          wild: woodland,
        });
      }
    }
  }
  return trees;
}
