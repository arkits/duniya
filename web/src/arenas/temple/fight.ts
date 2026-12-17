// Fight rules for Asuri Taraka. Pure data and functions (no three.js), so they
// can be unit tested and ported to another engine.
//
// Loop: the boss idles, rears up (telegraph), slams her trident and releases an
// expanding shockwave ring across the water. A ring that sweeps past the player
// deals damage unless the player is inside a dodge window (O / Q). The player
// lands axe blows (click / J) when within reach. Below half health she enrages:
// shorter pauses and a second ring after each slam.

export const RULES = Object.freeze({
  bossMax: 1200,
  playerMax: 100,
  staminaMax: 100,
  staminaRegen: 24, // per second
  reach: 4.6, // metres from the boss centre at which the axe connects
  attackCooldown: 0.5,
  comboWindow: 1.1,
  comboDamage: [40, 48, 75],
  dodgeTime: 0.6, // invulnerable window
  dodgeCost: 26,
  dodgeCooldown: 0.3,
  telegraph: 1.25,
  impactDelay: 0.22, // from slam start to the trident striking the water
  slamRecover: 0.9,
  idleGap: [3.4, 2.1], // calm / enraged
  secondWaveDelay: 0.55,
  waveSpeed: 10.5,
  waveWidth: 1.4,
  waveMax: 24,
  waveDamage: 22,
  hitFlinch: 0.35,
  respawn: 3.5,
  warnLead: 1.0, // seconds of warning before a ring reaches the player
});

export function createFight(rules = RULES) {
  return {
    rules,
    bossHp: rules.bossMax as number,
    playerHp: rules.playerMax as number,
    stamina: rules.staminaMax as number,
    phase: "idle", // idle | telegraph | slam | dead | down
    timer: rules.idleGap[0],
    enraged: false,
    waves: [] as { r: number; hit: boolean; delay: number }[], // { r, hit, delay }
    attackCd: 0,
    combo: 0,
    comboT: 0,
    dodgeT: 0,
    dodgeCd: 0,
    flinch: 0,
    downT: 0,
    impactPending: false,
    elapsed: 0,
  };
}

export const fraction = (v: number, max: number) =>
  Math.max(0, Math.min(1, v / max));

/**
 * Advance the fight by dt seconds.
 * input: { dodge: bool (pressed this frame), attack: bool (pressed this frame),
 *          dist: metres from the boss centre to the player }
 * Returns a list of events: { type, ... }.
 */
export function stepFight(
  s: ReturnType<typeof createFight>,
  dt: number,
  input: { dist?: number; dodge?: boolean; attack?: boolean } = {},
) {
  const R = s.rules,
    ev = [],
    dist = input.dist ?? Infinity;
  s.elapsed += dt;
  s.attackCd = Math.max(0, s.attackCd - dt);
  s.dodgeCd = Math.max(0, s.dodgeCd - dt);
  s.dodgeT = Math.max(0, s.dodgeT - dt);
  s.flinch = Math.max(0, s.flinch - dt);
  s.comboT = Math.max(0, s.comboT - dt);
  if (!s.comboT) s.combo = 0;

  if (s.phase === "down") {
    s.downT -= dt;
    for (const w of s.waves) w.r += R.waveSpeed * dt; // rolls on over the fallen
    s.waves = s.waves.filter((w) => w.r < R.waveMax);
    if (s.downT <= 0) {
      Object.assign(s, createFight(R));
      ev.push({ type: "reset" });
    }
    return ev;
  }

  // Player actions.
  if (s.phase !== "dead") {
    s.stamina = Math.min(R.staminaMax, s.stamina + R.staminaRegen * dt);
    if (input.dodge && !s.dodgeCd && s.stamina >= R.dodgeCost) {
      s.stamina -= R.dodgeCost;
      s.dodgeT = R.dodgeTime;
      s.dodgeCd = R.dodgeTime + R.dodgeCooldown;
      ev.push({ type: "dodge" });
    }
    if (input.attack && !s.attackCd && !s.dodgeT) {
      s.attackCd = R.attackCooldown;
      const step = s.combo % R.comboDamage.length;
      ev.push({ type: "swing", combo: step });
      if (dist <= R.reach) {
        const damage = R.comboDamage[step];
        s.combo += 1;
        s.comboT = R.comboWindow;
        s.bossHp = Math.max(0, s.bossHp - damage);
        s.flinch = R.hitFlinch;
        ev.push({ type: "bossHit", damage, combo: step });
        if (!s.enraged && s.bossHp <= R.bossMax / 2) {
          s.enraged = true;
          ev.push({ type: "enrage" });
        }
        if (!s.bossHp) {
          s.phase = "dead";
          s.waves.length = 0;
          ev.push({ type: "bossDead" });
          return ev;
        }
      } else ev.push({ type: "whiff" });
    }
  }

  // Boss pattern.
  if (s.phase !== "dead") {
    s.timer -= dt;
    if (s.phase === "idle" && s.timer <= 0) {
      s.phase = "telegraph";
      s.timer = R.telegraph;
      ev.push({ type: "telegraph" });
    } else if (s.phase === "telegraph" && s.timer <= 0) {
      s.phase = "slam";
      s.timer = R.impactDelay + R.slamRecover;
      s.impactPending = true;
      ev.push({ type: "slam" });
    } else if (s.phase === "slam") {
      if (s.impactPending && s.timer <= R.slamRecover) {
        s.impactPending = false;
        s.waves.push({ r: 0, hit: false, delay: 0 });
        if (s.enraged)
          s.waves.push({ r: 0, hit: false, delay: R.secondWaveDelay });
        ev.push({ type: "impact" });
      }
      if (s.timer <= 0) {
        s.phase = "idle";
        s.timer = R.idleGap[s.enraged ? 1 : 0];
      }
    }
  }

  // Shockwave rings.
  for (const w of s.waves) {
    if (w.delay > 0) {
      w.delay -= dt;
      if (w.delay <= 0) ev.push({ type: "impact", echo: true });
      continue;
    }
    w.r += R.waveSpeed * dt;
    // Walking out through the front does not outrun it.
    if (!w.hit && w.r >= dist) {
      w.hit = true;
      if (s.dodgeT > 0) ev.push({ type: "dodged" });
      else if (s.phase !== "down") {
        s.playerHp = Math.max(0, s.playerHp - R.waveDamage);
        ev.push({ type: "playerHit", damage: R.waveDamage });
        if (!s.playerHp) {
          s.phase = "down";
          s.downT = R.respawn;
          ev.push({ type: "playerDead" });
        }
      }
    }
  }
  s.waves = s.waves.filter((w) => w.r < R.waveMax);
  return ev;
}

/** True when the player should be told to dodge right now. */
export function dodgeWarning(s: ReturnType<typeof createFight>, dist: number) {
  const R = s.rules;
  if (s.phase === "telegraph" || (s.phase === "slam" && s.impactPending))
    return true;
  return s.waves.some(
    (w) =>
      !w.hit &&
      (w.delay > 0 || (w.r < dist && (dist - w.r) / R.waveSpeed < R.warnLead)),
  );
}

/** HUD prompt text for the current moment. */
export function promptFor(s: ReturnType<typeof createFight>, dist: number) {
  if (s.phase === "dead") return "";
  if (s.phase === "down") return "";
  if (dodgeWarning(s, dist)) return "DODGE SHOCKWAVE";
  if (dist <= s.rules.reach) return "STRIKE";
  return "";
}

export function objectiveFor(s: ReturnType<typeof createFight>) {
  if (s.phase === "dead") return "Taraka defeated · Leave with 1–4";
  if (s.phase === "down") return "You fell · Rising again";
  return "Defeat Taraka";
}
