// Traffic on the open world's streets. A small pool of vehicles lives within
// sight of the player and is recycled as they move, so the cost is the same
// in Colaba and in Borivali.
//
// createStreetTraffic(open, make, opts) -> { traffic, update, takeover, reset }
//   open    createOpenWorld() result
//   make    (x, z, yaw, small) => Object3D (main.ts vehicle())
//   traffic entries match traffic.ts, including the
//   knocked / rejoin / wreck hand-over with physics/solver.ts
//
// Vehicles keep left. Each one steers toward a point a little way ahead on
// its lane, which rounds the corners where one street leads into the next.
// They wait at red lights, and behind whoever is waiting there.
import { localStreet } from "../world/open/streets.ts";
import { extraLength } from "./fleet.ts";
import { repair } from "./damage.ts";
import type { Heading, MakeVehicle, StreetCar } from "../types/traffic.ts";
import type { OpenWorld, Streets } from "../types/open-world.ts";
import type { Signal, Street, StreetPoint } from "../types/streets.ts";
import type { Vehicle, XZ } from "../types/vehicles.ts";
import type { Object3D, Vector3 } from "three";

/** Something to stop for: a vehicle, or the player on foot. */
type Obstacle = Pick<Vehicle, "position"> & Partial<Pick<Vehicle, "userData">>;

const SPAWN = [85, 230]; // m from the player that vehicles appear at
const GONE = 290; // m at which they are recycled
const AHEAD = 70; // m nearest spawn in the direction the player looks
const PATIENCE = 5; // s blocked by another mover before easing past it
const LINE = 2.6; // m from a car's middle to the stop line, at rest
const BRAKING = 3.2; // m/s², for a light that changes
const CRUISE = [9, 12, 17]; // m/s by street class
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Lane offset from the centre line, positive to the right of travel. */
export function laneOffset(street: Street, fast: boolean) {
  // One lane each way over a flyover, two on either side of one.
  if (street.deck) return -street.half * 0.5;
  if (street.core)
    return -(fast ? street.core + 1.8 : Math.max(street.half - 2, street.core));
  if (localStreet(street))
    return -(fast && street.half > 7 ? 1.85 : street.half - 3.65);
  return -(fast && street.half > 7 ? street.half * 0.3 : street.half * 0.68);
}

/** Whether a street stops at its far end, as the ones into Fort do. */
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
      const p = streets.along(next, dir > 0 ? 4 : next.length - 4),
        dot = dir * (p.dx * heading.x + p.dz * heading.z);
      if (dot < -0.8) continue;
      // Most of those going on take the flyover.
      const weight =
        (1.15 + dot) ** 2 * (1 + next.class) * (next.deck ? 1.6 : 1);
      total += weight;
      options.push([weight, { street: next, dir }]);
    }
  }
  roll *= total;
  for (const [weight, option] of options)
    if ((roll -= weight) < 0) return option;
  return null;
}

export function createStreetTraffic(
  open: Pick<OpenWorld, "streets" | "covers" | "height" | "streamer"> &
    Partial<Pick<OpenWorld, "signals">>,
  make: MakeVehicle,
  {
    count = 26,
    seed = 11,
    patrols = 0,
    patrol,
  }: {
    count?: number;
    seed?: number;
    /** How many of them are the police, on their rounds. */
    patrols?: number;
    patrol?: () => Vehicle;
  } = {},
) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const { streets, signals } = open;
  const traffic: StreetCar[] = [],
    p = {} as StreetPoint,
    q = {} as StreetPoint;

  for (let i = 0; i < count; i++) {
    const police = !!patrol && i % 3 === 2 && Math.floor(i / 3) < patrols,
      small = i % 3 === 1;
    const root = police ? patrol() : make(0, 0, 0, small);
    root.visible = false;
    root.position.y = -1000;
    traffic.push({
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
    });
  }

  function retire(car: StreetCar) {
    car.live = car.knocked = car.rejoin = car.wreck = false;
    car.v = car.lastSpeed = car.blocked = 0;
    car.next = null;
    delete car.root.userData.waiting;
    car.root.visible = false;
    car.root.position.y = -1000;
  }

  function settle(car: StreetCar) {
    const { root } = car,
      yaw = root.rotation.y,
      base = root.userData.wheelbase ?? 2.6,
      dx = (-Math.sin(yaw) * base) / 2,
      dz = (-Math.cos(yaw) * base) / 2,
      { x, y, z } = root.position,
      front = open.height(x + dx, z + dz, y),
      back = open.height(x - dx, z - dz, y);
    root.position.y = (front + back) / 2 + 0.015;
    root.rotation.order = "YXZ";
    root.rotation.x = Math.atan2(front - back, base);
  }

  function spawn(car: StreetCar, pos: XZ, look: XZ, near: boolean) {
    // Try a few points on the streets around the player.
    for (let tries = 0; tries < 6; tries++) {
      const angle = rand() * Math.PI * 2,
        reach = near
          ? 25 + rand() * 200
          : SPAWN[0] + rand() * (SPAWN[1] - SPAWN[0]),
        x = pos.x + Math.sin(angle) * reach,
        z = pos.z + Math.cos(angle) * reach;
      let found = null as { street: Street; s: number } | null;
      streets.query(x, z, (street, _d, _y, at) => {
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
      streets.along(street, at, p);
      const off = laneOffset(street, car.fast) * dir,
        sx = p.x - p.dz * off,
        sz = p.z + p.dx * off;
      const ahead = (sx - pos.x) * look.x + (sz - pos.z) * look.z;
      if (!open.covers(sx, sz) || !open.streamer.tileAt(sx, sz)?.ready)
        continue;
      if (!near && ahead > AHEAD && Math.hypot(sx - pos.x, sz - pos.z) < 170)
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
    if (left < reach) {
      streets.along(street, dir > 0 ? street.length : 0, q);
      car.next ??= chooseExit(
        streets,
        street,
        dir > 0 ? street.b : street.a,
        { x: q.dx * dir, z: q.dz * dir },
        rand(),
      );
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
    const off =
        (giveWay && !localStreet(onto)
          ? -onto.half * 0.8
          : laneOffset(onto, !giveWay && car.fast)) * way,
      tx = p.x - p.dz * off,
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
        Math.min(cruise, corner, (gap - 7) * 0.9, Math.sqrt(2 * BRAKING * red)),
      );
    car.v +=
      Math.sign(target - car.v) *
      Math.min(Math.abs(target - car.v), (target < car.v ? 9 : 2.6) * dt);
    root.rotation.y += turn * Math.min(1, (car.v / 4.5) * dt * 2.2);
    const move = car.v * dt;
    root.position.x -= Math.sin(root.rotation.y) * move;
    root.position.z -= Math.cos(root.rotation.y) * move;
    car.s += dir * move;
    if (car.s < 0 || car.s > street.length) {
      const over = car.s < 0 ? -car.s : car.s - street.length,
        next = car.next;
      car.next = null;
      if (!next) return retire(car);
      car.street = next.street;
      car.dir = next.dir;
      car.s = next.dir > 0 ? over : next.street.length - over;
    }
    if (!open.covers(root.position.x, root.position.z)) return retire(car);
    settle(car);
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
      streets.query(x, z, (street, d, _y, at) => {
        if (!found || d < found.d) found = { street, d, s: at };
      });
    if (
      !found ||
      found.d > found.street.half ||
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
    car.next = null;
  }

  for (const car of traffic) car.root.userData.streetMover = true;
  let idle = true;
  /**
   * @param others parked cars, police vans and the player's car
   * @param look unit view direction, to spawn out of sight
   * @param sirens patrol vehicles to make way for
   */
  function update(
    dt: number,
    pos: Vector3,
    others: Object3D[],
    look: XZ,
    sirens: Object3D[] = [],
  ) {
    dt = Math.min(dt, 0.1);
    // Nothing to do while the player is well inside the hand-built city.
    const here = open.covers(pos.x, pos.z);
    if (!here && idle) return;
    const arriving = here && idle;
    idle = !here && !traffic.some((c) => c.live);
    const obstacles: Obstacle[] = [{ position: pos }];
    for (const c of traffic) if (c.live) obstacles.push(c.root);
    for (const o of others)
      if (
        Math.abs(o.position.x - pos.x) < GONE &&
        Math.abs(o.position.z - pos.z) < GONE
      )
        obstacles.push(o);
    let spawned = 0;
    for (const car of traffic) {
      if (!car.live) {
        if (here && (arriving || spawned < 1)) {
          spawned++;
          spawn(car, pos, look, arriving);
        }
        continue;
      }
      const { x, z } = car.root.position;
      if (Math.hypot(x - pos.x, z - pos.z) > GONE) {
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
    idle = true;
  }
  return { traffic, update, takeover, reset };
}
