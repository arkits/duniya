import { Vector3 } from "three";
import type {
  Blade,
  CityCast,
  Firearm,
  Gun,
  Weapon,
} from "../types/shooting.ts";

// Arcade tuning in world units. Each slot keeps its charge across switches.
export const loadout: Record<Firearm, Gun> & { [K in Blade]?: undefined } = {
  pistol: {
    name: "Tara",
    capacity: 12,
    interval: 0.26,
    reload: 1.05,
    speed: 118,
    spread: 0.0025,
    kick: 1,
    power: 4.4,
    color: 0xffc47b,
  },
  // One fat shell out of a length of water pipe, then break it open again.
  katta: {
    name: "Desi Katta",
    capacity: 1,
    interval: 0.3,
    reload: 1.62,
    speed: 88,
    spread: 0.011,
    kick: 2.1,
    power: 7,
    color: 0xffa34d,
  },
  revolver: {
    name: "Nirbhay",
    capacity: 6,
    interval: 0.42,
    reload: 1.5,
    speed: 128,
    spread: 0.0018,
    kick: 1.7,
    power: 6,
    color: 0xffd08a,
  },
  smg: {
    name: "Vaayu",
    capacity: 30,
    interval: 0.09,
    reload: 1.46,
    speed: 97,
    spread: 0.009,
    kick: 0.55,
    power: 3.4,
    color: 0xffb666,
    auto: true,
  },
  ak: {
    name: "Toofan",
    capacity: 30,
    interval: 0.105,
    reload: 1.86,
    speed: 145,
    spread: 0.0062,
    kick: 0.95,
    power: 5.4,
    color: 0xffb45c,
    auto: true,
  },
  m4: {
    name: "Garud",
    capacity: 30,
    interval: 0.082,
    reload: 1.6,
    speed: 160,
    spread: 0.0038,
    kick: 0.6,
    power: 4.6,
    color: 0xffdf9e,
    auto: true,
  },
  rocket: {
    name: "Agni",
    capacity: 1,
    interval: 0.6,
    reload: 2.3,
    speed: 44,
    spread: 0.002,
    kick: 2.4,
    power: 9,
    color: 0xff8a3c,
    rocket: { drop: 0.9, life: 3.4 },
  },
};

/** The order Q goes through them. */
export const ORDER: readonly Weapon[] = [
  "pistol",
  "katta",
  "revolver",
  "smg",
  "ak",
  "m4",
  "rocket",
  "kukri",
  "talwar",
  "whip",
  "claws",
];
/** What everyone starts with. The rest is bought (gameplay/gun-shop.ts). */
export const ISSUED: readonly Weapon[] = ["pistol", "smg", "kukri"];

export function createLoadout(
  onChange: (slot: Weapon | null) => void = (_slot) => {},
) {
  const ammo = {} as Record<Weapon, number>,
    owned = new Set(ISSUED);
  let slot: Weapon | null = null,
    cooldown = 0,
    remaining = 0,
    held = false,
    pending = false;
  function cancel() {
    held = pending = false;
  }
  function select(next: Weapon | null) {
    cancel();
    remaining = 0;
    if (slot !== next) {
      slot = next;
      onChange(next);
    }
  }
  function reset() {
    select(null);
    cooldown = 0;
    for (const [kind, spec] of Object.entries(loadout))
      ammo[kind as Firearm] = spec!.capacity;
  }
  reset();
  function reload() {
    if (
      loadout[slot!] &&
      !remaining &&
      ammo[slot!] < loadout[slot!]!.capacity
    ) {
      remaining = loadout[slot!]!.reload;
      pending = false;
    }
  }
  return {
    get slot() {
      return slot;
    },
    get rounds() {
      return ammo[slot!];
    },
    ammo(kind: Weapon) {
      return ammo[kind];
    },
    owns: (kind: Weapon) => owned.has(kind),
    /** Theirs from now on, restarts included. */
    grant(kind: Weapon) {
      owned.add(kind);
    },
    get reloadLeft() {
      return remaining;
    },
    reset,
    cancel,
    reload,
    switch() {
      const cycle = ORDER.filter((kind) => owned.has(kind));
      select(cycle[(cycle.indexOf(slot!) + 1) % cycle.length]);
    },
    holster() {
      select(null);
    },
    equip(next: Weapon) {
      if (next !== slot && (!next || owned.has(next))) select(next);
    },
    press() {
      if (!loadout[slot!]) return;
      if (!held && !remaining) pending = true;
      held = true;
    },
    release() {
      held = false;
    },
    step(dt: number) {
      cooldown = Math.max(0, cooldown) - dt;
      if (!loadout[slot!]) return false;
      if (remaining) {
        remaining = Math.max(0, remaining - dt);
        if (remaining) return false;
        ammo[slot!] = loadout[slot!]!.capacity;
      }
      const { auto } = loadout[slot!]!;
      const firing = pending || (held && auto);
      if (!firing || cooldown > 1e-8) {
        if (!firing) cooldown = Math.max(0, cooldown);
        return false;
      }
      if (!ammo[slot!]) {
        reload();
        return false;
      }
      pending = false;
      ammo[slot!]--;
      // Carry the fractional frame into a burst, never bank time while idle.
      cooldown = loadout[slot!]!.interval + (held && auto ? cooldown : 0);
      return true;
    },
  };
}

const gravity = 12;
export function launch(
  slot: Firearm,
  origin: Vector3,
  target: Vector3,
  spread: number,
  random = Math.random,
) {
  const velocity = target.clone().sub(origin).normalize();
  const right = new Vector3(-velocity.z, 0, velocity.x).normalize();
  const up = new Vector3().crossVectors(right, velocity);
  const angle = random() * Math.PI * 2,
    radius = Math.sqrt(random()) * spread;
  velocity
    .addScaledVector(right, Math.cos(angle) * radius)
    .addScaledVector(up, Math.sin(angle) * radius);
  return {
    slot,
    position: origin.clone(),
    velocity: velocity.setLength(loadout[slot].speed),
    life: loadout[slot].rocket?.life ?? 1.35,
  };
}

// Sweep the entire path, even when a frame spans a thin wall. A hit ends
// the bolt at first contact and leaves the final segment for the tracer.
export function advance(
  shot: ReturnType<typeof launch>,
  dt: number,
  cast: CityCast,
) {
  const t = Math.min(dt, shot.life);
  const end = shot.position.clone().addScaledVector(shot.velocity, t);
  const drop = loadout[shot.slot].rocket?.drop ?? gravity;
  end.y -= (drop * t * t) / 2;
  shot.velocity.y -= drop * t;
  const hit = cast(shot.position, end);
  if (hit?.pass && !loadout[shot.slot].rocket) {
    // Through glass: on just past it, a little slower and deflected.
    const dir = shot.velocity.clone().normalize();
    shot.position.copy(hit.point).addScaledVector(dir, 0.012);
    shot.velocity
      .multiplyScalar(0.82)
      .add(
        new Vector3(
          Math.random() - 0.5,
          Math.random() - 0.5,
          Math.random() - 0.5,
        ).multiplyScalar(0.025 * shot.velocity.length()),
      );
    shot.life = Math.max(0, shot.life - t);
    return hit;
  }
  shot.position.copy(hit?.point ?? end);
  shot.life = hit ? 0 : shot.life - t;
  return hit;
}
