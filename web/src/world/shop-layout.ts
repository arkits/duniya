// Clockwise numbering of bays on a block. Alternate the business and the sign
// independently. Both rendering and collision placement read this layout.
// Indices match the first eight trades in storefronts.ts. Keep crates
// on the same thresholds as before, including around the tea house.
const sequence = [
  0, 1, 4, 3, 6, 7, 5, 2, 1, 3, 0, 4, 2, 6, 0, 5, 1, 4, 3, 7, 6, 5, 2, 7,
];
export const hasShopCrates = (shop: number) =>
  shop === 1 || shop === 3 || shop === 5 || shop === 6;
export function shopAt(
  i: number,
  j: number,
  k: number,
  l: number,
  rotation: number,
  u: number,
) {
  const bay =
    rotation === -Math.PI / 2
      ? l
      : rotation === Math.PI / 2
        ? 4 - l
        : rotation === 0
          ? k
          : 3 - k;
  const block = 3 * (j + 3) + i;
  const offset = ((rotation / Math.PI) * 2 + 2) * 3 + block * 5;
  return sequence[(offset + bay * 2 + (u > 0 ? 1 : 0)) % sequence.length];
}

// Canvas awnings over the shop openings: colourway, stripe pattern, pitch,
// depth and valance all come from one seed. Every awning hangs from the same
// wall line, so pitch and depth only change how far and how low it reaches.
const colourways = [
  [0x9f3e30, 0xe0cb9f], // brick red and cream
  [0x4a705c, 0xe0cb9f], // bottle green and cream
  [0x2e5a85, 0xe8e4d8], // navy and white
  [0xb5482a, 0xe8b33c], // rust and saffron
  [0x6b2a3a, 0xd9b45a], // maroon and gold
  [0x2b7a78, 0xf0e6cc], // teal and cream
  [0xc9952b, 0x3f6b3a], // mustard and leaf green
  [0x8a3b6b, 0xe7d3c7], // magenta and blush
  [0x47494a, 0xd9d2c0], // charcoal and beige
];
// 1 marks a strip in the second colour.
const patterns = [
  (s: number) => s % 2, // even stripes
  (s: number) => Math.floor(s / 3) % 2, // wide bands
  (s: number) => (s % 3 === 1 ? 1 : 0), // pinstripe on a solid sheet
  (s: number) => (s < 2 || s > 15 ? 1 : 0), // solid with edge bands
  (s: number) => (s >= 6 && s < 12 ? 1 : 0), // centre panel
  () => 0, // plain sheet
];
const tarpaulin = 0x2c6aad;
export const AWNING_STRIPS = 18;
export const AWNING_WALL = { offset: 6.372, height: 2.678 };

export function awningAt(seed: number) {
  // murmur3's finaliser, so neighbouring seeds land far apart.
  let h = seed ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;
  const pick = (n: number) => {
    const v = h % n;
    h = Math.floor(h / n);
    return v;
  };
  // Roughly one shop in eight has rigged a plain blue tarpaulin instead.
  const tarp = pick(8) === 0;
  const [main, accent] = tarp
    ? [tarpaulin, tarpaulin]
    : colourways[pick(colourways.length)];
  const stripe = tarp ? patterns[5] : patterns[pick(patterns.length)];
  const pitch = tarp ? 0.18 : 0.18 + pick(4) * 0.06;
  const depth = 1.05 + pick(4) * 0.1;
  const valance = tarp ? "none" : ["flat", "scallop", "deep"][pick(3)];
  // Solid sheets read better with a contrasting valance trim.
  const trimmed = stripe === patterns[3] || stripe === patterns[5];
  const strips = Array.from({ length: AWNING_STRIPS }, (_, s) => {
    const fabric = stripe(s) ? accent : main;
    const drop =
      valance === "none"
        ? 0
        : valance === "deep"
          ? 0.26
          : valance === "scallop" && s % 2
            ? 0.25
            : 0.16;
    return { fabric, trim: trimmed && !tarp ? accent : fabric, drop };
  });
  return { pitch, depth, strips };
}

// The tea shop faces west at the corner of the market avenue.
export const TEA_HOUSE = { x: 84, z: 15, depth: 1.65 };

export function teaAwning() {
  const strips = Array.from({ length: AWNING_STRIPS }, (_, i) => {
    const fabric = i % 2 ? 0xf7dfb5 : 0xb64331;
    return { fabric, trim: fabric, drop: 0.195 };
  });
  return { pitch: 0.225, depth: 1.34, strips };
}
