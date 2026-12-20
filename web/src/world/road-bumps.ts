// Potholes and speed breakers: where they are and how far they lift a wheel or
// let it down. No three.js, so driving, traffic and the tests share it.
// render/road-bumps.ts draws them.
//
//   const bumps = createRoadBumps(streets)
//   bumps.show.potholes = false    either kind on or off, at any time. One that
//   bumps.show.breakers = false    is off is neither drawn nor felt
//   bumps.at(x, z, feet)           m above the road surface, below 0 in a hole
//   bumps.breakerAhead(...)        for traffic, to slow down in time
//
// Every street gets its own from its id, the same on each visit. WEAR says how
// badly the roads of a neighbourhood are kept, and so how many potholes it has.

import { AVENUES, HALF, STREETS } from "./fort-plan.ts";
import { FOOTPATH, isOpen } from "./open/geo.ts";
import { atDriveway } from "./open/petrol.ts";
import { kerbLeft } from "./open/rail-track.ts";
import { hash } from "./open/scatter.ts";
import { atGrade } from "./open/streets.ts";
import type { Streets } from "../types/open-world.ts";
import type { Street } from "../types/streets.ts";
import type { XZ } from "../types/vehicles.ts";

export interface Bump {
  kind: "pothole" | "breaker";
  x: number;
  y: number; // of the road under it
  z: number;
  /** Unit direction of the street. */
  dx: number;
  dz: number;
  /** m from its middle to its edge, along the street and across it. */
  long: number;
  wide: number;
  /** m up to the top of a breaker, or down to the bottom of a pothole. */
  size: number;
  /** 0..1, for whatever else makes one differ from the next. */
  seed: number;
  /** The street of the map whose asphalt it is in. Fort's is all one. */
  street: Street | null;
}

/**
 * 0 for roads that are always freshly laid, 1 for those that nobody mends: the
 * settlements and industrial fringes against the avenues of the well-off.
 */
export const WEAR: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(
    (
      [
        [1, "Dharavi, Govandi East, Shivaji Nagar, Cheeta Camp, Mankhurd"],
        [0.88, "Govandi West, Deonar, Indira Nagar, Mahul, Darukhana, Malwani"],
        [0.88, "Sonapur, Golibar, Sion East"],
        [0.75, "Antop Hill, Asalpha, Saki Naka, Kurla West, Tulsi Wadi"],
        [0.75, "Nehru Nagar, Sewri, Wagle Industrial Estate"],
        [0.6, "Kurla East, Dongri, Masjid Bunder, Nagpada, Chinch Bunder"],
        [
          0.6,
          "Cotton Green, Wadala, Fertilizer Colony, Guru Tegh Bahadur Nagar",
        ],
        [0.6, "Mahim, Bandra East, Kherwadi, Chembur"],
        [0.6, "Bhandup West, Vikhroli East, Dindoshi, Lokmanya Nagar, MIDC"],
        [0.2, "Chandivali, Andheri West, Oshiwara, Santacruz West, Dadar West"],
        [
          0.2,
          "Vile Parle West, Lower Parel, Tardeo, Matunga East, Matunga West",
        ],
        [0.2, "Thakur Village, Vasant Vihar, Pirojsha Godrej Nagar"],
        [0.08, "Colaba, Fort, Gamdevi, Mahalakshmi, Worli, Prabhadevi, Khar"],
        [0.08, "Bandra West, Juhu, Powai, Anushakti Nagar"],
        [0, "Malabar Hill, Cumballa Hill, Bandra Kurla Complex"],
      ] as const
    ).flatMap(([wear, names]) => names.split(", ").map((name) => [name, wear])),
  ),
);
const USUAL = 0.4; // everywhere else
const SOFT = 140; // m: the roads change little by little between two places

/** Potholes to 100 m of a side street, where the roads are kept like that. */
export const potholesPer100m = (wear: number) => 0.4 + 54 * wear ** 2;
const SIDE = 6; // m from the middle of such a street to its kerb
// Of that to the same area: the main roads are mended first, but not by much.
const BY_CLASS = [1, 0.95, 0.85];

const ENDS = 9; // m of a street next to a junction without any
const CELL = 8; // m
const REACH = 1.6; // m that a car's middle may be off the height of its bump
const FLAT = 0.45; // of a pothole's radius is its bottom
const TAPER = 0.35; // m that a breaker slopes down over to the gutter
const GUTTER = 0.3; // m it leaves free for the rain

/** How a breaker rises, -1 and 1 being its edges. */
export const hump = (t: number) =>
  Math.abs(t) < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * t) : 0;
/** How deep a pothole is, 0 being its middle and 1 its edge. */
export function bowl(r: number) {
  const t = Math.max(0, Math.min(1, (1 - r) / (1 - FLAT)));
  return t * t * (3 - 2 * t);
}

/** How worn the roads are at a point of the map, 0..1. */
export function roadWearAt(
  places: readonly (XZ & { name: string })[],
  x: number,
  z: number,
) {
  let sum = 0,
    total = 0;
  for (const p of places) {
    const w = 1 / ((p.x - x) ** 2 + (p.z - z) ** 2 + SOFT * SOFT) ** 3;
    sum += w * (WEAR[p.name] ?? USUAL);
    total += w;
  }
  return total ? sum / total : USUAL;
}

/** m/s at which traffic comes up to a breaker that is `room` m ahead. */
export const breakerPace = (room: number) =>
  Math.sqrt(9 + 4 * Math.max(0, room - 2));

const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export function createRoadBumps(streets: Streets) {
  const all: Bump[] = [],
    cells = new Map<number, Bump[]>(),
    breakers = new Map<Street, number[]>(); // m along each street
  const show = { potholes: true, breakers: true };

  function add(bump: Bump) {
    all.push(bump);
    const { x, z, dx, dz, long, wide } = bump,
      ex = Math.abs(dx) * long + Math.abs(dz) * wide,
      ez = Math.abs(dz) * long + Math.abs(dx) * wide;
    for (let i = Math.floor((x - ex) / CELL); i * CELL <= x + ex; i++)
      for (let j = Math.floor((z - ez) / CELL); j * CELL <= z + ez; j++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k)!.push(bump);
      }
  }

  /**
   * Nothing but this street's own level asphalt out to `wide` at each side, and
   * not the way into a petrol station.
   */
  function plain(street: Street, s: number, off: number, wide: number) {
    const p = streets.along(street, s);
    for (const side of [off - wide, off, off + wide]) {
      const x = p.x - p.dz * side,
        z = p.z + p.dx * side;
      if (
        !isOpen(x, z) ||
        kerbLeft(x, z) < 1 ||
        atDriveway(x, z) ||
        streets.paved(x, z, street, FOOTPATH)
      )
        return false;
    }
    return true;
  }

  function layBreakers(street: Street, chance: (salt: number) => number) {
    const list: number[] = [];
    if (street.class > 1 || street.length < 60 || street.core) return list;
    const place = (s: number, salt: number) => {
      const long = 0.75 + 0.75 * chance(salt),
        wide = street.half - GUTTER,
        a = streets.along(street, s - 2.5),
        b = streets.along(street, s + 2.5);
      if (
        s < ENDS + 5 ||
        s > street.length - ENDS - 5 ||
        list.some((other) => Math.abs(other - s) < 35) ||
        street.crossings.some((c) => Math.abs(c - s) < 5) ||
        a.dx * b.dx + a.dz * b.dz < 0.995 ||
        ![-2.5, 0, 2.5].every((d) => plain(street, s + d, 0, wide))
      )
        return;
      list.push(s);
      const p = streets.along(street, s);
      add({
        kind: "breaker",
        x: p.x,
        y: p.y,
        z: p.z,
        dx: p.dx,
        dz: p.dz,
        long,
        wide,
        size: 0.075 + 0.035 * chance(salt + 1),
        seed: chance(salt + 2),
        street,
      });
    };
    // Ahead of the places where people cross, and now and then in between.
    const often = street.class ? 0.3 : 0.5;
    for (const [i, s] of street.crossings.entries())
      if (chance(100 + i) < often)
        place(s + (s < street.length / 2 ? 8 : -8), 110 + 5 * i);
    const gap = 110,
      slots = Math.floor(street.length / gap);
    for (let i = 0; i < slots; i++)
      if (chance(200 + i) < often)
        place((i + 0.3 + 0.4 * chance(300 + i)) * gap, 400 + 5 * i);
    return list;
  }

  function layPotholes(
    street: Street,
    humps: number[],
    chance: (salt: number) => number,
  ) {
    const STEP = 25; // m
    for (let i = 0; i * STEP < street.length; i++) {
      const from = i * STEP,
        long = Math.min(STEP, street.length - from),
        middle = streets.along(street, from + long / 2),
        wear = roadWearAt(streets.places, middle.x, middle.z),
        // Some stretches are worse than others.
        patchy = 0.7 + 0.6 * chance(1000 + i),
        many =
          (potholesPer100m(wear) *
            BY_CLASS[street.class] *
            ((street.half - (street.core || 0)) / SIDE) *
            patchy *
            long) /
          100;
      const count = Math.floor(many + chance(2000 + i));
      for (let k = 0; k < count; k++) {
        const salt = 3000 + 97 * i + 7 * k,
          s = from + long * chance(salt),
          // The worse the road, the bigger they get before anyone comes.
          grown = chance(salt + 1) ** 1.4 * (0.35 + 0.65 * wear),
          wide = 0.28 + 0.8 * grown,
          along = wide * (0.8 + 0.7 * chance(salt + 2)),
          room = street.half - 0.7 - wide,
          inner = street.core ? street.core + 0.5 + wide : 0,
          off =
            (inner + (room - inner) * chance(salt + 3) ** 0.8) *
            (chance(salt + 4) < 0.5 ? -1 : 1);
        if (
          room < inner ||
          s < ENDS ||
          s > street.length - ENDS ||
          humps.some((h) => Math.abs(h - s) < 2.5 + along) ||
          !plain(street, s, off, wide)
        )
          continue;
        const p = streets.along(street, s),
          x = p.x - p.dz * off,
          z = p.z + p.dx * off;
        if (near(x, z, wide + 0.35)) continue;
        add({
          kind: "pothole",
          x,
          y: p.y,
          z,
          dx: p.dx,
          dz: p.dz,
          long: along,
          wide,
          size: 0.045 + 0.09 * grown + 0.02 * chance(salt + 5),
          seed: chance(salt + 6),
          street,
        });
      }
    }
  }
  /** Is there one already whose edge is that close? */
  function near(x: number, z: number, reach: number) {
    for (let i = Math.floor((x - reach) / CELL); i * CELL <= x + reach; i++)
      for (let j = Math.floor((z - reach) / CELL); j * CELL <= z + reach; j++)
        for (const b of cells.get(key(i, j)) ?? [])
          if (Math.hypot(b.x - x, b.z - z) < reach + Math.min(b.long, b.wide))
            return true;
    return false;
  }

  for (const street of streets.streets) {
    if (street.span || !atGrade(street)) continue;
    const chance = (salt: number) => hash(street.id + 1, salt, 77);
    const humps = layBreakers(street, chance);
    if (humps.length) breakers.set(street, humps);
    layPotholes(street, humps, chance);
  }
  for (const bump of fortBumps()) {
    add(bump);
    if (bump.kind !== "breaker") continue;
    for (const street of streets.fort) {
      const p = streets.along(street, 0),
        s = (bump.x - p.x) * p.dx + (bump.z - p.z) * p.dz,
        aside = Math.abs((bump.x - p.x) * p.dz - (bump.z - p.z) * p.dx);
      if (aside < 1 && s > 0 && s < street.length)
        breakers.set(street, [...(breakers.get(street) ?? []), s]);
    }
  }

  return {
    show,
    all: all as readonly Bump[],
    shown: (bump: Bump) =>
      bump.kind === "pothole" ? show.potholes : show.breakers,
    /**
     * How far the road surface is raised at a point, m. `feet` tells the road
     * from a flyover over it.
     */
    at(x: number, z: number, feet?: number) {
      const list = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
      if (!list) return 0;
      let rise = 0;
      for (const b of list) {
        if (b.kind === "pothole" ? !show.potholes : !show.breakers) continue;
        if (feet !== undefined && Math.abs(feet - b.y) > REACH) continue;
        const px = x - b.x,
          pz = z - b.z,
          u = (px * b.dx + pz * b.dz) / b.long,
          across = pz * b.dx - px * b.dz;
        rise +=
          b.kind === "pothole"
            ? -b.size * bowl(Math.hypot(u, across / b.wide))
            : b.size *
              hump(u) *
              Math.max(0, Math.min(1, (b.wide - Math.abs(across)) / TAPER));
      }
      return rise;
    },
    /** m to the next breaker down a street, a little below 0 while over it. */
    breakerAhead(street: Street, s: number, dir: number) {
      let least = Infinity;
      if (show.breakers)
        for (const at of breakers.get(street) ?? []) {
          const room = (at - s) * dir;
          if (room > -3 && room < least) least = room;
        }
      return least;
    },
  };
}
export type RoadBumps = ReturnType<typeof createRoadBumps>;

/**
 * Fort's, which is laid out by hand: a breaker halfway down some of its blocks,
 * and the few potholes of a road that is looked after.
 */
function fortBumps(): Bump[] {
  const [, main, outer] = AVENUES,
    [, north, middle, south] = STREETS;
  const breaker = (x: number, z: number, along: boolean): Bump => ({
    kind: "breaker",
    x,
    y: 0,
    z,
    dx: along ? 0 : 1,
    dz: along ? 1 : 0,
    long: 1.2,
    wide: HALF - GUTTER - 0.2,
    size: 0.085,
    seed: hash(x, z, 5),
    street: null,
  });
  const pothole = (x: number, z: number, wide: number): Bump => ({
    kind: "pothole",
    x,
    y: 0,
    z,
    dx: 0,
    dz: 1,
    long: wide * 1.25,
    wide,
    size: 0.05 + 0.04 * wide,
    seed: hash(x, z, 6),
    street: null,
  });
  return [
    breaker(main, (north + middle) / 2, true),
    breaker(outer, (middle + south) / 2, true),
    breaker(outer, north - 42, true),
    breaker((main + outer) / 2, south, false),
    pothole(main + 2.6, middle + 31, 0.42),
    pothole(main - 3.1, south - 20, 0.36),
    pothole(outer - 2.4, north + 25, 0.5),
    pothole(outer + 3, south + 22, 0.4),
    pothole((main + outer) / 2 + 9, middle + 2.7, 0.45),
  ];
}
