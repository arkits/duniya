// Traffic on every street of the city, the Fort's included. A small pool of
// vehicles lives within sight of the player and is recycled as they move, so
// the cost is the same in Colaba and in Borivali.
//
// createStreetTraffic(open, make, opts) -> { traffic, resize, update, takeover, reset }
//   open    createOpenWorld() result, or the parts of it named below
//   make    (x, z, yaw, small) => Object3D (main.ts vehicle())
//   traffic entries { root, v, live }, with the
//   knocked / rejoin / wreck hand-over with physics/solver.ts
//
// Vehicles keep left. Each one steers toward a point a little way ahead on
// its lane, which rounds the corners where one street leads into the next.
// They wait at red lights, and behind whoever is waiting there.
import { distanceOut } from "../world/open/geo.ts";
import { FILL, PARAPET, localStreet } from "../world/open/streets.ts";
import { DROP, PLINTH } from "../world/open/decks.ts";
import { extraLength } from "./fleet.ts";
import { repair } from "./damage.ts";
import { settleOn } from "./suspension.ts";
import { breakerPace } from "../world/road-bumps.ts";
import { vehicleSight } from "./far-vehicle.ts";
import { lowDetail } from "../render/culling.ts";
import type { Density } from "../render/graphics.ts";
import type { Heading, MakeVehicle, StreetCar } from "../types/traffic.ts";
import type { OpenWorld, Streets } from "../types/open-world.ts";
import type { Signal, Street, StreetPoint } from "../types/streets.ts";
import type { Point, Vehicle, XZ } from "../types/vehicles.ts";
import type { Object3D, Vector3 } from "three";

/** Something to stop for: a vehicle, or the player on foot. */
type Obstacle = { position: Point } & Partial<Pick<Vehicle, "userData">>;

const SPAWN = 85; // m from the player that the nearest vehicles appear at
const BEHIND = 230; // m at which the furthest do, unless it is down the road
const SLACK = 40; // m further off at which they are recycled
const VIEW = 0.5; // cosine of the angle to the side that counts as in view
const TRIES = 10; // places to consider for one vehicle
const AHEAD = 150; // m from the edge of a waterfront that these begin at
const JUMP = 60; // m in one step: not driven but put there
const PATIENCE = 5; // s blocked by another mover before easing past it
const LINE = 2.6; // m from a car's middle to the stop line, at rest
const BRAKING = 3.2; // m/s², for a light that changes
const CRUISE = [9, 12, 17]; // m/s by street class
const PULL = 45; // m a change of lanes is spread over
const HOLD = 15; // m before and after a ramp that it is over with
const POOL: Record<Density, number> = { low: 60, medium: 85, high: 110 };
/** Vehicles for a density. Where less is in sight, fewer keep it as busy. */
export const trafficCount = (density: Density) =>
  Math.round(POOL[density] * (lowDetail() ? 2 / 3 : 1));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Lane offset from the centre line, positive to the right of travel. */
export function laneOffset(street: Street, fast: boolean) {
  // One lane each way over a flyover, two on either side of one.
  if (street.deck) return -street.half * 0.5;
  if (street.core)
    return -(fast ? street.core + 2 : Math.max(street.half - 2, street.core));
  if (localStreet(street))
    return -(fast && street.half > 7 ? 1.85 : street.half - 3.65);
  return -(fast && street.half > 7 ? street.half * 0.3 : street.half * 0.68);
}

/** Out of the way of a siren. */
const asideOffset = (street: Street) =>
  street.deck ? 1.7 - street.half : -street.half * 0.8;

/** Whether the lanes of a street run where those of one in the open do not. */
const split = (street: Street) => street.deck || street.core > 0;

/**
 * The lane `at` metres into a street of which the middle is not taken, for who
 * came from a lane `from` or is bound for a lane `to` of a street that splits
 * round a flyover. Vehicles change over well clear of its ramp, as the walls
 * of that begin right at the junction.
 */
export function easedOffset(
  street: Street,
  fast: boolean,
  at: number,
  from: number | null,
  to: number | null,
) {
  const own = laneOffset(street, fast),
    most = street.half - 1.9,
    hold = Math.min(HOLD, street.length / 4),
    pull = Math.min(PULL, street.length - 2 * hold),
    ease = (d: number) => {
      const t = Math.max(0, Math.min(1, (d - hold) / pull));
      return t * t * (3 - 2 * t);
    },
    start = from === null ? own : Math.max(-most, from),
    end = to === null ? own : Math.max(-most, to);
  // Too short to come back to its own lane in between.
  if (from !== null && to !== null && street.length < 2 * (HOLD + PULL))
    return start + (end - start) * ease(at);
  const left = street.length - at;
  return (
    own +
    (from === null ? 0 : (start - own) * (1 - ease(at))) +
    (to === null ? 0 : (end - own) * (1 - ease(left)))
  );
}

/** Whether a street stops at its far end. */
function blind(streets: Streets, street: Street, dir: number) {
  return streets.ways(dir > 0 ? street.b : street.a).length < 2;
}

/**
 * The street to take from a junction: mostly straight on, never back, and
 * never one that only leads to a dead end, where the car would vanish.
 */
export function chooseExit(
  streets: Streets,
  street: Street,
  node: number,
  heading: XZ,
  roll: number,
): Heading | null {
  const options: [number, Heading][] = [];
  let total = 0;
  for (const next of streets.ways(node)) {
    if (next === street) continue;
    for (const dir of next.a === next.b
      ? [1, -1]
      : [next.a === node ? 1 : -1]) {
      if (blind(streets, next, dir)) continue;
      // There is no room to change over from below a flyover to the next one.
      if (split(street) && split(next) && street.deck !== next.deck) continue;
      const p = streets.along(next, dir > 0 ? 4 : next.length - 4),
        dot = dir * (p.dx * heading.x + p.dz * heading.z);
      if (dot < -0.8) continue;
      // Most of those going on take the flyover.
      const weight =
        (1.15 + dot) ** 2 * (1 + next.class) * (next.deck ? 1.6 : 1);
      total += weight;
      options.push([weight, { street: next, dir, lane: dot > 0.5 }]);
    }
  }
  roll *= total;
  for (const [weight, option] of options)
    if ((roll -= weight) < 0) return option;
  return null;
}

const inView = (x: number, z: number, pos: XZ, look: XZ) =>
  (x - pos.x) * look.x + (z - pos.z) * look.z >
  Math.hypot(x - pos.x, z - pos.z) * VIEW;

export function createStreetTraffic(
  open: Pick<OpenWorld, "streets" | "covers" | "height" | "streamer"> &
    Partial<Pick<OpenWorld, "signals" | "bumps">>,
  make: MakeVehicle,
  {
    count = 26,
    seed = 11,
    patrols = 0,
    patrol,
    hidden = () => false,
  }: {
    count?: number;
    seed?: number;
    /** How many of them are the police, on their rounds. */
    patrols?: number;
    patrol?: () => Vehicle;
    /** Whether buildings hide a vehicle that stands there. */
    hidden?: (x: number, y: number, z: number) => boolean;
  } = {},
) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const { streets, signals, bumps } = open,
    // From here on one can appear in plain view, and dissolves into it.
    sight = vehicleSight();
  /** Whether there are streets to drive on there: not on the waterfronts. */
  const served = (x: number, z: number) =>
    open.covers(x, z) || !distanceOut(x, z);
  /** Whether the ground there has loaded. The Fort's always has. */
  const ready = (x: number, z: number) =>
    !distanceOut(x, z) || !!open.streamer.tileAt(x, z)?.ready;
  const traffic: StreetCar[] = [],
    p = {} as StreetPoint,
    q = {} as StreetPoint;

  function add() {
    const i = traffic.length,
      police = !!patrol && i % 3 === 2 && Math.floor(i / 3) < patrols,
      small = i % 3 === 1;
    const root = police ? patrol() : make(0, 0, 0, small);
    root.visible = false;
    root.position.y = -1000;
    root.userData.streetMover = true;
    const car: StreetCar = {
      root,
      small,
      police,
      fast: !police && i % 2 === 0,
      street: null!,
      dir: 1,
      s: 0,
      v: 0,
      lastSpeed: 0,
      half: root.userData.half!,
      live: false,
      knocked: false,
      rejoin: false,
      wreck: false,
      blocked: 0,
      // A patrol takes its time.
      pace: police ? 0.72 : 0.85 + rand() * 0.3,
    };
    traffic.push(car);
    return car;
  }
  /**
   * Have this many on the streets. New ones arrive as any other does, and
   * those too many go once nobody is looking.
   * @returns the entries that were added
   */
  function resize(size: number) {
    count = size;
    const added: StreetCar[] = [];
    while (traffic.length < count) added.push(add());
    return added;
  }
  resize(count);

  function retire(car: StreetCar) {
    car.live = car.knocked = car.rejoin = car.wreck = false;
    car.v = car.lastSpeed = car.blocked = 0;
    car.next = car.from = car.was = null;
    delete car.root.userData.waiting;
    car.root.visible = false;
    car.root.position.y = -1000;
  }

  const settle = ({ root }: StreetCar, dt?: number) =>
    settleOn(root, open.height, bumps ?? null, dt);

  /** Whether the player could see a vehicle come or go there. */
  function watched(x: number, y: number, z: number, pos: XZ, look: XZ) {
    const away = Math.hypot(x - pos.x, z - pos.z);
    return (
      away < SPAWN * 0.8 ||
      (away < sight && inView(x, z, pos, look) && !hidden(x, y, z))
    );
  }

  function spawn(car: StreetCar, pos: XZ, look: XZ, near: boolean) {
    // Try a few points on the streets around the player.
    for (let tries = 0; tries < TRIES; tries++) {
      const angle = rand() * Math.PI * 2,
        reach = near
          ? 25 + rand() * 200
          : SPAWN + rand() * (sight + SLACK / 2 - SPAWN),
        x = pos.x + Math.sin(angle) * reach,
        z = pos.z + Math.cos(angle) * reach;
      let found = null as { street: Street; s: number } | null;
      streets.roads(x, z, (street, _d, _y, at) => {
        if (street.length > 40) found = { street, s: at };
      });
      // A flyover carries about as much as the street it is over.
      const [up] = streets.deckNear(x, z, 12);
      if (up && rand() < 0.5)
        found = { street: up.street, s: up.street.s[up.k] };
      if (!found) continue;
      const { street } = found,
        way = rand() < 0.5 ? 1 : -1,
        dir = blind(streets, street, way) ? -way : way,
        at = Math.max(8, Math.min(street.length - 8, found.s));
      // Not where it ought to be changing lanes for a flyover.
      if (
        !split(street) &&
        ((at < HOLD + PULL && streets.ways(street.a).some(split)) ||
          (at > street.length - HOLD - PULL &&
            streets.ways(street.b).some(split)))
      )
        continue;
      streets.along(street, at, p);
      const off = laneOffset(street, car.fast) * dir,
        sx = p.x - p.dz * off,
        sz = p.z + p.dx * off;
      const away = Math.hypot(sx - pos.x, sz - pos.z);
      if (!served(sx, sz) || !ready(sx, sz)) continue;
      if (
        !near &&
        (watched(sx, p.y, sz, pos, look) ||
          (away > BEHIND && !inView(sx, sz, pos, look)))
      )
        continue;
      if (
        traffic.some(
          (o) =>
            o.live &&
            Math.abs(o.root.position.y - p.y) < 4 &&
            Math.hypot(o.root.position.x - sx, o.root.position.z - sz) < 16,
        )
      )
        continue;
      repair(car.root);
      delete car.root.userData.physics;
      Object.assign(car, {
        street,
        dir,
        s: at,
        live: true,
        blocked: 0,
        wreck: false,
        next: null,
        from: null,
        was: null,
      });
      car.root.position.set(sx, p.y, sz);
      car.root.rotation.set(0, Math.atan2(-p.dx * dir, -p.dz * dir), 0);
      car.v = CRUISE[street.class] * 0.7;
      car.root.visible = true;
      settle(car);
      return true;
    }
    return false;
  }

  // Free distance ahead of a vehicle, and whether another mover limits it.
  function gapAhead(car: StreetCar, obstacles: Obstacle[]) {
    const { root } = car,
      yaw = root.rotation.y,
      fx = -Math.sin(yaw),
      fz = -Math.cos(yaw);
    let gap = Infinity,
      mover = false,
      waiting = null as Signal | null;
    for (const o of obstacles) {
      const at = o.position;
      if (at === root.position) continue;
      const dx = at.x - root.position.x,
        dz = at.z - root.position.z,
        ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 45) continue;
      const side = Math.abs(dx * fz - dz * fx);
      if (side > 2.05 || Math.abs(at.y - root.position.y) > 4) continue;
      const room =
        ahead - extraLength(root) - (o.userData ? extraLength(o) : 0);
      if (room < gap) {
        gap = room;
        mover = !!o.userData?.streetMover;
        waiting = o.userData?.waiting ?? null;
      }
    }
    return { gap, mover, waiting };
  }

  /** Metres to the line of a light it must stop for, or Infinity. */
  function redAhead(car: StreetCar) {
    const light = signals?.ahead(car.street, car.dir);
    if (!light) return Infinity;
    const aspect = signals!.aspect(light),
      room = (light.stop - car.s) * car.dir - LINE - extraLength(car.root);
    // Already over the line, or too close to stop at amber.
    if (aspect === 2 || room < -1.5) return Infinity;
    if (aspect === 1 && room < car.v ** 2 / (2 * BRAKING)) return Infinity;
    return Math.max(0, room);
  }

  /**
   * Keeps a car that cuts a corner near a flyover clear of its concrete: out
   * from the ramps and piers, or in from the parapets if it is up there.
   */
  function skirt(car: StreetCar, move: number) {
    const { root, street, next } = car;
    const at = root.position;
    let deck = null as Street | null,
      best = Infinity,
      s = 0;
    for (const seg of streets.deckNear(at.x, at.z, 3)) {
      const { street: d, k } = seg,
        dx = d.x[k + 1] - d.x[k],
        dz = d.z[k + 1] - d.z[k],
        t = Math.max(
          0,
          Math.min(
            1,
            ((at.x - d.x[k]) * dx + (at.z - d.z[k]) * dz) / (dx * dx + dz * dz),
          ),
        ),
        gap = Math.hypot(at.x - d.x[k] - dx * t, at.z - d.z[k] - dz * t);
      if (gap < best) {
        best = gap;
        deck = d;
        s = d.s[k] + (d.s[k + 1] - d.s[k]) * t;
      }
    }
    if (!deck) return;
    streets.along(deck, s, q);
    const { x, z, dx, dz } = q,
      off = (at.z - z) * dx - (at.x - x) * dz,
      way = off < 0 ? -1 : 1,
      // How far it reaches along the flyover and across it, at its angle.
      fx = -Math.sin(root.rotation.y),
      fz = -Math.cos(root.rotation.y),
      cos = Math.abs(fx * dx + fz * dz),
      sin = Math.abs(fx * dz - fz * dx),
      long = root.userData.half ?? 2,
      wide = root.userData.halfWidth ?? 0.85,
      along = long * cos + wide * sin,
      across = long * sin + wide * cos,
      // On it, about to be, or just off it. Not some other one near by.
      up =
        street === deck ||
        (!street.core && (next?.street === deck || car.was === deck));
    let low = false,
      high = true;
    for (const d of [-along - 1.5, 0, along + 1.5]) {
      streets.along(deck, s + d, q);
      const rise = q.y - (streets.surfaceAt(q.x, q.z)?.y ?? q.y);
      low ||= rise > DROP;
      high &&= rise > FILL;
    }
    let by = 0;
    if (up) {
      // Those still out to the side are only turning in.
      if (low && Math.abs(off) < deck.half + PARAPET)
        by = Math.min(0, deck.half - across - Math.abs(off));
    } else if (low && !high)
      by = deck.half + PARAPET + 0.1 + across - Math.abs(off);
    else if (deck.piers.some((p) => Math.abs(p - s) < PLINTH.along / 2 + along))
      by = PLINTH.across / 2 + 0.1 + across - Math.abs(off);
    if (!up && by <= 0) return;
    by = Math.max(-move, Math.min(move, by)) * 0.6 * way;
    at.x -= dz * by;
    at.z += dx * by;
  }

  function step(
    car: StreetCar,
    dt: number,
    obstacles: Obstacle[],
    sirens: Object3D[],
  ) {
    const { root, street, dir } = car;
    let { gap, mover, waiting } = gapAhead(car, obstacles);
    const red = redAhead(car);
    // Nobody eases past a queue at a light while it is red. It passes back
    // which light: two that merge into one lane would wait for each other.
    const light =
      red < 9
        ? signals!.ahead(street, dir)
        : waiting && gap < 12 && signals!.aspect(waiting) !== 2
          ? waiting
          : null;
    const queued = !!light;
    root.userData.waiting = car.v < 2 ? light : null;
    if (queued) car.blocked = 0;
    else if (car.v < 0.4 && gap < 7) car.blocked += dt;
    else if (gap > 9) car.blocked = 0;
    // Two vehicles waiting on each other at a junction: the one with more
    // patience left lets the other go.
    if (mover && car.blocked > PATIENCE * car.pace) gap = Math.max(gap, 10);
    const reach = 5 + car.v * 0.55;
    // The point to steer for may already be on the next street.
    let onto = street,
      way = dir,
      at = car.s + dir * reach;
    const left = dir > 0 ? street.length - car.s : car.s;
    if (left < Math.max(reach, HOLD + PULL + 30)) {
      streets.along(street, dir > 0 ? street.length : 0, q);
      car.next ??= chooseExit(
        streets,
        street,
        dir > 0 ? street.b : street.a,
        { x: q.dx * dir, z: q.dz * dir },
        rand(),
      );
    }
    if (left < reach) {
      if (!car.next) return retire(car); // a dead end
      onto = car.next.street;
      way = car.next.dir;
      at = way > 0 ? reach - left : onto.length - (reach - left);
    }
    streets.along(onto, at, p);
    // Keep to the kerb and slow down for a siren.
    const giveWay = sirens.some(
      (o) =>
        Math.abs(o.position.x - root.position.x) < 50 &&
        Math.abs(o.position.z - root.position.z) < 50,
    );
    // The lanes it came from and is bound for, where they are beside a ramp.
    const beside = (next: Street) =>
      split(next) ? laneOffset(next, car.fast) : null;
    const from =
        onto === street && way === dir
          ? car.from
          : car.next!.lane
            ? beside(street)
            : null,
      to = onto === street && car.next?.lane ? beside(car.next.street) : null;
    const off =
        (!split(onto) && (from !== null || to !== null)
          ? easedOffset(
              onto,
              car.fast,
              way > 0 ? at : onto.length - at,
              from ?? null,
              to,
            )
          : giveWay && !localStreet(onto)
            ? asideOffset(onto)
            : laneOffset(onto, !giveWay && car.fast)) * way,
      short =
        reach * (onto.deck ? 0.25 : 0.6) -
        ((p.x - p.dz * off - root.position.x) * p.dx +
          (p.z + p.dx * off - root.position.z) * p.dz) *
          way;
    // The near lane of a wide street crosses this one well before the middle of
    // the junction. Always steer for a point farther along it, not back to it.
    // Past the end of a short one it carries straight on.
    if (short > 0) {
      const far = at + way * short,
        over = far - Math.max(0, Math.min(onto.length, far));
      streets.along(onto, far, p);
      p.x += p.dx * over;
      p.z += p.dz * over;
    }
    const tx = p.x - p.dz * off,
      tz = p.z + p.dx * off,
      want = Math.atan2(root.position.x - tx, root.position.z - tz),
      turn = wrap(want - root.rotation.y);
    const cruise = CRUISE[street.class] * car.pace * (giveWay ? 0.5 : 1),
      corner = Math.max(
        3.2,
        cruise * (1 - Math.min(0.8, Math.abs(turn) * 1.5)),
      ),
      target = Math.max(
        0,
        Math.min(
          cruise,
          corner,
          (gap - 7) * 0.9,
          Math.sqrt(2 * BRAKING * red),
          breakerPace(bumps?.breakerAhead(street, car.s, dir) ?? Infinity),
        ),
      );
    car.v +=
      Math.sign(target - car.v) *
      Math.min(Math.abs(target - car.v), (target < car.v ? 9 : 2.6) * dt);
    root.rotation.y += turn * Math.min(1, (car.v / 4.5) * dt * 2.2);
    const move = car.v * dt;
    root.position.x -= Math.sin(root.rotation.y) * move;
    root.position.z -= Math.cos(root.rotation.y) * move;
    // It may be turning in from a side street, or not quite past a ramp.
    if (split(street) || car.was || (car.next && split(car.next.street)))
      skirt(car, move);
    // The inside of a bend is shorter than its middle and the outside longer.
    // Left to add up, the point to steer for would fall behind the car.
    streets.along(street, car.s + dir * move, q);
    const adrift =
      ((root.position.x - q.x) * q.dx + (root.position.z - q.z) * q.dz) * dir;
    car.s += dir * (move + Math.max(0, Math.min(0.5 * move, adrift * 0.2)));
    if (car.s < 0 || car.s > street.length) {
      const over = car.s < 0 ? -car.s : car.s - street.length,
        next = car.next;
      car.next = null;
      if (!next) return retire(car);
      car.was = split(street) ? street : null;
      car.from = car.was && next.lane ? laneOffset(street, car.fast) : null;
      car.street = next.street;
      car.dir = next.dir;
      car.s = next.dir > 0 ? over : next.street.length - over;
    }
    if (!served(root.position.x, root.position.z)) return retire(car);
    settle(car, dt);
  }

  /** Take the lane again after a knock, or become a wreck. */
  function rejoin(car: StreetCar) {
    car.rejoin = false;
    const { root } = car;
    let found = null as { street: Street; d: number; s: number } | null;
    const { x, y, z } = root.position,
      up = streets.deckAt(x, z, y);
    if (up) found = { street: up.street, d: up.d, s: up.s };
    else
      streets.roads(x, z, (street, d, _y, at) => {
        if (!found || d < found.d) found = { street, d, s: at };
      });
    if (
      !found ||
      found.d > found.street.half ||
      found.d < found.street.core - 0.5 || // among the piers of a flyover
      root.userData.roll ||
      root.userData.tip ||
      root.userData.flood
    ) {
      car.wreck = true;
      return;
    }
    streets.along(found.street, found.s, p);
    const facing =
      -Math.sin(root.rotation.y) * p.dx - Math.cos(root.rotation.y) * p.dz;
    car.street = found.street;
    car.s = found.s;
    car.dir = facing >= 0 ? 1 : -1;
    car.next = car.from = car.was = null;
  }

  let before: XZ | null = null,
    surveyed: XZ | null = null,
    close = false;
  /**
   * Whether there are streets round the corner. The ones past the edge of a
   * waterfront fill up before the player can see down them, so driving out of
   * it is not an arrival.
   */
  function nearby(pos: XZ) {
    if (served(pos.x, pos.z)) return true;
    if (
      !surveyed ||
      Math.hypot(pos.x - surveyed.x, pos.z - surveyed.z) > AHEAD / 10
    ) {
      surveyed = { x: pos.x, z: pos.z };
      close = false;
      for (let k = 0; k < 16 && !close; k++) {
        const angle = (k * Math.PI) / 4,
          reach = k < 8 ? AHEAD : AHEAD / 2;
        close = served(
          pos.x + Math.sin(angle) * reach,
          pos.z + Math.cos(angle) * reach,
        );
      }
    }
    return close;
  }
  /**
   * @param others parked cars, police vans and the player's car
   * @param look unit view direction, to spawn out of sight
   * @param sirens patrol vehicles to make way for
   * @param people on foot, to wait for where they stand in the road
   */
  function update(
    dt: number,
    pos: Vector3,
    others: Object3D[],
    look: XZ,
    sirens: Object3D[] = [],
    people: XZ[] = [],
  ) {
    dt = Math.min(dt, 0.1);
    // Nothing to do far from any street.
    const here = nearby(pos);
    if (!here && !traffic.some((c) => c.live)) return;
    const arriving =
      here &&
      (!before || Math.hypot(pos.x - before.x, pos.z - before.z) > JUMP);
    // Not there yet until the ground is.
    const loading = arriving && served(pos.x, pos.z) && !ready(pos.x, pos.z);
    before = loading || !here ? null : { x: pos.x, z: pos.z };
    const obstacles: Obstacle[] = [{ position: pos }];
    for (const c of traffic) if (c.live) obstacles.push(c.root);
    for (const o of others)
      if (
        Math.abs(o.position.x - pos.x) < sight + SLACK &&
        Math.abs(o.position.z - pos.z) < sight + SLACK
      )
        obstacles.push(o);
    for (const { x, z } of people)
      streets.roads(x, z, (street, d, y) => {
        if (d < street.half) obstacles.push({ position: { x, y, z } });
      });
    let spawned = 0;
    for (const [i, car] of traffic.entries()) {
      if (!car.live) {
        if (i < count && here && (arriving || spawned < 1)) {
          spawned++;
          spawn(car, pos, look, arriving);
        }
        continue;
      }
      const { x, y, z } = car.root.position;
      if (
        Math.hypot(x - pos.x, z - pos.z) >
          (inView(x, z, pos, look) ? sight : BEHIND) + SLACK ||
        (i >= count && !watched(x, y, z, pos, look))
      ) {
        retire(car);
        continue;
      }
      car.lastSpeed = car.v;
      if (car.knocked) {
        // The contact solver owns the body until it comes to rest.
        car.v = 0;
        continue;
      }
      if (car.rejoin) rejoin(car);
      if (car.root.userData.fire) car.wreck = true;
      if (car.wreck) car.v = 0;
      else step(car, dt, obstacles, sirens);
    }
  }

  /** Hands over the body where it stands. The entry goes on with `body`. */
  function takeover(car: StreetCar, body?: Vehicle) {
    const stolen = car.root;
    delete stolen.userData.streetMover;
    delete stolen.userData.waiting;
    car.root = body ?? make(0, 0, 0, car.small);
    car.root.userData.streetMover = true;
    car.half = car.root.userData.half!;
    retire(car);
    return stolen;
  }
  /** Clear the streets; the next update fills them as on arrival. */
  function reset() {
    for (const car of traffic) retire(car);
    before = null;
  }
  return { traffic, resize, update, takeover, reset };
}
