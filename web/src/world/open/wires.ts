// Electricity poles along the streets of the streamed map, and the wires hung
// between them: four conductors on the crossarm, sagging bundles of cable
// below, lines across the road to a service pole now and then, and drops into
// the buildings. Plain data, no three.js.
//
//   const wiring = createWiring(streets, signals)
//   wiring.plan(street)               the poles along a street
//   yield* wiring.tile(key, roof)
//                                     { poles, wires } that a tile draws
//
// Where the poles of a street stand depends on the street network alone, so
// the tile that owns a pole can hang the span to the next one before the tile
// that pole stands in has loaded. Each span belongs to the pole it starts at.
import { inDistrict } from "./district-layout.ts";
import { isOpen } from "./geo.ts";
import { inGrounds } from "./landmarks.ts";
import { atDriveway } from "./petrol.ts";
import { atStoreDoor } from "./gun-stores.ts";
import { onLanding } from "./pier-layout.ts";
import { hash } from "./scatter.ts";
import { KERB, atCrossing, atGrade } from "./streets.ts";
import type { Streets } from "../../types/open-world.ts";
import type { Signal, Street, StreetPoint } from "../../types/streets.ts";
import type { Wire } from "../../types/dressing.ts";
import type { Point } from "../../types/vehicles.ts";

/** The shape of the poles, in their own frame: +Z faces the carriageway. */
export const POLE = Object.freeze({
  height: 8.7,
  arm: 8.2, // middle of the crossarm
  wire: 8.42, // conductors, on top of the insulators
  pins: [-0.55, -0.18, 0.42, 0.85], // across the arm
  clamp: 6.85, // bracket for the cables
  serviceHeight: 7.4, // the short pole across the road
  serviceClamp: 6.6,
});
/** Line pole, the same with a junction box, service pole. */
export const MODELS = 3;

const PITCH = 36; // m between poles, give or take a slot
const SLOT = 6; // lamps and trees stand on whole slots, poles between them
const END = 11; // m clear of each end of a street
const APART = 18; // m at least between neighbours
const REACH = 54; // m, the longest span
const OFF = 0.45; // m outside the carriageway
const ACROSS = 0.4; // share of poles with lines across the road
const SIGNAL = 6; // m clear of a traffic light

export interface UtilityPole extends Point {
  yaw: number;
  /** 0 line pole, 1 the same with a junction box, 2 a service pole. */
  model: number;
}
interface Planned extends UtilityPole {
  s: number;
  slot: number;
  side: number;
  next?: Planned;
  prev?: Planned;
  twin?: Planned;
}

/** A point in a pole's frame: u along the street, v towards the road. */
function frame(p: UtilityPole, u: number, y: number, v: number) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  return [p.x + u * c + v * s, p.y + y, p.z - u * s + v * c];
}

export function createWiring(
  streets: Streets,
  signals: { junctions: Signal[][] },
) {
  // Traffic lights in 32 m cells, to keep the poles and their spans off them.
  const lights = new Map<string, Signal[]>();
  const cell = (x: number, z: number) =>
    `${Math.floor(x / 32)},${Math.floor(z / 32)}`;
  for (const junction of signals.junctions)
    for (const s of junction) {
      const k = cell(s.x, s.z);
      if (!lights.has(k)) lights.set(k, []);
      lights.get(k)!.push(s);
    }
  function nearLight(x: number, z: number, r: number) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const s of lights.get(cell(x + i * 32, z + j * 32)) ?? [])
          if (Math.hypot(s.x - x, s.z - z) < r) return true;
    return false;
  }

  // A line keeps to one side of the road through a junction where the street
  // runs straight on. Sides are relative to the way each street is drawn.
  const sides = new Map<Street, number>();
  function partner(street: Street, node: number) {
    if (street.a === street.b) return null;
    return (
      streets
        .at(node)
        .find(
          (q) => q !== street && q.a !== q.b && streets.straight(street, q),
        ) ?? null
    );
  }
  function sideOf(street: Street) {
    const known = sides.get(street);
    if (known) return known;
    const chain = new Map<Street, number>([[street, 1]]);
    for (const start of [street.b, street.a]) {
      let at = street,
        node = start,
        flip = 1;
      for (;;) {
        const q = partner(at, node);
        if (!q || chain.has(q)) break;
        // Drawn the same way when it sets off from where this one arrives.
        if ((at.b === node) !== (q.a === node)) flip = -flip;
        chain.set(q, flip);
        node = q.a === node ? q.b : q.a;
        at = q;
      }
    }
    let first = street;
    for (const q of chain.keys()) if (q.id < first.id) first = q;
    const side = (hash(first.id, 0, 0x51de) < 0.5 ? 1 : -1) * chain.get(first)!;
    for (const [q, flip] of chain) sides.set(q, side * flip);
    return sides.get(street)!;
  }

  const p = {} as StreetPoint,
    q = {} as StreetPoint;
  /** A pole at s on one side of a street, if there is room for it. */
  function stand(
    street: Street,
    s: number,
    side: number,
    model: number,
  ): Planned | null {
    if (atCrossing(street, s, 4.5)) return null;
    streets.along(street, s, p);
    const off = (street.half + OFF) * side,
      x = p.x - p.dz * off,
      z = p.z + p.dx * off;
    if (
      !isOpen(x, z) ||
      streets.paved(x, z, street, 0.35) ||
      inDistrict(x, z, 1) ||
      inGrounds(x, z, 1) ||
      onLanding(x, z, 1) ||
      atDriveway(x, z) ||
      atStoreDoor(x, z) ||
      nearLight(x, z, SIGNAL) ||
      streets.deckNear(x, z, 3).length
    )
      return null;
    const on = streets.surfaceAt(x, z);
    if (!on?.kerb || on.street !== street || Math.abs(on.y - p.y - KERB) > 0.5)
      return null;
    return {
      x,
      y: on.y - 0.02,
      z,
      yaw: Math.atan2(p.dz * side, -p.dx * side),
      model,
      s,
      slot: Math.round((s - SLOT / 2) / SLOT),
      side,
    };
  }
  /** Nothing overhead and no building in the way of a span. */
  function clear(street: Street, a: Planned, b: Planned, alongKerb: boolean) {
    for (const t of [0.25, 0.5, 0.75]) {
      const x = a.x + (b.x - a.x) * t,
        z = a.z + (b.z - a.z) * t;
      if (!isOpen(x, z) || streets.deckNear(x, z, 2).length) return false;
      if (nearLight(x, z, 2.5)) return false;
      if (!alongKerb) continue;
      // Round a bend the chord leaves the pavement.
      streets.along(street, a.s + (b.s - a.s) * t, q);
      const off = (street.half + OFF) * a.side;
      if (Math.hypot(q.x - q.dz * off - x, q.z + q.dx * off - z) > 3)
        return false;
    }
    return true;
  }

  const plans = new Map<Street, Planned[]>();
  /** The poles along a street, in order. */
  function plan(street: Street) {
    let poles = plans.get(street);
    if (poles) return poles;
    poles = [];
    plans.set(street, poles);
    if (street.span || street.deck || !atGrade(street)) return poles;
    const usable = street.length - 2 * END;
    if (usable < 0) return poles;
    const side = sideOf(street),
      count = Math.round(usable / PITCH);
    let last = -Infinity;
    for (let i = 0; i <= count; i++) {
      const target = count ? END + (i * usable) / count : street.length / 2,
        home = Math.round((target - SLOT / 2) / SLOT);
      for (const step of [0, 1, -1, 2, -2]) {
        const slot = home + step,
          s = slot * SLOT + SLOT / 2;
        if (s < END - 4 || s > street.length - END + 4 || s - last < APART)
          continue;
        const model = hash(street.id, slot, 0x90b) < 0.22 ? 1 : 0;
        const pole = stand(street, s, side, model);
        if (!pole) continue;
        poles.push(pole);
        last = s;
        break;
      }
    }
    for (let i = 1; i < poles.length; i++) {
      const a = poles[i - 1],
        b = poles[i];
      if (b.s - a.s <= REACH && clear(street, a, b, true)) {
        a.next = b;
        b.prev = a;
      }
    }
    if (!street.core)
      for (const a of poles) {
        if (hash(street.id, a.slot, 0xac0) >= ACROSS) continue;
        const twin = stand(street, a.s, -side, 2);
        if (twin && clear(street, a, twin, false)) a.twin = twin;
      }
    // A pole with nothing to hold up is not worth putting up.
    const held = poles.filter((a) => a.next || a.prev || a.twin);
    plans.set(street, held);
    return held;
  }

  /**
   * The poles a tile stands and the wires it hangs, in world metres.
   * @param roof top of the building at a point in this tile, or null
   */
  function* tile(
    key: string,
    roof: (x: number, z: number) => number | null,
  ): Generator<void, { poles: UtilityPole[]; wires: Wire[] }> {
    const poles: UtilityPole[] = [],
      wires: Wire[] = [];
    const hang = (a: number[], b: number[], r: number, sag: number) =>
      wires.push({ a, b, r, sag });
    // Service drops into the wall behind a pole, if there is one to reach.
    function drops(pole: Planned, clamp: number, salt: number) {
      const n = hash(pole.slot, salt, 0xd0) < 0.55 ? 1 : 0;
      for (
        let k = 0;
        k < n + (hash(pole.slot, salt, 0xd1) < 0.3 ? 1 : 0);
        k++
      ) {
        const u = k ? 1.4 : -0.6;
        for (let d = 1.5; d <= 11; d += 0.5) {
          const [x, , z] = frame(pole, u * (d / 4), 0, -d);
          if (!isOpen(x, z)) break;
          const top = roof(x, z);
          if (top === null) continue;
          if (top - pole.y < 5) break;
          const y = pole.y + 3.9 + 1.4 * hash(pole.slot, salt + k, 0xd2);
          hang(
            frame(pole, 0.06 * (k ? 1 : -1), clamp - 0.15, -0.08),
            [x, Math.min(y, top - 0.5), z],
            0.009,
            0.18 + 0.25 * hash(pole.slot, salt + k, 0xd3),
          );
          break;
        }
      }
    }
    for (const { street, k } of streets.inTile(key)) {
      const from = street.s[k],
        to = street.s[k + 1],
        line = plan(street);
      yield;
      for (const a of line) {
        if (a.s < from || a.s >= to) continue;
        poles.push(a);
        const id = street.id * 64 + a.slot;
        if (a.next) {
          const b = a.next,
            span = Math.hypot(b.x - a.x, b.z - a.z);
          for (const [i, v] of POLE.pins.entries())
            hang(
              frame(a, 0, POLE.wire, v),
              frame(b, 0, POLE.wire, v),
              0.01,
              0.25 + span * 0.011 + 0.12 * hash(id, i, 0xc1),
            );
          // Cable television, telephone and anything else that was handy.
          const bundles = 1 + Math.floor(3 * hash(id, 0, 0xc2));
          for (let i = 0; i < bundles; i++) {
            const v = 0.12 + 0.11 * i,
              y = POLE.clamp - 0.1 * i;
            hang(
              frame(a, 0, y, v),
              frame(b, 0, y - 0.06 * hash(id, i, 0xc3), v),
              i % 2 ? 0.022 : 0.014,
              0.6 + span * 0.012 + 1.3 * hash(id, i, 0xc4) ** 2,
            );
          }
        }
        // Stays hold the last pole of a run against the pull of the wires.
        for (const [end, way] of [
          [!a.prev && a.next, -1],
          [!a.next && a.prev, 1],
        ] as const) {
          if (!end) continue;
          streets.along(street, a.s, p);
          const anchor = [
            a.x + p.dx * way * 2.4,
            a.y + 0.02,
            a.z + p.dz * way * 2.4,
          ];
          if (!streets.surfaceAt(anchor[0], anchor[2])?.kerb) continue;
          hang(frame(a, 0, POLE.arm - 0.4, 0), anchor, 0.008, 0);
        }
        drops(a, POLE.clamp, 1);
        const t = a.twin;
        if (!t) continue;
        poles.push(t);
        const n = 2 + Math.floor(3 * hash(id, 0, 0xc5));
        for (let i = 0; i < n; i++)
          hang(
            frame(a, 0.07 * (i - n / 2), POLE.clamp - 0.12 * i, 0.3),
            frame(
              t,
              -0.07 * (i - n / 2),
              POLE.serviceClamp - 0.25 * hash(id, i, 0xc6),
              0.22,
            ),
            i % 3 ? 0.014 : 0.022,
            0.7 + 1.5 * hash(id, i, 0xc7),
          );
        drops(t, POLE.serviceClamp, 2);
      }
    }
    return { poles, wires };
  }

  return { plan, tile };
}
export type Wiring = ReturnType<typeof createWiring>;
