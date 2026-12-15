// Fight rules for "Survive the Tempest". Pure data + functions, no three.js,
// so the loop can be unit tested and ported to another engine.
//
// Arena-local frame: the sea wall follows a gentle crescent (a circle of
// radius COAST.r around COAST.cx/cz, like the bay it lines). At z = 0 the wall
// sits at x = WALL_X; the sea is +x, the promenade -x. "inland" is how far the
// player stands from the wall.
//
//   const s = createFight();
//   const events = stepFight(s, dt, input);
//
// input = {
//   attack: boolean,   // edge: click / J pressed this frame
//   dash: boolean,     // edge: O / Q pressed this frame
//   airborne: boolean, // the player's feet are off the ground (Space jump)
//   x, z: number,      // player position, arena-local metres
// }

import type { XZ } from "../../types/vehicles.ts";

/** What happened in a step, for effects, sound and the HUD. */
export type FightEvent =
  | { type: "reset" | "dash" | "boss-down" | "player-down" }
  | { type: "wave-telegraph" | "wave-launch" | "wave-spent" }
  | { type: "strike-telegraph" | "strike"; x: number; z: number }
  | { type: "dodged"; source: string }
  | { type: "player-hit"; source: string; amount: number }
  | { type: "boss-hit"; amount: number; heavy: boolean }
  | { type: "bolt"; hit: boolean; heavy: boolean };
export type Fight = ReturnType<typeof createFight>;

export const COAST = Object.freeze({ cx: 568, cz: 0, r: 560 });
export const WALL_X = COAST.cx - COAST.r;

export const CONFIG = Object.freeze({
  bossMaxHp: 1200,
  playerMaxHp: 100,
  boss: Object.freeze({ x: 27, z: -21 }), // where Vritra stands in the sea
  // Player trident: hurls a lightning bolt at the titan.
  attackCooldown: 0.5,
  boltDamage: 24,
  range: 50, // metres from the boss's position
  chargePerHit: 0.2, // storm charge gained per bolt; a full charge triples one bolt
  // Dash (O/Q): short burst with invulnerability, costs stamina.
  dashTime: 0.32,
  dashSpeed: 15,
  dashCost: 0.34,
  staminaRegen: 0.32, // per second
  // Wave slam: arms rise (telegraph), then a wall of water sweeps inland.
  waveTelegraph: 2.3,
  waveTravel: 1.5,
  waveStart: -3, // front position (inland metres) when the wave clears the wall
  waveReach: 24, // inland distance at which the wave has spent itself
  waveBand: 1.6, // the front hurts within this many metres of its edge
  waveDamage: 30,
  // Lightning strike: arm sweep marks the player's spot, then a bolt falls.
  strikeTelegraph: 1.25,
  strikeRadius: 3.2,
  strikeDamage: 18,
  // Pause between boss attacks; shorter once the titan is enraged.
  rest: 2.4,
  enragedRest: 1.4,
  enrageAt: 0.5,
  stagger: 0.9, // boss flinch after a charged bolt
  respawn: 3.5, // seconds after a defeat before the fight resets
  pattern: Object.freeze(["strike", "wave", "strike", "strike", "wave"]),
});

export function createFight(config = CONFIG) {
  return {
    config,
    time: 0,
    bossHp: config.bossMaxHp as number,
    playerHp: config.playerMaxHp as number,
    stamina: 1,
    charge: 0,
    cooldown: 0,
    dash: 0, // remaining dash time
    stagger: 0,
    // idle | strike | wave | down (boss defeated) | lost (player defeated)
    phase: "idle",
    phaseTime: 0,
    next: 0, // index into config.pattern
    rest: config.rest * 0.6,
    wave: null as { t: number; front: number; hit: boolean } | null, // { front } while a wave is travelling
    strike: null as XZ | null, // { x, z } marked target
    over: 0, // time since win/loss
  };
}

export const enraged = (s: ReturnType<typeof createFight>) =>
  s.bossHp <= s.config.bossMaxHp * s.config.enrageAt;
export const bossFraction = (s: ReturnType<typeof createFight>) =>
  Math.max(0, s.bossHp / s.config.bossMaxHp);
export const playerFraction = (s: ReturnType<typeof createFight>) =>
  Math.max(0, s.playerHp / s.config.playerMaxHp);

// Wave front position (inland metres) for a given time since launch.
export function waveFront(config: Fight["config"], t: number) {
  const u = Math.min(1, Math.max(0, t / config.waveTravel));
  // fast at the wall, slowing as it spreads over the promenade
  const eased = 1 - (1 - u) * (1 - u);
  return config.waveStart + (config.waveReach - config.waveStart) * eased;
}

export const inland = (x: number, z = 0) =>
  Math.hypot(x - COAST.cx, z - COAST.cz) - COAST.r;

export function distanceToBoss(config: Fight["config"], x: number, z: number) {
  return Math.hypot(x - config.boss.x, z - config.boss.z);
}

// Animation the boss model should play for the current state.
export function bossAction(s: ReturnType<typeof createFight>) {
  if (s.phase === "down") return "defeated";
  if (s.stagger > 0) return "stagger";
  if (s.phase === "wave") return "slam";
  if (s.phase === "strike") return "sweep";
  return "idle";
}

// 0..1 progress through the current telegraph (for VFX and HUD warnings).
export function telegraph(s: ReturnType<typeof createFight>) {
  const c = s.config;
  if (s.phase === "wave" && !s.wave)
    return Math.min(1, s.phaseTime / c.waveTelegraph);
  if (s.phase === "strike") return Math.min(1, s.phaseTime / c.strikeTelegraph);
  return 0;
}

function hurt(s: Fight, amount: number, source: string, events: FightEvent[]) {
  if (s.dash > 0 || s.playerHp <= 0) {
    events.push({ type: "dodged", source });
    return;
  }
  s.playerHp = Math.max(0, s.playerHp - amount);
  events.push({ type: "player-hit", source, amount });
  if (s.playerHp <= 0) {
    s.phase = "lost";
    s.phaseTime = 0;
    s.wave = s.strike = null;
    events.push({ type: "player-down" });
  }
}

export function stepFight(
  s: ReturnType<typeof createFight>,
  dt: number,
  input: {
    attack?: boolean;
    dash?: boolean;
    airborne?: boolean;
    x?: number;
    z?: number;
  } = {},
) {
  const c = s.config,
    events: FightEvent[] = [];
  s.time += dt;
  s.phaseTime += dt;
  s.cooldown = Math.max(0, s.cooldown - dt);
  s.dash = Math.max(0, s.dash - dt);
  s.stagger = Math.max(0, s.stagger - dt);
  s.stamina = Math.min(1, s.stamina + c.staminaRegen * dt);
  const x = input.x ?? 0,
    z = input.z ?? 0;

  if (s.phase === "down" || s.phase === "lost") {
    s.over += dt;
    if (s.phase === "lost" && s.over >= c.respawn) {
      Object.assign(s, createFight(c));
      events.push({ type: "reset" });
    }
    return events;
  }

  // Player actions.
  if (input.dash && s.dash <= 0 && s.stamina >= c.dashCost) {
    s.stamina -= c.dashCost;
    s.dash = c.dashTime;
    events.push({ type: "dash" });
  }
  if (input.attack && s.cooldown <= 0) {
    s.cooldown = c.attackCooldown;
    const inRange = distanceToBoss(c, x, z) <= c.range;
    const heavy = s.charge >= 1;
    events.push({ type: "bolt", hit: inRange, heavy });
    if (inRange) {
      const amount = c.boltDamage * (heavy ? 3 : 1);
      s.bossHp = Math.max(0, s.bossHp - amount);
      s.charge = heavy ? 0 : Math.min(1, s.charge + c.chargePerHit);
      if (heavy) s.stagger = c.stagger;
      events.push({ type: "boss-hit", amount, heavy });
      if (s.bossHp <= 0) {
        s.phase = "down";
        s.phaseTime = 0;
        s.wave = s.strike = null;
        events.push({ type: "boss-down" });
        return events;
      }
    }
  }

  // Boss behaviour.
  if (s.phase === "idle") {
    s.rest -= dt;
    if (s.rest <= 0 && s.stagger <= 0) {
      s.phase = c.pattern[s.next % c.pattern.length];
      s.next++;
      s.phaseTime = 0;
      if (s.phase === "strike") {
        s.strike = { x, z };
        events.push({ type: "strike-telegraph", x, z });
      } else events.push({ type: "wave-telegraph" });
    }
  } else if (s.phase === "strike") {
    if (s.phaseTime >= c.strikeTelegraph) {
      const t = s.strike!;
      events.push({ type: "strike", x: t.x, z: t.z });
      if (Math.hypot(x - t.x, z - t.z) < c.strikeRadius)
        hurt(s, c.strikeDamage, "strike", events);
      else events.push({ type: "dodged", source: "strike" });
      if ((s.phase as string) !== "lost") endAttack(s);
    }
  } else if (s.phase === "wave") {
    if (!s.wave && s.phaseTime >= c.waveTelegraph) {
      s.wave = { t: 0, front: c.waveStart, hit: false };
      events.push({ type: "wave-launch" });
    } else if (s.wave) {
      const before = s.wave.front;
      s.wave.t += dt;
      s.wave.front = waveFront(c, s.wave.t);
      const d = inland(x, z);
      // The front sweeps over the player's spot this frame (or sits on it).
      const crossing = d >= before - c.waveBand && d <= s.wave.front;
      if (!s.wave.hit && crossing && d <= c.waveReach) {
        s.wave.hit = true;
        if (input.airborne) events.push({ type: "dodged", source: "wave" });
        else hurt(s, c.waveDamage, "wave", events);
      }
      if ((s.phase as string) !== "lost" && s.wave.t >= c.waveTravel) {
        events.push({ type: "wave-spent" });
        endAttack(s);
      }
    }
  }
  return events;
}

function endAttack(s: ReturnType<typeof createFight>) {
  s.phase = "idle";
  s.phaseTime = 0;
  s.wave = s.strike = null;
  s.rest = enraged(s) ? s.config.enragedRest : s.config.rest;
}
