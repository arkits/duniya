// Crowd behaviour: who stands, sits, walks, poses and reacts. Pure data and
// functions, no three.js, so it runs in tests and could drive another engine.
//
// Every resident is an agent: a plain object in world space (metres, yaw 0
// faces +z, a person's left is +x at yaw 0). The renderer reads x, y, z, yaw
// and pose; anyone may write x and z (a physics step pushing people around),
// and the next update carries on from there. Agents further than ACTIVE from
// the player are left as they are.
//
// Modes:
//   idle     stands, sits or works at `rest`, facing `face` (or a `look` target)
//   wander   walks between random points of `home`, pausing now and then
//   slot     walks in formation with a walking group
//   goto     walks to `goal`, then takes its pose and mode
//   yield    steps out of the player's way, waits, then goes back
//   dodge    hops out of the path of a fast vehicle
//   linger   stands a while somewhere new after a short stroll, then goes back
//   stagger  stumbles after a bump, stepping with the push, then flinches
//   fight    angry (mood.ts): goes for the player and throws punches, which
//            turn up in `blows` at the moment they would land
//   flee     afraid: runs from the player, then goes back
//   fallen   knocked down, then gets up and goes back to what it was doing
//            (shot: a.dead, and stays down for good; a.thrown: came off a
//            motorcycle, see throwOff)
//
// Standing people are never quite still: they shift their weight, glance at
// passers-by, take turns to speak in a chat, check their phones and stroll a
// few steps. Pushes (knock-back or a physics write) make them step with it
// and lean on a damped spring (tiltX, tiltZ: radians towards +x, +z) rather
// than slide.

import type {
  Agent,
  AgentOptions,
  CrowdSite,
  Group,
  Home,
  PhotoGroup,
  ShotHit,
  TalkGroup,
  ThrownPose,
  WalkGroup,
} from "../types/crowd.ts";
import { RISE } from "../physics/get-up.ts";
import { toMapX, toMapZ } from "../world/sites.ts";
import type { XZ } from "../types/vehicles.ts";
import {
  calm,
  chaseOf,
  createMood,
  MOB,
  PACE,
  provoke,
  scare,
  stepFight,
  stepMood,
  witness,
} from "./mood.ts";

export const POSE = {
  talk: 0,
  sit: 3,
  walk: 4,
  ride: 12,
  photo: 13,
  phone: 14,
  lounge: 15,
  vend: 16,
  pole: 19,
  pose: 21,
  flinch: 24,
  run: 25, // eight keys like the walk, made at load (running.ts)
};
/** On the move: the walk or the run, at a.phase of its eight keys. */
export const isStriding = (pose: number) =>
  pose === POSE.walk || pose === POSE.run;
export const isSeated = (pose: number) =>
  pose === POSE.sit || pose === POSE.lounge;

export const ACTIVE = 108;
// Metres travelled per stride cycle (eight keys) at scan scale 1.
export const STRIDE = 1.388;
// And running flat out. Below JOG the steps get shorter, not slower.
export const RUN_STRIDE = 2.46;
const JOG = 3; // m/s
/** m/s above which they break into a run, and below which they walk again. */
const BREAK = 2.25,
  SLACK = 1.95;

/**
 * Legs for somebody who went `moved` m at `pace` m/s: a walk or a run, with
 * the stride that keeps the planted foot where it is.
 */
export function stride(a: Agent, moved: number, pace: number) {
  const v = pace / a.scale;
  a.running = v > (a.running ? SLACK : BREAK);
  a.bound = Math.max(0.72, Math.min(1, v / JOG));
  const length = a.running ? RUN_STRIDE * a.bound : STRIDE;
  a.phase = (a.phase + (moved / (length * a.scale * a.strideScale)) * 8) % 8;
}
const TURN = 3.9; // rad/s while walking
const CELL = 2;
const MOVING = new Set([
  "wander",
  "slot",
  "goto",
  "yield",
  "dodge",
  "fight",
  "flee",
]);
// Too worked up for manners: they run, turn fast and ignore small bumps.
const HEATED = new Set(["fight", "flee"]);
// Roles free to fidget, check a phone or take a few steps when alone.
const LIVELY = new Set([
  "idle",
  "group",
  "promenade",
  "beach",
  "surf",
  "customer",
]);
const BUSY = new Set(["stagger", "fallen", "dodge", "yield", "fight", "flee"]);

// District layouts are static, so obstacle tests are memoised on a 10 cm
// grid per site and radius: hundreds of probes a frame become map lookups.
const memo = new WeakMap<CrowdSite, Map<number, boolean>>();
export function clear(site: CrowdSite, x: number, z: number, r = 0.3) {
  // The streamed map loads and unloads, and is too wide for the keys below.
  if (site.live) return site.clear(x, z, r);
  let m = memo.get(site);
  if (!m) memo.set(site, (m = new Map()));
  const ix = Math.round(x * 10) + 32768,
    iz = Math.round(z * 10) + 32768,
    rb = Math.min(63, Math.round(r * 40));
  const key = (ix * 65536 + iz) * 64 + rb;
  let v = m.get(key);
  if (v === undefined) {
    if (m.size > 400000) m.clear();
    v = !!site.clear((ix - 32768) / 10, (iz - 32768) / 10, rb / 40);
    m.set(key, v);
  }
  return v;
}

const wrap = (a: number) => {
  a %= Math.PI * 2;
  return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
};
const yawTo = (a: XZ, x: number, z: number) => Math.atan2(x - a.x, z - a.z);
const dist = (a: XZ, x: number, z: number) => Math.hypot(x - a.x, z - a.z);
const STOREY = 3; // m, further apart than this one is on a bridge over the other
const level = (a: { y?: number }, b: { y?: number }) =>
  a.y === undefined || b.y === undefined || Math.abs(a.y - b.y) < STOREY;

/** On their feet at (x, z), with nothing that happened to them left over. */
export function freshen(a: Agent, x: number, z: number, yaw: number) {
  calm(a.mood);
  Object.assign(a, {
    x,
    z,
    yaw,
    face: yaw,
    dead: false,
    shot: null,
    settled: false,
    thrown: null,
    lying: null,
    light: false,
    limp: false,
    land: null,
    goal: null,
    target: null,
    look: null,
    glanceAt: null,
    regard: null,
    stuck: 0,
    detour: 0,
    plan: 0,
    kx: 0,
    kz: 0,
    shoveX: 0,
    shoveZ: 0,
    tiltX: 0,
    tiltZ: 0,
    tiltVX: 0,
    tiltVZ: 0,
    stumble: 0,
    lclock: null,
    seated: false,
  });
}

export function createSim({ rnd = Math.random } = {}) {
  const agents: Agent[] = [],
    groups: Group[] = [],
    active: Agent[] = [],
    // Who threw a punch that lands this step, and everyone fighting, nearest
    // the player first.
    blows: Agent[] = [],
    fighters: Agent[] = [],
    grid = new Map<number, Agent[]>(),
    spare: Agent[][] = []; // cells of the last step, to use again
  const player: XZ & {
    y?: number;
    vx: number;
    vz: number;
    speed: number;
    ready: boolean;
    driving?: boolean;
    /** On the ground or in cuffs: nobody hits them. */
    down?: boolean;
  } = { x: 0, z: 0, vx: 0, vz: 0, speed: 0, ready: false };
  let clock = 0;

  function add(o: AgentOptions) {
    const a: Agent = {
      x: o.x,
      z: o.z,
      y: o.y ?? 0,
      yaw: o.yaw ?? 0,
      role: o.role ?? "idle",
      pose: o.pose ?? POSE.talk,
      radius: o.radius ?? 0.28,
      height: o.height ?? 1.65,
      seated: isSeated(o.pose ?? 0),
      mode: o.mode ?? "idle",
      site: o.site ?? null,
      ground: o.ground ?? o.site?.height ?? (() => 0.11),
      lift: o.lift ?? 0,
      scale: o.scale ?? 1,
      girth: o.girth ?? 1,
      strideScale: o.strideScale ?? 1,
      speed: o.speed ?? 1.15 + rnd() * 0.25,
      rest: o.pose ?? POSE.talk,
      face: o.yaw ?? 0,
      anchor:
        o.anchor === false
          ? null
          : { x: o.x, z: o.z, yaw: o.yaw ?? 0, pose: o.pose ?? POSE.talk },
      home: o.home ?? null,
      // Pose while a walker stands still.
      stand: o.stand ?? POSE.talk,
      phase: rnd() * 8,
      gesture: rnd() * 6.28,
      mood: null!, // below
      side: rnd() < 0.5 ? 1 : -1,
      group: null,
      look: null,
      goal: null,
      target: null,
      timer: 0,
      plan: rnd() * 0.3,
      detour: 0,
      stuck: 0,
      crowd: 0,
      still: 0,
      kx: 0,
      kz: 0,
      vx: 0,
      vz: 0,
      dvx: 0,
      dvz: 0,
      moving: false,
      awake: -1,
      canPhone: o.canPhone ?? true,
      fidget: 1 + rnd() * 6,
      glanceAt: null,
      talking: 0,
      // Balance: lean towards +x / +z (rad) and its rate, a damped spring.
      tiltX: 0,
      tiltZ: 0,
      tiltVX: 0,
      tiltVZ: 0,
      // Passive motion this frame (knock-back, physics shoves), m/s.
      shoveX: 0,
      shoveZ: 0,
      lx: null,
      lz: null,
      stumble: 0,
    };
    // Taken from a random number they already have.
    a.mood = createMood(a.gesture);
    if (a.mode === "wander") a.anchor = null;
    a.y = a.ground(a.x, a.z) + a.lift;
    agents.push(a);
    return a;
  }

  // ───────────────────────── groups ─────────────────────────
  // Walking groups: members keep formation slots round a moving centre.
  const FORMATION: Record<number, number[][]> = {
    2: [
      [0.36, 0],
      [-0.36, 0],
    ],
    3: [
      [0.62, -0.08],
      [0, 0.08],
      [-0.62, -0.08],
    ],
    4: [
      [0.36, 0.45],
      [-0.36, 0.45],
      [0.36, -0.5],
      [-0.36, -0.5],
    ],
  };
  function walkGroup(
    members: Agent[],
    { home, speed }: { home?: Home | null; speed?: number } = {},
  ) {
    const n = members.length;
    const g: WalkGroup = {
      kind: "walk",
      members,
      x: members.reduce((s, m) => s + m.x, 0) / n,
      z: members.reduce((s, m) => s + m.z, 0) / n,
      yaw: members[0].yaw,
      speed: speed ?? 0.95 + rnd() * 0.25,
      home,
      site: members[0].site,
      target: null,
      plan: 0,
      detour: 0,
      side: 1,
      pause: 0,
      walked: 0,
      nextPause: 12 + rnd() * 25,
      offsets: FORMATION[Math.min(4, n)] ?? FORMATION[4],
      stuck: 0,
    };
    for (const [i, m] of members.entries()) {
      m.group = g;
      m.slot = i;
      m.mode = "slot";
      m.anchor = null;
      m.speed = g.speed * 1.7;
      m.stand = POSE.talk + (i % 3);
    }
    groups.push(g);
    return g;
  }
  function slotOf(g: WalkGroup, m: Agent) {
    const [lx, lz] = g.offsets[m.slot! % g.offsets.length];
    const s = Math.sin(g.yaw),
      c = Math.cos(g.yaw);
    let x = g.x + c * lx + s * lz,
      z = g.z - s * lx + c * lz;
    // Squeeze into single file past obstacles.
    if (g.site && !clear(g.site, x, z, 0.22)) {
      x = g.x - s * 0.75 * m.slot!;
      z = g.z - c * 0.75 * m.slot!;
    }
    return { x, z };
  }
  function tickWalk(g: WalkGroup, dt: number) {
    if (g.members.some((m) => BUSY.has(m.mode) || m.regard?.stop)) return;
    const lag = Math.max(
      ...g.members.map((m) => {
        const s = slotOf(g, m);
        return Math.hypot(s.x - m.x, s.z - m.z);
      }),
    );
    if (g.pause > 0) {
      g.pause -= dt;
      return;
    }
    if (!g.target || dist(g, g.target.x, g.target.z) < 1.2 || g.stuck > 2) {
      g.target = pickTarget(g, 0.8);
      g.stuck = 0;
    }
    g.walked += dt;
    if (g.walked > g.nextPause) {
      // Stop for a chat.
      g.walked = 0;
      g.nextPause = 15 + rnd() * 30;
      g.pause = 5 + rnd() * 8;
      return;
    }
    g.plan -= dt;
    const want = yawTo(g, g.target.x, g.target.z);
    if (g.plan <= 0) {
      g.plan = 0.35 + rnd() * 0.2;
      const h = heading(g, want, 0.75, null);
      if (h == null) {
        g.target = null;
        return;
      }
      g.detour = wrap(h - want);
    }
    const h = want + g.detour;
    const d = wrap(h - g.yaw);
    g.yaw += Math.sign(d) * Math.min(Math.abs(d), 1.6 * dt);
    const sp = g.speed * Math.min(1, Math.max(0.05, 1.35 - lag * 0.55));
    const nx = g.x + Math.sin(g.yaw) * sp * dt,
      nz = g.z + Math.cos(g.yaw) * sp * dt;
    if (!g.site || clear(g.site, nx, nz, 0.5)) {
      g.x = nx;
      g.z = nz;
      g.stuck = 0;
    } else {
      g.stuck += dt;
      g.plan = 0;
    }
  }

  // A photographer and one to three friends posing for them.
  function photoGroup(photographer: Agent, posers: Agent[]) {
    const g: PhotoGroup = {
      kind: "photo",
      photographer,
      posers,
      members: [photographer, ...posers],
      stage: "shoot",
      timer: 2 + rnd() * 3,
    };
    for (const m of g.members) m.group = g;
    photographer.role = "photographer";
    for (const p of posers) {
      p.role = "poser";
      p.pick = Math.floor(rnd() * 3);
    }
    shoot(g);
    groups.push(g);
    return g;
  }
  function centre(list: XZ[]) {
    return {
      x: list.reduce((s, m) => s + m.x, 0) / list.length,
      z: list.reduce((s, m) => s + m.z, 0) / list.length,
    };
  }
  function shoot(g: PhotoGroup) {
    const ph = g.photographer;
    const c = centre(g.posers);
    ph.rest = POSE.photo;
    ph.face = yawTo(ph, c.x, c.z);
    for (const p of g.posers) {
      p.rest = POSE.pose + p.pick!;
      p.face = yawTo(p, ph.x, ph.z);
    }
  }
  // Arrived, but not facing the right way yet.
  const turning = (a: Agent) => Math.cos(a.face - a.yaw) < 0.95 && !a.look;
  function tickPhoto(g: PhotoGroup, dt: number) {
    if (g.members.some((m) => BUSY.has(m.mode))) return;
    const ph = g.photographer;
    if (g.stage === "gather" || g.stage === "back") {
      if (g.members.some((m) => m.mode === "goto" || turning(m))) return;
      if (g.stage === "gather") {
        g.stage = "look";
        g.timer = 2.5 + rnd() * 2;
        ph.rest = POSE.phone;
        for (const p of g.posers) {
          p.rest = POSE.talk + Math.floor(rnd() * 3);
          p.face = ph.yaw;
        }
      } else {
        g.stage = "shoot";
        g.timer = 3.5 + rnd() * 3;
        for (const p of g.posers)
          p.pick = (p.pick! + 1 + Math.floor(rnd() * 2)) % 3;
        shoot(g);
      }
      return;
    }
    if ((g.timer -= dt) > 0) return;
    if (g.stage === "shoot") {
      // Check the shot.
      g.stage = "review";
      g.timer = 1.6 + rnd() * 2;
      ph.rest = POSE.phone;
      for (const p of g.posers) p.rest = POSE.talk + Math.floor(rnd() * 3);
    } else if (g.stage === "review" && rnd() < 0.4) {
      // Friends come over to see it, then go back for another.
      g.stage = "gather";
      const s = Math.sin(ph.yaw),
        c = Math.cos(ph.yaw);
      g.posers.forEach((p, i) => {
        const lx = (i % 2 ? -1 : 1) * (0.55 + 0.5 * Math.floor(i / 2)),
          lz = -0.15 - 0.3 * Math.floor(i / 2);
        goto(p, ph.x + c * lx + s * lz, ph.z - s * lx + c * lz, {
          yaw: ph.yaw,
          pose: POSE.talk,
        });
      });
    } else if (g.stage === "look") {
      g.stage = "back";
      for (const p of g.posers)
        goto(p, p.anchor!.x, p.anchor!.z, {
          yaw: p.anchor!.yaw,
          pose: POSE.pose + p.pick!,
        });
    } else {
      g.stage = "shoot";
      g.timer = 3.5 + rnd() * 3;
      for (const p of g.posers)
        p.pick = (p.pick! + 1 + Math.floor(rnd() * 2)) % 3;
      shoot(g);
    }
  }

  // People chatting or sitting together: turn now and then, look at whoever
  // gets bumped.
  function talkGroup(members: Agent[]) {
    const g: TalkGroup = { kind: "talk", members };
    for (const m of members) m.group = g;
    groups.push(g);
    return g;
  }
  function tickTalk(g: TalkGroup, dt: number) {
    // Take turns: one speaks and gestures, the others look at them.
    if ((g.turn = (g.turn ?? 0) - dt) <= 0) {
      g.turn = 2.5 + rnd() * 5;
      const prev = g.speaker,
        n = g.members.length;
      g.speaker = g.members[Math.floor(rnd() * n)];
      if (g.speaker === prev && rnd() < 0.7)
        g.speaker = g.members[(g.members.indexOf(prev!) + 1) % n];
    }
    for (const m of g.members) {
      // The talk dries up when somebody stares at them.
      m.talking = m === g.speaker && m.mode === "idle" && !m.regard ? 1 : 0;
      if (m !== g.speaker && m.mode === "idle" && !m.glanceAt)
        m.glanceAt = { who: g.speaker, t: 0.8 + rnd() * 1.5 };
      if (m.mode !== "idle" || m.rest > 2) continue;
      if ((m.timer -= dt) < 0) {
        m.timer = 5 + rnd() * 10;
        m.rest = Math.floor(rnd() * 3);
      }
    }
  }

  // Small things a standing person does now and then.
  function life(a: Agent, dt: number) {
    if (a.glanceAt && (a.glanceAt.t -= dt) <= 0) a.glanceAt = null;
    if (a.phoneT! > 0 && (a.phoneT! -= dt) <= 0) a.rest = a.anchor?.pose ?? 0;
    if (a.regard && !a.seated && LIVELY.has(a.role)) {
      // Down goes the phone while they look back at the player (stare.ts).
      if (a.rest === POSE.phone) a.rest = Math.floor(a.gesture) % 3;
      if (a.anchor?.pose === POSE.phone) a.phoneT = 1.2;
    }
    if (a.seated || a.regard || (a.fidget -= dt) > 0) return;
    a.fidget = 3 + rnd() * 7;
    // Notice someone walking past, or the player coming close.
    let who: Agent | null = null,
      best = 25;
    near(a, 5, (b) => {
      if (b === a || !b.moving) return;
      const d = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
      if (d < best) {
        best = d;
        who = b;
      }
    });
    const pd = (player.x - a.x) ** 2 + (player.z - a.z) ** 2;
    if (pd < 20 && rnd() < 0.6)
      a.glanceAt = { who: player, t: 1.5 + rnd() * 2.5 };
    else if (who && rnd() < 0.55) a.glanceAt = { who, t: 1.2 + rnd() * 2 };
    if (a.group || !a.anchor || !LIVELY.has(a.role)) return;
    const home = a.anchor.pose;
    if (home > 2 && home !== POSE.phone) return;
    const r = rnd();
    if (a.rest === POSE.phone) {
      // Look up from the phone for a moment.
      if (r < 0.3) {
        a.rest = Math.floor(rnd() * 3);
        a.phoneT = 2 + rnd() * 4;
      }
    } else if (r < 0.3) a.rest = Math.floor(rnd() * 3);
    else if (r < 0.55) a.face = a.anchor.yaw + (rnd() - 0.5) * 1.6;
    else if (r < 0.7 && a.canPhone) {
      a.rest = POSE.phone;
      a.phoneT = 5 + rnd() * 10;
    } else if (r < 0.85 && pd > 9) {
      // A few steps somewhere, a pause, then back.
      for (let k = 0; k < 6; k++) {
        const ang = rnd() * Math.PI * 2,
          d = 1.2 + rnd() * 2;
        const x = a.anchor.x + Math.sin(ang) * d,
          z = a.anchor.z + Math.cos(ang) * d;
        if (
          !open(a, x, z, a.radius + 0.1) ||
          blockedByPeople(a, x, z, a.radius)
        )
          continue;
        goto(a, x, z, {
          yaw: rnd() * Math.PI * 2,
          pose: Math.floor(rnd() * 3),
          then: "linger",
          speed: a.speed * 0.8,
        });
        a.timer = 4 + rnd() * 8;
        break;
      }
    }
  }

  // ───────────────────────── steering ─────────────────────────
  const open = (
    a: { site: CrowdSite | null },
    x: number,
    z: number,
    r: number,
  ) => !a.site || clear(a.site, x, z, r);
  function cellKey(ix: number, iz: number) {
    return ix * 65536 + iz;
  }
  function rebuild() {
    // Emptied, not kept: the streamed map has no end of cells to walk through.
    for (const list of grid.values()) {
      list.length = 0;
      spare.push(list);
    }
    grid.clear();
    for (const a of active) {
      const k = cellKey(Math.floor(a.x / CELL), Math.floor(a.z / CELL));
      let list = grid.get(k);
      if (!list) grid.set(k, (list = spare.pop() ?? []));
      list.push(a);
    }
  }
  /** Those around `at`, leaving out whoever is on a bridge above or below. */
  function near(at: XZ & { y?: number }, r: number, fn: (b: Agent) => void) {
    const { x, z } = at;
    const x0 = Math.floor((x - r) / CELL),
      x1 = Math.floor((x + r) / CELL),
      z0 = Math.floor((z - r) / CELL),
      z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const list = grid.get(cellKey(i, j));
        if (list) for (const b of list) if (level(at, b)) fn(b);
      }
  }
  // Standing and seated people are obstacles a walker plans round.
  function blockedByPeople(self: Agent, x: number, z: number, r: number) {
    let hit = false;
    near({ x, y: self.y, z }, r + 0.5, (b) => {
      if (
        hit ||
        b === self ||
        b.moving ||
        (self.group && b.group === self.group)
      )
        return;
      if ((b.x - x) ** 2 + (b.z - z) ** 2 < (r + b.radius) ** 2) hit = true;
    });
    return hit;
  }
  function probe(
    a: Agent | WalkGroup,
    h: number,
    r: number,
    self: Agent | null,
    far: number,
  ) {
    const s = Math.sin(h),
      c = Math.cos(h);
    for (const L of [0.55, 1.15]) {
      if (L > far - 0.3) continue;
      const x = a.x + s * L,
        z = a.z + c * L;
      if (!open(a, x, z, r)) return false;
      if (self && blockedByPeople(self, x, z, r)) return false;
    }
    return true;
  }
  const OFFSETS = [0, 0.35, 0.7, 1.05, 1.4, 1.8, 2.3, 2.8];
  // The clear heading closest to `want`. Once a detour picks a side it keeps
  // to it, following a wall to its end rather than dithering in front of it.
  // What lies beyond the goal, `far` metres away, is in nobody's way.
  function heading(
    a: Agent | WalkGroup,
    want: number,
    r: number,
    self: Agent | null,
    far = Infinity,
  ) {
    for (const sg of [a.side, -a.side])
      for (const o of OFFSETS) {
        if (!o && sg !== a.side) continue;
        const h = want + o * sg;
        if (probe(a, h, r, self, far)) {
          a.side = sg;
          return h;
        }
      }
    return null;
  }
  function pickTarget(a: Agent | WalkGroup, r: number) {
    const h = a.home;
    for (let k = 0; k < 10; k++) {
      let x, z;
      if (!h) {
        const ang = rnd() * Math.PI * 2,
          d = 3 + rnd() * 8;
        x = a.x + Math.sin(ang) * d;
        z = a.z + Math.cos(ang) * d;
      } else if (h.r != null) {
        const ang = rnd() * Math.PI * 2,
          d = Math.sqrt(rnd()) * h.r;
        x = h.x! + Math.sin(ang) * d;
        z = h.z! + Math.cos(ang) * d;
      } else {
        x = h.x0! + rnd() * (h.x1! - h.x0!);
        z = h.z0! + rnd() * (h.z1! - h.z0!);
      }
      if (h?.frame) [x, z] = [toMapX(h.frame, x, z), toMapZ(h.frame, x, z)];
      if (k < 9 && dist(a, x, z) < 3) continue;
      if (!a.site || clear(a.site, x, z, r)) return { x, z };
    }
    return {
      x: a.x - Math.sin(a.yaw ?? 0) * 3,
      z: a.z - Math.cos(a.yaw ?? 0) * 3,
    };
  }
  function steer(a: Agent, x: number, z: number, speed: number, dt: number) {
    const want = yawTo(a, x, z);
    a.plan -= dt;
    if (a.plan <= 0 || a.stuck > 0.3) {
      a.plan = 0.25 + rnd() * 0.2;
      const h = heading(a, want, a.radius, a, dist(a, x, z));
      if (h == null) {
        a.stuck += 0.3;
        a.detour = Math.PI;
      } else a.detour = wrap(h - want);
    }
    const h = want + a.detour,
      d = dist(a, x, z);
    const sp = Math.min(speed, d * 1.8 + 0.05);
    a.dvx = Math.sin(h) * sp;
    a.dvz = Math.cos(h) * sp;
  }
  /** On the last steps to a goal that nobody could walk to otherwise. */
  const squeezing = (a: Agent) =>
    a.mode === "goto" &&
    !!a.goal &&
    dist(a, a.goal.x, a.goal.z) < 1.2 &&
    !open(a, a.goal.x, a.goal.z, a.radius);
  function goto(
    a: Agent,
    x: number,
    z: number,
    {
      yaw,
      pose,
      then = "idle",
      speed,
    }: { yaw?: number; pose?: number; then?: string; speed?: number } = {},
  ) {
    if (a.dead) return;
    a.goal = { x, z, yaw, pose, then, speed, t: 0, d: dist(a, x, z) };
    a.mode = "goto";
    a.plan = 0;
  }
  function recover(a: Agent) {
    if (a.dead) return;
    a.look = null;
    a.goal = null;
    a.kx *= 0.3;
    a.kz *= 0.3;
    if (a.mood.state !== "calm") {
      a.mode = a.mood.state === "angry" ? "fight" : "flee";
      a.glanceAt = a.target = null;
      a.talking = a.plan = a.detour = a.stuck = 0;
      return;
    }
    if (a.group?.kind === "walk") a.mode = "slot";
    else if (a.home && !a.anchor) a.mode = "wander";
    else if (a.anchor && dist(a, a.anchor.x, a.anchor.z) > 0.3)
      goto(a, a.anchor.x, a.anchor.z, {
        yaw: a.anchor.yaw,
        pose: a.anchor.pose,
      });
    else {
      a.mode = "idle";
      if (a.anchor) {
        a.rest = a.group?.kind === "photo" ? a.rest : a.anchor.pose;
        a.face = a.group?.kind === "photo" ? a.face : a.anchor.yaw;
      }
    }
  }

  // ───────────────────────── behaviour ─────────────────────────
  function react(a: Agent, dt: number) {
    if (BUSY.has(a.mode) || a.seated || !level(a, player)) return;
    const dx = a.x - player.x,
      dz = a.z - player.z;
    const d2 = dx * dx + dz * dz;
    // Only a vehicle warrants a fast dodge. Runners get a small sidestep
    // from bystanders in their immediate path, with individual reaction times.
    if (player.driving && player.speed > 4 && d2 < 225) {
      const v2 = player.speed * player.speed;
      const t = (dx * player.vx + dz * player.vz) / v2;
      if (t > 0 && t < 1.05) {
        let cx = dx - player.vx * t,
          cz = dz - player.vz * t;
        const miss = Math.hypot(cx, cz);
        if (miss < 1.37) {
          if (miss < 0.05) {
            cx = -player.vz;
            cz = player.vx;
          }
          const l = Math.hypot(cx, cz);
          a.dodge = { x: cx / l, z: cz / l };
          a.mode = "dodge";
          a.timer = 0.48 + (1.37 - miss) * 0.32;
          a.look = { x: player.x, z: player.z, t: 2.5, player: true };
          a.goal = null;
          return;
        }
      }
    }
    // Make way for someone walking into them, or standing on their toes.
    const closing =
      player.speed > 0.7 &&
      (dx * player.vx + dz * player.vz) / (Math.sqrt(d2) * player.speed) > 0.82;
    if (
      (a.mode === "idle" || a.mode === "linger") &&
      a.role !== "police" &&
      a.role !== "vendor" &&
      a.role !== "seller" &&
      (d2 < 0.76 ** 2 ||
        (closing &&
          d2 < 1.55 ** 2 &&
          Math.abs(dx * player.vz - dz * player.vx) < 0.52 * player.speed))
    ) {
      a.crowd += dt;
      if (a.crowd > (player.speed > 3 ? 0.095 : 0.24) + 0.024 * a.gesture) {
        a.crowd = 0;
        const l = Math.sqrt(d2) || 1;
        // Step back and a little aside, away from the player.
        const back = player.speed > 3 ? 0.22 : 1;
        const ox = (back * dx) / l + a.side * (dz / l) * 0.85,
          oz = (back * dz) / l - a.side * (dx / l) * 0.85;
        const ol = Math.hypot(ox, oz) || 1;
        let x = a.x + (ox / ol) * 0.81,
          z = a.z + (oz / ol) * 0.81;
        if (!open(a, x, z, a.radius)) {
          x = a.x + (dx / l) * 0.9;
          z = a.z + (dz / l) * 0.9;
        }
        if (open(a, x, z, a.radius)) {
          a.mode = "yield";
          a.goal = { x, z, t: 0 };
          a.plan = 0;
          a.look = { x: player.x, z: player.z, t: 3, player: true };
        }
      }
    } else a.crowd = 0;
  }

  const MODES: Record<string, (a: Agent, dt: number) => void> = {
    idle(a, dt) {
      life(a, dt);
      a.pose = a.rest;
      // Shoved off their spot (by physics writing x, z): drift back.
      if (
        a.anchor &&
        a.group?.kind !== "photo" &&
        dist(a, a.anchor.x, a.anchor.z) > 0.6
      ) {
        if ((a.away = (a.away ?? 0) + dt) > 1.5) {
          a.away = 0;
          recover(a);
        }
      } else a.away = 0;
    },
    wander(a, dt) {
      if (a.regard?.stop) return;
      if (!a.target || dist(a, a.target.x, a.target.z) < 0.9 || a.stuck > 1.5) {
        if (a.target && a.stuck < 1.5 && rnd() < (a.guide ? 0.035 : 0.3)) {
          a.mode = "pause";
          a.timer = 2 + rnd() * 5;
          a.target = null;
          return;
        }
        // Someone with a route (street-crowd.ts) is told where to go next.
        a.target = a.guide?.(a) ?? pickTarget(a, 0.45);
        a.stuck = 0;
      }
      steer(a, a.target.x, a.target.z, a.speed, dt);
    },
    linger(a, dt) {
      life(a, dt);
      a.pose = a.rest;
      if ((a.timer -= dt) <= 0) recover(a);
    },
    pause(a, dt) {
      if (a.glanceAt && (a.glanceAt.t -= dt) <= 0) a.glanceAt = null;
      a.pose = a.regard ? POSE.talk : a.stand;
      if (!a.regard && (a.timer -= dt) <= 0) a.mode = "wander";
    },
    slot(a, dt) {
      if (a.regard?.stop) return;
      const g = a.group as WalkGroup,
        s = slotOf(g, a),
        d = dist(a, s.x, s.z);
      if (g.pause > 0 && d < 0.45) {
        a.pose = a.regard ? POSE.talk : a.stand;
        a.face = yawTo(a, g.x, g.z);
        return;
      }
      if (d < 0.08) {
        a.face = g.yaw;
        return;
      }
      steer(a, s.x, s.z, Math.min(a.speed, g.speed + d * 1.6), dt);
    },
    goto(a, dt) {
      const g = a.goal!;
      g.t += dt;
      // Give up eventually if something blocks the way for good.
      const late = g.t > 30 + g.d! * 4;
      if (dist(a, g.x, g.z) < 0.22 || late) {
        if (!late) a.land = { x: g.x, z: g.z };
        a.goal = null;
        a.mode = g.then!;
        if (g.pose != null) a.rest = a.pose = g.pose;
        if (g.yaw != null) a.face = g.yaw;
        return;
      }
      const left = dist(a, g.x, g.z),
        speed = g.speed ?? a.speed;
      // A bench or a stall is no place to walk through, only to end up in.
      if (squeezing(a)) {
        const k = (0.7 * speed) / left;
        a.dvx = (g.x - a.x) * k;
        a.dvz = (g.z - a.z) * k;
      } else steer(a, g.x, g.z, speed, dt);
    },
    yield(a, dt) {
      const g = a.goal!;
      if (dist(a, g.x, g.z) > 0.2 && (g.t += dt) < 4) {
        // A single small step. Route planning for a long journey can send
        // people in the opposite direction in a tightly packed queue.
        const k = Math.min(2, 1.05 / dist(a, g.x, g.z));
        a.dvx = (g.x - a.x) * k;
        a.dvz = (g.z - a.z) * k;
        return;
      }
      a.pose = a.rest;
      a.look = { x: player.x, z: player.z, t: 0.5, player: true };
      if (Math.hypot(player.x - a.x, player.z - a.z) > 2.8) recover(a);
    },
    dodge(a, dt) {
      a.dvx = a.dodge!.x * 2.65;
      a.dvz = a.dodge!.z * 2.65;
      if ((a.timer -= dt) <= 0) recover(a);
    },
    stagger(a, dt) {
      // A light bump only turns them round; a real shove makes them flinch.
      a.pose = a.light ? (a.rest <= 2 ? a.rest : POSE.talk) : POSE.flinch;
      if ((a.timer -= dt) <= 0) {
        a.light = false;
        recover(a);
      }
    },
    fight(a, dt) {
      const m = a.mood,
        d = dist(a, player.x, player.z);
      stepMood(m, dt, d, player.driving);
      if (m.state !== "angry") return recover(a);
      a.look = { x: player.x, z: player.z, t: 0.5, who: player, player: true };
      const facing = Math.cos(yawTo(a, player.x, player.z) - a.yaw) > 0.8;
      const { advance, blow } = stepFight(
        m,
        dt,
        d,
        fighters.indexOf(a),
        facing && !player.driving && !player.down,
      );
      if (blow) blows.push(a);
      if (advance) {
        steer(a, player.x, player.z, chaseOf(m), dt);
        // Others are in the way: wait behind them rather than walk off.
        if (d < 3 && Math.cos(a.detour) < 0) a.dvx = a.dvz = 0;
      }
    },
    flee(a, dt) {
      const d = dist(a, player.x, player.z);
      stepMood(a.mood, dt, d);
      if (a.mood.state !== "afraid") return recover(a);
      if (!a.goal || dist(a, a.goal.x, a.goal.z) < 1.5 || a.stuck > 0.8) {
        a.goal = null;
        a.stuck = 0;
        // Straight away from the player if there is room, else to one side.
        const away = yawTo(player, a.x, a.z) + (rnd() - 0.5) * 0.6;
        for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8])
          for (const far of [9, 4]) {
            const x = a.x + Math.sin(away + turn) * far,
              z = a.z + Math.cos(away + turn) * far;
            if (a.goal || !open(a, x, z, a.radius + 0.1)) continue;
            a.goal = { x, z, t: 0 };
          }
      }
      if (a.goal) steer(a, a.goal.x, a.goal.z, PACE, dt);
      else a.look = { x: player.x, z: player.z, t: 0.5, player: true };
    },
    fallen(a, dt) {
      a.pose = POSE.lounge;
      if ((a.timer -= dt) <= 0) {
        // Up again: a moment to steady, then carry on.
        a.mode = "stagger";
        a.light = true;
        a.timer = 0.6;
        a.thrown = null;
      }
    },
  };

  function move(a: Agent, dt: number) {
    let vx = a.dvx,
      vz = a.dvz;
    const walking = vx * vx + vz * vz > 1e-4;
    if (walking) {
      const fx = Math.sin(a.yaw),
        fz = Math.cos(a.yaw);
      near(a, 1.3, (b) => {
        // Group members keep their own spacing through formation slots.
        if (b === a || (a.group && b.group === a.group)) return;
        const dx = a.x - b.x,
          dz = a.z - b.z,
          d2 = dx * dx + dz * dz,
          R = a.radius + b.radius + 0.3;
        if (d2 >= R * R || d2 < 1e-8) return;
        const d = Math.sqrt(d2);
        const w = (1 - d / R) * 1.4;
        vx += (dx / d) * w;
        vz += (dz / d) * w;
        // Head-on: both step to their left.
        if (b.moving && -(dx * fx + dz * fz) / d > 0.6) {
          vx += Math.cos(a.yaw) * w;
          vz -= Math.sin(a.yaw) * w;
        }
      });
      // Look ahead: veer from walkers on a collision course within 2 s.
      near(a, 3, (b) => {
        if (b === a || !b.moving || (a.group && b.group === a.group)) return;
        const px = b.x - a.x,
          pz = b.z - a.z,
          rvx = b.vx - a.dvx,
          rvz = b.vz - a.dvz,
          v2 = rvx * rvx + rvz * rvz;
        if (v2 < 0.05) return;
        const t = -(px * rvx + pz * rvz) / v2;
        if (t <= 0 || t > 2) return;
        let cx = px + rvx * t,
          cz = pz + rvz * t;
        const m2 = cx * cx + cz * cz,
          R = a.radius + b.radius + 0.35;
        if (m2 >= R * R) return;
        const m = Math.sqrt(m2);
        if (m < 0.05) {
          // Dead ahead: pass on the left.
          cx = -Math.cos(a.yaw);
          cz = Math.sin(a.yaw);
        } else {
          cx /= m;
          cz /= m;
        }
        const w = (1 - m / R) * (1 - t / 2) * 1.3;
        vx -= cx * w;
        vz -= cz * w;
      });
      const dx = a.x - player.x,
        dz = a.z - player.z,
        d = Math.hypot(dx, dz),
        R = a.radius + 0.85;
      if (a.mode !== "fight" && d < R && d > 1e-4 && level(a, player)) {
        const w = (1 - d / R) * 2.2;
        vx += (dx / d) * w + Math.cos(a.yaw) * w * 0.5;
        vz += (dz / d) * w - Math.sin(a.yaw) * w * 0.5;
      }
    }
    const max =
      a.mode === "dodge"
        ? 2.9
        : a.mode === "yield"
          ? 1.08
          : HEATED.has(a.mode)
            ? a.mode === "fight"
              ? chaseOf(a.mood)
              : PACE
            : Math.min(1.85, a.speed * 1.22);
    const spin = HEATED.has(a.mode) ? 2.4 : 1;
    const blend = 1 - Math.exp(-dt * (a.mode === "dodge" ? 18 : 8));
    a.stepX = walking ? (a.stepX ?? 0) * (1 - blend) + blend * vx : 0;
    a.stepZ = walking ? (a.stepZ ?? 0) * (1 - blend) + blend * vz : 0;
    vx = a.stepX;
    vz = a.stepZ;
    let sp = Math.hypot(vx, vz);
    if (sp > max) {
      vx *= max / sp;
      vz *= max / sp;
      sp = max;
    }
    let moved = 0;
    // Already stuck inside something (placed there by a physics write): let
    // them walk or slide out, but not off a sea wall or a platform.
    const inside =
      (walking || a.kx || a.kz) &&
      (squeezing(a) || !open(a, a.x, a.z, a.radius * 0.6));
    const free = (x: number, z: number, r: number) =>
      inside
        ? Math.abs(a.ground(x, z) - a.ground(a.x, a.z)) < 0.5
        : open(a, x, z, r);
    if (walking && sp > 0.03) {
      const want = Math.atan2(vx, vz),
        diff = wrap(want - a.yaw);
      a.yaw = wrap(
        a.yaw + Math.sign(diff) * Math.min(Math.abs(diff), TURN * spin * dt),
      );
      const step =
        sp * (a.mode === "dodge" ? 1 : Math.max(0.17, Math.cos(diff))) * dt;
      const nx = a.x + Math.sin(want) * step,
        nz = a.z + Math.cos(want) * step;
      // Slid up against a wall, they may be closer to it than they would walk.
      const r = a.radius * (open(a, a.x, a.z, a.radius * 0.75) ? 0.75 : 0.6);
      if (free(nx, nz, r)) {
        moved = step;
        a.x = nx;
        a.z = nz;
      } else if (free(nx, a.z, r)) {
        moved = Math.abs(nx - a.x);
        a.x = nx;
      } else if (free(a.x, nz, r)) {
        moved = Math.abs(nz - a.z);
        a.z = nz;
      }
      if (moved < step * 0.3) a.stuck += dt;
      else a.stuck = Math.max(0, a.stuck - dt);
    } else {
      const target = a.look
        ? Math.atan2(
            (a.look.who?.x ?? a.look.x) - a.x,
            (a.look.who?.z ?? a.look.z) - a.z,
          )
        : (a.regard?.yaw ?? a.face);
      if (target != null && a.mode !== "fallen") {
        const diff = wrap(target - a.yaw);
        // Unhurried when they only turn to look back at the player.
        const rate =
          a.regard && !a.look
            ? Math.min(a.regard.pace, 4 * Math.abs(diff) + 0.2)
            : 3 * spin;
        a.yaw = wrap(
          a.yaw + Math.sign(diff) * Math.min(Math.abs(diff), rate * dt),
        );
      }
    }
    // The last centimetres to a seat or a counter, turning to face the way
    // they will sit or stand.
    if (a.land && !BUSY.has(a.mode) && a.mode !== "goto") {
      const left = dist(a, a.land.x, a.land.z),
        step = Math.min(1, (0.7 * dt) / (left || 1));
      a.x += (a.land.x - a.x) * step;
      a.z += (a.land.z - a.z) * step;
      if (step === 1) a.land = null;
    } else a.land = null;
    // Knock-back slides with friction and stops at walls.
    if (a.kx || a.kz) {
      const nx = a.x + a.kx * dt,
        nz = a.z + a.kz * dt;
      if (free(nx, nz, a.radius * 0.6)) {
        a.x = nx;
        a.z = nz;
      } else a.kx = a.kz = 0;
      // Nothing to rub against until a thrown rider lands.
      // Whoever draws the fall may slow the body down itself (a.limp).
      const f = a.limp ? 1 : Math.exp(-(a.aloft! > 0 ? 0.2 : 4.5) * dt);
      a.kx *= f;
      a.kz *= f;
      if (a.kx * a.kx + a.kz * a.kz < 0.004) a.kx = a.kz = 0;
    }
    if (a.aloft! > 0) a.aloft! -= dt;
    a.moving = moved > 0.1 * dt;
    a.vx = a.moving ? (Math.sin(a.yaw) * moved) / dt : 0;
    a.vz = a.moving ? (Math.cos(a.yaw) * moved) / dt : 0;
    // Held up for a frame, they do not drop out of the run.
    if (a.moving) stride(a, moved, sp);
    // Pushed while standing: short quick steps with the push instead of
    // gliding over the ground, backwards when shoved from the front.
    const push = Math.hypot(a.shoveX + a.kx, a.shoveZ + a.kz);
    if (!a.moving && !a.seated && a.mode !== "fallen" && push > 0.22) {
      const along =
        (a.shoveX + a.kx) * Math.sin(a.yaw) +
        (a.shoveZ + a.kz) * Math.cos(a.yaw);
      a.phase =
        (a.phase +
          Math.sign(along || 1) *
            ((push * dt) / (STRIDE * a.scale * a.strideScale)) *
            8 *
            1.7 +
          8) %
        8;
      a.stumble = 0.18;
    } else a.stumble = Math.max(0, a.stumble - dt);
    // Balance: lean with the push, overshoot a little and settle.
    if (a.mode === "fallen") {
      a.tiltX = a.tiltZ = a.tiltVX = a.tiltVZ = 0;
    } else {
      const lim = 0.05,
        tx = Math.max(-0.3, Math.min(0.3, (a.shoveX + a.kx) * lim)),
        tz = Math.max(-0.3, Math.min(0.3, (a.shoveZ + a.kz) * lim));
      a.tiltVX += (-55 * (a.tiltX - tx) - 4.5 * a.tiltVX) * dt;
      a.tiltVZ += (-55 * (a.tiltZ - tz) - 4.5 * a.tiltVZ) * dt;
      a.tiltX = Math.max(-0.45, Math.min(0.45, a.tiltX + a.tiltVX * dt));
      a.tiltZ = Math.max(-0.45, Math.min(0.45, a.tiltZ + a.tiltVZ * dt));
    }
    if (MOVING.has(a.mode)) {
      // Walk while actually moving; stand rather than freeze mid-stride.
      // Nor fall in and out of step with every inch gained in a queue.
      a.going = a.moving ? (a.going ?? 0) + dt : 0;
      if (a.moving) {
        a.still = 0;
        if (a.going > 0.1) a.pose = a.running ? POSE.run : POSE.walk;
      } else if (
        (a.still += dt) > 0.25 ||
        !isStriding(a.pose) ||
        a.mood.brawl.current
      )
        // Nowhere left to run: cower.
        a.pose =
          a.mode === "flee"
            ? POSE.flinch
            : a.mode === "goto" || a.mode === "yield" || a.mode === "fight"
              ? POSE.talk
              : a.regard
                ? POSE.talk
                : a.stand;
    }
    if (a.stumble > 0 && !a.moving) a.pose = POSE.walk;
    a.seated = isSeated(a.pose);
    a.lx = a.x;
    a.lz = a.z;
    a.lclock = clock;
    // Ask again now and then while standing still: people are placed before the
    // streamed ground under them has arrived.
    if (a.x !== a.gx || a.z !== a.gz || ((clock + (a.x | 0)) & 63) === 0) {
      a.gx = a.x;
      a.gz = a.z;
      a.gy = a.ground(a.x, a.z);
    }
    a.y = a.gy + (a.seated && a.mode !== "fallen" ? a.lift : 0);
  }

  function track(pos: XZ & { y?: number }, dt: number) {
    player.y = pos.y;
    if (!player.ready || Math.hypot(pos.x - player.x, pos.z - player.z) > 30) {
      player.x = pos.x;
      player.z = pos.z;
      player.vx = player.vz = player.speed = 0;
      player.ready = true;
      return;
    }
    const k = 1 - Math.exp(-10 * dt);
    player.vx += ((pos.x - player.x) / dt - player.vx) * k;
    player.vz += ((pos.z - player.z) / dt - player.vz) * k;
    player.speed = Math.hypot(player.vx, player.vz);
    player.x = pos.x;
    player.z = pos.z;
  }

  function update(dt: number, pos: XZ & { y?: number }, driving?: boolean) {
    if (!(dt > 0)) return active;
    dt = Math.min(dt, 0.1);
    clock++;
    track(pos, dt);
    player.driving = driving ?? player.speed > 7;
    active.length = 0;
    for (const a of agents)
      if (Math.abs(a.x - pos.x) < ACTIVE && Math.abs(a.z - pos.z) < ACTIVE) {
        a.awake = clock;
        active.push(a);
      }
    rebuild();
    blows.length = fighters.length = 0;
    for (const a of active) if (a.mode === "fight") fighters.push(a);
    if (fighters.length > 1)
      fighters.sort(
        (a, b) => dist(a, player.x, player.z) - dist(b, player.x, player.z),
      );
    for (const g of groups) {
      if (!g.members.some((m) => m.awake === clock)) continue;
      if (g.kind === "walk") tickWalk(g, dt);
      else if (g.kind === "photo") tickPhoto(g, dt);
      else tickTalk(g, dt);
    }
    for (const a of active) {
      // Moved by someone else (physics) since our last step: a shove.
      let ex = 0,
        ez = 0;
      if (a.lclock === clock - 1) {
        ex = (a.x - a.lx!) / dt;
        ez = (a.z - a.lz!) / dt;
        if (ex * ex + ez * ez > 100) ex = ez = 0;
      }
      const k = 1 - Math.exp(-14 * dt);
      a.shoveX += (ex - a.shoveX) * k;
      a.shoveZ += (ez - a.shoveZ) * k;
      a.dvx = a.dvz = 0;
      if (a.look && (a.look.t -= dt) <= 0) a.look = null;
      // The anger of someone reeling or on the ground keeps.
      if (a.mood.state === "calm") stepMood(a.mood, dt, 0);
      react(a, dt);
      MODES[a.mode](a, dt);
    }
    for (const a of active) move(a, dt);
    return active;
  }

  /** Push an agent away along (nx, nz) at `speed` m/s, e.g. hit by the player. */
  function impact(a: Agent, nx: number, nz: number, speed: number) {
    if (!a || !(speed > 0)) return;
    const l = Math.hypot(nx, nz);
    if (!(l > 0)) return;
    nx /= l;
    nz /= l;
    const v = Math.min(speed, 9);
    if (a.dead || a.mode === "fallen") {
      // A body only slides, and is slower to get up.
      if (!a.dead && !a.thrown && a.timer > RISE)
        a.timer = Math.max(a.timer, RISE + 1);
      a.kx += nx * v * 0.4;
      a.kz += nz * v * 0.4;
      return;
    }
    a.kx += nx * v * 0.85;
    a.kz += nz * v * 0.85;
    // Weak contacts must not clear the destination of a goto/yield agent.
    if (v > 0.45) {
      a.goal = null;
      a.target = null;
    }
    if (v > 1) a.mood.brawl.cancel();
    const from = { x: a.x - nx * 3, z: a.z - nz * 3 };
    // Thrown off balance: the body lurches with the hit.
    if (!a.seated) {
      a.tiltVX += nx * Math.min(2.2, v * 0.55);
      a.tiltVZ += nz * Math.min(2.2, v * 0.55);
    }
    // Hard hits always floor people; medium ones may, more so when they are
    // already stumbling from an earlier shove.
    const reeling = a.mode === "stagger" && !a.light;
    const floored =
      v > 4.2 ||
      (a.seated && v > 1.6) ||
      (v > 2.6 && rnd() < (v - 2.6) / 1.6 + (reeling ? 0.4 : 0)) ||
      (reeling && v > 1.5 && rnd() < 0.45);
    if (floored) {
      // Knocked over, the way they were pushed (fall.ts).
      a.fallSpeed = v;
      a.light = false;
      a.mode = "fallen";
      a.timer = RISE + 1.5 + v * 0.2 + rnd();
      a.pose = POSE.lounge;
      a.look = null;
    } else if (
      v > 0.45 &&
      a.mode !== "fallen" &&
      !(v < 1 && HEATED.has(a.mode))
    ) {
      a.light = v < 1 && a.mode !== "stagger";
      a.mode = "stagger";
      a.timer = a.light ? 0.7 + rnd() * 0.5 : 0.6 + v * 0.35;
      a.pose = a.light ? (a.rest <= 2 ? a.rest : POSE.talk) : POSE.flinch;
      // Turn to see who did it.
      a.look = { ...from, t: a.timer + 1.5 + rnd() * 1.5 };
    } else if (a.mode === "idle") a.look = { ...from, t: 2 };
    a.seated = isSeated(a.pose);
    if (a.group)
      for (const m of a.group.members)
        if (m !== a && !BUSY.has(m.mode))
          m.look = { x: a.x, z: a.z, who: a, t: 2.5 + rnd() };
  }

  /**
   * Someone was hit by the player at (x, z): those around take sides.
   * `victim` is whoever it was, if they belong to this crowd.
   */
  function alarm(x: number, z: number, victim: Agent | null = null) {
    const friends = victim?.group?.members;
    let angry = active.filter((b) => b.mood.state === "angry").length;
    near({ x, y: victim?.y, z }, 9, (b) => {
      if (b === victim || b.dead || b.mode === "fallen") return;
      const moved = witness(b.mood, {
        friend: !!friends?.includes(b),
        distance: dist(b, x, z),
        room: angry < MOB,
      });
      if (!moved) return;
      if (b.mood.state === "angry") angry++;
      if (b.mode !== "stagger") recover(b);
    });
  }
  /** Hit by the player on purpose: an impact, and they take it personally. */
  function strike(a: Agent, nx: number, nz: number, speed: number) {
    if (!a || a.dead) return;
    provoke(a.mood, speed);
    if (a.mode === "fallen") {
      // Already on the ground: it only keeps them there.
      a.kx += nx * speed * 0.3;
      a.kz += nz * speed * 0.3;
      if (a.timer > RISE) a.timer = Math.max(a.timer, RISE + 1);
      return alarm(a.x, a.z, a);
    }
    impact(a, nx, nz, speed);
    if (a.mode !== "fallen" && a.mode !== "stagger") recover(a);
    alarm(a.x, a.z, a);
  }
  /** Everyone forgets about it, e.g. once the player has been arrested. */
  function settle() {
    for (const a of agents) {
      calm(a.mood);
      if (HEATED.has(a.mode)) recover(a);
    }
  }

  /**
   * Remembers where everyone is and what they are doing. Returns a function
   * that puts them all back, the dead included.
   */
  function remember() {
    const people = agents.map((a) => ({
      a,
      anchor: a.anchor && { ...a.anchor },
      was: {
        x: a.x,
        z: a.z,
        yaw: a.yaw,
        role: a.role,
        pose: a.pose,
        mode: a.mode,
        rest: a.rest,
        face: a.face,
        seated: a.seated,
        home: a.home,
        speed: a.speed,
        group: a.group,
        slot: a.slot,
        pick: a.pick,
        timer: a.timer,
      },
    }));
    const together = groups.map((g) => ({ g, was: { ...g } }));
    return () => {
      for (const { a, anchor, was } of people) {
        freshen(a, was.x, was.z, was.yaw);
        Object.assign(a, was, {
          anchor: anchor && { ...anchor },
          aloft: 0,
          away: 0,
          crowd: 0,
          phoneT: 0,
          talking: 0,
        });
        a.y = a.ground(a.x, a.z) + a.lift;
      }
      groups.length = 0;
      for (const { g, was } of together) groups.push(Object.assign(g, was));
      // The player is somewhere else too: no speed from getting there.
      player.ready = false;
    };
  }

  /**
   * Thrown off a motorcycle at (vx, vz) m/s: flies for `aloft` seconds, then
   * slides, lies there and gets up like anyone else knocked down. `pose`
   * ({ start, lift }, see physics/ragdoll.ts) is kept on the agent as
   * a.thrown for the renderer's ragdoll. They end up at a.anchor.
   */
  function throwOff(
    a: Agent,
    vx: number,
    vz: number,
    { aloft = 0.5, ...pose }: ThrownPose & { aloft?: number } = {},
  ) {
    const v = Math.hypot(vx, vz);
    a.kx = vx;
    a.kz = vz;
    a.aloft = aloft;
    a.thrown = pose;
    a.fallSpeed = v;
    a.light = false;
    a.mode = "fallen";
    a.timer = RISE + 2.3 + v * 0.2 + rnd();
    a.pose = POSE.lounge;
    a.seated = isSeated(a.pose);
    a.look = a.glanceAt = a.goal = a.target = null;
  }

  /**
   * Shot or beaten to death: down for good. (nx, nz) is the direction of the
   * bullet or blow; shot ({ point, dx, dz, power } in the agent's own frame,
   * see physics/ragdoll.ts) is kept on the agent for the renderer's ragdoll.
   */
  function shotDown(
    a: Agent,
    nx: number,
    nz: number,
    shot: ShotHit | null = null,
  ) {
    if (!a) return false;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    // The bullet barely moves the body; the ragdoll carries the reaction.
    a.kx += nx * 0.35;
    a.kz += nz * 0.35;
    if (a.dead) return false;
    a.dead = true;
    a.shot = shot;
    a.fallSpeed = 2.6;
    a.light = false;
    a.mode = "fallen";
    a.timer = Infinity;
    a.pose = POSE.lounge;
    a.seated = isSeated(a.pose);
    a.look = a.glanceAt = a.goal = a.target = null;
    a.talking = 0;
    calm(a.mood);
    // Whoever they were with stops waiting for them.
    const g = a.group;
    if (g) {
      const at = groups.indexOf(g);
      if (at >= 0) groups.splice(at, 1);
      for (const m of g.members) {
        m.group = null;
        if (m === a || m.dead) continue;
        if ((g as WalkGroup).home && !m.anchor)
          m.home ??= (g as WalkGroup).home!;
        if (!BUSY.has(m.mode)) recover(m);
      }
      a.group = null;
    }
    horrify(a.x, a.z, a);
    return true;
  }
  /** Somebody was killed at (x, z): bystanders flinch and stare at the body. */
  function horrify(x: number, z: number, victim: Agent | null = null) {
    near({ x, y: victim?.y, z }, 9, (b) => {
      if (b === victim || b.dead) return;
      // Fists are no match for that.
      if (b.mood.state === "angry") {
        scare(b.mood);
        if (b.mode === "fight") recover(b);
      }
      if (BUSY.has(b.mode)) return;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 4.5 && !b.seated) {
        b.mode = "stagger";
        b.light = false;
        b.timer = 0.5 + rnd() * 0.5;
        b.pose = POSE.flinch;
      }
      b.look = { x, z, t: 4 + rnd() * 4 };
    });
  }

  return {
    agents,
    groups,
    active,
    blows,
    player,
    add,
    walkGroup,
    photoGroup,
    talkGroup,
    goto,
    update,
    impact,
    strike,
    alarm,
    settle,
    remember,
    shotDown,
    horrify,
    throwOff,
  };
}
