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
// Vehicles keep left, and that is about all they agree on. Nobody follows the
// painted lanes: each driver takes whatever line across their half of the road
// gets them on fastest (pickLine), with as much room as their vehicle needs and
// little more. So cars straddle the markings and run two or three abreast,
// two-wheelers go between them and up to the front of a queue, and the bold
// pull out over the middle of the road to overtake when nobody is coming.
//
// Each one steers toward a point a little way ahead on its line, which rounds
// the corners where one street leads into the next. They do wait at red lights,
// and behind whoever is waiting there.
//
// They brake for people on foot and go round those who stand in the road. Who
// cannot get round the player sits there honking (gameplay/city-audio.ts) until
// their patience, different every time, runs out, and then drives on anyway.
//
// Nothing here moves a vehicle into another one (hits). Those who meet at an
// angle slip past along each other's side, and if they lock up, whoever loses
// patience first backs out, once the ones behind have made room (giveGround).
// It seldom comes to that, as nobody drives onto a junction that others are
// crossing or that they could not leave again (giveWayAt).
import { distanceOut } from "../world/open/geo.ts";
import { FILL, PARAPET, localStreet } from "../world/open/streets.ts";
import { DROP, PLINTH } from "../world/open/decks.ts";
import { footprint } from "./fleet.ts";
import { repair } from "./damage.ts";
import { settleOn } from "./suspension.ts";
import { breakerPace } from "../world/road-bumps.ts";
import { segmentDistance } from "./collisions.ts";
import { vehicleSight } from "./far-vehicle.ts";
import { lowDetail } from "../render/culling.ts";
import type { Crossings, Gate } from "../world/open/level-crossings.ts";
import type { Density } from "../render/graphics.ts";
import type {
  Band,
  Crossing,
  Heading,
  MakeVehicle,
  StreetCar,
} from "../types/traffic.ts";
import type { OpenWorld, Streets } from "../types/open-world.ts";
import type { Signal, Street, StreetPoint } from "../types/streets.ts";
import type { Point, Vehicle, XZ } from "../types/vehicles.ts";
import type { Object3D, Vector3 } from "three";

/** Something to stop for or steer round, as it is at the start of a step. */
interface Body extends Point {
  /** What takes up road there. Null for people on foot. */
  root: Vehicle | null;
  /** The way it faces. */
  fx: number;
  fz: number;
  v: number; // m/s that way
  wide: number; // m, half its width
  long: number; // m, half its length
  car: StreetCar | null;
  /** On foot: to wait for, and to leave room around. */
  person: boolean;
  walks: boolean; // and on the move
  player: boolean;
}
/** The same as one driver sees it, along their own way and across it. */
interface Seen {
  body: Body;
  ahead: number; // m from middle to middle
  line: number; // m left of the middle of the road
  bound: number; // the same for where it is headed
  wide: number;
  long: number;
  v: number; // m/s their way, negative for who comes toward them
}

const CLEAR = 22; // m around the player that stay free on arrival
const SPAWN = 85; // m from the player that the nearest vehicles appear at
const BEHIND = 230; // m at which the furthest do, unless it is down the road
const SLACK = 40; // m further off at which they are recycled
const VIEW = 0.5; // cosine of the angle to the side that counts as in view
const ROOM = 6; // m between bumpers of those that appear in one line
const TRIES = 14; // places to consider for one vehicle
const AHEAD = 150; // m from the edge of a waterfront that these begin at
const JUMP = 60; // m in one step: not driven but put there
const PATIENCE = 2.5; // s in a deadlock before easing past the next
const HELD = 4; // s at a junction after which others let a driver go first
const LOST = 20; // s stuck after which one goes, if nobody can see it
const TOUCH = 0.04; // m that always stays between two vehicles
const SIGHT = 45; // m that a driver looks ahead
const ASIDE = 0.2; // m left to either side of a vehicle that squeezes through
const CLOSE = 1.2; // m between bumpers at rest, less for a two-wheeler
const APART = 3; // m from anyone on foot, and from what is not traffic
const BERTH = { still: 0.5, walks: 1 }; // m left beside someone on foot
const TEMPER = [5, 25]; // s held up by the player, at least and at most
const CHARGE = 3; // s after that in which the driver stops for nobody
const PARKED = 2.3; // m from the kerb that a row of parked cars takes up
const TURNED = 0.6; // rad from the way of the street: no longer along it
const OVER = 1.4; // m past the usual line that overtaking goes
const BRAKING = 3.2; // m/s², for a light that changes
const CRUISE = [9, 12, 17]; // m/s by street class
const PULL = 45; // m a change of lanes is spread over
const SIGNAL = 30; // m before a junction that a driver signals the turn
const HOLD = 15; // m before and after a ramp that it is over with
const POOL: Record<Density, number> = { low: 110, medium: 170, high: 240 };
/** Vehicles for a density. Where less is in sight, fewer keep it as busy. */
export const trafficCount = (density: Density) =>
  Math.round(POOL[density] * (lowDetail() ? 2 / 3 : 1));
const ON_FOOT = { wide: 0.2, long: 0.2 };
const berth = (body: Body) => (body.walks ? BERTH.walks : BERTH.still);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * How far left of the centre line the middle of a vehicle may be that is `wide`
 * m to either side: clear of the middle of the road, and of the kerb or the
 * cars parked along it.
 */
export function roadBand(street: Street, wide: number): Band {
  const { half, core } = street,
    inner = core ? core + 0.4 : street.span ? 0.9 : street.deck ? 0.3 : 0.15,
    outer = street.deck
      ? 0.4
      : localStreet(street) && !street.fort && !core
        ? PARKED
        : 0.9,
    from = inner + wide,
    to = half - outer - wide;
  return from < to ? [from, to] : [(from + to) / 2, (from + to) / 2];
}

/** Whether the lanes of a street run where those of one in the open do not. */
const split = (street: Street) => street.deck || street.core > 0;

/**
 * The same `at` metres into a street of which the middle is not taken, for who
 * came from the band `from` or is bound for the band `to` of a street that
 * splits round a flyover. Vehicles change over well clear of its ramp, as the
 * walls of that begin right at the junction.
 */
export function easedBand(
  street: Street,
  wide: number,
  at: number,
  from: Band | null,
  to: Band | null,
): Band {
  const own = roadBand(street, wide),
    most = street.half - 1 - wide,
    hold = Math.min(HOLD, street.length / 4),
    pull = Math.min(PULL, street.length - 2 * hold),
    ease = (d: number) => {
      const t = Math.max(0, Math.min(1, (d - hold) / pull));
      return t * t * (3 - 2 * t);
    },
    left = street.length - at,
    edge = (k: 0 | 1) => {
      const start = from ? Math.min(most, from[k]) : own[k],
        end = to ? Math.min(most, to[k]) : own[k];
      // Too short to come back to its own side in between.
      if (from && to && street.length < 2 * (HOLD + PULL))
        return start + (end - start) * ease(at);
      return (
        own[k] +
        (start - own[k]) * (1 - ease(at)) +
        (end - own[k]) * (1 - ease(left))
      );
    };
  return [edge(0), edge(1)];
}

/** Whether a street stops at its far end. */
function blind(streets: Streets, street: Street, dir: number) {
  return streets.ways(dir > 0 ? street.b : street.a).length < 2;
}

/**
 * The street to take from a junction: mostly straight on, never back, and
 * never one that only leads to a dead end, where the car would vanish. One
 * that is `long` takes a side street only if there is nothing else.
 */
export function chooseExit(
  streets: Streets,
  street: Street,
  node: number,
  heading: XZ,
  roll: number,
  long = false,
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
        (1.15 + dot) ** 2 *
        (1 + next.class) *
        (next.deck ? 1.6 : 1) *
        (long && !next.class ? 0.001 : 1);
      total += weight;
      options.push([weight, { street: next, dir, lane: dot > 0.5 }]);
    }
  }
  roll *= total;
  for (const [weight, option] of options)
    if ((roll -= weight) < 0) return option;
  return null;
}

/** Which side a driver signals to go that way: 1 left, -1 right, 0 straight on. */
export function turnInto(
  streets: Streets,
  { street, dir }: Heading,
  heading: XZ,
) {
  const p = streets.along(street, dir > 0 ? 4 : street.length - 4),
    x = p.dx * dir,
    z = p.dz * dir;
  if (x * heading.x + z * heading.z > 0.8) return 0;
  return Math.sign(x * heading.z - z * heading.x);
}

type Box = Pick<Body, "x" | "z" | "fx" | "fz" | "wide" | "long">;
/** m that two boxes on the road overlap by. Negative if they are apart. */
function overlap(a: Box, b: Box) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    cos = Math.abs(a.fx * b.fx + a.fz * b.fz),
    sin = Math.abs(a.fx * b.fz - a.fz * b.fx);
  // Two boxes are apart if they are so along an axis of either.
  return Math.min(
    a.long + cos * b.long + sin * b.wide - Math.abs(dx * a.fx + dz * a.fz),
    a.wide + cos * b.wide + sin * b.long - Math.abs(dx * a.fz - dz * a.fx),
    b.long + cos * a.long + sin * a.wide - Math.abs(dx * b.fx + dz * b.fz),
    b.wide + cos * a.wide + sin * a.long - Math.abs(dx * b.fz - dz * b.fx),
  );
}
const boxOf = (root: Vehicle): Box => ({
  x: root.position.x,
  z: root.position.z,
  fx: -Math.sin(root.rotation.y),
  fz: -Math.cos(root.rotation.y),
  ...footprint(root),
});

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
    gates,
  }: {
    count?: number;
    /** Of the level crossings. */
    gates?: Pick<Crossings, "ahead">;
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
      // Three in five are autos and two-wheelers.
      small = !police && [1, 3, 4].includes(i % 5);
    const root = police ? patrol() : make(0, 0, 0, small);
    root.visible = false;
    root.position.y = -1000;
    root.userData.streetMover = true;
    const car: StreetCar = {
      root,
      small,
      police,
      street: null!,
      dir: 1,
      s: 0,
      v: 0,
      lastSpeed: 0,
      half: root.userData.half!,
      line: 0,
      aim: 0,
      along: 0,
      across: 0,
      skew: 0,
      whim: rand(),
      think: rand(),
      back: 0,
      asked: 0,
      wait: 0,
      held: 0,
      stuck: 0,
      behind: null,
      against: null,
      crossing: null,
      next: null,
      turns: 0,
      from: null,
      was: null,
      temper: 0,
      charge: 0,
      bold: !police && rand() < 0.5,
      live: false,
      knocked: false,
      rejoin: false,
      wreck: false,
      blocked: 0,
      // A patrol takes its time, and nobody else agrees on a speed. Those on
      // two wheels are in the greatest hurry.
      pace: police
        ? 0.72
        : (root.userData.bike ? 0.95 : 0.7) + rand() * (small ? 0.35 : 0.5),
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
    car.v = car.lastSpeed = car.blocked = car.back = 0;
    car.temper = car.charge = 0;
    car.next = car.from = car.was = car.behind = car.against = null;
    car.crossing = null;
    car.held = car.asked = car.stuck = car.wait = 0;
    delete car.root.userData.waiting;
    car.turns = car.root.userData.signal = 0;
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
      // The main roads carry the most.
      if (!found || rand() > 0.5 + 0.25 * found.street.class) continue;
      const { street } = found;
      if (car.root.userData.bus && !street.class) continue;
      const way = rand() < 0.5 ? 1 : -1,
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
      const { wide, long } = footprint(car.root),
        [from, to] = roadBand(street, wide),
        line = from + (to - from) * rand(),
        off = -line * dir,
        sx = p.x - p.dz * off,
        sz = p.z + p.dx * off;
      const away = Math.hypot(sx - pos.x, sz - pos.z);
      if (!served(sx, sz) || !ready(sx, sz)) continue;
      if (away < CLEAR) continue;
      if (
        !near &&
        (watched(sx, p.y, sz, pos, look) ||
          (away > BEHIND && !inView(sx, sz, pos, look)))
      )
        continue;
      const spot: Box = {
        x: sx,
        z: sz,
        fx: p.dx * dir,
        fz: p.dz * dir,
        wide: wide + 2 * ASIDE,
        long: long + ROOM,
      };
      const taken = (root: Vehicle) =>
        Math.abs(root.position.y - p.y) < 4 && overlap(spot, boxOf(root)) > 0;
      if (
        traffic.some((o) => o.live && taken(o.root)) ||
        bodies.some((o) => o.root && !o.car && taken(o.root))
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
        back: 0,
        temper: 0,
        charge: 0,
        line,
        aim: line,
        along: at,
        across: line,
        skew: 0,
        wreck: false,
        next: null,
        turns: 0,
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

  const bodies: Body[] = [],
    seen: Seen[] = [],
    /** Vehicles that the one being moved might touch in this step. */
    near: Body[] = [];
  let met = 0,
    driven: Object3D | null = null; // the player's car, with them in it

  function addBody(root: Vehicle, car: StreetCar | null) {
    const { x, y, z } = root.position,
      { half, physics } = root.userData,
      yaw = root.rotation.y;
    bodies.push({
      root,
      x,
      y,
      z,
      fx: -Math.sin(yaw),
      fz: -Math.cos(yaw),
      v: car ? (car.knocked || car.wreck ? 0 : car.v) : (physics?.speed ?? 0),
      ...(half === undefined ? ON_FOOT : footprint(root)),
      car,
      person: half === undefined,
      walks: false,
      player: false,
    });
  }

  /** Fills `seen` with what is around a car and within its sight ahead. */
  function survey(car: StreetCar) {
    const { root, street, dir } = car,
      { x, y, z } = root.position,
      straight = Math.abs(car.skew) < TURNED,
      // Along the street, or where it is headed in the middle of a turn.
      yaw = root.rotation.y + (straight ? car.skew : 0),
      fx = -Math.sin(yaw),
      fz = -Math.cos(yaw),
      left = dir > 0 ? street.length - car.along : car.along;
    const reach = footprint(root).long + 3;
    met = near.length = 0;
    for (const body of bodies) {
      const dx = body.x - x,
        dz = body.z - z;
      if (
        Math.abs(dx) > SIGHT ||
        Math.abs(dz) > SIGHT ||
        Math.abs(body.y - y) > 4 ||
        body.car === car
      )
        continue;
      const o = body.car;
      // Crashes with the player and with what slides about are the solver's.
      if (
        body.root &&
        body.root !== driven &&
        !o?.knocked &&
        Math.abs(dx) < reach + body.long &&
        Math.abs(dz) < reach + body.long
      )
        near.push(body);
      let ahead = dx * fx + dz * fz,
        line = car.across + dx * fz - dz * fx,
        cos = fx * body.fx + fz * body.fz,
        sin = fx * body.fz - fz * body.fx,
        bound = line;
      // Those on the same road are as far along it and across it as they are,
      // round any bend.
      if (
        o &&
        straight &&
        Math.abs(o.skew) < TURNED &&
        !o.knocked &&
        !o.wreck
      ) {
        const on = car.next;
        let same = 0;
        if (o.street === street) {
          ahead = (o.along - car.along) * dir;
          same = o.dir * dir;
        } else if (on?.lane && o.street === on.street) {
          ahead = left + (on.dir > 0 ? o.along : o.street.length - o.along);
          same = o.dir * on.dir;
        }
        if (same) {
          line = o.across * same;
          bound = o.aim * same;
          cos = Math.cos(o.skew) * same;
          sin = Math.sin(o.skew);
        }
      }
      if (ahead > SIGHT || ahead < -12) continue;
      const it = (seen[met++] ??= {} as Seen);
      it.body = body;
      it.ahead = ahead;
      it.line = line;
      it.bound = bound;
      it.v = body.v * cos;
      it.wide = Math.abs(cos) * body.wide + Math.abs(sin) * body.long;
      it.long = Math.abs(cos) * body.long + Math.abs(sin) * body.wide;
    }
  }

  /** Whether what is right ahead of a car will never move by itself. */
  function dead() {
    for (let i = 0; i < met; i++) {
      const { body, ahead } = seen[i];
      if (
        (body.car ? body.car.wreck : !body.person && Math.abs(body.v) < 0.3) &&
        ahead > 0 &&
        ahead < 15
      )
        return true;
    }
    return false;
  }

  /** Whether someone just stands there in the road ahead. */
  function standing() {
    for (let i = 0; i < met; i++) {
      const { body, ahead } = seen[i];
      if (body.person && !body.walks && ahead > 0) return true;
    }
    return false;
  }

  /**
   * The line across the road that gets a driver on fastest, to within what the
   * change is worth: past a slow one, through a gap that is wide enough or into
   * the shortest row at a light.
   */
  function pickLine(car: StreetCar, [from, to]: Band, cruise: number) {
    const { wide, long } = footprint(car.root),
      // Over the middle of the road only where there is time to come back, or
      // to get past something that will never move. Those who are over it take
      // their time to come back.
      round = car.blocked > 2 && !car.street.core && dead(),
      over =
        !split(car.street) &&
        !car.was &&
        localStreet(car.street) &&
        (car.blocked > 2 ||
          standing() ||
          (car.bold && Math.min(car.s, car.street.length - car.s) > 25)),
      out = round
        ? -to
        : over
          ? from - OVER
          : Math.max(from - OVER, Math.min(from, car.aim)),
      wish = from + (to - from) * car.whim;
    const worth = (line: number) => {
      let pace = cruise;
      for (let i = 0; i < met; i++) {
        const o = seen[i];
        const need =
            wide + o.wide + (o.body.person ? berth(o.body) + 0.1 : ASIDE),
          off = Math.max(
            Math.min(o.line, o.bound) - line,
            line - Math.max(o.line, o.bound),
            0,
          ),
          room = Math.abs(o.ahead) - long - o.long;
        if (room < (o.ahead < 0 ? 0.4 + Math.max(0, o.v - car.v) : 0.4)) {
          // Alongside, or about to be: no way past it, nor any closer to it.
          const side = Math.sign(o.line - car.across);
          // Nor is it beside who has come up right behind.
          if (o.ahead < 0 && Math.abs(o.line - car.across) < need / 2) continue;
          if (off < need && off < Math.abs(o.line - car.across)) return -1e3;
          if ((o.line - line) * side < 0) return -1e3;
          if (o.ahead > 0 && off < need)
            pace = Math.min(pace, Math.max(0, o.v));
        } else if (o.ahead > 0 && off < need) {
          if (o.v < -0.5) {
            if (room < 12 + (car.v - o.v) * 3) return -1e3;
          } else pace = Math.min(pace, Math.max(0, o.v) + room * 0.22);
        }
      }
      return (
        pace -
        0.25 * Math.abs(line - wish) -
        0.35 * Math.abs(line - car.across) -
        (line < from ? 1 + from - line : 0)
      );
    };
    let best = Math.max(out, Math.min(to, car.aim)),
      most = worth(best) + 0.3;
    const steps = Math.ceil((to - out) / 0.6);
    for (let k = -1; k <= steps; k++) {
      const line = k < 0 ? wish : out + ((to - out) * k) / Math.max(1, steps),
        value = worth(line);
      if (value > most) [best, most] = [line, value];
    }
    return best;
  }

  const between = [0, 0]; // from and to where nobody is beside the last one
  /**
   * How fast it may go for who is ahead, what that is, and whether it would
   * run someone over. Sets `between`.
   */
  function follow(car: StreetCar) {
    const { wide, long } = footprint(car.root),
      low = Math.min(car.across, car.line),
      high = Math.max(car.across, car.line),
      close = car.root.userData.bike ? CLOSE / 2 : CLOSE;
    let pace = Infinity,
      room = Infinity,
      lead = null as Seen | null,
      afoot = false;
    between[0] = -Infinity;
    between[1] = Infinity;
    for (let i = 0; i < met; i++) {
      const o = seen[i],
        off = Math.max(low - o.line, o.line - high, 0),
        clear = off - wide - o.wide;
      if (clear > 1.2) continue;
      if (o.body.player && car.charge) continue;
      const gap = o.ahead - long - o.long;
      // Nobody moves over onto who is beside them.
      if (Math.abs(o.ahead) < long + o.long + 0.3 && !o.body.person) {
        const need = wide + o.wide + ASIDE / 2;
        if (o.line > car.across)
          between[1] = Math.min(between[1], o.line - need);
        else between[0] = Math.max(between[0], o.line + need);
      }
      // Between others it is only so much faster than they are.
      if (o.body.car && clear > 0 && Math.abs(o.ahead) < long + o.long + 1) {
        if (clear < 0.7 && o.v > -0.5 && !car.charge)
          pace = Math.min(pace, Math.max(0, o.v) + 2.5 + 6 * clear);
        continue;
      }
      if (o.ahead <= 0) continue;
      if (clear > (o.body.person ? berth(o.body) : ASIDE / 2)) {
        // Past someone's elbow, but not at full speed.
        if (o.body.person && gap < 8) pace = Math.min(pace, 2 + 6 * clear);
        continue;
      }
      const free = (o.v < -0.5 ? gap / 2 : gap) - (o.body.car ? close : APART),
        most =
          Math.max(0, o.v) +
          (free > 0 ? Math.min(free * 1.2, Math.sqrt(10 * free)) : -2);
      if (most < pace) pace = most;
      afoot ||= o.body.person && gap < APART + 2;
      if (gap < room) {
        room = gap;
        lead = o;
      }
    }
    return { pace: Math.max(0, pace), room, lead, afoot };
  }

  /** Whether a car may nose forward as it stands without touching anything. */
  function mayCreep(car: StreetCar) {
    const it = boxOf(car.root);
    it.x += it.fx * 0.4;
    it.z += it.fz * 0.4;
    for (let i = 0; i < met; i++) {
      const { body } = seen[i],
        pad = body.walks ? 1.2 : body.person ? 0.4 : 0.1;
      if ((body.x - it.x) * it.fx + (body.z - it.z) * it.fz < 0) continue;
      if (overlap(it, body) > -pad) return false;
    }
    return true;
  }

  /**
   * Who a car that stood at `was` has driven into, or further into if it was
   * in them already.
   */
  function hits(car: StreetCar, was: Box) {
    if (!near.length) return null;
    const now = boxOf(car.root);
    for (const body of near) {
      const { root, y } = body;
      // Some have moved since the step began.
      const at = root!.position,
        reach = now.long + now.wide + body.long + body.wide;
      if (
        Math.abs(at.y - y) > 4 ||
        Math.abs(at.x - now.x) > reach ||
        Math.abs(at.z - now.z) > reach
      )
        continue;
      const other = boxOf(root!),
        deep = overlap(now, other) + TOUCH;
      if (deep > 0 && deep > overlap(was, other) + TOUCH + 1e-6) return body;
    }
    return null;
  }

  /** Whether the end that a car moves with is on the asphalt. */
  function onRoad({ root }: StreetCar, move: number) {
    const reach = footprint(root).long * Math.sign(move);
    let on = false;
    streets.roads(
      root.position.x - Math.sin(root.rotation.y) * reach,
      root.position.z - Math.cos(root.rotation.y) * reach,
      (street, d) => {
        on ||= d < street.half;
      },
    );
    return on;
  }

  /** Whether a car waits for one that waits, in the end, for this one. */
  function deadlocked(car: StreetCar) {
    let o = car.behind;
    for (let i = 0; o && i < 12; i++) {
      if (o === car) return true;
      o = o.blocked > 0.5 ? o.behind : null;
    }
    return false;
  }

  /** Who is close behind a car, if anyone. */
  function backedBy(car: StreetCar) {
    const { wide, long } = footprint(car.root);
    for (let i = 0; i < met; i++) {
      const o = seen[i];
      if (
        o.ahead < 0 &&
        -o.ahead < long + o.long + 1 &&
        Math.abs(o.line - car.across) < wide + o.wide
      )
        return o.body;
    }
    return null;
  }

  /** Back up, or have whoever is in the way of that do so first. */
  function giveGround(car: StreetCar) {
    const body = backedBy(car);
    if (!body) car.back ||= 2.5;
    else if (body.car && !body.car.wreck) body.car.asked = 1;
  }

  /** Who is on their way across each junction. */
  const crossings = new Map<number, StreetCar[]>(),
    mouths = new Map<number, number>();
  /** m from the middle of a junction to where it begins. */
  function mouth(node: number) {
    let edge = mouths.get(node);
    if (edge === undefined) {
      edge = Math.max(...streets.ways(node).map((street) => street.half)) + 1;
      mouths.set(node, edge);
    }
    return edge;
  }

  /** The way a car takes across the junction ahead. */
  function course(car: StreetCar, node: number, edge: number): Crossing {
    const { street, dir, line } = car,
      next = car.next!,
      cross = { node, held: false } as Crossing;
    streets.along(street, dir > 0 ? street.length - edge : edge, q);
    cross.dx = q.dx * dir;
    cross.dz = q.dz * dir;
    cross.ax = q.x + cross.dz * line;
    cross.az = q.z - cross.dx * line;
    const to = next.street;
    streets.along(to, next.dir > 0 ? edge : to.length - edge, q);
    cross.bx = q.x + q.dz * next.dir * line;
    cross.bz = q.z - q.dx * next.dir * line;
    return cross;
  }

  /** Whether two ways across a junction get in each other's. */
  function crosses(car: StreetCar, one: Crossing, o: StreetCar, two: Crossing) {
    // Side by side, they mind each other as on any street.
    if (one.dx * two.dx + one.dz * two.dz > 0.8) return false;
    return (
      segmentDistance(
        one.ax,
        one.az,
        one.bx,
        one.bz,
        two.ax,
        two.az,
        two.bx,
        two.bz,
      ) <
      footprint(car.root).wide + footprint(o.root).wide + ASIDE
    );
  }

  /** Whether there is room for a car beyond the junction ahead. */
  function exitFree(car: StreetCar, edge: number) {
    const { street, dir } = car.next!,
      { wide, long } = footprint(car.root);
    return !traffic.some((o) => {
      if (!o.live || o === car || o.street !== street || o.dir !== dir)
        return false;
      const other = footprint(o.root),
        at = dir > 0 ? o.along : street.length - o.along;
      return (
        o.v < 1 &&
        at - other.long < edge + 2 * long + CLOSE &&
        Math.abs(o.across - car.line) < wide + other.wide
      );
    });
  }

  /**
   * Metres to the mouth of a junction that a car must wait at, or Infinity.
   * Nobody drives onto one that they cannot leave, nor into the way of who is
   * on it, unless nobody will let them.
   */
  function giveWayAt(car: StreetCar, left: number, dt: number) {
    const node = car.dir > 0 ? car.street.b : car.street.a;
    if (!car.next || streets.ways(node).length < 3) return Infinity;
    if (car.crossing?.node === node && !car.crossing.held) return Infinity;
    const edge = mouth(node),
      room = left - footprint(car.root).long - edge;
    if (room > 3 + car.v ** 2 / (2 * BRAKING) + car.v * 0.3) return Infinity;
    const cross = course(car, node, edge),
      there = crossings.get(node) ?? [];
    // Too far in, or too fast, to wait at the line.
    const late = room < -1 || room < car.v ** 2 / 14 - 0.5,
      free = late || exitFree(car, edge);
    if (
      !free ||
      (!late &&
        there.some(
          (o) =>
            o !== car &&
            o.crossing?.node === node &&
            // One that waits there itself only counts once it is its turn, and
            // one that got stuck on it is just something to steer round.
            (o.crossing.held
              ? o.held > HELD && o.held > car.held
              : o.stuck < HELD) &&
            crosses(car, cross, o, o.crossing),
        ))
    ) {
      // It is nobody's turn who could not go anyway.
      if (!free) car.held = 0;
      else if (car.v < 0.5) car.held += dt;
      cross.held = true;
      car.crossing = cross;
      return Math.max(0, room);
    }
    car.held = 0;
    car.crossing = cross;
    crossings.set(node, [...there, car]);
    return Infinity;
  }

  /** Metres to the closed gate of a level crossing, or Infinity. */
  function gateAhead(car: StreetCar) {
    const gate = gates?.ahead(car.street, car.dir, car.s);
    if (!gate) return Infinity;
    const room = (gate.stop - car.s) * car.dir - footprint(car.root).long - 0.4;
    // Too close to stop as it begins to close: on across the rails.
    return room > car.v ** 2 / (2 * BRAKING) - 1.5
      ? Math.max(0, room)
      : Infinity;
  }
  /** Metres to the line of a light it must stop for, or Infinity. */
  function redAhead(car: StreetCar) {
    const light = signals?.ahead(car.street, car.dir);
    if (!light) return Infinity;
    const aspect = signals!.aspect(light),
      left = (light.stop - car.s) * car.dir,
      // Up to the line, and the keen ones a little over it.
      room = left - footprint(car.root).long - 0.5 + (car.bold ? 0.8 : 0);
    // Already over the line, or too close to stop at amber.
    if (aspect === 2 || left < 0) return Infinity;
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
    // No more to the side than it moves, whichever way that is.
    move = Math.abs(move);
    by = Math.max(-move, Math.min(move, by)) * 0.6 * way;
    at.x -= dz * by;
    at.z += dx * by;
  }

  /** Notes where a car really is on its street, given the middle of that at `s`. */
  function place(car: StreetCar, s: number, { x, z, dx, dz }: StreetPoint) {
    const { position, rotation } = car.root,
      fx = -Math.sin(rotation.y),
      fz = -Math.cos(rotation.y);
    car.along = s + (position.x - x) * dx + (position.z - z) * dz;
    car.across = ((position.x - x) * dz - (position.z - z) * dx) * car.dir;
    car.skew = Math.atan2(
      (dx * fz - dz * fx) * car.dir,
      (dx * fx + dz * fz) * car.dir,
    );
  }

  function step(
    car: StreetCar,
    dt: number,
    sirens: Object3D[],
    spare: boolean,
  ) {
    const { root, street, dir } = car,
      { bike } = root.userData,
      { wide } = footprint(root);
    car.charge = Math.max(0, car.charge - dt);
    survey(car);
    let { pace, room, lead, afoot } = follow(car);
    const barred = gateAhead(car),
      red = Math.min(barred, redAhead(car));
    // Nobody eases past a queue at a light while it is red. It passes back
    // which light: two that merge into one row would wait for each other.
    const waiting = (lead?.body.car?.root.userData.waiting ?? null) as
      | Signal
      | Gate["crossing"]
      | null;
    const holds = (w: NonNullable<typeof waiting>) =>
      "closed" in w ? w.closed : signals!.aspect(w) !== 2;
    const light =
      barred < 9
        ? gates!.ahead(street, dir, car.s)!.crossing
        : red < 9
          ? signals!.ahead(street, dir)
          : waiting && room < 8 && holds(waiting)
            ? waiting
            : null;
    const queued = !!light;
    root.userData.waiting = car.v < 2 ? light : null;
    car.stuck = queued || Math.abs(car.v) > 0.3 ? 0 : car.stuck + dt;
    if (queued) car.blocked = 0;
    else if (car.v < 0.4 && (car.against || room < APART + 0.5))
      car.blocked += dt;
    else if (room > 5) car.blocked = 0;
    // How long a driver puts up with the player in the way is anyone's guess.
    // Nobody minds at a red light.
    if (!lead?.body.player) {
      if (room > 5) car.temper = 0;
    } else if (!queued && !car.police && car.v < 0.4 && room < APART + 1) {
      car.temper ||= TEMPER[0] + rand() * (TEMPER[1] - TEMPER[0]);
      if (!spare && (car.temper -= dt) <= 0) {
        car.temper = 0;
        car.charge = CHARGE;
        car.wait = 0;
        car.aim = car.line = lead.line;
        car.back = 0;
        ({ pace, room, lead, afoot } = follow(car));
      }
    }
    // Out from behind what does not move, and past someone who stands there if
    // there is room beside them. It may take backing up first.
    const { blocked } = car;
    if (
      blocked > 1 &&
      pace < 1.2 &&
      lead &&
      (!lead.body.person ||
        (!lead.body.walks &&
          Math.abs(car.aim - lead.line) > wide + lead.wide + BERTH.still))
    ) {
      if (!car.back && mayCreep(car)) pace = 1.2;
      else if (!lead.body.car || lead.body.car.wreck) {
        // Not back over the junction it came from.
        if (blocked > 2 && Math.min(car.s, street.length - car.s) > 8)
          giveGround(car);
      }
    }
    if (car.asked) {
      car.asked = Math.max(0, car.asked - dt);
      giveGround(car);
    }
    if (car.back) {
      car.back = Math.max(0, car.back - dt);
      if (backedBy(car)) car.back = 0;
      // Let the others sort themselves out before trying again.
      if (!car.back && car.v < 0) car.wait = 1.5 + 2 * rand();
    } else car.wait = Math.max(0, car.wait - dt);
    // Each waits for the next and the last for the first: whoever runs out of
    // patience goes. Nobody else does, as the way will clear by itself.
    car.behind = car.back ? null : (car.against ?? lead?.body.car ?? null);
    if (car.behind && !afoot) {
      const locked = car.behind.wreck || deadlocked(car);
      if (blocked > (locked ? PATIENCE : 4 * PATIENCE) * car.pace) {
        // As near as they can get, and if that is no use, out of the way.
        pace = Math.max(pace, 3);
        if (car.against && locked && blocked > 1.6 * PATIENCE * car.pace)
          giveGround(car);
      }
    }
    if (car.wait) pace = 0;
    const reach = (bike || car.blocked > 1 ? 3.5 : 5) + car.v * 0.55;
    // The point to steer for may already be on the next street.
    let onto = street,
      way = dir,
      at = car.s + dir * reach;
    const left = dir > 0 ? street.length - car.s : car.s;
    if (left < Math.max(reach, HOLD + PULL + 30)) {
      if (!car.next) {
        const node = dir > 0 ? street.b : street.a;
        streets.along(street, dir > 0 ? street.length : 0, q);
        const heading = { x: q.dx * dir, z: q.dz * dir };
        car.next = chooseExit(
          streets,
          street,
          node,
          heading,
          rand(),
          root.userData.bus,
        );
        car.turns =
          car.next && streets.ways(node).length > 2
            ? turnInto(streets, car.next, heading)
            : 0;
      }
    }
    // Signal in good time, and until the car is round the corner.
    if (car.next && left < SIGNAL) root.userData.signal = car.turns;
    else if (Math.abs(car.skew) < 0.15) root.userData.signal = 0;
    // Who waits at a light has no claim to the junction there.
    if (
      red < Infinity &&
      car.crossing?.node === (dir > 0 ? street.b : street.a)
    )
      car.crossing = null;
    const halt = red < Infinity ? red : giveWayAt(car, left, dt);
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
    // The sides it came from and is bound for, where they are beside a ramp.
    const beside = (next: Street) =>
      split(next) ? roadBand(next, wide) : null;
    const from =
        onto === street && way === dir
          ? (car.from ?? null)
          : car.next!.lane
            ? beside(street)
            : null,
      to = onto === street && car.next?.lane ? beside(car.next.street) : null;
    const band =
        !split(onto) && (from || to)
          ? easedBand(onto, wide, way > 0 ? at : onto.length - at, from, to)
          : roadBand(onto, wide),
      cruise = CRUISE[street.class] * car.pace * (giveWay ? 0.5 : 1);
    car.think -= dt;
    if (car.think <= 0) {
      car.think = 0.25 + rand() * 0.3;
      // Attention wanders, and the car with it.
      if (rand() < 0.04) car.whim = rand();
      // Where the next street begins, everyone goes where they are headed.
      if (left > reach && !from && !to && !car.charge)
        car.aim = pickLine(
          giveWay ? { ...car, whim: 1, bold: false } : car,
          band,
          cruise,
        );
    }
    if (onto !== street || from || to)
      car.aim = Math.max(band[0], Math.min(band[1], car.aim));
    const shift = (bike ? 2.4 : 1.6) * Math.min(1, 0.2 + car.v / 5) * dt;
    car.line += Math.max(-shift, Math.min(shift, car.aim - car.line));
    let line = Math.max(
      Math.min(band[0], car.aim),
      Math.min(Math.max(band[1], car.aim), car.line),
    );
    if (onto === street)
      line =
        between[0] < between[1]
          ? Math.max(between[0], Math.min(between[1], line))
          : (between[0] + between[1]) / 2;
    // Sharper than it has to, or it would be halfway there when it counts.
    if (onto === street && Math.abs(car.skew) < TURNED)
      line += Math.max(-0.7, Math.min(0.7, 0.6 * (line - car.across)));
    // Never into the kerb or what is parked there, whoever pushes.
    line = Math.min(band[1], line);
    const off = -line * way,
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
    const bend = Math.max(0, Math.abs(turn) - 0.1),
      corner = Math.max(
        car.charge ? 8 : 3.2,
        cruise * (1 - Math.min(0.8, bend * 1.6)),
      ),
      target = Math.max(
        0,
        Math.min(
          cruise,
          corner,
          pace,
          Math.sqrt(2 * BRAKING * halt),
          breakerPace(bumps?.breakerAhead(street, car.s, dir) ?? Infinity),
        ),
      );
    const wanted = car.back ? -1.2 : target;
    car.v +=
      Math.sign(wanted - car.v) *
      Math.min(
        Math.abs(wanted - car.v),
        (wanted < car.v ? 9 : car.charge ? 9 : 2.6) * dt,
      );
    // Full lock at a crawl, to get out from behind something, and the other way
    // in reverse.
    const rolls = Math.abs(car.v),
      was = boxOf(root),
      yaw = root.rotation.y;
    let move = car.v * dt;
    const steer = turn * Math.min(1, rolls * (rolls < 2 ? 0.9 : 0.5) * dt),
      most = 0.9 * Math.min(rolls, 1.5) * dt;
    car.against = null;
    // Failing that, straight on or along the side of who is in the way, and
    // else not at all.
    for (const by of [steer, 0, most, -most]) {
      root.rotation.y = yaw + by;
      root.position.x = was.x - Math.sin(root.rotation.y) * move;
      root.position.z = was.z - Math.cos(root.rotation.y) * move;
      // It may be turning in from a side street, or not quite past a ramp.
      if (split(street) || car.was || (car.next && split(car.next.street)))
        skirt(car, move);
      const hit = hits(car, was);
      // Not up onto the footpath to get by, or tail first.
      if (!hit && ((by === steer && move >= 0) || onRoad(car, move))) {
        car.against = null;
        break;
      }
      car.against ??= hit?.car;
      root.rotation.y = yaw;
      root.position.x = was.x;
      root.position.z = was.z;
    }
    if (move && root.position.x === was.x && root.position.z === was.z)
      car.v = move = car.back = 0;
    // The inside of a bend is shorter than its middle and the outside longer.
    // Left to add up, the point to steer for would fall behind the car.
    streets.along(street, car.s + dir * move, q);
    const adrift =
      ((root.position.x - q.x) * q.dx + (root.position.z - q.z) * q.dz) * dir;
    place(car, car.s + dir * move, q);
    car.s +=
      dir * (move + Math.max(0, Math.min(0.5 * Math.abs(move), adrift * 0.2)));
    if (car.s < 0 || car.s > street.length) {
      const over = car.s < 0 ? -car.s : car.s - street.length,
        next = car.next;
      car.next = null;
      if (!next) return retire(car);
      car.was = split(street) ? street : null;
      car.from = car.was && next.lane ? roadBand(street, wide) : null;
      car.street = next.street;
      car.dir = next.dir;
      car.s = next.dir > 0 ? over : next.street.length - over;
      streets.along(car.street, car.s, q);
      place(car, car.s, q);
    }
    if (!served(root.position.x, root.position.z)) return retire(car);
    if (car.crossing && car.crossing.node !== (dir > 0 ? street.b : street.a)) {
      const { a, b, length } = car.street,
        out = car.dir > 0 ? car.s : length - car.s;
      if (
        car.crossing.node !== (car.dir > 0 ? a : b) ||
        out > mouth(car.crossing.node) + footprint(root).long
      )
        car.crossing = null;
    }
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
    place(car, car.s, p);
    const [from, to] = roadBand(car.street, footprint(root).wide);
    car.line = car.across;
    car.aim = Math.max(from, Math.min(to, car.across));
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
   * @param people on foot, to wait for or steer round in the road
   * @param spare the player is in no state to be run over
   */
  function update(
    dt: number,
    pos: Vector3,
    others: Object3D[],
    look: XZ,
    sirens: Object3D[] = [],
    people: (XZ & { vx?: number; vz?: number })[] = [],
    spare = false,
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
    const walked =
      before && !arriving
        ? Math.hypot(pos.x - before.x, pos.z - before.z) / dt
        : 0;
    before = loading || !here ? null : { x: pos.x, z: pos.z };
    bodies.length = 0;
    const onFoot = (
      x: number,
      y: number,
      z: number,
      speed: number,
      player = false,
    ) =>
      bodies.push({
        root: null,
        x,
        y,
        z,
        fx: 0,
        fz: -1,
        v: 0,
        ...ON_FOOT,
        car: null,
        person: true,
        walks: speed > 0.3,
        player,
      });
    for (const c of traffic) if (c.live) addBody(c.root, c);
    for (const o of others)
      if (
        Math.abs(o.position.x - pos.x) < sight + SLACK &&
        Math.abs(o.position.z - pos.z) < sight + SLACK
      )
        addBody(o as Vehicle, null);
    // At the wheel, the player is where their car is.
    driven = others.find((o) => o.position === pos) ?? null;
    const afoot = !driven;
    if (afoot) onFoot(pos.x, pos.y, pos.z, walked, true);
    for (const { x, z, vx = 0, vz = 0 } of people) {
      // The solver counts the player among them.
      if (afoot && Math.hypot(x - pos.x, z - pos.z) < 0.6) continue;
      streets.roads(x, z, (street, d, y) => {
        if (d < street.half) onFoot(x, y, z, Math.hypot(vx, vz));
      });
    }
    crossings.clear();
    for (const c of traffic) {
      if (!c.live || c.knocked || c.wreck || !c.crossing) continue;
      const there = crossings.get(c.crossing.node);
      if (there) there.push(c);
      else crossings.set(c.crossing.node, [c]);
    }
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
        ((i >= count || car.stuck > LOST) && !watched(x, y, z, pos, look))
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
      else step(car, dt, sirens, spare);
    }
  }

  /** Hands over the body where it stands. The entry goes on with `body`. */
  function takeover(car: StreetCar, body?: Vehicle) {
    const stolen = car.root;
    delete stolen.userData.streetMover;
    delete stolen.userData.waiting;
    delete stolen.userData.signal;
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
