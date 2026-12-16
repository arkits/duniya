// The covered footbridges at Bandra Railway Station, one at each end of the
// ticket hall. A flight climbs from the forecourt to a landing, a deck crosses
// the tracks, and a second flight comes down behind them. Shared by the mesh,
// the walking surface and the walls. Distances are from the station pin: `u`
// runs along the ticket hall, `v` out of its entrance, and the two bridges
// mirror each other in `u`.
export const BRIDGE = {
  rise: 6.28, // the decks, above the forecourt
  width: 3.2,
  landing: 10.8, // v: centre line of the first flight and the landing
  foot: 14.35, // u: bottom of the first flight
  head: 23.5, // u: top of the first flight
  end: 42.5, // u: far end of the landing
  deck: 38, // u: centre line of the deck over the tracks
  front: 9.2, // v: where that deck leaves the landing
  back: -17.2, // v: top of the second flight
  beyond: -1.21, // the ground behind the tracks
  steps: [34, 42],
};
/** The local train and its bed, which nobody can walk through. */
export const TRACK = { v: -12, bed: 101, train: 97, width: 3.1, height: 4.4 };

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
  const a = Math.abs(u),
    y = feet ?? ground,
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
  [-TRACK.bed / 2, TRACK.bed / 2, TRACK.v - 2.5, TRACK.v + 2.5],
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
  solid(0, TRACK.v, TRACK.bed, 4.45, -0.05);
  solid(0, TRACK.v, TRACK.train, TRACK.width, TRACK.height);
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
export const trestles = [head + 0.4, head + 7.9, end - 0.4];
export const piers = [7, -6, -16];
