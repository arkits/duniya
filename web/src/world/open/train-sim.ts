// The trains that run: where each one is, how fast it goes, when it stops and
// what it waits for. train-routes.ts has the ways. No three.js.
import {
  COACH,
  COACHES,
  TOP,
  TRAIN,
  legAt,
  legs,
  limitAt,
  project,
  tiltAt,
  type Leg,
} from "./train-routes.ts";
import type { Point } from "../../types/vehicles.ts";

const BOGIE = 6.65, // m from the middle of a coach
  PULL = 0.85, // m/s², at a standstill
  BRAKE = 0.8, // m/s² for a stop that was planned
  HARD = 1.35, // and for one that was not
  GAP = 25, // m kept to the train ahead
  DWELL = 22,
  TURN = 34, // s at the end of the line
  HOLD = 35, // s more that one is held to even them out
  CLEAR = 14; // m before the crossover that a train waits at

export interface CoachPose extends Point {
  /** Of its +X end. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Whether it carries the cab for the way the train runs now. */
  leads: boolean;
}
export interface Train {
  id: number;
  leg: Leg;
  /** m along the leg of the middle of the train. */
  s: number;
  v: number;
  /** m/s², smoothed, as those on board feel it. */
  a: number;
  /** 1 if the first coach is in front, -1 if the last one is. */
  way: 1 | -1;
  /** Which of the leg's stops comes next, or it stands at. */
  next: number;
  /** s that it still stands for. */
  dwell: number;
  /** Someone else has the handles. */
  driven: boolean;
  /** Theirs: -1 brakes, 1 pulls. */
  lever: number;
  /** s that the horn still sounds. */
  horn: number;
  /** m that the wheels have rolled. */
  rolled: number;
  coaches: CoachPose[];
}
export interface Arrival {
  train: Train;
  /** Where it goes on to. */
  to: string;
  seconds: number;
}

/** Where the first coach is from the middle of its train, in coaches. */
const place = (train: Train, i: number) =>
  train.way * ((COACHES - 1) / 2 - i) * COACH;
const a = { x: 0, y: 0, z: 0 },
  b = { x: 0, y: 0, z: 0 };

export function poseOf(train: Train) {
  const { leg, s, way, coaches } = train;
  for (let i = 0; i < COACHES; i++) {
    const at = s + place(train, i),
      // The last coach faces the other way, with its cab outward.
      face = way * (i === COACHES - 1 ? -1 : 1),
      c = coaches[i];
    legAt(leg, at - BOGIE * face, a);
    legAt(leg, at + BOGIE * face, b);
    c.x = (a.x + b.x) / 2;
    c.y = (a.y + b.y) / 2;
    c.z = (a.z + b.z) / 2;
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    c.yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    c.pitch = Math.atan2(b.y - a.y, run);
    // The slope is up to the right of the leg.
    c.roll = -Math.atan(tiltAt(leg, at)) * face;
    c.leads = i === (way > 0 ? 0 : COACHES - 1);
  }
}

export function createTrains({
  hazard,
  called,
  passed,
}: {
  /** m from the nose of a train to something in its way that is in sight. */
  hazard?: (train: Train) => number;
  /** It came to a stand at a station, so many metres from the mark. */
  called?: (train: Train, off: number) => void;
  /** And went through this one. */
  passed?: (train: Train, station: string) => void;
} = {}) {
  const trains: Train[] = [];
  /** When a train last left each stop, for the spacing. */
  const left = new Map<Leg, number[]>(
    legs.map((leg) => [leg, leg.stops.map(() => -Infinity)]),
  );
  /** s between trains, were they evenly spread. */
  const spacing = new Map<Leg, number>();
  let now = 0;

  for (let i = 0; i < legs.length; i += 2) {
    const out = legs[i],
      count = out.service.trains,
      from = out.stops[0].s,
      loop = out.stops.at(-1)!.s - from,
      round = (2 * loop) / 13 + (out.stops.length * 2 - 2) * (DWELL + 12);
    spacing.set(out, round / count);
    spacing.set(out.back, round / count);
    for (let j = 0; j < count; j++) {
      let at = ((j + 0.5) / count) * 2 * loop,
        leg = out;
      if (at > loop) [at, leg] = [at - loop, out.back];
      let s = leg.stops[0].s + at;
      // Not on a crossover to begin with.
      s = Math.min(
        leg.last - TRAIN / 2 - CLEAR - 5,
        Math.max(leg.first + TRAIN / 2 + 5, s),
      );
      const train: Train = {
        id: trains.length,
        leg,
        s,
        v: 0,
        a: 0,
        way: 1,
        next: leg.stops.findIndex((stop) => stop.s > s + 40),
        dwell: 0,
        driven: false,
        lever: 0,
        horn: 0,
        rolled: 0,
        coaches: Array.from({ length: COACHES }, () => ({
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          pitch: 0,
          roll: 0,
          leads: false,
        })),
      };
      train.v = limitAt(leg, s) * 0.6;
      poseOf(train);
      trains.push(train);
    }
  }

  /** m that a train may still go, for those that are in its way. */
  function room(train: Train) {
    const { leg, s } = train,
      nose = s + TRAIN / 2;
    let free = leg.length + 8 - nose;
    for (const other of trains) {
      if (other === train) continue;
      if (other.leg === leg && other.s > s)
        free = Math.min(free, other.s - TRAIN / 2 - GAP - nose);
      // Only one at a time past the crossover.
      if (
        nose < leg.last - CLEAR + 2 &&
        ((other.leg === leg && other.s + TRAIN / 2 > leg.last - CLEAR + 2) ||
          (other.leg === leg.back &&
            other.s - TRAIN / 2 < leg.back.first + CLEAR))
      )
        free = Math.min(free, leg.last - CLEAR - nose);
    }
    return free;
  }

  function reverse(train: Train) {
    const { leg, s } = train,
      p = legAt(leg, s, { x: 0, y: 0, z: 0 });
    train.leg = leg.back;
    train.s = project(leg.back, p.x, p.z, 0, 200).s;
    train.way = -train.way as 1 | -1;
    train.next = 0;
  }

  function stand(train: Train, dt: number) {
    const { leg, next } = train,
      before = train.dwell,
      end = next === leg.stops.length - 1;
    train.v = 0;
    train.a *= Math.exp(-dt * 4);
    train.dwell -= dt;
    // The driver walks through while it stands there.
    if (end && before > TURN / 2 && train.dwell <= TURN / 2) {
      reverse(train);
      return;
    }
    if (train.dwell > 0) return;
    const gone = left.get(leg)!,
      due = gone[next] + spacing.get(leg)! * 0.75;
    if (!train.driven && now < due && train.dwell > -HOLD) return;
    if (room(train) < 20 && !train.driven) return;
    gone[next] = now;
    train.dwell = 0;
    train.next = next + 1;
    if (!train.driven) train.horn = 1.1;
  }

  function run(train: Train, dt: number) {
    const { leg } = train,
      stop = leg.stops[train.next],
      end = train.next === leg.stops.length - 1,
      free = room(train),
      seen = hazard?.(train) ?? Infinity;
    let left = stop.s - train.s;
    // Its own driver stops at every one. Another may not, but at the last.
    const safe = (d: number, brake: number) =>
      Math.sqrt(2 * brake * Math.max(0, d));
    let most = Math.min(TOP, limitAt(leg, train.s), safe(free, BRAKE));
    if (!end && left < (train.driven ? -14 : -0.5)) {
      // Whoever had the handles went through without stopping.
      train.next++;
      passed?.(train, stop.name);
      return run(train, dt);
    }
    if (train.driven && !end) {
      // It is up to them.
    } else if (!train.driven || left < 60)
      most = Math.min(most, Math.max(left > 0 ? 0.3 : 0, safe(left, BRAKE)));
    let want: number;
    if (train.driven) {
      want =
        train.v > most + 0.6
          ? -HARD
          : train.lever > 0
            ? train.v < most
              ? PULL * train.lever
              : 0
            : train.lever * HARD - 0.02;
    } else {
      want = Math.max(-HARD, Math.min(PULL, (most - train.v) / 0.6));
      if (seen < Infinity) {
        if (seen < 110) train.horn = Math.max(train.horn, 0.4);
        // It can hardly stop for them, but it tries.
        if (seen < 14 + train.v ** 2 / (2 * HARD) + train.v)
          want = train.v > 0.1 || seen < 14 ? -HARD : 0;
      }
    }
    // Pulls less the faster it goes.
    if (want > 0) want *= 1 - 0.55 * (train.v / TOP);
    const v = Math.max(0, train.v + want * dt),
      went = ((train.v + v) / 2) * dt;
    const felt = (v - train.v) / dt;
    train.a += (felt - train.a) * (1 - Math.exp(-dt * 3));
    train.v = v;
    train.s += went;
    train.rolled += went * train.way;
    left -= went;
    const there = train.driven ? v < 0.05 && Math.abs(left) < 12 : left < 0.06;
    if (there) {
      if (!train.driven) train.s = stop.s;
      train.v = 0;
      train.dwell = end ? TURN : train.driven ? 6 : DWELL;
      called?.(train, left);
    }
  }

  function step(dt: number) {
    // The game holds still.
    if (!(dt > 0)) return;
    now += dt;
    for (const train of trains) {
      train.horn = Math.max(0, train.horn - dt);
      if (train.dwell > 0 || standing(train)) stand(train, dt);
      else run(train, dt);
      poseOf(train);
    }
  }
  /** Held at a stop past its time, which leaves `dwell` below zero. */
  const standing = (train: Train) => train.dwell < 0;

  /** s until a train that is on the way has reached a stop of its leg. */
  function eta(train: Train, leg: Leg, stop: number) {
    let time = Math.max(0, train.dwell),
      { s, next } = train;
    if (train.leg !== leg) {
      if (train.leg !== leg.back) return Infinity;
      const last = train.leg.stops.at(-1)!;
      time +=
        (last.s - s) / 13 +
        (train.leg.stops.length - 1 - next) * (DWELL + 12) +
        TURN;
      s = leg.stops[0].s;
      next = 0;
    } else if (next > stop) return Infinity;
    return (
      time +
      Math.max(0, leg.stops[stop].s - s) / 13 +
      (stop - next) * (DWELL + 12)
    );
  }
  /** The next ones to leave along a leg from one of its stops. */
  function arrivals(leg: Leg, stop: number): Arrival[] {
    return trains
      .map((train) => ({
        train,
        to: leg.stops.at(-1)!.name,
        seconds: eta(train, leg, stop),
      }))
      .filter((t) => t.seconds < Infinity)
      .sort((p, q) => p.seconds - q.seconds);
  }

  return { trains, step, arrivals, room };
}
export type Trains = ReturnType<typeof createTrains>;
