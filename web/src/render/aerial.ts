// City aerial perspective controls, shared by the atmosphere (writes the
// per-district amounts each frame), the composite (reads them) and the game
// loop (turns them off inside arenas, which keep their own art direction).
// Plain data, no three.js, so the weights can be unit tested.

export const AERIAL = Object.freeze({
  // shafts: sun shafts through gaps between buildings (0..1).
  // depth: long-range scattering that washes out colour and contrast on
  //   distant facades so streets read in layers (0..1).
  fort: { shafts: 0.55, depth: 0.6 },
  harbour: { shafts: 0.45, depth: 0.5 },
  bridge: { shafts: 0.3, depth: 0.45 },
  night: { shafts: 0, depth: 0.3 },
  golden: { shafts: 0.5, depth: 0.5 },
});

/** Mutable state read by post/composite.ts every frame. */
export const aerial = {
  city: 1,
  shafts: AERIAL.fort.shafts,
  depth: AERIAL.fort.depth,
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Pure: blend the district amounts with the atmosphere's location weights
 * (same zones the film grade uses). Night wins over the others.
 */
export function aerialWeights({
  night = 0,
  bridge = 0,
  harbour = 0,
  golden = 0,
  lookout = 0,
} = {}) {
  const out: Record<string, number> = {};
  for (const k of ["shafts", "depth"] as const) {
    let v = mix(AERIAL.fort[k], AERIAL.harbour[k], harbour);
    v = mix(v, AERIAL.bridge[k], bridge);
    v = mix(v, AERIAL.golden[k], golden);
    v = mix(v, AERIAL.night[k], night);
    // Distance stays legible from the hilltop.
    out[k] = k === "depth" ? v * (1 - 0.6 * lookout) : v;
  }
  return out;
}

/** Inside arenas (city = false) the composite skips the city-only effects. */
export function setAerialCity(city: boolean) {
  aerial.city = city ? 1 : 0;
}
