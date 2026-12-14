// Wardrobe rules for the crowd. Pure data and functions, no three.js, so the
// same table can drive another engine. Colours are sRGB hex.
//
// A dressed person is { kind, top, bottom, drape, mask, pattern, sleeve,
// shoe, skin, hair }:
//   top     blouse, shirt, kameez or kurta (also the knee drape colour)
//   bottom  trousers, jeans, salwar or pyjama
//   drape   sari, dupatta or cap colour
//   mask    garment pieces and body bands (see PIECES)
//   pattern 0 plain, 1 checks, 2 stripes, 3 small print, or police kit index
//   sleeve  0 short sleeves (bare forearms), 1 full sleeves
//   shoe    0 dark leather .. 1 light sandals
//   skin    0 wheatish .. 1 deep brown
//   hair    0 black .. 1 grey

export const PIECES = {
  long: 1, // floor-length drape (sari)
  short: 2, // knee-length drape (kameez, kurta)
  shawl: 4, // pallu or dupatta over the left shoulder
  cap: 8, // peaked cap
  phone: 16, // phone in hand
  belt: 32, // dark belt at the waist
  pallu: 64, // sari pallu across the chest and bare midriff
  uniform: 128, // police shirt atlas, shoulder patch and cap trim
};

export const SARI = [
  0xb3164e, 0xe0701b, 0x0f7a5c, 0x1f8fa0, 0xc0262b, 0xd9a21b, 0xe99a7e,
  0x2a3f9a, 0x7a1f6e, 0xf2c14e, 0x3b8f3a, 0xd14f8a,
];
export const BLOUSE = [
  0x8c1d2a, 0xd4a11e, 0x1b3d6e, 0x5b1d4f, 0x1d5c46, 0xe8d6b0,
];
export const KAMEEZ = [
  0xf0e2c8, 0xc63d62, 0x2f8f9d, 0xe8b13a, 0x6c4a9e, 0xf3f0e7, 0xd45d33,
  0x86b6a0, 0xa62639, 0x3a5aa8,
];
export const SALWAR = [0xf4efe2, 0xe9dcc0, 0x22262e, 0xc8b37f, 0xf0d9da];
export const SHIRT = [
  0xf2f1ec, 0xdfe7ee, 0xa9c4de, 0xc8d5b9, 0xe9d8c4, 0x6d86a8, 0xd9c7a1,
  0x9b3b3b, 0x3d5a80, 0xf0f0f0, 0x7a8a6a,
];
export const TEE = [
  0x1c1c1f, 0x2b4d7e, 0xb22b2b, 0xe8e6df, 0x3c6e47, 0xe0a42a, 0x6b6b6b,
];
export const TROUSERS = [
  0x2a2c31, 0x3a3f4c, 0x56524a, 0x1e2433, 0x7d6c55, 0x2f3d52,
];
export const JEANS = [0x2c3e5c, 0x3c5577, 0x1f2a3c, 0x232326];
export const KURTA = [
  0xf4f0e4, 0xefe3c4, 0xe7b04a, 0xb9d3e0, 0xd9e5d2, 0xc06b2a,
];
// Sampled from the plain cloth between details in police.webp, after
// applying the same exposure as the shirt in uniformColour.
export const POLICE_KITS = [
  { top: 0x967046, bottom: 0x91714c, drape: 0x222d46, sleeve: 0 },
  { top: 0x976f42, bottom: 0x967953, drape: 0xa78353, sleeve: 1 },
  { top: 0x96734c, bottom: 0x99805a, drape: 0x293448, sleeve: 0 },
];

// Draw without replacement within one plaza. Consume one random number
// per officer so changing the kits doesn't reshuffle the rest of the city.
function policeKit(rnd, remaining) {
  if (!remaining.length) remaining.push(...POLICE_KITS.keys());
  return remaining.splice(Math.floor(rnd() * remaining.length), 1)[0];
}

const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];

/** Dress one person. rnd() returns [0, 1). */
export function dress(
  rnd,
  { female = false, role = null, child = false, kits = null } = {},
) {
  const P = PIECES;
  const skin = Math.min(1, rnd() * 0.85 + rnd() * 0.25);
  const hair = !child && rnd() < (female ? 0.06 : 0.16) ? 0.4 + rnd() * 0.5 : 0;
  const base = {
    skin,
    hair,
    pattern: 0,
    sleeve: 1,
    shoe: rnd() * 0.5,
    mask: 0,
  };
  if (role === "police" && !child) {
    const pattern = policeKit(rnd, kits ?? []);
    return {
      ...base,
      kind: "police",
      ...POLICE_KITS[pattern],
      pattern,
      mask: P.cap | P.belt | P.uniform,
      shoe: 0,
    };
  }
  const r = rnd();
  if (female) {
    if (r < (child ? 0.15 : 0.46)) {
      const drape = pick(rnd, SARI);
      return {
        ...base,
        kind: "sari",
        top: rnd() < 0.45 ? drape : pick(rnd, BLOUSE),
        bottom: drape,
        drape,
        mask: P.long | P.shawl | P.pallu,
        pattern: rnd() < 0.55 ? 3 : 0,
        sleeve: 0,
        shoe: 0.6 + rnd() * 0.4,
      };
    }
    if (r < (child ? 0.55 : 0.82)) {
      const top = pick(rnd, KAMEEZ);
      return {
        ...base,
        kind: "salwar",
        top,
        bottom: pick(rnd, SALWAR),
        drape: rnd() < 0.5 ? pick(rnd, SALWAR) : pick(rnd, SARI),
        mask: P.short | (rnd() < 0.6 && !child ? P.shawl : 0),
        pattern: rnd() < 0.45 ? 3 : rnd() < 0.2 ? 2 : 0,
        sleeve: rnd() < 0.7 ? 1 : 0,
        shoe: 0.5 + rnd() * 0.5,
      };
    }
    return {
      ...base,
      kind: "western",
      top: pick(rnd, rnd() < 0.5 ? KAMEEZ : TEE),
      bottom: pick(rnd, JEANS),
      drape: 0,
      pattern: rnd() < 0.25 ? 2 : 0,
      sleeve: rnd() < 0.5 ? 1 : 0,
    };
  }
  if (r < (child ? 0.05 : 0.14)) {
    const top = pick(rnd, KURTA);
    return {
      ...base,
      kind: "kurta",
      top,
      bottom: rnd() < 0.7 ? 0xf2eee3 : pick(rnd, TROUSERS),
      drape: 0,
      mask: P.short,
      pattern: 0,
      sleeve: 1,
      shoe: 0.5 + rnd() * 0.5,
    };
  }
  if (r < (child ? 0.6 : 0.36)) {
    const cap = !child && rnd() < 0.22;
    return {
      ...base,
      kind: "tee",
      top: pick(rnd, TEE),
      bottom: pick(rnd, rnd() < 0.7 ? JEANS : TROUSERS),
      drape: cap ? pick(rnd, TEE) : 0,
      mask: cap ? P.cap : 0,
      pattern: rnd() < 0.2 ? 2 : 0,
      sleeve: 0,
    };
  }
  return {
    ...base,
    kind: "shirt",
    top: pick(rnd, SHIRT),
    bottom: pick(rnd, rnd() < 0.3 ? JEANS : TROUSERS),
    drape: 0,
    mask: rnd() < 0.5 ? P.belt : 0,
    pattern: rnd() < 0.3 ? 1 : rnd() < 0.15 ? 2 : 0,
    sleeve: rnd() < 0.55 ? 1 : 0,
  };
}

/** Standing height in metres for an adult or child, before the scan's own height. */
export function stature(rnd, female, child) {
  if (child) return 1.0 + rnd() * 0.32;
  return female ? 1.5 + rnd() * 0.15 : 1.6 + rnd() * 0.2;
}

/** Idle pose for someone standing still: 0-2 talking, 13 photographing, 14 phone. */
export function idlePose(rnd, role) {
  if (role === "photo") return 13;
  if (role === "police") return Math.floor(rnd() * 3);
  const r = rnd();
  return r < 0.1 ? 13 : r < 0.24 ? 14 : Math.floor(rnd() * 3);
}
