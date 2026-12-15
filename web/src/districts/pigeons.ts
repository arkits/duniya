import type { XZ } from "../types/vehicles.ts";

/** A crumb, shared by the pigeons walking up to it. */
export interface Crumb extends XZ {
  wait: number;
  left?: number;
  [detail: string]: any;
}

export interface Pigeon extends XZ {
  homeX: number;
  homeZ: number;
  yaw: number;
  phase: number;
  stride: number;
  shy: number; // m it lets people come near
  lift: number;
  vx: number;
  vz: number;
  height: number;
  pitch: number;
  distance: number;
  walk: number;
  bank: number;
  flight: number; // s in the air
  alarm: number; // s until it takes off
  food: (XZ & { wait: number; left: number }) | null;
  turn: number;
  /** Where it will land. */
  tx: number;
  tz: number;
}

// The feeding grounds stay put. Only a nearby disturbance can start a flight.
const grounds = [
  [-62, -127, 5.5, 70],
  [-88.5, -95.4, 2.15, 22],
  [-86, -118, 4, 31],
  [-48, -168, 3.5, 26],
];
const tau = Math.PI * 2;
const clamp = (x: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, x));

export function createPigeons(
  clear: (x: number, z: number) => boolean,
  random: () => number,
) {
  const birds: Pigeon[] = [];
  for (const [cx, cz, radius, count] of grounds) {
    for (let i = 0; i < count; i++) {
      let x!: number | null, z!: number;
      for (let attempt = 0; attempt < 64; attempt++) {
        const angle = random() * tau,
          r = radius * Math.sqrt(random());
        x = cx + r * Math.sin(angle);
        z = cz + r * Math.cos(angle);
        if (
          clear(x, z) &&
          !birds.some((b) => (x! - b.x) ** 2 + (z - b.z) ** 2 < 0.34 ** 2)
        )
          break;
        x = null;
      }
      if (x == null) continue;
      birds.push({
        x,
        z,
        homeX: x,
        homeZ: z,
        yaw: random() * tau,
        phase: random() * tau,
        stride: 0.14 + random() * 0.18,
        shy: 1.85 + random() * 1.25,
        lift: 2.4 + random() * 2.8,
        vx: 0,
        vz: 0,
        height: 0,
        pitch: 0,
        distance: 0,
        walk: 0,
        bank: 0,
        flight: 0,
        alarm: 0,
        food: null,
        turn: 0,
        tx: x,
        tz: z,
      });
    }
  }

  // Prefer a clear patch close to the original feeding spot. If the player
  // stays there, settle off to one side instead of circling overhead forever.
  function destination(b: Pigeon, player: XZ | null | undefined) {
    for (let i = 0; i < 24; i++) {
      const a = random() * tau,
        r = i < 6 ? 1.6 * random() : 4 + random() * 3;
      const x = b.homeX + Math.sin(a) * r,
        z = b.homeZ + Math.cos(a) * r;
      if (player && (x - player.x) ** 2 + (z - player.z) ** 2 < 4.3 ** 2)
        continue;
      if (
        !clear(x, z) ||
        birds.some(
          (q) =>
            q !== b &&
            (x - (q.flight ? q.tx : q.x)) ** 2 +
              (z - (q.flight ? q.tz : q.z)) ** 2 <
              0.4 ** 2,
        )
      )
        continue;
      b.tx = x;
      b.tz = z;
      return;
    }
    b.tx = b.homeX;
    b.tz = b.homeZ;
  }

  function scatter(b: Pigeon, player: XZ, speed: number) {
    const angle =
      Math.atan2(b.x - player.x, b.z - player.z) + (random() - 0.5) * 1.12;
    b.yaw = angle;
    const launch = 4.3 + random() * 1.7 + speed * 0.16;
    b.vx = Math.sin(angle) * launch;
    b.vz = Math.cos(angle) * launch;
    b.turn = (random() < 0.5 ? -1 : 1) * (0.9 + random() * 0.8);
    b.flight = 0.001;
    b.food = null;
    b.alarm = 0;
    destination(b, player);
    // A wingbeat startles neighbours with a short reaction delay. Cap the
    // range from the player so one bird can't empty the whole plaza.
    for (const q of birds) {
      if (
        q.flight ||
        q.alarm ||
        (q.x - b.x) ** 2 + (q.z - b.z) ** 2 > 1.55 ** 2
      )
        continue;
      if (
        (q.x - player.x) ** 2 + (q.z - player.z) ** 2 <
        (4.1 + speed * 0.25) ** 2
      )
        q.alarm = 0.08 + random() * 0.26;
    }
  }

  function fly(
    b: Pigeon,
    dt: number,
    player: XZ | null | undefined,
    speed: number,
  ) {
    b.flight += dt;
    if (player && (b.tx - player.x) ** 2 + (b.tz - player.z) ** 2 < 3.6 ** 2)
      destination(b, player);
    const dx = b.tx - b.x,
      dz = b.tz - b.z,
      distance = Math.hypot(dx, dz);
    // Push off, bank out of the path of the player, then glide in and brake.
    if (b.flight < 1.1) {
      const a = b.turn * dt * Math.min(1, b.flight * 1.8);
      const c = Math.cos(a),
        s = Math.sin(a);
      [b.vx, b.vz] = [b.vx * c + b.vz * s, b.vz * c - b.vx * s];
    } else {
      const rate = Math.min(2.3, 5.6 / Math.max(0.01, distance));
      const k = 1 - Math.exp(-dt * 3.4);
      b.vx += (dx * rate - b.vx) * k;
      b.vz += (dz * rate - b.vz) * k;
    }
    const yaw = Math.atan2(b.vx, b.vz);
    const turn = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw));
    b.yaw += clamp(turn, -dt * 5, dt * 5);
    b.bank +=
      (clamp(-turn * 3, -0.55, 0.55) - b.bank) * (1 - Math.exp(-dt * 8));
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const target = b.flight < 1.2 ? b.lift : Math.min(b.lift, distance * 0.8);
    const climb = clamp((target - b.height) * 4, -3.2, 4.8);
    b.height = Math.max(0, b.height + climb * dt);
    b.pitch = -0.08 - 0.07 * climb;
    if (
      b.height < 1.5 &&
      player &&
      (b.x - player.x) ** 2 + (b.z - player.z) ** 2 < 2.2 ** 2 &&
      b.flight > 1.2
    ) {
      scatter(b, player, speed);
    } else if (b.flight > 1.2 && b.height < 0.08 && distance < 0.16) {
      b.x = b.tx;
      b.z = b.tz;
      b.height = b.flight = b.bank = b.pitch = b.vx = b.vz = 0;
    }
  }

  // Draw a few of the closest birds to different parts of a handful.
  // Keep their normal flight destinations and give a passer-by priority.
  function feed(x: number, z: number) {
    const distance = (b: XZ) => (b.x - x) ** 2 + (b.z - z) ** 2;
    const nearby = birds.filter(
      (b) => !b.flight && !b.alarm && distance(b) < 2.35 ** 2,
    );
    nearby.sort((a, b) => distance(a) - distance(b));
    // Leave a clear lane for each bird's approach from the edge of the flock.
    const slots = new Set<number>();
    for (const b of nearby) {
      const angle = Math.atan2(b.x - x, b.z - z);
      const slot = Math.floor(((angle + Math.PI) * 7) / tau) % 7;
      if (slots.has(slot)) continue;
      const radius = 0.42 + 0.09 * Math.sin(b.phase);
      const tx = x + radius * Math.sin(angle),
        tz = z + radius * Math.cos(angle);
      if (!clear(tx, tz)) continue;
      b.food = {
        x: tx,
        z: tz,
        wait: 0.08 + 0.055 * slots.size,
        left: 3.7 + 0.3 * Math.sin(b.phase),
      };
      slots.add(slot);
    }
  }
  function approach(b: Pigeon, dt: number, decay: number) {
    const target = b.food!;
    if ((target.wait -= dt) > 0) return;
    const dx = target.x - b.x,
      dz = target.z - b.z,
      d = Math.hypot(dx, dz);
    const diff = Math.atan2(dx, dz) - b.yaw;
    const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
    b.yaw += clamp(turn, -dt * 5.6, dt * 5.6);
    if (d < 0.17) {
      b.pitch = 0.73 * Math.max(0, Math.sin(10.2 * b.phase)) ** 4;
      return;
    }
    b.pitch *= decay;
    if (Math.abs(turn) > 0.85) return;
    const step = Math.min(d - 0.15, dt * (0.31 + b.stride));
    const x = b.x + Math.sin(b.yaw) * step,
      z = b.z + Math.cos(b.yaw) * step;
    if (
      !clear(x, z) ||
      birds.some(
        (other) =>
          other !== b &&
          !other.flight &&
          (other.x - x) ** 2 + (other.z - z) ** 2 < 0.25 ** 2,
      )
    )
      return;
    b.distance += step;
    b.walk += 1 - decay;
    b.x = x;
    b.z = z;
  }

  let lastX: number | undefined, lastZ: number | undefined;
  function update(dt: number, player: XZ | null | undefined) {
    if (dt <= 0) return;
    const travel =
      player && lastX != null
        ? Math.hypot(player.x - lastX, player.z - lastZ!)
        : 0;
    // Fast travel isn't a sprint across the square.
    const speed = travel > 12 * dt ? 0 : travel / dt;
    lastX = player?.x;
    lastZ = player?.z;
    const decay = Math.exp(-dt * 18);
    for (const b of birds) {
      b.phase += dt;
      // Ease the gait to rest when stopping to feed or taking flight.
      b.walk *= decay;
      if (b.food && (b.food.left -= dt) <= 0) b.food = null;
      if (b.flight) {
        fly(b, dt, player, speed);
        continue;
      }
      const d2 = player
        ? (b.x - player.x) ** 2 + (b.z - player.z) ** 2
        : Infinity;
      if (
        player &&
        (d2 < (b.shy + speed * 0.43) ** 2 || (b.alarm && b.alarm <= dt))
      ) {
        scatter(b, player, speed);
        fly(b, dt, player, speed);
        continue;
      }
      b.alarm = Math.max(0, b.alarm - dt);
      if (b.food && d2 > 16) {
        approach(b, dt, decay);
        continue;
      }
      b.pitch = Math.max(0, Math.sin(b.phase * 5.7)) ** 6 * 0.73;
      if (Math.sin(b.phase * 1.4) < 0.12 || b.pitch > 0.25) continue;
      const angle =
        d2 < 4 ** 2
          ? Math.atan2(b.x - player!.x, b.z - player!.z)
          : Math.atan2(b.homeX - b.x, b.homeZ - b.z);
      if (d2 < 4 ** 2 || (b.x - b.homeX) ** 2 + (b.z - b.homeZ) ** 2 > 1.7 ** 2)
        b.yaw += Math.sin(angle - b.yaw) * dt * 3;
      else b.yaw += Math.sin(b.phase * 0.87) * dt;
      const step = dt * b.stride;
      const x = b.x + Math.sin(b.yaw) * step,
        z = b.z + Math.cos(b.yaw) * step;
      if (clear(x, z)) {
        b.distance += step;
        b.walk += 1 - decay;
        b.x = x;
        b.z = z;
      } else b.yaw += Math.PI;
    }
  }
  return { birds, update, feed };
}
