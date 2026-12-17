// Fight rules for the mill boss, Asura Mahishasura. Plain data and functions
// (no three.js) so the timings can be unit tested and ported.
//
// Coordinates are arena-local metres on the ground plane (x, z). A facing
// angle f points along (sin f, cos f), matching three's rotation.y for a
// model that faces +z.

import type { XZ } from "../../types/vehicles.ts";

/** What happened in a step, for effects, sound and the HUD. */
export type FightEvent =
  | { type: "impact"; attack: string; x: number; z: number; radius: number }
  | {
      type:
        | "perfectEvade"
        | "playerDown"
        | "stagger"
        | "whiff"
        | "bossDefeated";
    }
  | { type: "reset" }
  | { type: "evade"; x: number; z: number }
  | { type: "swing"; heavy: boolean }
  | { type: "playerHit"; damage: number; attack: string }
  | { type: "bossHit"; damage: number; heavy: boolean }
  | { type: "telegraph"; attack: string; x: number; z: number; radius: number };
export type Fight = ReturnType<typeof createFight>;

export const RULES = {
  boss: {
    hp: 1400,
    stagger: 100,
    radius: 1.9, // body circle the player cannot enter
    intro: 2.5, // stands and glowers this long before the first advance
    walkSpeed: 1.7,
    turnRate: 2.2, // rad/s while not committed to a strike
    keepAway: 3.6, // stops walking at this distance from the player
    rest: [1.3, 0.9, 1.6], // pause after each attack, cycled
    staggerTime: 3.0,
    staggerDecay: 5, // per second once 3 s pass without a hit
    staggerDamage: 1.5, // damage multiplier while staggered
  },
  slam: {
    // Telegraphed overhead mace strike (clip "Slam": impact on frame 48 at 30 fps).
    impact: 47 / 30,
    duration: 77 / 30,
    reach: 4.3, // impact centre ahead of the boss...
    lateral: -0.34, // ...and to its right (negative x in its frame)
    radius: 3.1,
    damage: 34,
    knock: 7,
    range: 7.5, // chosen when the player is within this distance
  },
  stomp: {
    impact: 25 / 30,
    duration: 47 / 30,
    radius: 5.0,
    damage: 18,
    knock: 9,
    range: 4.4,
  },
  player: {
    hp: 100,
    stamina: 100,
    evadeCost: 28,
    evadeTime: 0.46,
    evadeSpeed: 8.5,
    iframes: 0.4,
    regenDelay: 0.6,
    regen: 30,
    attackCooldown: 0.48,
    attackHit: 0.16, // the blow lands this long after the swing starts
    reach: 2.3, // beyond the boss body radius
    damage: 38,
    staggerGain: 10,
    focusGain: 14,
    perfectWindow: 0.38, // evade this close before an impact you stand in
    perfectFocus: 40,
    perfectStagger: 22,
    heavy: { damage: 2.6, stagger: 3 }, // spent focus multiplies the next hit
    comboWindow: 1.6,
  },
  respawn: 3.5,
};

const TAU = Math.PI * 2;
const wrap = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/** Point at (forward, right) metres in the frame of a body facing `f`. */
export function ahead(
  x: number,
  z: number,
  f: number,
  forward: number,
  right = 0,
) {
  const s = Math.sin(f),
    c = Math.cos(f);
  // right-hand side of a +z facing model is -x
  return { x: x + s * forward - c * right, z: z + c * forward + s * right };
}

/** Facing angle from (x, z) toward (tx, tz). */
export const facingTo = (x: number, z: number, tx: number, tz: number) =>
  Math.atan2(tx - x, tz - z);

export function createFight(
  {
    boss = { x: 0, z: -8 },
    bounds = null,
  }: {
    boss?: XZ;
    bounds?: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  } = {},
  rules = RULES,
) {
  return {
    rules,
    bounds,
    time: 0,
    outcome: null as string | null, // null | "victory" | "defeat"
    downTimer: 0,
    start: { ...boss },
    boss: {
      x: boss.x,
      z: boss.z,
      facing: 0,
      hp: rules.boss.hp,
      stagger: 0,
      state: "idle", // idle | walk | slam | stomp | stagger | dead
      timer: 0,
      target: null as { x: number; z: number; radius: number } | null, // { x, z, radius } of a committed strike
      cooldown: 1.2,
      sinceHit: 99,
      pattern: 0,
    },
    player: {
      hp: rules.player.hp,
      stamina: rules.player.stamina,
      focus: 0,
      combo: 0,
      sinceCombo: 99,
      evading: 0,
      evadeVel: { x: 0, z: 0 },
      push: { x: 0, z: 0 },
      sinceEvade: 99,
      swing: 0, // time left in the current swing
      swingHit: false,
      attackCooldown: 0,
      sinceStamina: 99,
    },
  };
}

function strikeCircle(fight: ReturnType<typeof createFight>, attack: string) {
  const b = fight.boss,
    r = fight.rules;
  if (attack === "stomp") return { x: b.x, z: b.z, radius: r.stomp.radius };
  const p = ahead(b.x, b.z, b.facing, r.slam.reach, r.slam.lateral);
  return { ...p, radius: r.slam.radius };
}

function hurtPlayer(
  fight: Fight,
  attack: string,
  at: XZ & { radius: number },
  input: { player: XZ; move: XZ; attack: boolean; evade: boolean },
  events: FightEvent[],
) {
  const p = fight.player,
    r = fight.rules,
    rule = r[attack as "slam" | "stomp"];
  const dx = input.player.x - at.x,
    dz = input.player.z - at.z,
    d = Math.hypot(dx, dz);
  const inside = d < at.radius;
  const invulnerable = p.evading > r.player.evadeTime - r.player.iframes;
  const perfect = inside && p.sinceEvade <= r.player.perfectWindow;
  events.push({ type: "impact", attack, x: at.x, z: at.z, radius: at.radius });
  if (!inside) return;
  if (invulnerable || perfect) {
    if (perfect) {
      p.focus = Math.min(100, p.focus + r.player.perfectFocus);
      addStagger(fight, r.player.perfectStagger, events);
      events.push({ type: "perfectEvade" });
    }
    return;
  }
  p.hp = Math.max(0, p.hp - rule.damage);
  const k = d > 1e-3 ? rule.knock / d : 0;
  p.push = { x: dx * k, z: dz * k };
  p.combo = 0;
  events.push({ type: "playerHit", damage: rule.damage, attack });
  if (p.hp === 0) {
    fight.outcome = "defeat";
    fight.downTimer = r.respawn;
    events.push({ type: "playerDown" });
  }
}

function addStagger(fight: Fight, amount: number, events: FightEvent[]) {
  const b = fight.boss;
  if (b.state === "stagger" || b.state === "dead") return;
  b.sinceHit = 0;
  b.stagger = Math.min(fight.rules.boss.stagger, b.stagger + amount);
  if (b.stagger >= fight.rules.boss.stagger) {
    b.state = "stagger";
    b.timer = 0;
    b.target = null;
    events.push({ type: "stagger" });
  }
}

function hitBoss(
  fight: Fight,
  input: { player: XZ; move: XZ; attack: boolean; evade: boolean },
  events: FightEvent[],
) {
  const p = fight.player,
    b = fight.boss,
    r = fight.rules;
  const d = Math.hypot(input.player.x - b.x, input.player.z - b.z);
  if (b.state === "dead" || d > r.boss.radius + r.player.reach) {
    events.push({ type: "whiff" });
    return;
  }
  const heavy = p.focus >= 100;
  let damage = r.player.damage * (heavy ? r.player.heavy.damage : 1);
  if (b.state === "stagger") damage *= r.boss.staggerDamage;
  damage = Math.round(damage);
  if (heavy) p.focus = 0;
  else p.focus = Math.min(100, p.focus + r.player.focusGain);
  b.hp = Math.max(0, b.hp - damage);
  b.sinceHit = 0;
  p.combo = p.sinceCombo <= r.player.comboWindow ? Math.min(5, p.combo + 1) : 1;
  p.sinceCombo = 0;
  events.push({ type: "bossHit", damage, heavy });
  if (b.hp === 0) {
    b.state = "dead";
    b.timer = 0;
    b.target = null;
    fight.outcome = "victory";
    events.push({ type: "bossDefeated" });
    return;
  }
  addStagger(
    fight,
    r.player.staggerGain * (heavy ? r.player.heavy.stagger : 1),
    events,
  );
}

/**
 * Advance the fight.
 * input = { player: {x, z}, move: {x, z} (unit-ish or zero),
 *           attack: bool (pressed this frame), evade: bool (pressed this frame) }
 * Returns the list of events that happened this step.
 */
export function step(
  fight: ReturnType<typeof createFight>,
  dt: number,
  input: { player: XZ; move: XZ; attack: boolean; evade: boolean },
) {
  const events: FightEvent[] = [],
    r = fight.rules,
    b = fight.boss,
    p = fight.player;
  fight.time += dt;
  const decay = Math.exp(-6 * dt);
  p.push = { x: p.push.x * decay, z: p.push.z * decay };

  if (fight.outcome === "defeat") {
    p.evadeVel = { x: 0, z: 0 };
    fight.downTimer -= dt;
    if (fight.downTimer <= 0) {
      reset(fight);
      events.push({ type: "reset" });
    }
    return events;
  }

  // ---- player timers
  p.sinceEvade += dt;
  p.sinceCombo += dt;
  p.sinceStamina += dt;
  p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  p.evading = Math.max(0, p.evading - dt);
  if (!p.evading) p.evadeVel = { x: 0, z: 0 };
  if (p.sinceStamina > r.player.regenDelay)
    p.stamina = Math.min(r.player.stamina, p.stamina + r.player.regen * dt);
  if (p.sinceCombo > r.player.comboWindow) p.combo = 0;

  if (input.evade && !p.evading && p.stamina >= r.player.evadeCost) {
    let { x, z } = input.move ?? { x: 0, z: 0 };
    let len = Math.hypot(x, z);
    if (len < 1e-3) {
      // no direction held: hop straight back from the boss
      x = input.player.x - b.x;
      z = input.player.z - b.z;
      len = Math.hypot(x, z) || 1;
    }
    p.evading = r.player.evadeTime;
    p.sinceEvade = 0;
    p.stamina -= r.player.evadeCost;
    p.sinceStamina = 0;
    p.evadeVel = {
      x: (x / len) * r.player.evadeSpeed,
      z: (z / len) * r.player.evadeSpeed,
    };
    p.swing = 0;
    events.push({ type: "evade", x: p.evadeVel.x, z: p.evadeVel.z });
  }

  if (
    input.attack &&
    !p.evading &&
    p.attackCooldown === 0 &&
    fight.outcome === null
  ) {
    p.attackCooldown = r.player.attackCooldown;
    p.swing = r.player.attackCooldown;
    p.swingHit = false;
    events.push({ type: "swing", heavy: p.focus >= 100 });
  }
  if (p.swing > 0) {
    p.swing = Math.max(0, p.swing - dt);
    if (
      !p.swingHit &&
      r.player.attackCooldown - p.swing >= r.player.attackHit
    ) {
      p.swingHit = true;
      hitBoss(fight, input, events);
    }
  }

  // ---- boss
  b.timer += dt;
  b.sinceHit += dt;
  if (b.sinceHit > 3 && b.state !== "stagger")
    b.stagger = Math.max(0, b.stagger - r.boss.staggerDecay * dt);
  const toPlayer = facingTo(b.x, b.z, input.player.x, input.player.z);
  const dist = Math.hypot(input.player.x - b.x, input.player.z - b.z);

  switch (b.state) {
    case "dead":
      break;
    case "stagger":
      if (b.timer >= r.boss.staggerTime) {
        b.state = "idle";
        b.stagger = 0;
        b.timer = 0;
        b.cooldown = 0.6;
      }
      break;
    case "slam":
    case "stomp": {
      const rule = r[b.state];
      if (b.target && b.timer >= rule.impact) {
        hurtPlayer(fight, b.state, b.target, input, events);
        b.target = null;
      }
      if (b.timer >= rule.duration) {
        b.state = "idle";
        b.timer = 0;
        b.cooldown = r.boss.rest[b.pattern++ % r.boss.rest.length];
      }
      break;
    }
    default: {
      const turn = clamp(
        wrap(toPlayer - b.facing),
        -r.boss.turnRate * dt,
        r.boss.turnRate * dt,
      );
      b.facing = wrap(b.facing + turn);
      b.cooldown = Math.max(0, b.cooldown - dt);
      const aligned = Math.abs(wrap(toPlayer - b.facing)) < 0.5;
      if (
        b.cooldown === 0 &&
        fight.outcome === null &&
        aligned &&
        fight.time > r.boss.intro
      ) {
        const attack =
          dist < r.stomp.range ? "stomp" : dist < r.slam.range ? "slam" : null;
        if (attack) {
          b.state = attack;
          b.timer = 0;
          if (attack === "slam") b.facing = toPlayer;
          b.target = strikeCircle(fight, attack);
          events.push({ type: "telegraph", attack, ...b.target });
          break;
        }
      }
      const walking =
        fight.time > r.boss.intro && dist > r.boss.keepAway + r.boss.radius;
      if (walking) {
        const s = r.boss.walkSpeed * dt;
        b.x += Math.sin(b.facing) * s;
        b.z += Math.cos(b.facing) * s;
        if (fight.bounds) {
          const { minX, maxX, minZ, maxZ } = fight.bounds;
          b.x = clamp(b.x, minX, maxX);
          b.z = clamp(b.z, minZ, maxZ);
        }
      }
      const next = walking ? "walk" : "idle";
      if (next !== b.state) b.timer = 0;
      b.state = next;
    }
  }
  return events;
}

/** Restore both fighters for a fresh attempt. */
export function reset(fight: ReturnType<typeof createFight>) {
  const fresh = createFight(
    { boss: fight.start, bounds: fight.bounds },
    fight.rules,
  );
  Object.assign(fight, fresh);
}

/** Seconds until the committed strike lands, or null. */
export function strikeIn(fight: ReturnType<typeof createFight>) {
  const b = fight.boss;
  if (!b.target || (b.state !== "slam" && b.state !== "stomp")) return null;
  return Math.max(0, fight.rules[b.state].impact - b.timer);
}

/** Whether the player at (x, z) may stand there given the boss body. */
export function outsideBoss(
  fight: ReturnType<typeof createFight>,
  x: number,
  z: number,
  r = 0.32,
) {
  const b = fight.boss;
  return Math.hypot(x - b.x, z - b.z) >= fight.rules.boss.radius + r;
}
