import test from "node:test";
import assert from "node:assert/strict";
import { Object3D } from "three";
import {
  makeRoadClear,
  segmentDistance,
} from "../../src/vehicles/collisions.ts";
import { drive } from "../../src/vehicles/physics.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { PED_RADIUS } from "../../src/physics/rigid.ts";

const DT = 1 / 60;

// Open ground between x = ±40 with optional rectangular blocks.
const world =
  (blocks = []) =>
  ({ x, z }, r) =>
    x > -40 + r &&
    x < 40 - r &&
    Math.abs(z) < 300 - r &&
    !blocks.some(
      ([a, b, w, d]) =>
        x > a - r && x < a + w + r && z > b - r && z < b + d + r,
    );

function vehicle(x, z, yaw = 0, u = {}) {
  const c = new Object3D();
  Object.assign(c.userData, { half: 1.19 }, u);
  c.position.set(x, 0.015, z);
  c.rotation.y = yaw;
  return c;
}

// Capsule-surface gap between two vehicles (negative when overlapping).
function gap(a, b) {
  const end = (o) => {
    const h = o.userData.half,
      s = Math.sin(o.rotation.y),
      c = Math.cos(o.rotation.y);
    return [
      o.position.x + s * h,
      o.position.z + c * h,
      o.position.x - s * h,
      o.position.z - c * h,
    ];
  };
  const r = (o) => (o.userData.bike ? 0.413 : 0.935);
  return segmentDistance(...end(a), ...end(b)) - r(a) - r(b);
}

function setup({
  cars = [],
  movers = [],
  blocks = [],
  agents = [],
  walkers = [],
} = {}) {
  const roadClear = makeRoadClear({
    cars,
    traffic: movers,
    canMove: world(blocks),
  });
  const hits = [],
    thuds = [];
  const crowd = {
    agents,
    impact: (agent, nx, nz, speed) => hits.push({ agent, nx, nz, speed }),
  };
  const physics = createPhysics({
    cars,
    movers,
    roadClear,
    crowd: () => crowd,
    walkers: () => walkers,
    pedClear: (x, z) => world(blocks)({ x, z }, 0.25),
    struck: (at, speed) => thuds.push({ ...at, speed }),
  });
  return { roadClear, physics, hits, thuds };
}

// Drive the player's car for `secs` with keys held, stepping the solver.
function play(sim, car, v, secs, keys = [], each = () => {}) {
  for (let t = 0; t < secs; t += DT) {
    v = drive(car, v, DT, new Set(keys), sim.roadClear);
    v = sim.physics.step(DT, { active: car, speed: v });
    assert.ok(Number.isFinite(v) && Number.isFinite(car.position.x));
    each(t, v);
  }
  return v;
}

test("ramming a parked car shoves it forward and costs the rammer speed", () => {
  const me = vehicle(0, 0),
    parked = vehicle(0, -12);
  const cars = [me, parked];
  const sim = setup({ cars });
  let minGap = Infinity,
    after = null;
  play(sim, me, 15, 2.5, [], (t, v) => {
    minGap = Math.min(minGap, gap(me, parked));
    if (after === null && parked.position.z < -12.01) after = v;
  });
  assert.ok(after !== null, "parked car was hit and moved");
  assert.ok(after > 2 && after < 11, `rammer speed after impact ${after}`);
  assert.ok(parked.position.z < -16, `pushed only to ${parked.position.z}`);
  assert.ok(minGap > -0.15, `cars overlapped by ${-minGap}`);
  // The struck car slides to rest on its tyres.
  const b = sim.physics.bodies.get(parked);
  for (let i = 0; i < 240; i++) sim.physics.step(DT, { active: null });
  assert.equal(b.free, false);
  assert.ok(Math.abs(parked.rotation.y) < 0.2, "straight hit, little spin");
});

test("a scooter run over does not stay caught on the bumper", () => {
  for (const speed of [4, 8, 13, 20])
    for (const yaw of [0, 0.5, Math.PI])
      for (const off of [-0.25, 0, 0.25]) {
        const me = vehicle(0, 0, 0, { half: 0.85, halfWidth: 0.75 }),
          scooter = vehicle(off, -5, yaw, {
            half: 0.55,
            bike: true,
            scooter: true,
          }),
          sim = setup({ cars: [me, scooter] }),
          { bodies } = sim.physics;
        let caught = 0;
        const v = play(sim, me, speed, 6, ["KeyW"], () => {
          if (bodies.get(me)?.touched) caught += DT;
        });
        const how = `${speed} m/s, ${yaw} rad, ${off} m`;
        assert.ok(scooter.userData.tip, how);
        assert.ok(caught < 1, `${how}: on it for ${caught} s`);
        assert.ok(v > 14, `${how}: only doing ${v} m/s`);
        assert.ok(me.position.z < scooter.position.z - 20, how);
      }
});

test("a car spinning against a parked one does not pick up speed from it", () => {
  for (const side of [1.9, 2, 2.1, 2.3])
    for (const z of [-1.5, 0, 1.5])
      for (const spin of [-4, -2, 2, 4]) {
        const me = vehicle(0, 0),
          sim = setup({ cars: [me, vehicle(side, z)] });
        let v = 5,
          most = 0;
        for (let i = 0; i < 120; i++) {
          v = drive(me, v, DT, new Set(), sim.roadClear);
          // Something keeps turning it for the first half second.
          if (i < 30) me.userData.physics.spin = spin;
          v = sim.physics.step(DT, { active: me, speed: v });
          most = Math.max(most, Math.hypot(v, me.userData.physics.lat));
        }
        assert.ok(most < 6.5, `${most} m/s from 5: ${[side, z, spin]}`);
      }
});

test("a car can push a parked car along with steady throttle", () => {
  const me = vehicle(0, 0),
    parked = vehicle(0, -4.8);
  const sim = setup({ cars: [me, parked] });
  play(sim, me, 0, 4, ["KeyW"]);
  assert.ok(parked.position.z < -8, `parked car only at ${parked.position.z}`);
  assert.ok(gap(me, parked) > -0.15);
});

test("light bikes are thrown, a bus barely moves", () => {
  const me = vehicle(0, 0),
    bike = vehicle(0, -8, 0, { half: 0.65, bike: true });
  const sim = setup({ cars: [me, bike] });
  play(sim, me, 12, 1.2);
  assert.ok(bike.position.z < -14, `bike at ${bike.position.z}`);
  const me2 = vehicle(0, 0),
    bus = vehicle(0, -12, 0, { half: 4.1, parkedBus: true });
  const sim2 = setup({ cars: [me2, bus] });
  let v = play(sim2, me2, 12, 1.5);
  assert.ok(bus.position.z > -12.8, `bus shoved to ${bus.position.z}`);
  assert.ok(v <= 0.5, `car should stop or bounce, speed ${v}`);
  assert.ok(gap(me2, bus) > -0.15);
});

test("an off-centre hit spins the struck car; the rammer picks up spin too", () => {
  const me = vehicle(0, 0),
    parked = vehicle(1.4, -10, Math.PI / 2);
  const sim = setup({ cars: [me, parked] });
  let maxSpin = 0;
  play(sim, me, 14, 1.2, [], () => {
    maxSpin = Math.max(maxSpin, Math.abs(me.userData.physics.spin ?? 0));
  });
  const b = sim.physics.bodies.get(parked);
  assert.ok(
    Math.abs(parked.rotation.y - Math.PI / 2) > 0.1,
    "struck car turned",
  );
  assert.ok(maxSpin > 0.05, "rammer spun");
  assert.ok(b.free || Math.abs(parked.position.z + 10) > 1);
});

test("a shoved car slides along a wall without entering it", () => {
  const me = vehicle(0, 0),
    parked = vehicle(2, -8, 0);
  // Wall 3.5 m right of the parked car.
  const blocks = [[5.4, -60, 4, 70]];
  const sim = setup({ cars: [me, parked], blocks });
  me.rotation.y = -0.35; // heading forward-right, into the parked car
  play(sim, me, 14, 2);
  for (let i = 0; i < 120; i++) sim.physics.step(DT, { active: null });
  assert.ok(
    sim.roadClear.solid(parked, parked.position),
    "parked car inside the wall",
  );
  assert.ok(sim.roadClear.solid(me, me.position), "player car inside the wall");
});

// Minimal AI entry, like traffic.ts: moves along -z at entry.v unless knocked.
function aiCar(x, z, yaw, v) {
  const root = vehicle(x, z, yaw);
  const entry = {
    root,
    v,
    half: 1.19,
    live: true,
    knocked: false,
    rejoined: 0,
  };
  entry.drive = (dt) => {
    if (entry.knocked) return;
    if (entry.rejoin) {
      entry.rejoin = false;
      entry.rejoined++;
      return; // stays where it stopped (a wreck, for this stub)
    }
    root.position.x += -Math.sin(yaw) * entry.v * dt;
    root.position.z += -Math.cos(yaw) * entry.v * dt;
  };
  return entry;
}

test("rear-ending traffic speeds it up along its lane without knocking it out", () => {
  const me = vehicle(0, 0),
    npc = aiCar(0, -10, 0, 6);
  const sim = setup({ cars: [me], movers: [npc] });
  let peak = 0,
    v = 16;
  for (let t = 0; t < 1.2; t += DT) {
    v = drive(me, v, DT, new Set(), sim.roadClear);
    npc.drive(DT);
    v = sim.physics.step(DT, { active: me, speed: v });
    peak = Math.max(peak, npc.v);
  }
  assert.equal(npc.knocked, false);
  assert.ok(peak > 9, `traffic only reached ${peak}`);
  assert.ok(v < 14);
  assert.ok(gap(me, npc.root) > -0.15);
});

test("T-boning traffic knocks it off its lane; it slides, stops and asks to rejoin", () => {
  const me = vehicle(-12, 0, -Math.PI / 2), // heading +x
    npc = aiCar(0, 4, 0, 5); // crossing ahead, heading -z
  const sim = setup({ cars: [me], movers: [npc] });
  let v = 15,
    knocked = false;
  for (let t = 0; t < 5; t += DT) {
    v = drive(me, v, DT, new Set(knocked ? ["Space"] : []), sim.roadClear);
    npc.drive(DT);
    const was = npc.knocked;
    v = sim.physics.step(DT, { active: me, speed: v });
    if (npc.knocked && !was) {
      knocked = true;
    }
  }
  assert.ok(knocked, "never knocked");
  assert.equal(npc.knocked, false, "still sliding after 5 s");
  assert.equal(npc.rejoined, 1, "rejoin requested once at rest");
  assert.ok(
    npc.root.position.x > 2,
    `pushed sideways only to ${npc.root.position.x}`,
  );
  assert.ok(gap(me, npc.root) > -0.15);
});

test("traffic driving into a stopped player car pushes it instead of overlapping", () => {
  const me = vehicle(0, -6, Math.PI / 2),
    npc = aiCar(0, 0, 0, 7);
  const sim = setup({ cars: [me], movers: [npc] });
  let v = 0,
    worst = Infinity;
  for (let t = 0; t < 1.5; t += DT) {
    v = drive(me, v, DT, new Set(), sim.roadClear);
    npc.drive(DT);
    v = sim.physics.step(DT, { active: me, speed: v });
    worst = Math.min(worst, gap(me, npc.root));
  }
  assert.ok(worst > -0.4, `overlap ${-worst}`);
  assert.ok(me.position.z < -6.3, "player car was shoved");
});

test("a pedestrian in the road is struck once, thrown ahead and pushed clear", () => {
  const me = vehicle(0, 0);
  const agent = { x: 0.2, z: -15, y: 0, yaw: 0, role: null };
  const sim = setup({ cars: [me], agents: [agent] });
  const v = play(sim, me, 14, 1.5);
  const alone = vehicle(0, 0);
  const free = play(setup({ cars: [alone] }), alone, 14, 1.5);
  assert.equal(sim.hits.length, 1, `hits ${sim.hits.length}`);
  assert.equal(sim.thuds.length, 1);
  assert.equal(sim.thuds[0].speed, sim.hits[0].speed);
  const hit = sim.hits[0];
  assert.ok(hit.speed > 12 && hit.speed < 18, `thrown at ${hit.speed}`);
  assert.ok(hit.nz < -0.8, "thrown forward");
  assert.ok(Math.abs(Math.hypot(hit.nx, hit.nz) - 1) < 1e-9);
  assert.ok(free - v > 0.5 && free - v < 2, `car lost ${free - v} m/s`);
  // Never left inside the car.
  const ends = [me.position.z - 1.19, me.position.z + 1.19];
  const dz = Math.max(ends[0] - agent.z, 0, agent.z - ends[1]);
  assert.ok(
    Math.hypot(agent.x - me.position.x, dz) >= 0.935 + PED_RADIUS - 1e-6,
  );
});

test("a fast car with long frames cannot pass through a pedestrian", () => {
  const me = vehicle(0, 0);
  const agent = { x: 0.8, z: -20, y: 0 };
  const sim = setup({ cars: [me], agents: [agent] });
  let v = 30;
  for (let t = 0; t < 1.2; t += 0.05) {
    v = drive(me, v, 0.05, new Set(), sim.roadClear);
    v = sim.physics.step(0.05, { active: me, speed: v });
  }
  assert.equal(sim.hits.length, 1);
  assert.ok(sim.hits[0].speed > 20, `thrown at ${sim.hits[0].speed}`);
});

test("a market walker struck by a car falls, slides and gets back up", () => {
  const me = vehicle(0, 0);
  const walker = new Object3D();
  walker.position.set(0, 0, -10);
  walker.rotation.y = 1;
  const sim = setup({ cars: [me], walkers: [{ root: walker }] });
  play(sim, me, 9, 1.1);
  assert.ok(sim.physics.busy(walker), "walker should be down");
  assert.ok(walker.position.z < -11, "walker thrown ahead");
  const state = sim.physics.knocks.state(walker);
  assert.ok(state.down && state.tilt > 0.5);
  for (let t = 0; t < 8; t += DT) sim.physics.step(DT, { active: null });
  assert.equal(sim.physics.busy(walker), false);
  assert.equal(sim.physics.knocks.state(walker), undefined);
  assert.ok(Math.abs(walker.rotation.y - 1) < 1e-9 && walker.rotation.x === 0);
  assert.ok(Math.abs(walker.position.y) < 1e-9, "lift removed");
});

test("the player on foot bumps residents when walking and staggers them when sprinting", () => {
  const player = new Object3D();
  const agent = { x: 0, z: -2, y: 0 };
  const sim = setup({ agents: [agent] });
  // Walk at 1.85 m/s into the resident: a light bump, never a fall.
  for (let t = 0; t < 1.5; t += DT) {
    player.position.z -= 1.85 * DT;
    sim.physics.step(DT, { foot: { root: player } });
  }
  assert.ok(sim.hits.length >= 1);
  assert.ok(sim.hits.every((h) => h.speed < 1));
  assert.ok(
    Math.hypot(agent.x - player.position.x, agent.z - player.position.z) >=
      0.59,
  );
  // Sprint into another.
  const runner = { x: player.position.x, z: player.position.z - 3, y: 0 };
  sim.physics.step(DT, { foot: { root: player } });
  const sim2 = setup({ agents: [runner] });
  for (let t = 0; t < 1; t += DT) {
    player.position.z -= 5.5 * DT;
    sim2.physics.step(DT, { foot: { root: player } });
  }
  assert.ok(sim2.hits.length >= 1);
  assert.ok(sim2.hits[0].speed > 2 && sim2.hits[0].speed < 4);
});

test("traffic hitting the player on foot knocks them back out of the car", () => {
  const player = new Object3D();
  player.position.set(0.3, 0, -6);
  const npc = aiCar(0, 0, 0, 6);
  const sim = setup({ movers: [npc] });
  let down = false;
  for (let t = 0; t < 1.5; t += DT) {
    npc.drive(DT);
    sim.physics.step(DT, { foot: { root: player } });
    down ||= sim.physics.busy(player);
    const p = player.position,
      q = npc.root.position;
    const dz = Math.max(q.z - 1.19 - p.z, 0, p.z - q.z - 1.19);
    assert.ok(
      Math.hypot(p.x - q.x, dz) > 0.935 + PED_RADIUS - 0.02,
      "player inside the car",
    );
  }
  assert.ok(down, "player staggered");
});

test("a car left rolling coasts on and stops by itself", () => {
  const me = vehicle(0, 0);
  const sim = setup({ cars: [me] });
  play(sim, me, 10, 0.2);
  // Leave the car at speed.
  let z = me.position.z;
  for (let t = 0; t < 1; t += DT) sim.physics.step(DT, { active: null });
  assert.ok(me.position.z < z - 3, "kept rolling");
  for (let t = 0; t < 15; t += DT) sim.physics.step(DT, { active: null });
  z = me.position.z;
  sim.physics.step(DT, { active: null });
  assert.equal(me.position.z, z, "came to rest");
});

test("teleporting bodies do not produce phantom velocities", () => {
  const me = vehicle(0, 0),
    npc = aiCar(10, 0, 0, 0);
  const sim = setup({ cars: [me], movers: [npc] });
  sim.physics.step(DT, { active: me, speed: 0 });
  npc.root.position.set(0, 0.015, -4.9); // respawned right in front
  const v = sim.physics.step(DT, { active: me, speed: 0 });
  assert.ok(Math.abs(v) < 1, `phantom shove ${v}`);
  assert.equal(npc.knocked, false);
});

test("a free car put back by a reset stops rolling", () => {
  const me = vehicle(0, 0),
    parked = vehicle(0, -6);
  const sim = setup({ cars: [me, parked] });
  play(sim, me, 12, 0.8);
  assert.ok(sim.physics.bodies.get(parked).free, "struck car rolling");
  parked.position.set(0, 0.015, -6); // like main.ts "R": back to its spot
  parked.rotation.y = 0;
  me.position.set(10, 0.015, 0);
  for (let i = 0; i < 30; i++) sim.physics.step(DT, { active: null });
  assert.equal(parked.position.z, -6);
});

test("a knocked car left out of range is handed back to its AI", () => {
  const me = vehicle(0, 0),
    npc = aiCar(0, -20, 0, 0);
  const sim = setup({ cars: [me], movers: [npc] });
  sim.physics.step(DT, { active: me, speed: 0 });
  npc.knocked = true;
  sim.physics.bodies.get(npc.root).free = true;
  me.position.set(0, 0.015, 400); // the player drove far away
  sim.physics.step(DT, { active: me, speed: 0 });
  assert.equal(npc.knocked, false);
  assert.equal(npc.rejoin, true);
});

test("a car driving into a parked motorcycle's flank knocks it over", () => {
  // The bike stands across the car's path, broadside on.
  const car = vehicle(0, 0),
    bike = vehicle(0, -3.2, Math.PI / 2, { bike: true, half: 0.75 });
  const cars = [car, bike];
  const roadClear = makeRoadClear({ cars, canMove: world() });
  const physics = createPhysics({ cars, roadClear });
  let speed = 9;
  for (let i = 0; i < 90; i++) {
    speed = drive(car, speed, DT, new Set(), roadClear);
    speed = physics.step(DT, { active: car, speed });
  }
  const tip = bike.userData.tip;
  assert.ok(tip, "bike went over");
  assert.ok(tip.down, "and came to rest on its side");
  assert.ok(Math.abs(bike.rotation.z) > 1.2, "lying flat: " + bike.rotation.z);
  // Pushed toward -Z, which is the bike's local +X at yaw π/2... so it
  // falls away from the car.
  const right = { x: Math.cos(bike.rotation.y), z: -Math.sin(bike.rotation.y) };
  assert.equal(Math.sign(tip.side), Math.sign(-right.z));
  assert.ok(bike.userData.parts.left + bike.userData.parts.right > 0);
});

test("a fast broadside hit rolls the struck car; a slow one does not", () => {
  const hit = (speed) => {
    const car = vehicle(0, 0),
      target = vehicle(0, -3.4, Math.PI / 2);
    const cars = [car, target];
    const roadClear = makeRoadClear({ cars, canMove: world() });
    const physics = createPhysics({ cars, roadClear });
    let v = speed;
    for (let i = 0; i < 240; i++) {
      v = drive(car, v, DT, new Set(), roadClear);
      v = physics.step(DT, { active: car, speed: v });
    }
    return target.userData.roll;
  };
  assert.equal(hit(6), undefined);
  const roll = hit(22);
  assert.ok(roll?.angle > 1.2, "rolled: " + roll?.angle);
});

test("traffic ploughing into the player's bike from the side shoves it sideways", () => {
  // The player waits on a bike facing -Z; a taxi in cross traffic drives
  // along -X into its right flank.
  const bike = vehicle(0, 0, 0, { bike: true, half: 0.75 }),
    taxi = vehicle(3.2, 0, Math.PI / 2);
  const entry = { root: taxi, v: 9, live: true };
  const roadClear = makeRoadClear({
    cars: [bike],
    traffic: [entry],
    canMove: world(),
  });
  const physics = createPhysics({ cars: [bike], movers: [entry], roadClear });
  let speed = 0,
    shove = null;
  for (let i = 0; i < 40 && !shove; i++) {
    speed = drive(bike, speed, DT, new Set(), roadClear);
    if (!entry.knocked) taxi.position.x -= entry.v * DT;
    speed = physics.step(DT, { active: bike, speed });
    shove = bike.userData.physics.shove;
  }
  assert.ok(shove, "struck");
  // Pushed toward -X: the bike's left (local -X at yaw 0).
  const sideways = shove.x;
  assert.ok(sideways < -2.2, "sideways " + sideways);
});

test("running a bicycle down neither stops a car nor hurts like a wall", () => {
  const me = vehicle(0, 0),
    bicycle = vehicle(0, -8, Math.PI / 2, {
      half: 0.6,
      bike: true,
      bicycle: true,
    });
  const sim = setup({ cars: [me, bicycle] });
  let worst = 0,
    least = Infinity;
  play(sim, me, 25, 1, ["KeyW"], (_t, v) => {
    worst = Math.max(worst, me.userData.physics.impact);
    least = Math.min(least, v);
  });
  assert.ok(Math.hypot(bicycle.position.x, bicycle.position.z + 8) > 1);
  assert.ok(least > 18, `slowed to ${least}`);
  assert.ok(worst < 8, `felt ${worst}`);
});

test("a burnt out car in the traffic can be pushed from behind", () => {
  const me = vehicle(0, 0),
    npc = aiCar(0, -10, 0, 0);
  npc.wreck = true;
  npc.root.userData.fire = { t: 0, heat: 0, char: 0, fuse: 1e9, blown: false };
  const sim = setup({ cars: [me], movers: [npc] });
  // traffic.ts leaves a wreck where it is.
  play(sim, me, 8, 2.5, ["KeyW"], () => (npc.v = 0));
  assert.ok(npc.root.position.z < -13, `stood at ${npc.root.position.z}`);
});

test("a car that gets its wheels back stands on them", () => {
  const me = vehicle(30, 0),
    car = vehicle(0, 0);
  const sim = setup({ cars: [me, car] });
  const ram = () => {
    me.position.set(5, 0.015, 0.3);
    me.rotation.y = Math.PI / 2;
    delete me.userData.physics;
    play(sim, me, 4, 1);
  };
  car.userData.parts = {
    front: 0,
    rear: 0,
    left: 0,
    right: 0,
    roof: 0,
    engine: 0,
    wheels: ["FL", "RL", "FR", "RR"].map((key, i) => ({
      key,
      x: i < 2 ? -0.78 : 0.78,
      z: i % 2 ? 1.2 : -1.2,
      damage: 1,
      lost: i < 2,
    })),
  };
  ram();
  const wheels = () => sim.physics.bodies.get(car).hull.wheels;
  assert.ok(wheels().some((w) => w.lost));
  delete car.userData.parts;
  ram();
  assert.ok(wheels().every((w) => !w.lost));
});
