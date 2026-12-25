// The railway as the player meets it: getting on and off, seats, tickets, the
// driver's cab, and what a train does to those in its way. It has no scene of
// its own: train-sim.ts moves the trains and train-mesh.ts draws them.
//
//   const railway = createRailway({ ... })
//   turn = railway.step(dt, p)       before the player moves: carries them along
//   railway.follow(p, velocity)      after: did they get on or off?
//   railway.clear(next, r)           true or false on or beside a train, null
//                                    where it has no say
//   railway.floor(x, z, feet)        of a coach over a point, or null
//   railway.strikes(p, r)            what runs into someone there
//   railway.offer(p), .interact(p)   what E would do, and doing it
import {
  CAB,
  FLOOR,
  HALF,
  SEAT_TOP,
  SIDE,
  blocksOutside,
  clearInside,
  fromCoach,
  isMotor,
  isTaken,
  seatsIn,
  strikeInside,
  strikeOutside,
  toCoach,
  within,
  type Seat,
} from "../world/open/coach.ts";
import { createCrossings } from "../world/open/level-crossings.ts";
import { fittings, signalPosts } from "../world/open/station-fittings.ts";
import {
  STEP,
  TRAIN,
  legAt,
  legs,
  project,
} from "../world/open/train-routes.ts";
import { createTrains, type Train } from "../world/open/train-sim.ts";
import type { HeardRailway } from "./train-sound.ts";
import type { Streets } from "../types/open-world.ts";
import type { Point, Vehicle, XZ } from "../types/vehicles.ts";

export const TICKET = 10, // ₹
  FINE = 250;
const CHECKED = 0.3, // how likely a call at a station brings an inspector
  NEAR = 90, // m from the middle of a coach to anybody it matters to
  AHEAD = 150, // m that a driver looks along the track
  LEAP = 4.6; // m/s against the train at which one cannot keep one's feet

export interface Ride {
  train: Train;
  coach: number;
  seat: Seat | null;
  /** At the handles. */
  cab: boolean;
}
export type Offer = "sit" | "stand" | "drive" | "ticket";

interface Options {
  streets: Pick<Streets, "streets" | "along" | "surfaceAt">;
  /** What may be on a crossing: cars, traffic. */
  vehicles: () => Iterable<Vehicle>;
  /** Takes what there is of some rupees, and says how much that was. */
  charge: (amount: number) => number;
  pay: (amount: number) => void;
  say: (text: string, kind: "failed" | "escaped") => void;
  random?: () => number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");

export function createRailway({
  streets,
  vehicles,
  charge,
  pay,
  say,
  random = Math.random,
}: Options) {
  let ride: Ride | null = null,
    ticket = false,
    /** Where the player is, for those who drive. Null if not on foot. */
    walker: Point | null = null,
    /** And what they drive. */
    car: Vehicle | null = null;
  const here = { x: 0, y: 0, z: 0 },
    there = { x: 0, y: 0, z: 0 },
    spot = { x: 0, y: 0, z: 0 },
    way = { x: 0, y: 0, z: 0 };

  // --- What a driver sees ----------------------------------------------------
  const seen = new Map<Train, number>();
  function look() {
    seen.clear();
    const at = walker ?? car?.position;
    if (!at) return;
    for (const train of trains.trains) {
      if (train.driven || train.dwell > 0) continue;
      const { leg } = train,
        nose = train.s + TRAIN / 2;
      legAt(leg, nose, spot);
      if (Math.hypot(spot.x - at.x, spot.z - at.z) > NEAR + AHEAD) continue;
      let least = Infinity;
      const from = Math.floor(nose / STEP),
        to = Math.ceil((nose + AHEAD) / STEP);
      const meet = (q: Point, wide: number) => {
        if (Math.hypot(q.x - spot.x, q.z - spot.z) > AHEAD) return;
        const { s, d } = project(leg, q.x, q.z, from, to);
        if (d > SIDE + wide || s <= nose) return;
        if (
          Math.abs(leg.y[Math.min(leg.n - 1, Math.round(s / STEP))] - q.y) < 3
        )
          least = Math.min(least, s - nose);
      };
      if (walker) meet(walker, 0.6);
      for (const v of vehicles()) if (v.visible) meet(v.position, 1.3);
      if (least < Infinity) seen.set(train, least);
    }
  }

  const trains = createTrains({
    hazard: (train) => seen.get(train) ?? Infinity,
    called(train, off) {
      if (ride?.train !== train) return;
      const { name } = train.leg.stops[train.next];
      if (ride.cab) {
        const miss = Math.abs(off),
          fare = Math.round((40 + 110 * Math.max(0, 1 - miss / 8)) / 5) * 5;
        pay(fare);
        say(
          `${name} · ${miss < 0.75 ? "right on the mark" : miss.toFixed(1) + " m off the mark"} · ${rupees(fare)}`,
          "escaped",
        );
      } else if (!ticket && random() < CHECKED) {
        const paid = charge(FINE);
        // Whoever has been fined may ride on.
        ticket = true;
        say(
          paid
            ? `Travelling without a ticket · fined ${rupees(paid)}`
            : "The ticket inspector lets you off with a warning",
          "failed",
        );
      }
    },
    passed(train, station) {
      if (ride?.train === train && ride.cab)
        say(`Did not stop at ${station}`, "failed");
    },
  });
  const crossings = createCrossings(streets),
    furniture = fittings(),
    signals = signalPosts(
      (x, z) =>
        !streets.surfaceAt(x, z) &&
        crossings.crossings.every((c) => Math.hypot(c.x - x, c.z - z) > 22),
    );

  const CELL = 8, // m
    cellOf = (x: number, z: number) =>
      Math.floor(x / CELL) * 65536 + Math.floor(z / CELL),
    standing = new Map<number, typeof furniture>();
  for (const f of furniture) {
    if (f.kind === "indicator") continue;
    for (const dx of [-1, 0, 1])
      for (const dz of [-1, 0, 1]) {
        const key = cellOf(f.x + dx * CELL, f.z + dz * CELL);
        if (!standing.has(key)) standing.set(key, []);
        standing.get(key)!.push(f);
      }
  }
  /** Every coach near a point, with the point in its own metres. */
  function near(
    p: Point,
    visit: (train: Train, i: number, local: Point) => boolean | void,
  ) {
    for (const train of trains.trains) {
      const mid = train.coaches[1];
      if (
        Math.abs(mid.x - p.x) > NEAR + 20 ||
        Math.abs(mid.z - p.z) > NEAR + 20
      )
        continue;
      for (const [i, c] of train.coaches.entries()) {
        if (Math.abs(c.x - p.x) > 14 || Math.abs(c.z - p.z) > 14) continue;
        if (visit(train, i, toCoach(c, p, there))) return true;
      }
    }
    return false;
  }
  /** Of a coach of a train, in the city. */
  function velocity(train: Train, i: number) {
    const c = train.coaches[i],
      // The last coach faces the other way.
      along = train.v * train.way * (i === train.coaches.length - 1 ? -1 : 1);
    return { x: along * Math.cos(c.yaw), z: -along * Math.sin(c.yaw) };
  }

  let glance = 0;
  function step(dt: number, p: Point, foot: boolean, driving: Vehicle | null) {
    walker = foot && !ride ? p : null;
    car = driving;
    if ((glance -= dt) <= 0) {
      glance = 0.2;
      look();
    }
    let was = 0;
    if (ride) {
      const c = ride.train.coaches[ride.coach];
      was = c.yaw;
      toCoach(c, p, here);
    }
    trains.step(dt);
    crossings.step(dt, trains.trains);
    if (!ride) return 0;
    if (ride.cab && !ride.train.coaches[ride.coach].leads) {
      // The end of the line: the driver walks through to the other cab.
      ride.coach = ride.train.coaches.findIndex((c) => c.leads);
      const c = ride.train.coaches[ride.coach];
      fromCoach(c, { x: CAB.x, y: FLOOR, z: CAB.z }, p);
      say(`Changed ends for ${ride.train.leg.stops.at(-1)!.name}`, "escaped");
      return wrap(c.yaw - was);
    }
    const c = ride.train.coaches[ride.coach];
    fromCoach(c, here, p);
    return wrap(c.yaw - was);
  }

  /**
   * Whether they got on or off since. `v` is how fast they go over what they
   * stand on, and is made to fit what they stand on now.
   */
  function follow(p: Point, v: XZ): "on" | "off" | "thrown" | null {
    let found: Ride | null = null,
      best = Infinity;
    near(p, (train, i, local) => {
      if (within(local) && Math.abs(local.x) < best) {
        best = Math.abs(local.x);
        found = { train, coach: i, seat: null, cab: false };
      }
    });
    const next = found as Ride | null;
    if (ride && next?.train === ride.train) {
      if (!ride.seat && !ride.cab) ride.coach = next.coach;
      return null;
    }
    if (ride) {
      const { x, z } = velocity(ride.train, ride.coach);
      v.x += x;
      v.z += z;
      const fast = ride.train.v > LEAP;
      if (ticket && !ride.train.v) ticket = false;
      ride = null;
      return fast ? "thrown" : "off";
    }
    if (!next) return null;
    const { x, z } = velocity(next.train, next.coach);
    v.x -= x;
    v.z -= z;
    ride = next;
    return "on";
  }

  function clear(p: Point, r: number): boolean | null {
    let said: boolean | null = null;
    near(p, (train, i, local) => {
      if (within(local) && Math.abs(local.x) <= HALF + 0.2) {
        said = clearInside(i, local, Math.min(r, 0.26));
        return true;
      }
      if (blocksOutside(local, r)) said = false;
    });
    if (said !== null) return said;
    for (const f of standing.get(cellOf(p.x, p.z)) ?? [])
      if (
        Math.abs(f.x - p.x) < 2.5 &&
        Math.abs(f.z - p.z) < 2.5 &&
        Math.abs(f.y - p.y) < 1.2
      ) {
        const dx = p.x - f.x,
          dz = p.z - f.z,
          [s, c] = [Math.sin(f.yaw), Math.cos(f.yaw)],
          u = Math.abs(dx * c - dz * s),
          w = Math.abs(dx * s + dz * c),
          [half, deep] =
            f.kind === "machine"
              ? [0.35, 0.28]
              : f.kind === "bench"
                ? [0.8, 0.26]
                : [1.7, 0.1];
        if (p.y < f.y + 0.6 && u < half + r && w < deep + r) return false;
      }
    return null;
  }
  /** For those who only walk by: they keep off a train, and wait at a gate. */
  function free(
    x: number,
    z: number,
    r: number,
    height: (x: number, z: number) => number,
  ) {
    const c = crossings.nearest(x, z, 16);
    if (c?.closed)
      for (const { leg, from, to } of c.at) {
        const { d } = project(
          leg,
          x,
          z,
          Math.floor(from / STEP) - 6,
          Math.ceil(to / STEP) + 6,
        );
        if (d < SIDE + 0.75 + r) return false;
      }
    const close = trains.trains.some(({ coaches: [, q] }) => {
      const far = Math.abs(q.x - x) + Math.abs(q.z - z);
      return far < 90;
    });
    if (!close && !standing.has(cellOf(x, z))) return true;
    return clear({ x, y: height(x, z), z }, r) !== false;
  }
  function floor(x: number, z: number, feet: number) {
    let best: number | null = null;
    near({ x, y: feet, z }, (train, i, local) => {
      const door = Math.abs(Math.abs(local.x) - 4.6) < 0.85;
      if (
        Math.abs(local.x) > HALF + 0.2 ||
        Math.abs(local.z) > (door ? SIDE + 0.45 : SIDE) ||
        local.y < FLOOR - 0.62 ||
        local.y > 3
      )
        return;
      const c = train.coaches[i];
      best = fromCoach(c, { x: local.x, y: FLOOR, z: local.z }, spot).y;
      return true;
    });
    return best;
  }

  /** The train that runs into someone `r` wide there, and which way. */
  function strikes(p: Point, r: number) {
    let hit: { x: number; z: number; v: number; push: XZ } | null = null;
    if (ride) return hit;
    near(p, (train, i, local) => {
      if (
        train.v < 0.7 ||
        within(local) ||
        Math.abs(local.x) > HALF + 0.35 + r ||
        Math.abs(local.z) > SIDE + r - 0.04 ||
        local.y < -2 ||
        local.y > 3.9
      )
        return;
      const c = train.coaches[i],
        { x, z } = velocity(train, i),
        side = Math.sign(local.z) || 1,
        out = { x: Math.sin(c.yaw) * side, z: Math.cos(c.yaw) * side },
        nose = c.leads && local.x > HALF - 0.6,
        l = Math.hypot(x, z),
        ahead = nose ? 0.85 : 0.35,
        aside = nose ? 0.55 : 0.94,
        free = SIDE + r + 0.05 - Math.abs(local.z);
      hit = {
        x: (x / l) * ahead + out.x * aside,
        z: (z / l) * ahead + out.z * aside,
        v: train.v * (nose ? 0.9 : 0.35),
        push: { x: out.x * free, z: out.z * free },
      };
      return true;
    });
    return hit as { x: number; z: number; v: number; push: XZ } | null;
  }

  // --- What E does -----------------------------------------------------------
  let nearSeat: Seat | null = null;
  function offer(p: Point): Offer | null {
    if (ride) {
      if (ride.seat || ride.cab) return "stand";
      toCoach(ride.train.coaches[ride.coach], p, here);
      if (
        isMotor(ride.coach) &&
        ride.train.coaches[ride.coach].leads &&
        here.x > 4.4
      )
        return "drive";
      nearSeat = null;
      let best = 1.25;
      for (const [k, seat] of seatsIn(ride.coach).entries()) {
        const d = Math.hypot(seat.x - here.x, seat.z - here.z);
        if (d < best && !isTaken(ride.train.id, ride.coach, k))
          [best, nearSeat] = [d, seat];
      }
      return nearSeat ? "sit" : null;
    }
    if (ticket) return null;
    return furniture.some(
      (f) =>
        f.kind === "machine" &&
        Math.hypot(f.x - p.x, f.z - p.z) < 1.5 &&
        Math.abs(f.y - p.y) < 1,
    )
      ? "ticket"
      : null;
  }
  function stand(p: Point) {
    if (!ride) return;
    const c = ride.train.coaches[ride.coach];
    fromCoach(
      c,
      { x: ride.cab ? 5.4 : (ride.seat?.x ?? 0), y: FLOOR, z: 0 },
      p,
    );
    if (ride.cab) ride.train.driven = false;
    ride.train.lever = 0;
    ride.seat = null;
    ride.cab = false;
  }
  function interact(p: Point) {
    const what = offer(p);
    if (what === "stand") stand(p);
    if (what === "sit" && ride) {
      ride.seat = nearSeat;
      settle(p);
    }
    if (what === "drive" && ride) {
      ride.cab = true;
      ride.train.driven = true;
      ride.train.lever = 0;
      settle(p);
    }
    if (what === "ticket") {
      const paid = charge(TICKET);
      ticket = true;
      say(
        paid
          ? `Ticket · ${rupees(paid)}`
          : "Someone in the queue pays for your ticket",
        "escaped",
      );
    }
    return what;
  }
  /** Onto the seat, whatever else moved them. */
  function settle(p: Point) {
    if (!ride?.seat && !ride?.cab) return null;
    const c = ride.train.coaches[ride.coach],
      { seat } = ride;
    fromCoach(
      c,
      seat
        ? { x: seat.x + 0.4 * seat.face, y: FLOOR, z: seat.z }
        : { x: CAB.x, y: FLOOR, z: CAB.z },
      p,
    );
    // Of the player: they look along the coach.
    return c.yaw + (seat && seat.face < 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  // --- Views -----------------------------------------------------------------
  /** m along a unit ray to the wall of a coach. */
  function ray(o: Point, d: Point, reach: number, pad: number) {
    let best = Infinity;
    const turn = (c: { yaw: number }) => {
      const [s, k] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      way.x = d.x * k - d.z * s;
      way.y = d.y;
      way.z = d.x * s + d.z * k;
    };
    if (ride) {
      const c = ride.train.coaches[ride.coach];
      turn(c);
      // No further than one can see past the partitions and the seats.
      return Math.min(
        ride.seat ? 1.7 : 2.6,
        strikeInside(toCoach(c, o, there), way, pad),
      );
    }
    const mid = {
      x: o.x + (d.x * reach) / 2,
      y: o.y,
      z: o.z + (d.z * reach) / 2,
    };
    near(mid, (train, i) => {
      const c = train.coaches[i];
      turn(c);
      best = Math.min(best, strikeOutside(toCoach(c, o, there), way, pad));
    });
    return best;
  }

  /** What the line over the map says. */
  function status() {
    if (!ride) return null;
    const { train } = ride,
      { leg } = train,
      stop = leg.stops[train.next],
      to = leg.stops.at(-1)!.name,
      speed = Math.round(train.v * 3.6) + " km/h",
      left = Math.max(0, stop.s - train.s);
    if (ride.cab) {
      if (train.dwell > 0)
        return `${stop.name} · passengers boarding · ${Math.ceil(train.dwell)} s`;
      return `${speed} · ${stop.name} in ${left < 1000 ? Math.round(left / 10) * 10 + " m" : (left / 1000).toFixed(1) + " km"}`;
    }
    const last = train.next === leg.stops.length - 1;
    return train.dwell > 0
      ? `${stop.name}${last ? " · last stop" : " · train to " + to}`
      : `Train to ${to} · next ${stop.name} · ${speed}`;
  }

  /** Stations, and trains as short bars, on either map. */
  function drawMap(c: CanvasRenderingContext2D, unit?: number) {
    const u = unit ?? 0.55;
    for (const { leg, x, z } of stations) {
      c.fillStyle = "#fff";
      c.strokeStyle = "#" + leg.service.colour.toString(16).padStart(6, "0");
      c.lineWidth = 2.4 * u;
      c.beginPath();
      c.arc(x, z, 5 * u, 0, 2 * Math.PI);
      c.fill();
      c.stroke();
    }
    for (const { leg, coaches, id } of trains.trains) {
      c.strokeStyle = "#fff";
      c.lineCap = "round";
      for (const [wide, ink] of [
        [9, "#fff"],
        [6, "#" + leg.service.colour.toString(16).padStart(6, "0")],
      ] as const) {
        c.strokeStyle = ink;
        c.lineWidth = wide * u + (ride?.train.id === id ? 2 * u : 0);
        c.beginPath();
        c.moveTo(coaches[0].x, coaches[0].z);
        for (const q of coaches.slice(1)) c.lineTo(q.x, q.z);
        c.stroke();
      }
    }
    c.lineCap = "butt";
  }

  // One of each, on the platform of the way out.
  const stations = legs
    .filter((leg) => !(leg.id % 2))
    .flatMap((leg) =>
      leg.stops.map((stop) => {
        const q = legAt(leg, stop.s, { x: 0, y: 0, z: 0 }),
          e = legAt(leg, stop.s + 2, { x: 0, y: 0, z: 0 }),
          dx = (e.x - q.x) / 2,
          dz = (e.z - q.z) / 2,
          off = 3.05 * stop.side;
        return {
          name: stop.name,
          leg,
          x: q.x,
          z: q.z,
          sight: {
            x: q.x - dz * off,
            z: q.z + dx * off,
            // Looking up the line, for the train that comes.
            yaw: Math.atan2(dx, dz),
            pitch: 0.06,
          },
        };
      }),
    );

  /** For city-audio.ts. */
  function heard(pos: XZ): HeardRailway {
    const c = crossings.nearest(pos.x, pos.z, 90);
    return {
      trains: trains.trains,
      aboard: ride?.train ?? null,
      bell: c?.closed ? c : null,
    };
  }

  return {
    heard,
    trains,
    crossings,
    furniture,
    signals,
    stations,
    step,
    follow,
    settle,
    clear,
    floor,
    strikes,
    offer,
    interact,
    ray,
    status,
    drawMap,
    free,
    /** Off, wherever they are taken. */
    leave() {
      if (ride?.cab) ride.train.driven = false;
      ride = null;
    },
    get ride() {
      return ride;
    },
    get ticket() {
      return ticket;
    },
    /** Of those in the cab. */
    eye(out: Point) {
      return ride?.cab
        ? fromCoach(ride.train.coaches[ride.coach], CAB.eye, out)
        : null;
    },
    /** m from the floor of a coach to its seats. */
    seat: SEAT_TOP - FLOOR,
    velocity: () => (ride ? velocity(ride.train, ride.coach) : { x: 0, z: 0 }),
  };
}
export type Railway = ReturnType<typeof createRailway>;
