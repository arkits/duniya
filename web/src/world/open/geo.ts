// Where the open world sits on the real Mumbai, and how the baked map is cut
// up. Shared by the bake (scripts/mumbai/bake.mjs) and the game, so it has no
// three.js or DOM.
//
// The city is compressed to a third of its real size across the ground and
// half in height, which keeps the hills readable. x points east and z south,
// in metres. The Fort seawall (x = -13) stands on the real Marine Drive.

export const ANCHOR = Object.freeze({ lat: 18.935, lon: 72.8237 });
export const SHRINK = 3;
export const RELIEF = 0.5;
const PER_LAT = 110650; // metres per degree at 19° N
const PER_LON = 105330;

export const toWorld = (lat: number, lon: number) => ({
  x: ((lon - ANCHOR.lon) * PER_LON) / SHRINK,
  z: ((ANCHOR.lat - lat) * PER_LAT) / SHRINK,
});
export const toGeo = (x: number, z: number) => ({
  lat: ANCHOR.lat - (z * SHRINK) / PER_LAT,
  lon: ANCHOR.lon + (x * SHRINK) / PER_LON,
});

export const CELL = 8; // spacing of the height grid
export const CELLS = 64; // cells along a tile
export const TILE = CELL * CELLS; // 512 m
// Tile index ranges, upper bound excluded: 7.7 km by 15.4 km.
export const RANGE = Object.freeze({ x0: -4, x1: 11, z0: -26, z1: 4 });
export const BOUNDS = Object.freeze({
  x0: RANGE.x0 * TILE,
  x1: RANGE.x1 * TILE,
  z0: RANGE.z0 * TILE,
  z1: RANGE.z1 * TILE,
});
export const tileKey = (tx: number, tz: number) => tx + "_" + tz;

// The hand-built places keep their own ground: the Fort grid, and the bay to
// its west with Chowpatty, the Gateway and the Sea Link.
export const FORT = Object.freeze({ x0: -13, x1: 248, z0: -288, z1: 288 });
export const BAY = Object.freeze({ x0: -2048, x1: -13, z0: -600, z1: 2048 });

const inside = (
  b: Readonly<{ x0: number; x1: number; z0: number; z1: number }>,
  x: number,
  z: number,
) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

/** True where the streamed map, rather than a hand-built place, is in charge. */
export const isOpen = (x: number, z: number) =>
  inside(BOUNDS, x, z) && !inside(FORT, x, z) && !(x <= BAY.x1 && z > BAY.z0);

// What covers each cell.
export const COVER = Object.freeze({
  sea: 0,
  urban: 1,
  forest: 2,
  park: 3,
  mangrove: 4,
  lake: 5,
  beach: 6,
  runway: 7,
  rail: 8,
});

// Half the carriageway width by road class, and the footpath beside it.
export const ROAD_HALF = Object.freeze([6, 8, 11]);
export const FOOTPATH = 3;

// Building looks. The bake picks one per plot.
export const STYLE = Object.freeze({
  heritage: 0,
  flats: 1,
  tower: 2,
  shanty: 3,
  shed: 4,
  bungalow: 5,
});

// Fort's streets continue through these gaps in its perimeter.
// [x0, x1, z0, z1], from the last street to the edge of FORT.
export const EXITS: readonly (readonly [
  x0: number,
  x1: number,
  z0: number,
  z1: number,
])[] = Object.freeze(
  [
    [60, 84, -288, -259.4],
    [132, 156, -288, -259.4],
    [60, 84, 259.4, 288],
    [132, 156, 259.4, 288],
    [223.4, 248, -12, 12],
  ].map((exit) =>
    Object.freeze(exit as [x0: number, x1: number, z0: number, z1: number]),
  ),
);

/** How far outside the hand-built places a point is, in metres. */
export const distanceOut = (x: number, z: number) =>
  Math.min(
    ...[FORT, BAY].map((b) =>
      Math.hypot(
        Math.max(b.x0 - x, 0, x - b.x1),
        Math.max(b.z0 - z, 0, z - b.z1),
      ),
    ),
  );

// Places to travel to on the map, picked for their view or their streets.
// The map uses the district viewpoint when available, otherwise a nearby footpath.
export const SIGHTS = Object.freeze(
  (
    [
      ["Malabar Hill", 18.9592, 72.804],
      ["Worli", 19.006, 72.817],
      ["Dharavi", 19.042, 72.852],
      ["Bandra", 19.05, 72.824],
      ["Juhu", 19.1, 72.8285],
      ["Powai Lake", 19.1225, 72.905],
      ["Trombay Hill", 19.03, 72.899],
      ["Aarey Hills", 19.15, 72.882],
      ["Borivali", 19.231, 72.866],
      ["Ghodbunder", 19.268, 72.93],
    ] as [name: string, lat: number, lon: number][]
  ).map(([name, lat, lon]) => Object.freeze({ name, ...toWorld(lat, lon) })),
);
