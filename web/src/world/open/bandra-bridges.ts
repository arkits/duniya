// The platform and the covered footbridges at Bandra Railway Station. The
// platform runs behind the ticket hall beside the first of two tracks. At each
// end of the hall a flight climbs from the forecourt to a landing, a deck
// crosses the platform and the tracks, and a second flight comes down behind
// them. Shared by the mesh, the walking surface and the walls. Distances are
// from the station pin: `u` runs along the ticket hall, `v` out of its
// entrance, and everything mirrors in `u`.
export const STATION = {
  line: -16.05, // v: midway between the two tracks (rail-line.ts)
  rail: -0.79, // the top of the rails, below the platform
  straight: 58, // u: how far either way the line keeps to the platform
  edge: -11.9, // v: platform edge
  rear: -6.5, // v: back of the platform, past the ends of the hall
  end: 52, // u: top of the ramps at the ends of the platform
  ramp: 8,
};
export const BRIDGE = {
  rise: 6.28, // the decks, above the forecourt
  width: 3.2,
  landing: 10.8, // v: centre line of the first flight and the landing
  foot: 14.35, // u: bottom of the first flight
  head: 23.5, // u: top of the first flight
  end: 31, // u: far end of the landing
  deck: 27.5, // u: centre line of the deck over the tracks
  front: 9.2, // v: where that deck leaves the landing
  back: -22.5, // v: top of the second flight
  beyond: -1.21, // the ground behind the tracks
  steps: [34, 42],
};
/** The local train standing at the platform, which nobody can walk through. */
export const TRAIN = {
  v: STATION.line + 2.35,
  length: 97,
  width: 3.1,
  top: 3.45,
};

/** A shelter on the platform past each end of the hall: posts and benches. */
export const SHELTER = {
  from: 33,
  to: 49.5,
  spine: (STATION.edge + STATION.rear) / 2 + 0.5,
  post: [33.8, 38.8, 43.7, 48.7],
  bench: [36.3, 41.25, 46.2],
};

// Level ground in front of the hall, under it and out to the platform edge.
const slabs = [
  [23, STATION.edge, 10.5],
  [29, STATION.edge, 9],
  [STATION.end, STATION.edge, STATION.rear],
];
/** Height of the paving or the platform over a point, or null. */
export function stationFloor(u: number, v: number) {
  const a = Math.abs(u);
  if (slabs.some(([w, v0, v1]) => a <= w && v >= v0 && v <= v1)) return 0;
  const down = (a - STATION.end) / STATION.ramp;
  return down > 0 && down <= 1 && v >= STATION.edge && v <= STATION.rear
    ? down * BRIDGE.beyond
    : null;
}

const { rise, width, landing, foot, head, end, deck, front, back, beyond } =
  BRIDGE;
export const pitch = rise / (head - foot);
/** v: bottom of the second flight. */
export const backFoot = back - (rise - beyond) / pitch;
const HALF = width / 2,
  RAIL = 1.47, // m from a centre line to the railings
  SLAB = 0.47,
  HEADROOM = 1.8,
  CLIMB = 0.45; // m a person may step up

/**
 * Floor `s` metres down a flight that drops by `drop`. Boots get the treads,
 * and the body a smooth grade through the middle of them.
 */
function tread(s: number, drop: number, steps: number, boot: boolean) {
  const step = drop / steps;
  if (boot)
    return rise - step * Math.min(steps - 1, Math.floor((s * pitch) / step));
  const climb = drop - s * pitch;
  return rise - drop + Math.min(drop, 2 * climb, climb + step / 2);
}
/** Height of the steps and decks over a point, or null off the bridges. */
export function bridgeFloor(u: number, v: number, boot = false) {
  const a = Math.abs(u);
  if (a >= foot && a <= end && Math.abs(v - landing) <= HALF)
    return a >= head ? rise : tread(head - a, rise, BRIDGE.steps[0], boot);
  if (Math.abs(a - deck) <= HALF && v < landing && v >= backFoot)
    return v >= back
      ? rise
      : tread(back - v, rise - beyond, BRIDGE.steps[1], boot);
  return null;
}

// Both sides of every flight and deck, open where they join.
const rails = [
  [foot, landing - RAIL, deck - RAIL, landing - RAIL],
  [deck + RAIL, landing - RAIL, end, landing - RAIL],
  [foot, landing + RAIL, end, landing + RAIL],
  [end, landing - RAIL, end, landing + RAIL],
  [deck - RAIL, landing - RAIL, deck - RAIL, backFoot],
  [deck + RAIL, landing - RAIL, deck + RAIL, backFoot],
];
/**
 * May a disc stand here? `feet` is the height of the soles, or null for those
 * who keep to the ground, at `ground`, and never take the steps.
 */
export function bridgeClear(
  u: number,
  v: number,
  r: number,
  feet: number | null,
  ground: number,
) {
  // Off the track and onto the platform only by its ramps.
  const paving = stationFloor(u, v);
  if (paving !== null && feet !== null && paving > feet + CLIMB) return false;
  const a = Math.abs(u),
    y = feet ?? Math.max(ground, paving ?? ground),
    over = (floor: number) => floor - SLAB >= y + HEADROOM;
  for (const [u0, v0, u1, v1] of rails) {
    const x = Math.min(u1, Math.max(u0, a)),
      z = Math.min(Math.max(v0, v1), Math.max(Math.min(v0, v1), v));
    if (Math.hypot(a - x, v - z) < r && !over(bridgeFloor(x, z) ?? rise))
      return false;
  }
  const floor = bridgeFloor(u, v);
  if (floor === null || over(floor)) return true;
  return feet !== null && floor <= feet + CLIMB;
}
export const within = (floor: number | null, feet: number) =>
  floor !== null && floor <= feet + CLIMB;

/** What the new works stand on, kept free of the city's own buildings. */
const plots = [
  [
    -STATION.end - STATION.ramp,
    STATION.end + STATION.ramp,
    STATION.line - 5,
    0,
  ],
  ...[-1, 1].flatMap((side) => [
    [side * foot, side * end, landing - HALF, landing + HALF],
    [side * (deck - HALF), side * (deck + HALF), backFoot - 3, front],
  ]),
].map(([a, b, c, d]) => [Math.min(a, b), Math.max(a, b), c, d]);
export const onRailway = (u: number, v: number, r: number) =>
  plots.some(
    ([u0, u1, v0, v1]) =>
      Math.hypot(Math.max(0, u0 - u, u - u1), Math.max(0, v0 - v, v - v1)) < r,
  );

type Wall = (
  u: number,
  v: number,
  w: number,
  d: number,
  top: number,
  bottom?: number,
) => void;
/**
 * Boxes for the camera and shots. Those from `solid` also stop people; the
 * floors and roofs go to `above`, as bridgeClear() answers for walking there.
 */
export function bridgeWalls(solid: Wall, above: Wall) {
  solid(0, TRAIN.v, TRAIN.length, TRAIN.width, TRAIN.top);
  const { post, from, to, spine, bench } = SHELTER;
  for (const side of [-1, 1]) {
    above(side * ((from + to) / 2), spine, to - from, 3.9, 3.6, 3.3);
    for (const u of post) solid(side * u, spine, 0.3, 0.3, 3.3);
    for (const u of bench) solid(side * u, spine, 2.1, 0.46, 0.5);
  }
  const roof = (u: number, v: number, w: number, d: number, floor: number) =>
    above(u, v, w, d, floor + 2.95, floor + 2.6);
  for (const side of [-1, 1]) {
    const u = (side * (head + end)) / 2,
      over = (front + back) / 2;
    above(u, landing, end - head, width, rise, rise - SLAB);
    roof(u, landing, end - head, 3.8, rise);
    above(side * deck, over, width, front - back, rise, rise - SLAB);
    roof(side * deck, over, 3.8, front - back, rise);
    for (const at of trestles)
      for (const edge of [-1, 1])
        solid(side * at, landing + 1.48 * edge, 0.5, 0.5, rise - SLAB);
    // The braces between them reach down to the paving.
    for (const edge of [-1, 1])
      solid(
        (side * (trestles[0] + trestles[1])) / 2,
        landing + 1.48 * edge,
        trestles[1] - trestles[0],
        0.14,
        1.5,
      );
    for (const v of lines) solid(side * 23.8, v, 0.3, 0.3, 11.95);
    if (side > 0) solid(24, 32, 0.3, 0.3, 9.1);
    for (const v of piers)
      for (const edge of [-1, 1])
        solid(side * deck + 1.45 * edge, v, 0.28, 0.28, rise - SLAB);
    // A flight is a run of short level pieces.
    const PIECES = 14;
    for (let i = 0; i < PIECES; i++) {
      const k = (i + 0.5) / PIECES;
      const near = head - k * (head - foot),
        far = back - k * (back - backFoot);
      const a = bridgeFloor(near, landing)!,
        b = bridgeFloor(deck, far)!;
      const w = (head - foot) / PIECES,
        d = (back - backFoot) / PIECES;
      above(side * near, landing, w, width, a, a - SLAB);
      roof(side * near, landing, w, 3.8, a);
      above(side * deck, far, width, d, b, b - SLAB);
      roof(side * deck, far, 3.8, d, b);
    }
  }
}
/** u of the columns under the landing, v of those under the deck. */
export const trestles = [head + 0.4, end - 0.4];
export const piers = [7, -8.6, -22];
/** v of the poles that carry the power lines past the roof. */
export const lines = [-8, 17];
