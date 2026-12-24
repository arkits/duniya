// Melee combat on foot. LMB cycles through punches, or the moves of
// the blade in hand. F
// throws a front kick, or a roundhouse straight after another blow. Late
// presses queue the next move. A pause resets the chain.
// Holding RMB raises a guard that soaks up blows from the front until it
// breaks, and constables hit back with a brawler each.
//
// No three.js import. People are { x, z } on the ground; yaw 0 faces +z.
//
//   const combo = createCombo()
//   combo.press("punch" | "kick" | "kukri" | another Blade)
//   combo.step(dt) -> blow spec at the moment of contact, else null
//   combo.current, combo.progress (0..1), combo.busy
//   pickTarget({ x, z, yaw }, people, reach, cone) -> nearest in front or null
//   wound(body, harm) -> true if that killed them
//   const guard = createGuard()
//   guard.step(dt, held); guard.up, guard.strength (0..1)
//   guard.take({ x, z, yaw }, from) -> "blocked" | "broken" | "hit"
//   const brawler = createBrawler(lag)
//   brawler.step(dt, willing) -> true at the moment of contact

import type { Stance } from "../types/people.ts";
import type { XZ } from "../types/vehicles.ts";
import type { Blow } from "../player/fight-pose.ts";

/** An attack, and what it does to whoever it lands on. */
export interface Move extends Blow {
  force: number;
  reach: number; // m
  harm: number; // share of a person's life it takes
  height: number; // m up a standing body it lands
  low?: boolean; // also reaches somebody on the ground
}
export const PUNCHES: Move[] = [
  // hand, total time (s), contact time (s), knock speed (m/s), reach (m)
  {
    name: "jab",
    hand: "Right",
    time: 0.34,
    strike: 0.12,
    force: 2.1,
    reach: 1.2,
    harm: 0.1,
    height: 1.5,
  },
  {
    name: "cross",
    hand: "Left",
    time: 0.4,
    strike: 0.15,
    force: 2.7,
    reach: 1.25,
    harm: 0.13,
    height: 1.5,
  },
  {
    name: "hook",
    hand: "Right",
    time: 0.56,
    strike: 0.24,
    force: 5.6,
    reach: 1.2,
    harm: 0.22,
    height: 1.5,
  },
];
export const KUKRI: Move[] = [
  {
    name: "sweep",
    time: 0.46,
    strike: 0.19,
    force: 3.6,
    reach: 1.38,
    harm: 0.4,
    height: 1.3,
    low: true,
  },
  {
    name: "return",
    time: 0.5,
    strike: 0.21,
    force: 4,
    reach: 1.4,
    harm: 0.4,
    height: 1.3,
    low: true,
  },
  {
    name: "overhead",
    time: 0.72,
    strike: 0.34,
    force: 6.1,
    reach: 1.46,
    harm: 0.6,
    height: 1.5,
    low: true,
  },
];
// Longer and heavier than the kukri: slower to start, and it reaches further.
export const TALWAR: Move[] = [
  {
    name: "slash",
    time: 0.56,
    strike: 0.23,
    force: 4.6,
    reach: 1.85,
    harm: 0.55,
    height: 1.3,
    low: true,
  },
  {
    name: "backhand",
    time: 0.58,
    strike: 0.24,
    force: 4.8,
    reach: 1.85,
    harm: 0.55,
    height: 1.3,
    low: true,
  },
  {
    name: "cleave",
    time: 0.84,
    strike: 0.4,
    force: 7.2,
    reach: 1.95,
    harm: 0.9,
    height: 1.5,
    low: true,
  },
];
// It stings rather than wounds, from across the footpath.
export const WHIP: Move[] = [
  {
    name: "crack",
    time: 0.8,
    strike: 0.36,
    force: 3.4,
    reach: 3.3,
    harm: 0.2,
    height: 1.35,
    low: true,
  },
  {
    name: "lash",
    time: 0.72,
    strike: 0.32,
    force: 3.8,
    reach: 3.2,
    harm: 0.22,
    height: 1.2,
    low: true,
  },
  {
    name: "sting",
    time: 0.92,
    strike: 0.43,
    force: 5.8,
    reach: 3.5,
    harm: 0.32,
    height: 1.4,
    low: true,
  },
];
// Punches that rake: quicker than fists, and they draw blood.
export const CLAWS: Move[] = [
  {
    name: "rake",
    hand: "Right",
    time: 0.32,
    strike: 0.12,
    force: 2.4,
    reach: 1.25,
    harm: 0.26,
    height: 1.45,
  },
  {
    name: "tear",
    hand: "Left",
    time: 0.34,
    strike: 0.13,
    force: 2.8,
    reach: 1.25,
    harm: 0.28,
    height: 1.35,
  },
  {
    name: "maul",
    hand: "Right",
    time: 0.54,
    strike: 0.23,
    force: 5.8,
    reach: 1.3,
    harm: 0.5,
    height: 1.4,
  },
];
const MOVES: Record<string, Move[]> = {
  kukri: KUKRI,
  talwar: TALWAR,
  whip: WHIP,
  claws: CLAWS,
};
export const KICKS: Move[] = [
  {
    name: "front",
    foot: "Right",
    time: 0.6,
    strike: 0.24,
    force: 3.9,
    reach: 1.45,
    harm: 0.2,
    height: 1.05,
    low: true,
  },
  {
    name: "roundhouse",
    foot: "Right",
    time: 0.78,
    strike: 0.34,
    force: 6.4,
    reach: 1.5,
    harm: 0.3,
    height: 1.35,
    low: true,
  },
];
export const COMBO_WINDOW = 0.5; // s after a move to carry on the combo
export const BUFFER = 0.45; // fraction of a move after which a press queues
export const LOCK = 2.6; // m: turn to face the nearest person this close
export const CONE = 1.0; // rad either side of facing a punch can land

export function createCombo() {
  // Keep animation choices independent of the combo window. Spaced taps
  // still vary, and a buffered press only advances when it actually starts.
  const takes = new Map<Move, number>();
  let variation = 0;
  let blow: Move | null = null, // in progress
    last: Move | null = null, // the one before
    t = 0,
    since = Infinity, // s since the last blow ended
    queued: string | null = null,
    struck = false;
  function start(kind: string) {
    const chain = since < COMBO_WINDOW ? last : null;
    if (kind === "kick")
      blow = KICKS[chain && chain.name !== "roundhouse" ? 1 : 0];
    else {
      const moves = MOVES[kind] ?? PUNCHES;
      // A kick or a pause puts the next attack back at the start.
      blow = moves[(moves.indexOf(chain!) + 1) % moves.length];
    }
    variation = takes.get(blow) ?? 0;
    takes.set(blow, (variation + 1) % 3);
    last = blow;
    t = 0;
    struck = false;
    queued = null;
  }
  return {
    press(kind = "punch") {
      if (!blow) start(kind);
      else if (t / blow.time > BUFFER) queued = kind;
    },
    step(dt: number) {
      if (!blow) {
        since += dt;
        return null;
      }
      t += dt;
      const p = blow;
      let hit = null;
      if (!struck && t >= p.strike) {
        struck = true;
        hit = p;
      }
      if (t >= p.time) {
        blow = null;
        since = 0;
        if (queued) start(queued);
      }
      return hit;
    },
    cancel() {
      blow = null;
      queued = null;
      since = Infinity;
    },
    get busy() {
      return !!blow;
    },
    get current() {
      return blow;
    },
    get variation() {
      return variation;
    },
    get progress() {
      return blow ? Math.min(1, t / blow.time) : 0;
    },
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Nearest person within reach and inside the cone around facing. */
export function pickTarget<P extends XZ>(
  from: Stance,
  people: P[],
  reach: number = LOCK,
  cone: number = Math.PI,
): P | null {
  let best: P | null = null,
    bestD = reach;
  for (const q of people) {
    const dx = q.x - from.x,
      dz = q.z - from.z,
      d = Math.hypot(dx, dz);
    if (d >= bestD || d < 1e-3) continue;
    if (Math.abs(wrap(Math.atan2(dx, dz) - from.yaw)) > cone) continue;
    best = q;
    bestD = d;
  }
  return best;
}

/**
 * Take `harm` off somebody's life (1 when unhurt). True if that was the end of
 * them. Children only ever run away.
 */
export function wound(body: { life: number; young?: boolean }, harm: number) {
  if (body.young) return false;
  body.life = Math.max(0, body.life - harm);
  return body.life < 1e-6;
}

export const GUARD_BLOWS = 3; // blows soaked up before the guard breaks
export const GUARD_CONE = 1.2; // rad either side of facing the guard covers
export const GUARD_REST = 1.2; // s without a blow before it recovers
export const GUARD_RECOVER = 2.5; // s from spent to fresh
export const GUARD_BROKEN = 1.6; // s before a broken guard can come up again

export function createGuard() {
  let strength = 1,
    rest = 0,
    broken = 0,
    up = false;
  return {
    /** held: the button is down and the player is free to block. */
    step(dt: number, held: boolean) {
      broken = Math.max(0, broken - dt);
      rest = Math.max(0, rest - dt);
      if (!rest && !broken)
        strength = Math.min(1, strength + dt / GUARD_RECOVER);
      up = held && !broken;
    },
    take(me: Stance, from: XZ) {
      const bearing = Math.atan2(from.x - me.x, from.z - me.z);
      if (!up || Math.abs(wrap(bearing - me.yaw)) > GUARD_CONE) return "hit";
      rest = GUARD_REST;
      strength -= 1 / GUARD_BLOWS;
      if (strength > 1e-6) return "blocked";
      strength = 0;
      broken = GUARD_BROKEN;
      up = false;
      return "broken";
    },
    reset() {
      strength = 1;
      rest = broken = 0;
      up = false;
    },
    get up() {
      return up;
    },
    get strength() {
      return strength;
    },
  };
}

// A constable's blow is slower than the player's, to leave time to block.
export const SWING = {
  name: "swing",
  hand: "Right",
  time: 0.7,
  strike: 0.34,
  force: 1.9,
  reach: 1.5,
};
/** The same with a lathi: wound up over the shoulder, and it reaches further. */
export const LATHI = {
  name: "lathi",
  hand: "Right",
  time: 0.95,
  strike: 0.45,
  force: 2.5,
  reach: 1.85,
};
export const SWING_GAP = 0.55; // s between blows

/**
 * A constable hitting back: one blow after another while willing. lag (s)
 * lengthens the gaps, so that several round the player fall out of step. It
 * may be a function, for someone whose pace changes. `move` is the blow.
 */
export function createBrawler(
  lag: number | (() => number) = 0,
  move: typeof SWING = SWING,
) {
  const wait = () => SWING_GAP + (typeof lag === "number" ? lag : lag());
  let t = -1, // s into the blow, -1 between blows
    take = 0, // blows so far
    gap = typeof lag === "number" ? lag : 0;
  return {
    step(dt: number, willing: boolean) {
      if (t < 0) {
        gap = Math.max(0, gap - dt);
        if (!willing || gap) return false;
        t = 0;
      }
      const before = t;
      t += dt;
      const hit = before < move.strike && t >= move.strike;
      if (t >= move.time) {
        t = -1;
        take++;
        gap = wait();
      }
      return hit;
    },
    cancel() {
      t = -1;
      gap = wait();
    },
    get current() {
      return t < 0 ? null : move;
    },
    /** Counts up, for the figure to vary them. */
    get take() {
      return take;
    },
    get progress() {
      return t < 0 ? 0 : t / move.time;
    },
  };
}
