import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { ragdoll, standingJoints } from "../../src/physics/ragdoll.js";
import { createKnockdown } from "../../src/physics/knockdown.js";
import { createSim } from "../../src/crowd/crowd-ai.js";
import { stepBodies } from "../../src/gameplay/props.js";
import { createCityCast } from "../../src/gameplay/shot-world.js";
import { advance, launch } from "../../src/gameplay/shooting.js";
import { holeAt, shatter } from "../../src/vehicles/glass.js";

const settle = (doll) => {
  for (let i = 0; i < 150; i++) doll.step(1 / 60);
  return doll.points;
};

test("a leg shot sweeps the feet along the shot and drops the trunk back towards the shooter", () => {
  const rest = standingJoints(1.76);
  // Shot travelling along +z into the left shin.
  const p = settle(
    ragdoll(rest, 0, 1, 2.6, {
      point: rest.LKnee.clone().lerp(rest.LAnkle, 0.5),
      dx: 0,
      dz: 1,
      power: 4.4,
    }),
  );
  for (const j of Object.values(p)) assert.ok(j.y < 0.4, "lying down");
  assert.ok(p.LAnkle.z > p.head.z + 0.6, "feet out along the shot");
  assert.ok(p.head.z < 0, "head lands back towards the shooter");
});

test("a chest shot drops the body away from the shooter", () => {
  const rest = standingJoints(1.76);
  const p = settle(
    ragdoll(rest, 0, 1, 2.6, {
      point: rest.neck.clone().lerp(rest.hips, 0.3),
      dx: 0,
      dz: 1,
      power: 4.4,
    }),
  );
  for (const j of Object.values(p)) assert.ok(j.y < 0.4);
  assert.ok(p.head.z > p.hips.z, "falls with the shot");
});

test("residents who are shot stay down and ignore later knocks", () => {
  const sim = createSim({ rnd: () => 0.5 });
  const a = sim.add({ x: 0, z: 0 }),
    b = sim.add({ x: 2, z: 0 });
  sim.talkGroup([a, b]);
  assert.ok(
    sim.shotDown(a, 0, 1, { point: new T.Vector3(), dx: 0, dz: 1, power: 4 }),
  );
  assert.equal(sim.shotDown(a, 0, 1), false);
  assert.equal(a.group, null);
  assert.equal(b.group, null);
  for (let i = 0; i < 60 * 30; i++) {
    sim.update(1 / 60, { x: 0, z: -3 });
    if (i === 300) sim.impact(a, 1, 0, 8);
    if (i === 400) sim.goto(a, 5, 5);
  }
  assert.equal(a.mode, "fallen");
  assert.ok(a.dead);
});

test("walkers that are shot never get back up", () => {
  const knocks = createKnockdown();
  const root = new T.Object3D();
  knocks.hit(root, 0, 1, 1.2, false, {
    point: new T.Vector3(0, 1, 0),
    power: 4,
  });
  for (let i = 0; i < 60 * 20; i++) knocks.update(1 / 60);
  assert.ok(knocks.dead(root));
  assert.ok(knocks.busy(root));
  assert.ok(knocks.state(root).tilt > 1.4);
  knocks.reset(root);
  assert.equal(knocks.dead(root), false);
});

test("loose fruit falls onto the cart bed, rolls off the edge and settles on the road", () => {
  const bed = { x: 0, z: 0, hx: 0.47, hz: 0.93, top: 0.883 };
  const bodies = [
    {
      x: 0,
      y: 1.1,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      r: 0.06,
      ax: 0,
      az: 0,
      wx: 0,
      wz: 0,
    },
    {
      x: 0.3,
      y: 1.1,
      z: 0,
      vx: 2.5,
      vy: 0.5,
      vz: 0,
      r: 0.06,
      ax: 0,
      az: 0,
      wx: 0,
      wz: 0,
    },
  ];
  for (let i = 0; i < 60 * 8; i++)
    stepBodies(bodies, 1 / 60, { ground: () => 0, beds: [bed] });
  assert.ok(Math.abs(bodies[0].y - (bed.top + 0.06)) < 0.01, "on the bed");
  assert.ok(Math.abs(bodies[1].y - 0.06) < 0.01, "on the road");
  assert.ok(bodies[1].x > bed.hx);
  assert.ok(bodies.every((b) => b.sleep));
});

test("bullets crack vehicle glass, pass through it and open a hole with repeated hits", () => {
  const car = new T.Group();
  car.userData = { half: 1.19, halfWidth: 0.7, height: 1.6 };
  const pane = new T.Mesh(
    new T.PlaneGeometry(1.2, 0.5),
    new T.MeshStandardMaterial({
      name: "FleetGlass",
      transparent: true,
      opacity: 0.4,
    }),
  );
  pane.position.set(0, 1.2, 0.5);
  const seat = new T.Mesh(
    new T.BoxGeometry(1, 0.6, 0.4),
    new T.MeshStandardMaterial({ name: "Seat" }),
  );
  seat.position.set(0, 0.9, -0.3);
  car.add(pane, seat);
  car.updateMatrixWorld(true);
  const cast = createCityCast({
    objects: [],
    ground: () => 0,
    cars: [car],
    movers: [],
    walkers: [],
    agents: [],
  });
  const shot = launch(
    "pistol",
    new T.Vector3(0, 1.2, 4),
    new T.Vector3(0, 1.16, -4),
    0,
  );
  const glass = advance(shot, 0.05, cast);
  assert.equal(glass.kind, "glass");
  assert.ok(glass.pass);
  assert.ok(shot.life > 0, "keeps flying");
  assert.equal(
    shatter(car, glass.mesh, glass.index, glass.local, glass.localNormal),
    "crack",
  );
  assert.notEqual(pane.material.name, undefined);
  let next;
  for (let i = 0; i < 4 && !(next?.kind === "vehicle"); i++)
    next = advance(shot, 0.02, cast);
  assert.equal(next.kind, "vehicle", "stopped by the seat behind the glass");
  assert.equal(
    shatter(car, glass.mesh, 0, glass.local, glass.localNormal),
    "crack",
  );
  assert.equal(
    shatter(car, glass.mesh, 0, glass.local, glass.localNormal),
    "break",
  );
  assert.ok(holeAt(car, pane, glass.local));
  // A later shot through the hole meets no glass.
  const through = launch(
    "pistol",
    new T.Vector3(0, 1.2, 4),
    new T.Vector3(0, 1.16, -4),
    0,
  );
  let first;
  for (let i = 0; i < 6 && !first; i++) first = advance(through, 0.02, cast);
  assert.equal(first.kind, "vehicle");
});
