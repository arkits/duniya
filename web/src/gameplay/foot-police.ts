// Constables, commandos and soldiers on foot: a pool of skinned figures that
// the crews of the SUVs and the foot patrols are drawn from, and what each of
// them does about the player. police-force.ts says who is out and why.
//
//   const foot = createFootPolice({ ... })
//   foot.enlist(kind)              somebody off duty, or null
//   foot.post(m, { x, z }, yaw)    puts them on the street
//   foot.begin(dt, s, last)        each step, before anyone moves
//   foot.step(m, dt, { recall, door })   true once they are back aboard
//   foot.end(dt)                   nobody stands in anybody else
//
// Constables run the player down with a lathi and make the arrest (arrest.ts).
// The CID and the army stop within range and shoot.
import * as T from "three";
import {
  CORDON,
  createOfficer,
  createZeal,
  grabbed,
  separate,
  stepOfficer,
  surround,
} from "./arrest.ts";
import { createBrawler, LATHI } from "./melee.ts";
import { poseLathi } from "../player/lathi-pose.ts";
import { dropRifle, poseRifle } from "../player/rifle-pose.ts";
import type { createArmRig } from "../player/arm-rig.ts";
import type {
  Constable,
  Force,
  Human,
  RifleInHand,
  Suspect,
} from "../types/people.ts";
import type { XZ } from "../types/vehicles.ts";

type Clear = (x: number, z: number, feet?: number) => boolean;
interface FootOptions {
  /** A new figure of that force, hidden, or null until its model is here. */
  figure(kind: Force): { h: Human; rifle: RifleInHand | null } | null;
  rigFor(root: T.Object3D): ReturnType<typeof createArmRig>;
  /** `feet` tell a flyover from the street under it. */
  ground(x: number, z: number, feet?: number): number;
  clear: Clear;
  /** Nothing solid between two points. */
  sight(from: T.Vector3, to: T.Vector3): boolean;
  knocks: {
    dead(root: T.Object3D): boolean;
    busy(root: T.Object3D): boolean;
    reset(root: T.Object3D): void;
    state(root: T.Object3D): { rig?: unknown } | null | undefined;
  };
  /** A blow at the player from `from`: true if it was a clean hit. */
  struck(from: XZ, power: number): boolean;
  hurt(amount: number): void;
  /** A round on its way to the player (sidearms.ts). */
  fire(
    from: T.Vector3,
    to: T.Vector3,
    met:
      | ((point: T.Vector3, dir: T.Vector3) => "flesh" | "metal" | "miss")
      | null,
  ): void;
  arrest(m: Constable): void;
}

/** Where to stand, how close will do, and what to face there. */
interface Station {
  goal: XZ;
  stop?: number;
  look: XZ | null;
}

/** Figures of each force, at most. */
export const POOL: Record<Force, number> = { police: 12, cid: 6, army: 8 };
export const ARMOUR: Record<Force, number> = { police: 0, cid: 2, army: 3 };
const SEARCH = 7; // s round the place the player was last seen
export const FAR = 120; // m at which somebody lying in the street is cleared away
const RANGE = [13, 21]; // m: stops to shoot, and runs on again
const ROUND = 5; // what a hit takes out of the player
const PERIOD = 0.11; // s between the rounds of a burst
const damp = T.MathUtils.damp;

/** How likely a round is to hit someone `d` metres off moving at `speed`. */
export const aimAt = (d: number, speed: number) =>
  T.MathUtils.clamp(0.6 - 0.017 * d - 0.055 * speed, 0.07, 0.5);

export function createFootPolice({
  figure,
  rigFor,
  ground,
  clear,
  sight,
  knocks,
  struck,
  hurt,
  fire,
  arrest,
}: FootOptions) {
  const members: Constable[] = [];
  const eye = new T.Vector3(),
    mark = new T.Vector3(),
    way = new T.Vector3();
  const away = (m: Constable, q: XZ) =>
    Math.hypot(m.h.root.position.x - q.x, m.h.root.position.z - q.z);
  const out = (m: Constable) =>
    m.duty === "on" && !!m.o && m.o.state !== "aboard";

  function recruit(kind: Force) {
    const made = figure(kind);
    if (!made) return null;
    const n = members.length;
    const m: Constable = {
      ...made,
      kind,
      cop: null,
      seat: 0,
      agent: null,
      post: { x: 0, z: 0 },
      duty: "off",
      o: null,
      anger: 0,
      life: 1,
      zeal: createZeal(),
      started: false,
      brawl: createBrawler(() => m.zeal.lag + 0.07 * (n % 4), LATHI),
      gait: 0,
      guard: 0,
      sees: false,
      look: 0,
      search: 0,
      trigger: 0,
      burst: 0,
    };
    made.h.officer = true;
    made.h.constable = m;
    members.push(m);
    return m;
  }
  function enlist(kind: Force, near?: XZ) {
    const all = members.filter((m) => m.kind === kind);
    let m = all.find((q) => q.duty === "off") ?? null;
    if (!m && all.length < POOL[kind]) m = recruit(kind);
    // Nobody left: whoever was killed furthest from here.
    if (!m && near) {
      const [far] = all
        .filter((q) => q.duty === "dead" && !q.agent && away(q, near) > 45)
        .sort((a, b) => away(b, near) - away(a, near));
      m = far ?? null;
    }
    if (!m) return null;
    stow(m);
    m.duty = "on";
    m.life = 1;
    m.h.root.userData.armour = ARMOUR[kind];
    return m;
  }
  /** Off the street, and free for something else. */
  function stow(m: Constable) {
    climbIn(m);
    m.cop = m.agent = null;
    m.duty = "off";
  }
  function climbIn(m: Constable) {
    const { root } = m.h;
    m.o = null;
    m.anger = m.guard = m.gait = m.burst = m.search = 0;
    m.started = m.sees = false;
    m.brawl.cancel();
    knocks.reset(root);
    root.visible = false;
    root.position.set(0, -1000, 0);
  }
  function post(
    m: Constable,
    { x, y, z }: XZ & { y?: number },
    yaw: number,
    temper = 0.5,
  ) {
    const { root } = m.h;
    m.zeal = createZeal(temper, Math.random());
    m.started = false;
    m.o = createOfficer(x, z, yaw);
    m.search = 0;
    m.trigger = 0.5 + Math.random();
    knocks.reset(root);
    root.position.set(x, ground(x, z, y), z);
    root.rotation.set(0, yaw, 0);
    root.visible = true;
  }

  // ---- What they all do about the player this step ----
  let s: Suspect,
    last: XZ,
    spotted = false,
    guns = 2; // how many may fire at once
  // Where each constable should stand, across all the crews: round the player,
  // or behind whoever is nearest the door of the player's vehicle.
  const stations = new Map<Constable, Station>();
  function takeStations() {
    stations.clear();
    if (!spotted) return;
    let crew = members.filter(
      (m) => m.kind === "police" && out(m) && /exit|chase/.test(m.o!.state),
    );
    let centre: XZ = s.pos;
    const options: Parameters<typeof surround>[2] = {
      clear: (x, z) => clear(x, z, s.pos.y),
    };
    if (s.cuffed) {
      // The one with the cuffs stands behind the player.
      options.radius = CORDON;
      options.taken = [s.facing + Math.PI];
    } else if (s.car) {
      centre = s.door;
      const first = crew.reduce<Constable | null>(
        (a, m) => (a && away(a, centre) <= away(m, centre) ? a : m),
        null,
      );
      crew = crew.filter((m) => m !== first);
      options.radius = CORDON;
    }
    const places = surround(
      crew.map((m) => m.o!),
      centre,
      options,
    );
    for (const [i, m] of crew.entries())
      stations.set(
        m,
        places[i]
          ? { goal: places[i], stop: 0.1, look: s.pos }
          : { goal: centre, stop: CORDON, look: s.pos },
      );
  }
  // A rough constable is laying into the player, or a few steps from it: their
  // partner lets them. One who cannot get through is not waited for.
  const roughing = () =>
    members.some(
      (m) =>
        out(m) &&
        m.zeal.rough &&
        m.o!.state === "chase" &&
        !knocks.busy(m.h.root) &&
        (m.started ? m.anger > 0 : m.o!.t < 6 && away(m, s.pos) < 8),
    );

  function begin(
    _dt: number,
    suspect: Suspect,
    { seenAt, known, firing }: { seenAt: XZ; known: boolean; firing: number },
  ) {
    s = suspect;
    last = seenAt;
    spotted = known;
    guns = firing;
    takeStations();
  }

  /** Can they see the player from where they stand, and are they looking? */
  function seen(m: Constable, range: number) {
    const q = m.h.root.position,
      dx = s.pos.x - q.x,
      dz = s.pos.z - q.z,
      d = Math.hypot(dx, dz);
    if (s.hidden || d > range) return false;
    const yaw = m.h.root.rotation.y;
    if (!spotted && d > 7 && dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0.15 * d)
      return false;
    return sight(
      eye.set(q.x, q.y + 1.6, q.z),
      mark.set(s.pos.x, s.pos.y + 1.2, s.pos.z),
    );
  }

  function shoot(m: Constable, d: number) {
    const rifle = m.rifle!;
    rifle.kick = 1;
    rifle.muzzle.getWorldPosition(eye);
    const inside = !!s.car,
      hit = Math.random() < aimAt(d, s.speed);
    mark.set(s.pos.x, s.pos.y + (inside ? 1 : 1.15), s.pos.z);
    if (!hit) {
      // Wide, and as often over the head as into the road behind.
      const off = (0.5 + Math.random()) * (Math.random() < 0.5 ? -1 : 1);
      mark.x += ((s.pos.z - eye.z) / d) * off;
      mark.z -= ((s.pos.x - eye.x) / d) * off;
      mark.y += 1.1 * Math.random() - 0.5;
    }
    const to = mark.clone(),
      { pos } = s;
    fire(
      eye,
      to,
      hit
        ? () => {
            if (Math.hypot(pos.x - to.x, pos.z - to.z) > 1.1) return "miss";
            hurt(inside ? ROUND / 3 : ROUND);
            return inside ? "metal" : "flesh";
          }
        : null,
    );
  }

  function step(
    m: Constable,
    dt: number,
    { recall, door }: { recall: boolean; door: XZ | null },
  ) {
    const o = m.o!,
      { root } = m.h;
    if (o.state === "aboard") return true;
    if (o.state === "hold") return false;
    o.x = root.position.x;
    o.z = root.position.z;
    if ((m.look -= dt) <= 0) {
      m.look = 0.2 + 0.1 * Math.random();
      m.sees = seen(m, spotted ? 60 : 40);
    }
    // Floored by a punch or a bumper: lie there until the knockdown is done.
    if (knocks.busy(root)) {
      o.speed = m.burst = 0;
      m.brawl.cancel();
      if (!knocks.state(root)?.rig) m.h.update(dt, 0);
      return false;
    }
    const gun = m.kind !== "police",
      d = away(m, s.pos);
    // Out of sight: where they last saw the player, then back.
    m.search = spotted ? 0 : m.search + dt;
    const aiming =
      gun &&
      spotted &&
      m.sees &&
      !recall &&
      !s.down &&
      o.state !== "exit" &&
      d < RANGE[+(m.guard > 0.5)];
    const turn = m.seat * 2.4 + (m.cop?.root.id ?? 0);
    const orders: Station = !spotted
      ? {
          goal: {
            x: last.x + 2.6 * Math.sin(turn),
            z: last.z + 2.6 * Math.cos(turn),
          },
          stop: 0.8,
          look: null,
        }
      : aiming
        ? { goal: { x: o.x, z: o.z }, stop: 1, look: s.pos }
        : gun
          ? { goal: s.pos, stop: 6, look: s.pos }
          : (stations.get(m) ?? {
              goal: s.car ? s.door : s.pos,
              stop: undefined,
              look: null,
            });
    stepOfficer(o, dt, {
      ...orders,
      door,
      recall: recall || m.search > SEARCH,
      clear: (x, z) => clear(x, z, root.position.y),
      run: gun ? 4.4 : m.zeal.run,
    });
    if ((o.state as string) === "aboard") return true;
    root.position.set(o.x, ground(o.x, o.z, root.position.y), o.z);
    root.rotation.y = o.yaw;
    m.h.update(dt, o.gait, Math.max(1, o.speed) / root.scale.y);
    m.gait = damp(m.gait, o.gait, 9, dt);
    if (gun) aim(m, dt, aiming, d);
    else brawl(m, dt);
    return false;
  }

  function aim(m: Constable, dt: number, aiming: boolean, d: number) {
    const rifle = m.rifle!,
      { root } = m.h;
    m.guard = damp(m.guard, aiming ? 1 : 0, 7, dt);
    rifle.kick *= Math.exp(-18 * dt);
    const q = root.position;
    way
      .set(s.pos.x - q.x, s.pos.y + 1.15 - (q.y + 1.45), s.pos.z - q.z)
      .normalize();
    poseRifle(rigFor(root), root, rifle, way, m.guard);
    m.trigger -= dt;
    if (!aiming || m.guard < 0.92 || s.cuffed) {
      m.burst = 0;
      return;
    }
    if (m.trigger > 0) return;
    if (!m.burst) {
      const busy = members.filter((q) => q !== m && q.burst > 0).length;
      if (busy >= guns) return;
      m.burst = 3 + Math.floor(2 * Math.random());
    }
    shoot(m, d);
    m.burst--;
    m.trigger = m.burst ? PERIOD : 1 + 1.3 * Math.random();
  }

  // Closing in with the lathi, and the cuffs.
  function brawl(m: Constable, dt: number) {
    const o = m.o!,
      { root } = m.h,
      target = s.car ? s.door : s.pos,
      // Not from under a flyover or a footbridge, though on a car roof will do.
      level = Math.abs(root.position.y - s.pos.y) < 2.2,
      distance = level ? Math.hypot(o.x - target.x, o.z - target.z) : Infinity,
      free = !s.cuffed && !s.down && spotted;
    // Struck, or faced with a raised guard: trade blows before the cuffs.
    m.anger = Math.max(0, m.anger - dt);
    // The rough ones get a few blows in before anyone mentions handcuffs.
    if (
      m.zeal.rough &&
      !m.started &&
      !s.car &&
      free &&
      o.state === "chase" &&
      distance < LATHI.reach
    ) {
      m.started = true;
      m.anger = Math.max(m.anger, m.zeal.anger / 2);
    }
    const resisting = !s.car && free && (s.guarding || m.anger > 0),
      willing =
        resisting && o.state === "chase" && distance < LATHI.reach - 0.2;
    // Each clean hit brings them closer to going back to the cuffs.
    if (m.brawl.step(dt, willing) && level && struck(o, m.zeal.power))
      for (const c of members) c.anger = Math.max(0, c.anger - c.zeal.settle);
    const blow = m.brawl.current;
    m.guard = damp(
      m.guard,
      blow || (resisting && distance < 4 && o.state === "chase") ? 1 : 0,
      blow ? 16 : 8,
      dt,
    );
    poseLathi(rigFor(root), root.userData.lathi, {
      gait: m.gait,
      guard: m.guard < 0.01 ? 0 : m.guard,
      blow: blow ? m.brawl.progress : null,
      take: m.brawl.take,
    });
    if (resisting || blow || roughing()) o.hold = 0;
    else if (
      free &&
      grabbed(o, dt, {
        distance,
        onFoot: !s.car,
        speed: s.speed,
        patience: m.zeal.hold,
      })
    )
      arrest(m);
  }

  // Two of them never stand in the same spot, whatever brought them there.
  function end(dt: number) {
    const all = members.filter(out);
    for (const { o, h } of all) {
      o!.x = h.root.position.x;
      o!.z = h.root.position.z;
      o!.fixed = o!.state === "hold" || knocks.busy(h.root);
    }
    separate(
      all.map((m) => m.o!),
      dt,
      (x, z) => clear(x, z, s?.pos.y),
    );
    for (const { o, h } of all) {
      const at = h.root.position;
      if (!o!.fixed) at.set(o!.x, ground(o!.x, o!.z, at.y), o!.z);
    }
  }

  /** Whoever has been killed since the last look. */
  function casualties(pos: XZ) {
    const fresh: Constable[] = [];
    for (const m of members)
      if (m.duty === "dead") {
        if (!m.agent && away(m, pos) > FAR) stow(m);
      } else if (out(m) && knocks.dead(m.h.root)) {
        m.duty = "dead";
        m.burst = 0;
        m.brawl.cancel();
        m.o = null;
        if (m.rifle) dropRifle(m.rifle);
        fresh.push(m);
      }
    return fresh;
  }

  /** Colleagues close by join the fight rather than going for the cuffs. */
  function provoke(at: XZ) {
    for (const m of members)
      if (out(m) && away(m, at) < 8) m.anger = m.zeal.anger;
  }
  return {
    members,
    out,
    enlist,
    stow,
    climbIn,
    post,
    begin,
    step,
    end,
    casualties,
    provoke,
  };
}
