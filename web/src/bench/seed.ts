// Benchmarks draw the same city every time: Math.random is replaced by a
// seeded generator before the game loads, and seeded again for each scenario.

/** Whether this page was opened to measure (?bench or ?bench=fort-drive,…). */
export const benching = (search = globalThis.location?.search ?? "") =>
  new URLSearchParams(search).has("bench");

/** Pure: a mulberry32 generator. */
export function randomFrom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedRandom(seed = 1) {
  Math.random = randomFrom(seed);
}
