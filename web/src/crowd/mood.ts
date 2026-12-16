// Temper: how somebody feels about the player, and what it makes them do.
// Shared by the instanced crowd (crowd-ai.ts) and the skinned commuters
// (commuters.ts). Pure data and functions, no three.js.
//
//   calm    goes about their day
//   angry   squares up, gives chase and throws punches
//   afraid  runs, then keeps their distance until it wears off
//
// A blow makes most people angry. Each one also costs nerve, and whoever runs
// out of it (or is a child, or a coward) is afraid instead. Now and then
// a loyal friend of the victim or a hot head close by joins in, most people
// leave them to it, and the timid clear off.
//
// No two fight alike. The hotter the temper, the faster they come, the less
// they wait between punches, the more they take and the longer they bear a
// grudge. How hard they hit has nothing to do with it.
//
// Nerve is only the will to fight. Blows also wear down `life` (wound() in
// melee.ts), and somebody who has none left is dead.

import { createBrawler, SWING } from "../gameplay/melee.ts";

export interface Mood {
  state: "calm" | "angry" | "afraid";
  temper: number; // 0 timid .. 1 hot-headed
  power: number; // how hard they punch, 1 being an ordinary blow
  young: boolean;
  time: number; // s before they get over it
  nerve: number; // m/s of blows they can still take
  life: number; // 1 unhurt .. 0 dead
  blows: number; // thrown so far: the hands take turns
  closing: boolean; // walking up to the player
  brawl: ReturnType<typeof createBrawler>;
}

export const FEAR = 8; // s of running
export const LOSE = 20; // m at which the chase is as good as over
export const ATTACKERS = 2; // swinging at once; the rest wait their turn
export const MOB = 3; // strangers stay out once this many are angry
export const PACE = 3.1; // m/s running away
export const COWARD = 0.15; // temper below which a blow only frightens
export const LOYAL = 0.65; // above which they stand up for a friend
export const HOT = 0.93; // and above which a stranger's fight is theirs too
const NEARBY = 5; // m within which they bother
const ARM = 1.05, // m from the player to stop and swing
  RING = 2; // m at which the others wait

const HEAL = 60; // s from nearly dead to unhurt, once calm
const nerveOf = (m: Mood) => 4 + 24 * m.temper;
/** m/s giving chase: a trudge for the half-hearted, a run for the furious. */
export const chaseOf = (m: Mood) => 2.3 + 1.6 * m.temper;
/** Further s between punches than a brawler leaves anyway. */
const dawdleOf = (m: Mood) => 0.9 * (1 - m.temper);

/** `seed` is any number; the same one always gives the same person. */
export function createMood(seed: number, young = false): Mood {
  const part = (k: number) => {
    const v = Math.abs(seed * k);
    return v - Math.floor(v);
  };
  const m: Mood = {
    state: "calm",
    temper: part(37.71),
    power: 0.7 + 0.7 * part(53.13),
    young,
    time: 0,
    nerve: 0,
    life: 1,
    blows: 0,
    closing: false,
    // A little out of step with the next person, whatever their temper.
    brawl: createBrawler(() => 0.3 * part(91.37) + dawdleOf(m)),
  };
  m.nerve = nerveOf(m);
  return m;
}

export function calm(m: Mood) {
  m.state = "calm";
  m.time = 0;
  m.nerve = nerveOf(m);
  m.life = 1;
  m.closing = false;
  m.brawl.cancel();
}
export function enrage(m: Mood) {
  if (m.young || m.temper < COWARD || m.nerve <= 0) return scare(m);
  if (m.state !== "angry") m.brawl.cancel();
  m.state = "angry";
  m.time = 7 + 20 * m.temper;
}
export function scare(m: Mood) {
  m.state = "afraid";
  m.time = FEAR;
  m.brawl.cancel();
}
/** Hit by the player at `force` m/s. */
export function provoke(m: Mood, force: number) {
  m.nerve -= force;
  m.brawl.cancel();
  enrage(m);
}

/**
 * Saw the player hit somebody `distance` m away. `room`: there are not too
 * many fighting already for a stranger to join. True if it moved them.
 */
export function witness(
  m: Mood,
  { friend = false, distance = 0, room = true },
) {
  if (m.state !== "calm") return false;
  if (m.young || m.temper < (friend ? COWARD : 2 * COWARD)) {
    if (distance > 5) return false;
    scare(m);
  } else if (
    distance < NEARBY &&
    (friend ? m.temper > LOYAL : room && m.temper > HOT)
  )
    enrage(m);
  else return false;
  return true;
}

/** Wears off with time, sooner once the player is out of reach. */
export function stepMood(m: Mood, dt: number, distance: number, gone = false) {
  if (m.state === "calm") {
    m.nerve = Math.min(nerveOf(m), m.nerve + dt);
    m.life = Math.min(1, m.life + dt / HEAL);
    return;
  }
  m.time -= dt * (distance > LOSE || (gone && m.state === "angry") ? 5 : 1);
  if (m.time > 0) return;
  m.state = "calm";
  m.closing = false;
  m.brawl.cancel();
}

/**
 * One step of an angry person `distance` m from the player. `rank` is their
 * place among those fighting, nearest first; `open`: the player is there to
 * be hit, and in front of them.
 */
export function stepFight(
  m: Mood,
  dt: number,
  distance: number,
  rank: number,
  open: boolean,
) {
  const range = rank < ATTACKERS ? ARM : RING;
  // Close right in, then let the player shift a little before following.
  if (distance > range + 0.3) m.closing = true;
  else if (distance < range) m.closing = false;
  const blow = m.brawl.step(
    dt,
    open && rank < ATTACKERS && distance < SWING.reach - 0.15,
  );
  if (blow) m.blows++;
  return { advance: m.closing && !m.brawl.current, blow };
}

const LEFT = { ...SWING, hand: "Left" };
/** The punch being thrown, if any. The hand changes between punches. */
export function swingOf(m: Mood) {
  if (!m.brawl.current) return null;
  // `blows` goes up at contact, halfway through.
  const n = m.blows - +(m.brawl.progress * SWING.time >= SWING.strike);
  return n & 1 ? LEFT : SWING;
}
