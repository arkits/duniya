import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { FINE, TICKET, createRailway } from "../../src/gameplay/railway.ts";
import {
  CAB,
  FLOOR,
  fromCoach,
  isTaken,
  seatsIn,
  toCoach,
} from "../../src/world/open/coach.ts";
import { createStreets } from "../../src/world/open/streets.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map);

function setUp(options = {}) {
  const said = [],
    money = { paid: 0, earned: 0 },
    railway = createRailway({
      streets,
      vehicles: () => [],
      charge: (n) => ((money.paid += n), n),
      pay: (n) => void (money.earned += n),
      say: (text) => said.push(text),
      random: () => 0.99,
      ...options,
    }),
    p = { x: 1e5, y: 0, z: 1e5 },
    still = () => ({ x: 0, z: 0 });
  const run = (until, limit = 600, dt = 0.1) => {
    for (let t = 0; t < limit; t += dt) {
      railway.step(dt, p, true, null);
      railway.settle(p);
      railway.follow(p, still());
      if (until()) return true;
    }
    return false;
  };
  /** The first train to stand at a station in the middle of its line. */
  const wait = () => {
    let train;
    assert.ok(
      run(() => {
        train = railway.trains.trains.find(
          (t) => t.dwell > 15 && t.next > 0 && t.next < t.leg.stops.length - 2,
        );
        return train;
      }),
    );
    return train;
  };
  const put = (train, i, x, z) =>
    fromCoach(train.coaches[i], { x, y: FLOOR, z }, p);
  const local = () => {
    const { train, coach } = railway.ride;
    return toCoach(train.coaches[coach], p, {});
  };
  return { railway, said, money, p, run, wait, put, local, still };
}

test("whoever steps in at a door is carried along", () => {
  const { railway, p, run, wait, put, local, still } = setUp(),
    train = wait();
  put(train, 1, 4.6, 3);
  assert.equal(railway.follow(p, still()), null);
  put(train, 1, 4.6, 1.2);
  assert.equal(railway.follow(p, still()), "on");
  const was = local(),
    from = { ...p };
  assert.ok(run(() => train.v > 12));
  const now = local();
  for (const k of ["x", "y", "z"]) assert.ok(Math.abs(was[k] - now[k]) < 0.01);
  assert.ok(Math.hypot(p.x - from.x, p.z - from.z) > 50);
  assert.equal(railway.ride.train, train);
  // Out at speed: they leave with that of the train, and off their feet.
  put(train, 1, 4.6, 2.6);
  const v = still();
  assert.equal(railway.follow(p, v), "thrown");
  assert.ok(Math.abs(Math.hypot(v.x, v.z) - train.v) < 0.01);
  assert.equal(railway.ride, null);
});

test("a seat that is free can be sat on, and left again", () => {
  const { railway, p, wait, put, still } = setUp(),
    train = wait(),
    seats = seatsIn(1),
    k = seats.findIndex((_, i) => !isTaken(train.id, 1, i));
  put(train, 1, seats[k].x, 0);
  railway.follow(p, still());
  assert.equal(railway.offer(p), "sit");
  assert.equal(railway.interact(p), "sit");
  assert.ok(railway.ride.seat);
  assert.equal(railway.offer(p), "stand");
  railway.interact(p);
  assert.equal(railway.ride.seat, null);
  // Back in the aisle, where they can walk on.
  assert.equal(railway.clear(p, 0.3), true);
});

test("a ticket costs little, and riding without one may cost more", () => {
  const { railway, money, p, run, wait, put, said, still } = setUp({
    random: () => 0,
  });
  const machine = railway.furniture.find((f) => f.kind === "machine");
  Object.assign(p, { x: machine.x + 0.5, y: machine.y, z: machine.z });
  assert.equal(railway.interact(p), "ticket");
  assert.equal(money.paid, TICKET);
  assert.equal(railway.offer(p), null);
  let train = wait(),
    next = train.next;
  put(train, 1, 0, 0);
  railway.follow(p, still());
  assert.ok(run(() => train.next === next + 1 && train.dwell > 0));
  assert.equal(money.paid, TICKET, said.join());
  const other = setUp({ random: () => 0 });
  train = other.wait();
  next = train.next;
  other.put(train, 1, 0, 0);
  other.railway.follow(other.p, still());
  assert.ok(other.run(() => train.next === next + 1 && train.dwell > 0));
  assert.equal(other.money.paid, FINE);
});

test("the player can drive a train, and is paid for a good stop", () => {
  const { railway, money, p, run, wait, put, local, still } = setUp(),
    train = wait(),
    front = train.coaches.findIndex((c) => c.leads),
    { next } = train;
  put(train, front, 5, 0);
  railway.follow(p, still());
  assert.equal(railway.interact(p), "drive");
  assert.ok(train.driven && Math.abs(local().x - CAB.x) < 1e-6);
  const stop = train.leg.stops[next + 1];
  assert.ok(
    run(() => {
      const left = stop.s - train.s;
      // On the power, then on the brakes in time for the mark.
      train.lever =
        train.next === next + 1 && train.v ** 2 / 2 / 1.0 > left ? -0.75 : 1;
      return money.earned;
    }, 400),
  );
  assert.ok(money.earned >= 40 && money.earned <= 150, `${money.earned}`);
  assert.equal(train.v, 0);
  railway.interact(p);
  assert.ok(!train.driven && railway.ride);
});

test("at the end of the line the driver changes ends", () => {
  const { railway, p, run, put, local, still, said } = setUp();
  let train;
  assert.ok(
    run(() => {
      train = railway.trains.trains.find(
        (t) => t.next === t.leg.stops.length - 1 && t.dwell > 30,
      );
      return train;
    }, 1500),
  );
  const { leg } = train;
  put(
    train,
    train.coaches.findIndex((c) => c.leads),
    5,
    0,
  );
  railway.follow(p, still());
  railway.interact(p);
  assert.ok(run(() => train.leg !== leg, 60));
  assert.equal(train.leg, leg.back);
  assert.ok(railway.ride.cab && train.coaches[railway.ride.coach].leads);
  assert.ok(Math.abs(local().x - CAB.x) < 1e-6);
  assert.ok(said.some((s) => s.startsWith("Changed ends")));
});

test("a train knocks aside whoever stands in its way", () => {
  const { railway, p, run } = setUp(),
    train = railway.trains.trains[0];
  assert.ok(run(() => train.v > 8));
  const c = train.coaches.find((q) => q.leads);
  fromCoach(c, { x: 10, y: 0.2, z: 0.4 }, p);
  const hit = railway.strikes(p, 0.3);
  assert.ok(hit && hit.v > 5);
  fromCoach(c, { x: 10, y: 0.2, z: 4 }, p);
  assert.equal(railway.strikes(p, 0.3), null);
  // And there is no walking through its side.
  fromCoach(c, { x: 0, y: 0.2, z: 1.8 }, p);
  assert.equal(railway.clear(p, 0.3), false);
});
