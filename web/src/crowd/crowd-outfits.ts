import { bodyBuild, pickBodyType } from "./body-types.ts";

// Wardrobe rules for the crowd. Pure data and functions, no three.js, so the
// same table can drive another engine. Colours are sRGB hex.
//
// A dressed person is { kind, top, bottom, drape, mask, pattern, sleeve,
// shoe, skin, hair }:
//   top     blouse, shirt, kameez or kurta (also the knee drape colour)
//   bottom  trousers, jeans, salwar or pyjama
//   drape   sari, dupatta or cap colour
//   mask    garment pieces and body bands (see PIECES)
//   pattern 0 plain, 1 checks, 2 stripes, 3 block print, 4 bands, 5 diamonds,
//           6 football kit, 7 cricket fielders, 8 cricket batters, 9 street sweepers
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
  glasses: 256,
  shades: 512,
  earrings: 1024,
  flowers: 2048,
  pack: 4096,
  sling: 8192,
  knit: 16384,
  vest: 32768,
  clean: 65536,
  tee: 131072,
  apron: 262144,
  walking: 524288, // transient flag for stride deformation
  plait: 1048576,
  curls: 2097152,
  part: 4194304,
  /** Brushed back on men, worn open on women. */
  crop: 8388608,
};

export const SARI = [
  0x923451, 0xc06b37, 0x336659, 0x396e79, 0x9b3032, 0xbb8f42, 0xd2947a,
  0x394e78, 0x693553, 0xe0ae62, 0x68773e, 0xb45669,
];
export const BLOUSE = [
  0x8c1d2a, 0xd4a11e, 0x1b3d6e, 0x5b1d4f, 0x1d5c46, 0xe8d6b0,
];
export const KAMEEZ = [
  0xdecfb9, 0xa24661, 0x417580, 0xd7a558, 0x695473, 0xe1dacc, 0xb56448,
  0x83a797, 0x862d3e, 0x425d83,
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
function policeKit(rnd: () => number, remaining: number[]) {
  if (!remaining.length) remaining.push(...POLICE_KITS.keys());
  return remaining.splice(Math.floor(rnd() * remaining.length), 1)[0];
}

const pick = (rnd: () => number, list: number[]) =>
  list[Math.floor(rnd() * list.length) % list.length];

/** Dress one person. rnd() returns [0, 1). */
/** Someone's clothes; styleResident() adds their build. */
export type Outfit = ReturnType<typeof dress> & {
  bodyType?: string;
  bodySeed?: number;
};
export function dress(
  rnd: () => number,
  {
    female = false,
    role = null,
    child = false,
    kits = null,
  }: {
    female?: boolean;
    role?: string | null;
    child?: boolean;
    kits?: number[] | null;
  } = {},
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
  if (role === "sweeper") {
    const drape = pick(rnd, [0xb8461d, 0xd55b22, 0xa33129]);
    return {
      ...base,
      kind: "uniform",
      top: pick(rnd, [0x8c764a, 0x80693d, 0x978055]),
      bottom: drape,
      drape,
      mask: P.long | P.earrings | P.part,
      pattern: 9,
      sleeve: 0,
      shoe: 0.9,
    };
  }
  if (role === "driver" && !child) {
    const khaki = pick(rnd, [0xa58c65, 0xab9777, 0x907552, 0xae9267]);
    return {
      ...base,
      kind: "uniform",
      top: khaki,
      bottom: khaki,
      drape: khaki,
      sleeve: 0,
      mask: P.belt | P.crop,
    };
  }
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
    if (!child && r < 0.46) {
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
  if (child || r < 0.36) {
    const cap = !child && rnd() < 0.22;
    return {
      ...base,
      kind: "tee",
      top: pick(rnd, TEE),
      bottom: pick(rnd, rnd() < 0.7 ? JEANS : TROUSERS),
      drape: cap ? pick(rnd, TEE) : 0,
      mask: P.tee | (cap ? P.cap : 0),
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
export function stature(rnd: () => number, female: boolean, child: boolean) {
  if (child) return 1.02 + rnd() * 0.32;
  return female ? 1.44 + rnd() * 0.36 : 1.54 + rnd() * 0.38;
}

// Reroll just the most visible cloth in a cluster. Never change another
// person's appearance after they have been placed (or when two paths cross).
export function distinguish(o: Outfit, nearby: Set<number>) {
  const palette = {
    sari: SARI,
    salwar: KAMEEZ,
    western: TEE,
    tee: TEE,
    shirt: SHIRT,
    kurta: KURTA,
  }[o.kind as "sari" | "salwar" | "western" | "tee" | "shirt" | "kurta"];
  if (!palette) return;
  const sari = o.kind === "sari";
  const base = sari ? o.drape : o.top;
  if (!nearby.has(base)) return;
  const start = palette.indexOf(base);
  for (let i = 1; i <= palette.length; i++) {
    const colour = palette[(i + start) % palette.length];
    if (nearby.has(colour)) continue;
    if (!sari || o.top === base) o.top = colour;
    if (sari) o.bottom = o.drape = colour;
    return;
  }
}

// Use an independent stream for styling. Adding a new accessory must not
// move the other people on the street or restart their behaviour sequences.
export function styleResident(
  o: Outfit,
  seed: number,
  {
    child,
    female,
    role,
    seated,
  }: { child: boolean; female: boolean; role?: string; seated?: boolean },
) {
  let state = Math.floor(seed * 4294967296);
  const roll = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const P = PIECES;
  o.bodyType = pickBodyType(roll());
  o.bodySeed = roll();
  const build = bodyBuild(o.bodyType, o.bodySeed, child);
  if (role === "police" || o.kind === "uniform") return build;
  if (child || roll() < 0.42) o.mask |= P.clean;
  if (o.kind === "western" && !o.sleeve) o.mask |= P.tee;
  if (role === "football") {
    o.pattern = 6;
    return build;
  }
  if (o.mask & P.tee) o.pattern = roll() < 0.56 ? 4 : 0;
  if (o.mask & (P.long | P.short)) {
    if (roll() < 0.34) o.pattern = 5;
  } else if (o.kind === "shirt" && roll() < 0.34) {
    o.mask |= P.vest;
    o.drape = pick(roll, [0x32434f, 0x79392f, 0x426055, 0x604b41, 0x242942]);
  }
  if (female && !child && roll() < 0.64) o.mask |= P.earrings;
  if (female && !child && roll() < 0.27) o.mask |= P.flowers;
  if (female && !(o.mask & P.flowers) && roll() < (child ? 0.63 : 0.35))
    o.mask |= P.plait;
  if (!(o.mask & P.cap) && !female && roll() < 0.14) o.mask |= P.knit;
  if (!(o.mask & (P.cap | P.knit))) {
    const style = (seed * 47) % 1;
    // Open hair is for the young, with nothing woven or pinned into it.
    const open = !(o.mask & (P.flowers | P.plait) || o.hair);
    if (style < 0.22) o.mask |= P.curls;
    else if (style < 0.6 || (female && !open)) o.mask |= P.part;
    else o.mask |= P.crop;
  }
  if (roll() < (o.hair ? 0.61 : 0.19)) o.mask |= P.glasses;
  else if (!child && roll() < 0.15) o.mask |= P.shades;
  if (role === "vendor") o.mask |= P.apron;
  else if (!seated && role !== "seller" && !(o.mask & P.shawl)) {
    const bag = roll();
    if (bag < (role === "passenger" ? 0.72 : child ? 0.65 : 0.19)) {
      o.mask &= ~P.plait;
      o.mask |= P.pack;
    } else if (!child && bag < 0.38) o.mask |= P.sling;
  }
  return build;
}

/** Idle pose for someone standing still: 0-2 talking, 13 photographing, 14 phone. */
export function idlePose(rnd: () => number, role?: string) {
  if (role === "photo") return 13;
  if (role === "police") return Math.floor(rnd() * 3);
  const r = rnd();
  return r < 0.1 ? 13 : r < 0.24 ? 14 : Math.floor(rnd() * 3);
}
