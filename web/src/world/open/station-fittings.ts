// What the stations of the running trains are furnished with, and where the
// signals beside their tracks stand. No three.js.
import { railNet } from "./rail-net.ts";
import { TRAIN, legAt, legs, type Leg } from "./train-routes.ts";
import type { Trains } from "./train-sim.ts";
import type { Point } from "../../types/vehicles.ts";

export interface Fitting extends Point {
  kind: "sign" | "bench" | "machine" | "indicator";
  /** Its +Z looks at the track, or along it if it is an indicator. */
  yaw: number;
  leg: Leg;
  stop: number;
  station: string;
}
export interface LineSignal extends Point {
  leg: Leg;
  /** m along the leg. */
  s: number;
  /** Of its +X, the way the trains it speaks to run. */
  yaw: number;
}
/** Of a platform: names in the script of the state as well. */
export const MARATHI: Record<string, string> = {
  Borivali: "बोरीवली",
  Kandivali: "कांदिवली",
  Malad: "मालाड",
  Goregaon: "गोरेगाव",
  Andheri: "अंधेरी",
  Santacruz: "सांताक्रूझ",
  Bandra: "वांद्रे",
  Dadar: "दादर",
  "Lower Parel": "लोअर परळ",
  "Mumbai Central": "मुंबई सेंट्रल",
  Kurla: "कुर्ला",
  Ghatkopar: "घाटकोपर",
  Vikhroli: "विक्रोळी",
  Bhandup: "भांडुप",
  Mulund: "मुलुंड",
  CSMT: "छ. शि. म. ट.",
  Byculla: "भायखळा",
  Parel: "परळ",
};

const BACK = 6.75; // m from the track to what stands at the back of a platform
const HANG = 3.62; // m from the track to the boards over its edge
const plan: [kind: Fitting["kind"], along: number][] = [
  ["sign", -33],
  ["bench", -24],
  ["indicator", -11.5],
  ["bench", -9],
  ["machine", 1.5],
  ["bench", 10],
  ["indicator", 15.5],
  ["bench", 24],
  ["sign", 33],
];
const p = { x: 0, y: 0, z: 0 },
  q = { x: 0, y: 0, z: 0 };

export function fittings(): Fitting[] {
  const out: Fitting[] = [];
  for (const leg of legs)
    for (const [i, stop] of leg.stops.entries())
      for (const [kind, along] of plan) {
        legAt(leg, stop.s + along - 1, p);
        legAt(leg, stop.s + along + 1, q);
        const l = Math.hypot(q.x - p.x, q.z - p.z),
          dx = (q.x - p.x) / l,
          dz = (q.z - p.z) / l,
          off = stop.side * (kind === "indicator" ? HANG : BACK),
          x = (p.x + q.x) / 2 - dz * off,
          z = (p.z + q.z) / 2 + dx * off,
          floor = railNet.platformAt(x, z);
        // The stations made by hand have their own.
        if (floor === null) continue;
        const under = railNet.platforms.find(
          (f) => !f.bare && f.line.x[f.from] !== undefined && roofOver(f, x, z),
        );
        if (kind === "indicator" && !under) continue;
        // Both ways use the same platform where trains turn round.
        if (
          out.some((o) => o.kind === kind && Math.hypot(o.x - x, o.z - z) < 7)
        )
          continue;
        out.push({
          kind,
          x,
          y: kind === "indicator" ? floor + HEAD : floor,
          z,
          yaw:
            kind === "indicator"
              ? Math.atan2(dx, dz)
              : Math.atan2(dz * stop.side, -dx * stop.side),
          leg,
          stop: i,
          station: stop.name,
        });
      }
  return out;
}
/** m under the roof of a platform, over its floor. */
const HEAD = 3.7;
function roofOver(f: (typeof railNet.platforms)[number], x: number, z: number) {
  const { line, from, to } = f;
  for (let i = from + 2; i < to - 1; i++)
    if (
      Math.hypot(line.x[i] - x, line.z[i] - z) <
      7 + Math.abs((f.k + 0.5) * 4.7)
    )
      return true;
  return false;
}

/** Where people wait for a train and walk up and down, in the terms of
 * walks.ts: between the edge of a platform and its benches. */
export const platformWalks = legs.flatMap((leg) =>
  leg.stops.flatMap((stop) => {
    const reach = 34;
    legAt(leg, stop.s - reach, p);
    legAt(leg, stop.s + reach, q);
    const l = Math.hypot(q.x - p.x, q.z - p.z),
      sin = (q.x - p.x) / l,
      cos = (q.z - p.z) / l,
      off = 4.7 * stop.side,
      x = (p.x + q.x) / 2 - cos * off,
      z = (p.z + q.z) / 2 + sin * off;
    // Those made by hand have walks of their own.
    return [-reach, 0, reach].every(
      (s) => railNet.platformAt(x + sin * s, z + cos * s) !== null,
    )
      ? [
          {
            id: "platform",
            x,
            z,
            sin,
            cos,
            start: -reach,
            end: reach,
            spread: 0.6,
          },
        ]
      : [];
  }),
);

const BLOCK = 380; // m between signals
const BESIDE = 2.36; // m from the track, midway to the next one

export function signalPosts(
  free: (x: number, z: number) => boolean,
): LineSignal[] {
  const out: LineSignal[] = [];
  for (const leg of legs) {
    // One where each station is left, and more in between.
    const wanted = leg.stops.slice(0, -1).map((s) => s.s + TRAIN / 2 + 9);
    for (const [i, from] of wanted.slice().entries()) {
      const to = leg.stops[i + 1].s - TRAIN / 2 - 60,
        n = Math.floor((to - from) / BLOCK);
      for (let j = 1; j <= n; j++)
        wanted.push(from + ((to - from) * j) / Math.max(1, n));
    }
    for (const want of wanted.sort((a, b) => a - b))
      for (let s = want; s < want + 70; s += 3) {
        legAt(leg, s - 1, p);
        legAt(leg, s + 1, q);
        const dx = (q.x - p.x) / 2,
          dz = (q.z - p.z) / 2,
          // On the left of the track, where the driver sits.
          x = (p.x + q.x) / 2 + dz * BESIDE,
          z = (p.z + q.z) / 2 - dx * BESIDE;
        if (
          !free(x, z) ||
          railNet.platformAt(x, z) !== null ||
          railNet.gantries.some(
            (g) => Math.hypot(g.line.x[g.i] - x, g.line.z[g.i] - z) < 9,
          ) ||
          // Not between tracks that come together.
          legs.some(
            (o) =>
              o !== leg &&
              o.service === leg.service &&
              nearerThan(o, x, z, 1.95),
          )
        )
          continue;
        out.push({
          x,
          y: (p.y + q.y) / 2 - 0.35,
          z,
          leg,
          s,
          yaw: Math.atan2(-dz, dx),
        });
        break;
      }
  }
  return out;
}
function nearerThan(leg: Leg, x: number, z: number, reach: number) {
  for (let k = 0; k < leg.n; k++)
    if (Math.abs(leg.x[k] - x) < reach && Math.abs(leg.z[k] - z) < reach)
      if (Math.hypot(leg.x[k] - x, leg.z[k] - z) < reach) return true;
  return false;
}

/** 0 red, 1 yellow, 2 green: how many of the blocks past it are free. */
export function aspectOf(
  signals: LineSignal[],
  i: number,
  trains: Trains["trains"],
) {
  const { leg, s } = signals[i],
    next = signals[i + 1]?.leg === leg ? signals[i + 1].s : leg.length,
    then = signals[i + 2]?.leg === leg ? signals[i + 2].s : leg.length;
  let aspect = 2;
  for (const t of trains) {
    if (t.leg !== leg) continue;
    const tail = t.s - TRAIN / 2,
      nose = t.s + TRAIN / 2;
    // The signal goes to red behind the nose of the one that passes it.
    if (nose > s + 4 && tail < next) return 0;
    if (tail >= next && tail < then) aspect = 1;
  }
  return aspect;
}
