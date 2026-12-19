// The police after the player, from the constable on the corner to the army:
// who has seen them, who is sent, and what everyone does until it blows over.
//
//   const force = createPoliceForce({ ... })
//   force.crime(weight)            something the police would want you for
//   force.watching(pos)            would any of them see a crime at pos?
//   force.strike(agent)            a resident constable was hit: they fight
//   force.seize(entry, body)       the player takes one of their vehicles
//   force.step(dt, suspect, now)   -> "escaped" | null, every physics step
//   force.reset()                  nobody is after anybody
//   force.spotted                  they know where the player is
//
// Nobody comes out of thin air. A crime is followed up by whoever saw it: the
// patrol cars in the traffic (patrols) and the constables in the crowd (beats)
// join in when they see the player. The units of the response (police.ts) are
// called from a way off and take their time. Once nobody has the player in
// view they all keep a look-out around the place where that stopped.
import * as T from "three";
import {
  COOLDOWN,
  crewTempers,
  shouldDeploy,
  shouldRecall,
  SLOW_CAR,
} from "./arrest.ts";
import { local } from "./carjack.ts";
import {
  CALL,
  crewSize,
  createPursuit,
  createWanted,
  GAP,
  pickSpawn,
  respond,
  TOP,
} from "./police.ts";
import { FAR as GONE } from "./foot-police.ts";
import type { createFootPolice } from "./foot-police.ts";
import type { Agent } from "../types/crowd.ts";
import type {
  Aim,
  Constable,
  Cop,
  Force,
  Stance,
  Suspect,
} from "../types/people.ts";
import type { TrafficEntry, Vehicle, XZ } from "../types/vehicles.ts";

/** With a height, where it may be up on a flyover. */
type Spot = XZ & { y?: number };
interface ForceOptions {
  /** Every vehicle of the response, pooled (policeFleet()). */
  cops: Cop[];
  foot: ReturnType<typeof createFootPolice>;
  drive: Parameters<typeof createPursuit>[1]["drive"];
  roadClear: Parameters<typeof createPursuit>[1]["roadClear"];
  settle(car: Vehicle, dt?: number): void;
  aim(cop: Cop, target: Spot, dt: number): Aim;
  /** Where a vehicle may join the road around `pos`, facing it. */
  roads(pos: XZ): Stance[];
  /** Everything else with wheels. */
  cars: Vehicle[];
  movers: TrafficEntry[];
  repair(car: Vehicle): void;
  /** Nothing solid between two points. */
  sight(from: T.Vector3, to: T.Vector3): boolean;
  /** Room for somebody to stand. */
  clear(x: number, z: number, feet?: number): boolean;
  /** Patrol cars on their rounds in the traffic. */
  patrols: TrafficEntry[];
  /** Takes one out of the traffic, which goes on with `body` instead. */
  callIn(patrol: TrafficEntry, body: Vehicle): Vehicle;
  /** Constables in the crowd. */
  beats(): Agent[];
  /** Out of the crowd, and back into it where they are now. */
  leaveCrowd(agent: Agent): void;
  joinCrowd(agent: Agent, at: XZ, yaw: number): void;
  match(root: T.Object3D, agent: Agent): void;
  /** Fetches what the CID or the army need, well before they do. */
  prepare(force: Force): void;
}

const NEAR = 150; // m from the player that units come from, at least
const FAR = 235; // and where possible no further than
const STRAY = 340; // m at which one is sent round again
const SPOT = { car: [55, 85], beat: [42, 42] }; // m: looking out, giving chase
const TICK = 0.28; // s between looks
const SEARCH = [45, 1.4, 170]; // m round the last sighting, m more a second, most
const STANDOFF: Record<Force, number> = { police: 4.5, cid: 13, army: 14 };
const PACE: Record<Force, number> = { police: TOP, cid: 27, army: 20 };
const PASS = 3.1; // m to one side of a queue
const CRUISE = [15, 9]; // m/s on the way there, and looking round
const SHOOTERS = [0, 0, 0, 2, 3, 4]; // rifles firing at once
const CROWDED = 9; // vehicles out at once, at most

/** The pooled vehicles: SUVs now, the rest once their models are here. */
export function policeFleet(
  make: () => Vehicle,
  counts: Record<Force, number> = { police: 5, cid: 3, army: 4 },
): Cop[] {
  return Object.entries(counts).flatMap(([kind, n]) =>
    Array.from({ length: n }, () => {
      const ready = kind === "police",
        root = ready ? make() : (new T.Group() as Vehicle);
      root.userData.half ??= 1.2;
      root.visible = false;
      root.position.y = -1000;
      return {
        root,
        kind,
        ready,
        livery: root.userData.livery,
        police: true,
        live: false,
        v: 0,
        speed: 0,
        half: root.userData.half,
        crew: [],
      } as unknown as Cop;
    }),
  );
}

export function createPoliceForce({
  cops,
  foot,
  drive,
  roadClear,
  settle,
  aim,
  roads,
  cars,
  movers,
  repair,
  sight,
  clear,
  patrols,
  callIn,
  beats,
  leaveCrowd,
  joinCrowd,
  match,
  prepare,
}: ForceOptions) {
  const wanted = createWanted();
  const eye = new T.Vector3(),
    mark = new T.Vector3();
  let s: Suspect,
    need: Record<Force, number> = respond(0),
    planned = 0, // the level that was drawn for
    call = 0, // s until the next unit sets out
    looked = 0, // s since the patrols last looked
    alarm = 0, // s in which a crime still turns heads
    seen = false;
  const seenAt: Spot = { x: 0, z: 0 };
  const distance = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
  // On the street under a flyover they have still to find the way up.
  const away = ({ root: { position: q } }: { root: Vehicle }) =>
    distance(q, s.pos) + (Math.abs(q.y - s.pos.y) > 3.5 ? 40 : 0);
  const afoot = () => foot.members.filter((m) => foot.out(m) && !m.cop);

  function hide(c: Cop) {
    Object.assign(c, {
      live: false,
      knocked: false,
      rejoin: false,
      parked: false,
      leaving: false,
      lost: false,
      sees: false,
      v: 0,
      speed: 0,
      cool: 0,
      held: 0,
      beat: null,
      pass: null,
      route: null,
    });
    delete c.root.userData.physics;
    c.root.visible = false;
    c.root.position.set(0, -1000, 0);
    for (const m of c.crew) if (m.duty === "on") foot.stow(m);
    c.crew.length = 0;
  }
  function report(c: Cop, speed = 0) {
    Object.assign(c, {
      live: true,
      parked: false,
      leaving: false,
      lost: false,
      sees: false,
      look: Math.random() * TICK,
      v: speed,
      speed,
      stuck: 0,
      back: 0,
      cool: 0,
      held: 0,
      beat: null,
      pass: null,
      away: 0,
      route: null,
      seats: crewSize(c.kind, wanted.level),
      standoff: STANDOFF[c.kind],
    });
    c.root.visible = true;
  }

  // ---- Who sees the player ----
  function canSee(x: number, y: number, z: number, range: number, yaw: number) {
    const dx = s.pos.x - x,
      dz = s.pos.z - z,
      d = Math.hypot(dx, dz);
    if (s.hidden || d > range) return false;
    // `yaw` is where somebody faces. On the chase they look all round, as they
    // do for a scream or a shot.
    if (
      !wanted.spotted &&
      !alarm &&
      d > 9 &&
      dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0.2 * d
    )
      return false;
    return sight(
      eye.set(x, y, z),
      mark.set(s.pos.x, s.pos.y + (s.car ? 1.1 : 1.3), s.pos.z),
    );
  }
  const carSees = ({ root }: { root: Vehicle }) =>
    canSee(
      root.position.x,
      root.position.y + 1.5,
      root.position.z,
      SPOT.car[+wanted.spotted],
      root.rotation.y + Math.PI,
    );
  const manned = (t: TrafficEntry) =>
    t.live !== false && !t.knocked && !t.wreck && !t.root.userData.fire;

  function lookAround(dt: number) {
    seen = false;
    for (const c of cops) {
      if (!c.live || c.lost) continue;
      if (c.parked) c.sees = false;
      else if ((c.look! -= dt) <= 0) {
        c.look = TICK;
        c.sees = carSees(c);
      }
      if (c.sees) seen = true;
    }
    for (const m of foot.members)
      if (foot.out(m) && m.sees && m.o!.state !== "return") seen = true;
    if (s.cuffed) seen = true;
    if ((looked += dt) < TICK) return;
    looked = 0;
    for (const t of patrols)
      if (manned(t) && carSees(t)) {
        seen = true;
        join(t);
      }
    for (const a of beats())
      if (
        !a.dead &&
        a.mode !== "fallen" &&
        distance(a, s.pos) < SPOT.beat[0] &&
        canSee(a.x, a.y + 1.6, a.z, SPOT.beat[0], a.yaw)
      ) {
        seen = true;
        promote(a);
      }
  }
  /** A patrol car leaves the traffic and gives chase. */
  function join(t: TrafficEntry) {
    const c =
      cops.find((q) => q.kind === "police" && !q.live) ??
      cops.find((q) => q.kind === "police" && q.leaving && away(q) > 60);
    if (!c) return;
    if (c.live) hide(c);
    const speed = t.v ?? 0,
      body = callIn(t, c.root);
    c.root = body;
    c.half = body.userData.half!;
    c.livery = body.userData.livery;
    report(c, speed);
  }
  /** A constable in the crowd becomes one who can run and fight. */
  function promote(a: Agent) {
    const m = foot.enlist("police", a);
    if (!m) return null;
    m.agent = a;
    m.post = a.anchor ? { x: a.anchor.x, z: a.anchor.z } : { x: a.x, z: a.z };
    match(m.h.root, a);
    foot.post(m, a, a.yaw, Math.random());
    // Already on their feet: no car to climb out of.
    m.o!.state = "chase";
    leaveCrowd(a);
    return m;
  }
  function relieve(m: Constable) {
    joinCrowd(m.agent!, m.post, 0);
    foot.stow(m);
  }
  function demote(m: Constable) {
    const { position, rotation } = m.h.root;
    joinCrowd(m.agent!, position, rotation.y);
    foot.stow(m);
  }

  // ---- Who is sent ----
  const serving = (kind: Force) =>
    cops.filter((c) => c.live && c.kind === kind && !c.leaving && !c.lost);
  function dispatch(dt: number) {
    const { level } = wanted;
    if (level !== planned) {
      const fresh = respond(level);
      // Nobody is sent home for a lucky draw.
      if (planned && level > planned && level < 5)
        for (const k of Object.keys(fresh) as Force[])
          fresh[k] = Math.max(fresh[k], need[k]);
      need = fresh;
      call = planned
        ? Math.min(call, 0.6 * GAP[level])
        : CALL[0] + (CALL[1] - CALL[0]) * Math.random();
      planned = level;
    }
    if (level >= 2) prepare("cid");
    if (level >= 4) prepare("army");
    if ((call -= dt) > 0 || cops.filter((c) => c.live).length >= CROWDED)
      return;
    const short = (Object.keys(need) as Force[])
      .filter((k) => serving(k).length < need[k])
      .sort((a, b) => serving(a).length / need[a] - serving(b).length / need[b])
      // What has still to arrive must not hold up the others.
      .find((k) => cops.some((c) => c.kind === k && c.ready && spare(c)));
    if (!short) return;
    call = GAP[level] * (0.8 + 0.5 * Math.random());
    // One on its way home turns round.
    const back = cops.find(
      (c) => c.kind === short && c.leaving && !c.parked && !c.lost,
    );
    if (back) report(back, back.speed);
    else send(cops.find((c) => c.kind === short && c.ready && !c.live)!);
  }
  const spare = (c: Cop) => !c.live || (!!c.leaving && !c.parked && !c.lost);
  const inView = (q: XZ, d = distance(q, s.pos)) =>
    (q.x - s.pos.x) * s.view.x + (q.z - s.pos.z) * s.view.z > 0.45 * d &&
    sight(eye.set(q.x, 2, q.z), mark.set(s.pos.x, s.pos.y + 2.2, s.pos.z));

  /** The roads around, only those up on the flyover for somebody who is. */
  function nearBy(pos: T.Vector3) {
    const all = roads(pos),
      up = all.filter((q) => q.y !== undefined),
      aloft = up.some(
        (q) => Math.abs(q.y! - pos.y) < 3.5 && distance(q, pos) < 12,
      );
    const reach = up.some((q) => {
      const d = distance(q, pos);
      return d > NEAR && d < FAR;
    });
    return aloft && reach ? up : all.filter((q) => q.y === undefined);
  }
  function send(c: Cop) {
    const at = pickSpawn(
      nearBy(s.pos),
      s.pos,
      s.view,
      (x, z) =>
        !cars.some(
          (o) => (o.position.x - x) ** 2 + (o.position.z - z) ** 2 < 49,
        ) &&
        !movers.some(
          (t) =>
            t.live !== false &&
            (t.root.position.x - x) ** 2 + (t.root.position.z - z) ** 2 < 49,
        ) &&
        !inView({ x, z }),
      NEAR,
      FAR,
    );
    if (!at) return;
    repair(c.root);
    delete c.root.userData.physics;
    c.root.position.set(at.x, at.y ?? 0.015, at.z);
    c.root.rotation.set(0, at.yaw, 0);
    settle(c.root);
    report(c, 8);
  }

  // ---- Driving ----
  const pursuit = createPursuit(cops, {
    drive,
    roadClear,
    settle,
    aim(c, target, dt) {
      const way = aim(c, target, dt);
      if (!c.pass) return way;
      // Along the line they pull out to.
      const { x, z, fx, fz } = c.pass,
        q = c.root.position,
        on = (q.x - x) * fx + (q.z - z) * fz + 9;
      return { x: x + fx * on, z: z + fz * on, final: false, speed: 8 };
    },
  });
  /** Out round a queue, on whichever side has room. */
  function pullOut(c: Cop, fx: number, fz: number) {
    const { x, y, z } = c.root.position;
    const side = [1, -1].find((s) =>
      [4, 8, 12].every((d) =>
        roadClear(c.root, {
          x: x + fx * d - fz * PASS * s,
          y,
          z: z + fz * d + fx * PASS * s,
        }),
      ),
    );
    if (!side) return;
    c.pass = { x: x - fz * PASS * side, z: z + fx * PASS * side, fx, fz, t: 5 };
    c.held = 0;
  }
  /** The road outside wherever somebody was last seen. */
  function roadBy(at: Spot): Spot {
    let best = at,
      least = 45;
    for (const q of roads(at)) {
      let d = distance(q, at);
      // Up on the flyover if that is where they were.
      if (q.y !== undefined) d += Math.abs(q.y - (at.y ?? 0)) < 3.5 ? -9 : 99;
      if (d < least) [best, least] = [q, d];
    }
    return { x: best.x, y: best.y, z: best.z };
  }
  /** Somewhere on the road between two distances from `from`. */
  function corner(from: XZ, least: number, most: number): Spot | null {
    const all = roads(from).filter((q) => {
      const d = distance(q, from);
      return d >= least && d <= most;
    });
    return all.length ? all[Math.floor(Math.random() * all.length)] : null;
  }
  function headFor(c: Cop): Spot {
    const q = c.root.position;
    if (c.leaving) return (c.beat ??= corner(q, 190, 420) ?? seenAt);
    if (wanted.spotted) {
      c.beat = null;
      c.away = 0;
      return s.pos;
    }
    // First the place itself, then the streets around it.
    const reach = Math.min(SEARCH[2], SEARCH[0] + SEARCH[1] * wanted.lost);
    if (!c.beat) c.beat = roadBy(seenAt);
    else if (distance(q, c.beat) < 16 || c.away! > 22) {
      c.beat = corner(seenAt, 20, reach) ?? roadBy(seenAt);
      c.away = 0;
    }
    return c.beat;
  }
  /** How fast, when there is no hurry: not into the back of the traffic. */
  function pace(c: Cop, dt: number) {
    const q = c.root.position,
      yaw = c.root.rotation.y;
    if (c.pass && (c.pass.t -= dt) <= 0) c.pass = null;
    if (!c.leaving && wanted.spotted) {
      // Through whatever is in the way, unless it won't budge.
      c.held = c.v < 1 && away(c) > 22 ? c.held! + dt : 0;
      if (c.held > 2.5) pullOut(c, -Math.sin(yaw), -Math.cos(yaw));
      return PACE[c.kind];
    }
    const line = c.pass ?? {
      ...at(q),
      fx: -Math.sin(yaw),
      fz: -Math.cos(yaw),
    };
    const { fx, fz } = line;
    let room = Infinity;
    const meet = (o: Vehicle) => {
      if (o === c.root) return;
      const dx = o.position.x - q.x,
        dz = o.position.z - q.z;
      if (Math.abs(dx) > 26 || Math.abs(dz) > 26) return;
      const ahead = dx * fx + dz * fz,
        off = (o.position.x - line.x) * fz - (o.position.z - line.z) * fx;
      if (ahead <= 0 || Math.abs(off) > 1.9) return;
      room = Math.min(room, ahead - c.half - (o.userData.half ?? 1.2) - 3.2);
    };
    for (const o of cars) meet(o);
    for (const t of movers) if (t.live !== false) meet(t.root);
    // Behind something that is not going to move: round it, or past it gently.
    c.held = room < 2.5 && c.v < 1 ? c.held! + dt : Math.max(0, c.held! - dt);
    if (c.held > 1.2 && !c.pass) pullOut(c, fx, fz);
    if (c.held > 4) room = 5;
    const cruise =
      CRUISE[+(distance(q, seenAt) < 90)] * (c.kind === "army" ? 0.9 : 1);
    return Math.max(0, Math.min(cruise, 1.1 * Math.max(0, room)));
  }

  // ---- The crews ----
  const DOORS = [1, -1, 1, -1];
  /** Beside the door of a seat: the front pair, then the back. */
  function doorOf(root: Vehicle, seat: number, out = 0.42) {
    const { doorZ = 0, halfWidth = 0.9 } = root.userData;
    return local(
      root,
      DOORS[seat] * (halfWidth + out),
      doorZ + (seat > 1 ? 1 : 0),
    );
  }
  function fillSeats(kind: Force, crew: Constable[], seats: number) {
    while (crew.length < seats) {
      const m = foot.enlist(kind, s.pos);
      if (!m) break;
      m.seat = crew.length;
      crew.push(m);
    }
  }
  function getOut(root: Vehicle, crew: Constable[]) {
    const { half = 1.2, halfWidth = 0.9 } = root.userData,
      { y } = root.position,
      tempers = [...crewTempers(), ...crewTempers()];
    for (const m of crew) {
      // If their side is blocked, the rear door on the other side, clear of
      // their partner; else the tailgate.
      let at = doorOf(root, m.seat);
      if (!clear(at.x, at.z, y)) at = doorOf(root, (m.seat + 3) % 4);
      if (!clear(at.x, at.z, y))
        at = local(root, DOORS[m.seat] * 0.5, half + halfWidth + 0.5);
      foot.post(
        m,
        { x: at.x, y, z: at.z },
        Math.atan2(s.pos.x - at.x, s.pos.z - at.z),
        tempers[m.seat],
      );
    }
  }
  function deploy(c: Cop) {
    fillSeats(c.kind, c.crew, c.seats!);
    if (!c.crew.length) return;
    for (const m of c.crew) m.cop = c;
    c.parked = true;
    getOut(c.root, c.crew);
  }
  /**
   * The player takes a vehicle of the response, or a patrol car out of the
   * traffic. Whoever is still inside ends up on the road, and the crew goes
   * after the player on foot. `fresh` stands in for the body handed over.
   */
  function seize(t: TrafficEntry, fresh: Vehicle): Vehicle {
    const c = cops.find((q) => q === t),
      crew = c ? c.crew.splice(0) : [],
      root = c ? c.root : callIn(t, fresh);
    if (!c?.lost) fillSeats(c?.kind ?? "police", crew, c?.seats ?? 2);
    getOut(
      root,
      crew.filter((m) => !foot.out(m)),
    );
    for (const m of crew) {
      m.cop = null;
      // Pulled out from behind the wheel, which takes some getting up from.
      if (!c?.parked && m.seat === 0 && m.o) m.o.t = -1;
    }
    if (c) {
      c.root = fresh;
      c.half = fresh.userData.half!;
      c.livery = fresh.userData.livery;
      hide(c);
      root.userData.livery?.update(0, false);
    }
    return root;
  }
  function crewStep(c: Cop, dt: number) {
    const gun = c.kind !== "police";
    const recall =
      !s.cuffed &&
      (!!c.leaving ||
        shouldRecall({
          inCar: !!s.car,
          targetSpeed: s.speed,
          fromSuv: Math.max(0, away(c) - (gun ? 15 : 0)),
        }));
    let aboard = 0;
    for (const m of c.crew) {
      if (!m.o || m.o.state === "aboard") {
        aboard++;
        continue;
      }
      if (!foot.step(m, dt, { recall, door: doorOf(c.root, m.seat) })) continue;
      const { o } = m;
      foot.climbIn(m);
      m.o = o;
      aboard++;
    }
    if (aboard < c.crew.length) return;
    c.parked = false;
    c.cool = COOLDOWN;
    c.beat = null;
    for (const m of c.crew) m.o = null;
  }
  function tally() {
    // Somebody else takes up the beat of a constable who was killed.
    for (const m of foot.members)
      if (
        m.duty === "dead" &&
        m.agent &&
        distance(m.h.root.position, s.pos) > GONE
      )
        relieve(m);
    for (const m of foot.casualties(s.pos)) {
      // One of their own. They take that badly.
      crime(1);
      const c = m.cop;
      if (!c) continue;
      c.crew.splice(c.crew.indexOf(m), 1);
      if (!c.crew.length) c.lost = true;
    }
  }

  function unitStep(c: Cop, dt: number, now: number) {
    const { roll, fire, flood } = c.root.userData,
      d = away(c);
    if (roll || fire || flood) c.lost = true;
    const calling = !c.lost && !c.leaving;
    c.livery?.update(now, calling);
    c.cool = Math.max(0, (c.cool ?? 0) - dt);
    c.away = (c.away ?? 0) + dt;
    if (c.lost) {
      // A wreck, or one whose crew is not coming back.
      for (const m of c.crew)
        if (foot.out(m)) foot.step(m, dt, { recall: false, door: null });
      if (d > 130) hide(c);
      return;
    }
    if (c.leaving) {
      if (!c.parked && (d > 200 || (d > 75 && !inView(c.root.position))))
        return hide(c);
    } else if (!c.parked && d > STRAY) {
      call = Math.max(call, 5);
      return hide(c);
    }
    const gun = c.kind !== "police";
    if (
      !c.parked &&
      !c.cool &&
      !c.knocked &&
      !s.cuffed &&
      !s.down &&
      calling &&
      wanted.spotted &&
      (c.sees || d < 12) &&
      (gun
        ? d < 30 && c.v < 5 && (!s.car || s.speed < SLOW_CAR)
        : shouldDeploy({
            distance: d,
            copSpeed: c.v,
            onFoot: !s.car,
            targetSpeed: s.speed,
          }))
    )
      deploy(c);
    if (c.parked) crewStep(c, dt);
  }

  function crime(weight = 1) {
    if (!s || s.indoors) return;
    const fresh = !wanted.level;
    wanted.raise(weight);
    if (fresh || !wanted.spotted) Object.assign(seenAt, spot(s.pos));
    // Whoever is close enough to have seen it looks up at once.
    looked = TICK;
    alarm = 1.5;
  }
  const at = ({ x, z }: XZ) => ({ x, z });
  const spot = ({ x, y, z }: Spot) => ({ x, y, z });

  function standDown() {
    planned = 0;
    for (const c of cops)
      if (c.live) {
        c.leaving = true;
        c.beat = null;
        c.away = 0;
      }
  }
  function reset() {
    wanted.clear();
    planned = 0;
    seen = false;
    for (const c of cops) hide(c);
    for (const m of foot.members) {
      if (m.agent) relieve(m);
      else if (m.duty !== "off") foot.stow(m);
    }
  }

  function step(dt: number, suspect: Suspect, now: number) {
    s = suspect;
    if (s.indoors) {
      if (wanted.level || cops.some((c) => c.live)) reset();
      return null;
    }
    tally();
    alarm = Math.max(0, alarm - dt);
    if (wanted.level) {
      lookAround(dt);
      if (wanted.spotted) Object.assign(seenAt, spot(s.pos));
      dispatch(dt);
    } else seen = false;
    const known = wanted.spotted;
    for (const c of cops) if (c.live) c.cap = pace(c, dt);
    pursuit.update(dt, headFor);
    foot.begin(dt, s, {
      seenAt,
      known,
      firing: SHOOTERS[wanted.level],
    });
    for (const c of cops) if (c.live) unitStep(c, dt, now);
    for (const m of afoot()) {
      if (!m.agent) {
        // Their car was taken, so there is no going back to anything.
        foot.step(m, dt, { recall: false, door: null });
        if (distance(m.h.root.position, s.pos) > GONE) foot.stow(m);
        continue;
      }
      const left = distance(m.h.root.position, m.post);
      // Back to their beat once there is nobody to run after.
      const recall = !wanted.level || (known && left > 110);
      if (foot.step(m, dt, { recall, door: m.post })) demote(m);
    }
    foot.end(dt);
    const event = wanted.update(dt, seen);
    if (event) standDown();
    return event;
  }

  return {
    wanted,
    cops,
    foot,
    crime,
    step,
    reset,
    promote,
    seize,
    /** A resident constable was hit. Null when there is nobody to take over. */
    strike(a: Agent) {
      const m = promote(a);
      if (m) m.anger = m.zeal.anger;
      return m;
    },
    watching(pos: XZ) {
      const near = (q: XZ, d: number) => distance(q, pos) < d;
      return (
        cops.some((c) => c.live && !c.lost && near(c.root.position, 60)) ||
        patrols.some((t) => manned(t) && near(t.root.position, 45)) ||
        foot.members.some((m) => foot.out(m) && near(m.h.root.position, 40)) ||
        beats().some((a) => !a.dead && near(a, 35))
      );
    },
    get spotted() {
      return wanted.spotted;
    },
    /** Vehicles the traffic should keep out of the way of. */
    get sirens() {
      return cops.filter((c) => c.live && !c.parked && !c.lost && !c.leaving);
    },
    get live() {
      return cops.filter((c) => c.live);
    },
  };
}
