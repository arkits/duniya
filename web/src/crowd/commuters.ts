import type { Commuter } from "../types/people.ts";
import type { Agent, Onlooker } from "../types/crowd.ts";
import type { XZ } from "../types/vehicles.ts";
import type { Object3D } from "three";
import { FRONT } from "../world/fort-plan.ts";
import {
  calm,
  chaseOf,
  createMood,
  PACE,
  provoke,
  stepFight,
  stepMood,
} from "./mood.ts";

// The skinned commuters have longer routes than the instanced visitors.
// Keep them on the Fort footpaths, yielding to both sets of pedestrians.
export function startCommute(h: Commuter, id: number) {
  h.lane = h.root.position.x;
  h.face = h.root.rotation.y;
  h.pace = 1.17 + ((id * 31) % 13) * 0.036;
  h.time = id * 1.71;
  h.wait = h.release = 0;
  h.pass = 0;
  h.mood = createMood(id * 0.618 + 0.37);
  h.left = null;
  h.guard = 0;
}

/** As crowd/stare.ts sees them, next to the instanced residents. */
export function onlooker(h: Commuter): Onlooker {
  const { root } = h,
    q = root.position;
  return {
    get x() {
      return q.x;
    },
    get y() {
      return q.y;
    },
    get z() {
      return q.z;
    },
    get yaw() {
      return root.rotation.y;
    },
    get height() {
      return 1.75 * root.scale.y;
    },
    get mode() {
      return h.left ? "fight" : h.dir ? "wander" : "idle";
    },
    get moving() {
      return !!h.dir && !h.regard?.stop;
    },
    get vx() {
      return Math.sin(root.rotation.y) * h.pace;
    },
    get vz() {
      return Math.cos(root.rotation.y) * h.pace;
    },
    get regard() {
      return h.regard;
    },
    set regard(r) {
      h.regard = r;
    },
    mood: h.mood,
    gesture: h.time,
    role: "commuter",
    seated: false,
    group: null,
  };
}

/** Remembers where they all are; returns a function that puts them back. */
export function rememberCommutes(walkers: Commuter[]) {
  const starts = walkers.map((h) => ({
    h,
    x: h.root.position.x,
    z: h.root.position.z,
    yaw: h.root.rotation.y,
    dir: h.dir,
  }));
  return () => {
    for (const { h, x, z, yaw, dir } of starts) {
      h.root.position.x = x;
      h.root.position.z = z;
      h.root.rotation.y = yaw;
      h.dir = dir;
      h.wait = h.release = h.pass = h.guard = 0;
      h.left = h.regard = null;
      calm(h.mood);
    }
  };
}

/** Hit by the player at `force` m/s. */
export function provokeCommuter(h: Commuter, force: number) {
  provoke(h.mood, force);
  upset(h);
}
/** Drops what they were doing, remembering where. */
export function upset(h: Commuter) {
  h.left ??= { x: h.root.position.x, z: h.root.position.z };
}

const TURNS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6];
/** Towards yaw `want`, or as near to it as there is room for. */
function run(
  h: Commuter,
  want: number,
  step: number,
  dt: number,
  clear: (x: number, z: number) => boolean,
) {
  const q = h.root.position,
    // Pressed against a counter already: let them out.
    wedged = !clear(q.x, q.z);
  for (const off of TURNS) {
    const x = q.x + Math.sin(want + off) * step,
      z = q.z + Math.cos(want + off) * step;
    if (!wedged && !clear(x, z)) continue;
    q.x = x;
    q.z = z;
    turn(h.root, want + off, dt);
    return true;
  }
  return false;
}

/**
 * Someone the player has upset: goes for them, runs away, or walks back to
 * where they were. Null once they are ready to carry on with stepCommute().
 * `rank` is their place among those fighting, nearest first; `open`: the
 * player can be hit. `pace` is the speed they moved at, m/s.
 */
export function stepUpset(
  h: Commuter,
  dt: number,
  foe: XZ,
  { rank = 0, open = true, gone = false },
  clear: (x: number, z: number) => boolean,
) {
  const { mood: m, root } = h,
    q = root.position;
  const dx = foe.x - q.x,
    dz = foe.z - q.z,
    d = Math.hypot(dx, dz),
    bearing = Math.atan2(dx, dz);
  stepMood(m, dt, d, gone);
  h.guard +=
    (+(m.state === "angry" && d < 4) - h.guard) * (1 - Math.exp(-9 * dt));
  if (m.state !== "calm") h.wait = 0;
  if (m.state === "angry") {
    const facing = Math.cos(bearing - root.rotation.y) > 0.8;
    const { advance, blow } = stepFight(m, dt, d, rank, open && facing);
    const pace = Math.min(chaseOf(m), 1.8 * d);
    const moved = advance && run(h, bearing, pace * dt, dt, clear);
    if (!moved) turn(root, bearing, dt);
    return { pace: moved ? pace : 0, blow };
  }
  if (m.state === "afraid") {
    const moved = run(h, bearing + Math.PI, PACE * dt, dt, clear);
    if (!moved) turn(root, bearing, dt);
    return { pace: moved ? PACE : 0, blow: false };
  }
  if (!h.left) return null;
  const hx = h.left.x - q.x,
    hz = h.left.z - q.z,
    home = Math.hypot(hx, hz);
  // Walkers only need to be back on their own side of the footpath.
  const back = h.dir ? Math.abs(q.x - h.lane) < 0.5 : home < 0.15;
  h.wait += dt;
  if (
    back ||
    !run(h, Math.atan2(hx, hz), Math.min(home, h.pace * dt), dt, clear) ||
    h.wait > 40
  ) {
    h.left = null;
    h.wait = h.pass = 0;
    return null;
  }
  return { pace: h.pace, blow: false };
}

function turn(root: Object3D, yaw: number, dt: number, rate = 1e3) {
  const a = yaw - root.rotation.y,
    by = Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-10 * dt));
  root.rotation.y += Math.max(-rate * dt, Math.min(rate * dt, by));
}

export function stepCommute(
  h: Commuter,
  dt: number,
  pos: XZ,
  walkers: Commuter[],
  agents: Agent[],
  clear: (x: number, z: number) => boolean,
) {
  const root = h.root,
    q = root.position;
  h.time += dt;
  const { regard } = h;
  if (regard && (regard.stop || (!h.dir && regard.yaw != null))) {
    turn(root, regard.yaw ?? root.rotation.y, dt, regard.pace);
    return false;
  }
  if (!h.dir) {
    // Shoppers look up from the counter when someone walks by.
    const dx = pos.x - q.x,
      dz = pos.z - q.z;
    const target =
      dx * dx + dz * dz < 2.25
        ? Math.atan2(dx, dz)
        : h.face + Math.sin(h.time * 0.84) * 0.28;
    turn(root, target, dt);
    return false;
  }
  if (Math.abs(q.z) > FRONT.z - 7 && q.z * h.dir > 0) h.dir *= -1;
  const step = dt * h.pace;
  const radius = root.userData?.radius ?? 0.28;
  let nearest = 1.45,
    gap = 0,
    offset = 0;
  const consider = (x: number, z: number, otherRadius = 0.28) => {
    const ahead = (z - q.z) * h.dir;
    const clearance = radius + otherRadius + 0.12;
    if (ahead > 0 && ahead < nearest && Math.abs(x - q.x) < clearance) {
      nearest = ahead;
      gap = clearance;
      offset = x - q.x;
    }
  };
  consider(pos.x, pos.z);
  for (const neighbor of walkers) {
    if (neighbor === h) continue;
    const p = neighbor.root.position;
    consider(p.x, p.z, neighbor.root.userData?.radius);
  }
  for (const a of agents) consider(a.x, a.z, a.radius);

  // Commit to the same passing side until the other person is behind us.
  // When head-on both walkers choose their left, avoiding a mirrored shuffle.
  if (nearest < 1.45) {
    if (!h.pass) h.pass = Math.abs(offset) < 0.16 ? h.dir : -Math.sign(offset);
    h.release = 0.48;
  } else if ((h.release -= dt) <= 0) h.pass = 0;
  const side = h.pass || Math.max(-0.48, Math.min(0.48, (h.lane - q.x) * 2));
  const forward = nearest < gap ? 0 : nearest < 1.45 ? 0.64 : 1;
  const move = (x: number, z: number) => {
    const scale = step / (Math.hypot(x, z) || 1);
    const nx = q.x + x * scale,
      nz = q.z + z * scale;
    if (
      (!x && !z) ||
      Math.abs(nx - h.lane) > Math.max(0.9, Math.abs(q.x - h.lane)) ||
      !clear(nx, nz)
    )
      return false;
    q.x = nx;
    q.z = nz;
    turn(root, Math.atan2(x, z), dt);
    return true;
  };
  if (forward && (move(side, forward * h.dir) || move(0, h.dir))) {
    h.wait = 0;
    return true;
  }
  h.wait += dt;
  if (h.wait < 1.25 && h.pass && move(h.pass, 0)) return true;
  if (h.wait > 0.35 && h.wait < 0.7 && !h.pass) {
    h.pass = -Math.sign(side || h.dir);
    h.release = 0.6;
  }
  if (h.wait > 1.25) {
    h.dir *= -1;
    h.pass = h.wait = 0;
  }
  return false;
}

// Choose the nearest free patch of the same footpath after the stalls, poles
// and instanced residents have been placed. Keep shoppers by their own shop.
export function placeCommuters(
  walkers: Commuter[],
  residents: (XZ & { radius?: number })[],
  clear: (x: number, z: number) => boolean,
) {
  const occupied = residents.map(({ x, z, radius = 0.28 }) => ({
    x,
    z,
    radius,
  }));
  for (const h of walkers) {
    const p = h.root.position;
    const radius = h.root.userData?.radius ?? 0.28;
    const tryPlace = (x: number, z: number) => {
      if (
        Math.abs(x - h.lane) > 0.86 ||
        !clear(x, z) ||
        occupied.some(
          (q) =>
            (x - q.x) ** 2 + (z - q.z) ** 2 < (radius + q.radius + 0.09) ** 2,
        )
      )
        return false;
      p.x = x;
      p.z = z;
      occupied.push({ x, z, radius });
      return true;
    };
    if (tryPlace(p.x, p.z)) continue;
    search: for (let ring = 1; ring <= 16; ring++) {
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8;
        if (
          tryPlace(
            p.x + Math.sin(angle) * ring * 0.22,
            p.z + Math.cos(angle) * ring * 0.22,
          )
        )
          break search;
      }
    }
  }
}
