// The six seals can be cut in melee or shattered by dodging through a wave.
export const YARD = Object.freeze({
  basinHalf: 9,
  back: -13,
  front: 14,
  water: 0.045,
});
export const SPAWN = { x: -0.53, z: 6.55, yaw: 0, pitch: -0.125 };
export const RULES = Object.freeze({
  seals: 6,
  health: 1000,
  reach: 2.45,
  speed: 10.5,
  charge: 1.42,
  release: 0.32,
  recovery: 1.12,
});

export function clear(x: number, z: number, r: number, alive = true) {
  return (
    Math.abs(x) + r < YARD.basinHalf &&
    z - r > YARD.back &&
    z + r < YARD.front &&
    !(Math.abs(x) + r > 7.3 && (z - r < -10.5 || z + r > 11.5)) &&
    (!alive || Math.hypot(x, z) > 1.03 + r)
  );
}

export function createFight() {
  return {
    phase: "idle",
    timer: 4.6,
    hp: RULES.health as number,
    seals: RULES.seals as number,
    life: 100,
    stamina: 100,
    waves: [] as { radius: number; hit: boolean }[],
    dodge: 0,
    cooldown: 0,
    swing: 0,
    pending: false,
    lastSwing: -2,
    combo: 0,
    hit: 0,
    impact: 0,
    exposed: 0,
    elapsed: 0,
  };
}

export function stepFight(
  f: ReturnType<typeof createFight>,
  dt: number,
  { attack, dodge, dist }: { attack: boolean; dodge: boolean; dist: number },
) {
  f.elapsed += dt;
  f.timer -= dt;
  if (f.phase === "dead") return [];
  if (f.phase === "down") {
    if (f.timer > 0) return [];
    Object.assign(f, createFight());
    return ["reset"];
  }
  const events = [];
  for (const key of [
    "swing",
    "cooldown",
    "hit",
    "dodge",
    "impact",
    "exposed",
  ] as const)
    f[key] = Math.max(0, f[key] - dt);
  f.stamina = Math.min(100, f.stamina + dt * 19);
  const crack = (n: number) => {
    f.seals = Math.max(0, f.seals - n);
    f.hit = 0.29;
    if (!f.seals) {
      events.push("break");
      f.exposed = 1.15;
    } else events.push("crack");
  };
  if (dodge && !f.cooldown && f.stamina >= 24) {
    f.dodge = 0.48;
    f.cooldown = 0.69;
    f.stamina -= 24;
    events.push("dodge");
  } else if (attack && !f.swing && !f.dodge) {
    f.combo = f.elapsed - f.lastSwing < 1.08 ? (f.combo + 1) % 3 : 0;
    f.lastSwing = f.elapsed;
    f.swing = 0.47;
    f.pending = true;
    events.push("swing");
  }
  // Sample distance on contact, after the wind-up.
  if (f.pending && f.swing <= 0.27) {
    f.pending = false;
    if (dist <= RULES.reach) {
      if (f.seals) crack(1);
      else {
        f.hp = Math.max(0, f.hp - [55, 70, 115][f.combo]);
        f.hit = 0.28;
        events.push("hit");
        if (f.hp === 0) {
          f.phase = "dead";
          f.timer = 0;
          f.waves = [];
          return [...events, "death"];
        }
      }
    }
  }
  if (f.timer <= 0) {
    if (f.phase === "idle") {
      f.phase = "charge";
      f.timer = RULES.charge;
    } else if (f.phase === "charge") {
      f.phase = "release";
      f.timer = RULES.release;
    } else if (f.phase === "release") {
      f.phase = "recover";
      f.timer = RULES.recovery;
      f.waves.push({ radius: 0, hit: false });
      if (f.hp <= 500)
        f.waves.push({ radius: -RULES.speed * 0.86, hit: false });
    } else {
      f.phase = "idle";
      f.timer = f.hp <= 500 ? 1.55 : 2.9;
    }
  }
  for (const wave of f.waves) {
    const before = wave.radius;
    wave.radius += dt * RULES.speed;
    if (before <= 0 && wave.radius > 0) {
      events.push("impact");
      f.impact = 0.44;
    }
    if (wave.hit || wave.radius < dist) continue;
    wave.hit = true;
    if (f.dodge) {
      events.push("evade");
      if (f.seals) crack(2);
    } else {
      f.life = Math.max(0, f.life - 22);
      events.push("hurt");
      if (!f.life) {
        f.phase = "down";
        f.timer = 2.8;
        f.waves = [];
        break;
      }
    }
  }
  f.waves = f.waves.filter((w) => w.radius < 21);
  return events;
}

export function objective(f: ReturnType<typeof createFight>) {
  if (f.phase === "dead") return "Simhika defeated · 1 to leave";
  if (f.phase === "down") return "Rising again";
  return f.seals ? "Break the shadow barrier" : "Defeat Simhika";
}

export function prompt(f: ReturnType<typeof createFight>, dist: number) {
  if (!f.life || !f.hp) return "";
  if (
    f.phase === "charge" ||
    f.phase === "release" ||
    f.waves.some((w) => !w.hit && dist - w.radius < RULES.speed)
  )
    return "Dodge shadow wave";
  return dist <= RULES.reach ? "Strike" : "";
}
