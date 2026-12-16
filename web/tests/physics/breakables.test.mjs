import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createBreakables, cluster } from "../../src/physics/breakables.ts";
import { ownInstances } from "../../src/physics/props.ts";
import { createPhysics } from "../../src/physics/solver.ts";
import { createWreckage } from "../../src/render/wreckage.ts";
import { ignite, onExplosion, stepFire } from "../../src/vehicles/fire.ts";
import {
  condition,
  damageVehicle,
  partsOf,
  repair,
  wreck,
} from "../../src/vehicles/damage.ts";
import { makeRoadClear } from "../../src/vehicles/collisions.ts";
import { drive } from "../../src/vehicles/physics.ts";
import { createYard } from "../../src/world/yard.ts";

const DT = 1 / 60;

function car(x = 0, z = 0, yaw = 0, extra = {}) {
  const root = new T.Group();
  Object.assign(root.userData, { half: 1.19 }, extra);
  root.add(
    new T.Mesh(new T.BoxGeometry(1.7, 1.4, 4), new T.MeshStandardMaterial()),
  );
  root.position.set(x, 0.015, z);
  root.rotation.y = yaw;
  return root;
}

// An open street with the given props on it, each drawn as a few boxes.
function street(props, cars = [car()], options = {}) {
  const scene = new T.Scene(),
    posts = [],
    yard = createYard(posts),
    items = [],
    cube = new T.BoxGeometry(),
    paint = new T.MeshStandardMaterial();
  scene.add(...cars);
  for (const [kind, x, z, { w, d, h }, boxes] of props)
    yard.declare(kind, x, z, { w, d, h }, () => {
      posts.push([x, z, Math.max(w, d) / 2]);
      for (const [y, sx, sy, sz, u = 0] of boxes) {
        const m = new T.Matrix4().makeScale(sx, sy, sz);
        m.setPosition(x + u, y, z);
        items.push([m, yard.owner]);
      }
    });
  const mesh = new T.InstancedMesh(cube, paint, items.length);
  items.forEach(([m], i) => {
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new T.Color(0x886644));
  });
  ownInstances(
    mesh,
    items.map((i) => i[1]),
  );
  scene.add(mesh);
  yard.gather(scene);
  const clear = ({ x, z, y = 0 }, r) =>
    !posts.some(
      ([a, b, s, , prop]) =>
        !prop.broken &&
        y < prop.h &&
        (x - a) ** 2 + (z - b) ** 2 < (r + s) ** 2,
    );
  const smashes = [],
    bursts = [];
  const roadClear = makeRoadClear({
    cars,
    canMove: clear,
    smash: (...a) => breakables.strike(...a),
  });
  const physics = createPhysics({
    cars,
    roadClear,
    clear: roadClear.point,
    ...options,
  });
  const breakables = createBreakables({
    space: physics.space,
    yards: [yard],
    scene,
    onSmash: (s) => smashes.push(s),
    onBurst: (at) => bursts.push(at),
  });
  physics.furnish(breakables);
  return {
    scene,
    yard,
    mesh,
    physics,
    breakables,
    roadClear,
    smashes,
    bursts,
    cars,
  };
}
const LAMP = [
  "fortLamp",
  0,
  -8,
  { w: 0.26, d: 0.26, h: 7.8 },
  [
    [3.5, 0.13, 7, 0.13],
    [7.7, 1, 0.16, 0.4, 1.5],
  ],
];
const BIN = [
  "bin",
  0,
  -8,
  { w: 0.64, d: 0.64, h: 0.93 },
  [
    [0.5, 0.6, 0.9, 0.6],
    [0.97, 0.64, 0.04, 0.64],
  ],
];
const CART = [
  "cart",
  0,
  -8,
  { w: 1.1, d: 1.98, h: 2.7 },
  Array.from({ length: 24 }, (_, i) => [
    0.3 + (i % 4) * 0.2,
    0.2,
    0.06,
    0.9,
    ((i % 5) - 2) * 0.2,
  ]),
];
const tree = (h) => [
  "tree",
  0,
  -8,
  { w: 0.4, d: 0.4, h },
  [
    [h * 0.3, 0.4, h * 0.6, 0.4],
    [h * 0.7, 4, 3, 4],
  ],
];
const upright = ({ body }) =>
  new T.Vector3(0, 1, 0).applyQuaternion(
    new T.Quaternion().copy(body.rotation()),
  ).y;

function run(world, speed, seconds = 1.5, keys = new Set()) {
  const [me] = world.cars;
  let v = speed,
    least = Infinity;
  for (let i = 0; i < seconds / DT; i++) {
    v = drive(me, v, DT, keys, world.roadClear);
    v = world.physics.step(DT, { active: me, speed: v });
    world.breakables.update(DT, me.position);
    least = Math.min(least, v);
  }
  return { v, least };
}

test("a bin hardly slows a car, a lamp post costs it several m/s", () => {
  const lose = (prop, speed) => {
    const world = street([prop]);
    const { v } = run(world, speed, 1.2);
    assert.equal(world.smashes.length, 1, prop[0] + " broke");
    assert.ok(
      world.cars[0].position.z < -8.5,
      "carried on through the " + prop[0],
    );
    return speed - v;
  };
  const bin = lose(BIN, 14),
    lamp = lose(LAMP, 14);
  assert.ok(lamp > bin + 2, `lamp ${lamp}, bin ${bin}`);
  assert.ok(lamp < 9, "lamp " + lamp);
});

test("a lamp post stops a car at walking pace, and wears from it", () => {
  const world = street([LAMP]);
  run(world, 3, 4, new Set());
  assert.equal(world.smashes.length, 0);
  assert.ok(world.cars[0].position.z > -8);
  // Again and again at a speed it stands once.
  const [prop] = world.yard.props;
  let hits = 0;
  while (!prop.broken && hits < 40) {
    world.breakables.strike(
      world.cars[0],
      { x: 0, y: 0, z: -5.9 },
      { x: 0, z: -3, w: 0 },
    );
    hits++;
  }
  assert.ok(hits > 1 && hits < 40, hits + " hits");
});

test("the pieces leave the scenery, come to rest and can be mended", () => {
  const world = street([CART]);
  const before = world.mesh.instanceMatrix.array.slice();
  run(world, 12, 1);
  const [prop] = world.yard.props;
  assert.ok(prop.broken);
  assert.ok(world.breakables.pieces.length > 2);
  const e = new T.Matrix4();
  world.mesh.getMatrixAt(0, e);
  assert.equal(e.elements[0], 0, "no longer drawn in place");
  run(world, 0, 12, new Set(["Space"]));
  for (const { body } of world.breakables.pieces) {
    const { x, y, z } = body.translation();
    assert.ok(y > -0.1 && y < 1.8, "lies on the road: " + y);
    assert.ok(Number.isFinite(x + z));
  }
  // One may still be settling on the heap.
  const restless = world.breakables.pieces.filter(
    ({ body }) =>
      !body.isSleeping() && Math.hypot(...Object.values(body.linvel())) > 0.1,
  );
  assert.ok(restless.length <= 1, "at rest");
  world.breakables.reset();
  assert.equal(world.breakables.pieces.length, 0);
  assert.ok(!prop.broken);
  assert.deepEqual(world.mesh.instanceMatrix.array, before);
  assert.equal(world.physics.space.loose.size, 0);
});

test("what broke far behind stands again later", () => {
  const world = street([BIN]);
  run(world, 12, 1);
  const [prop] = world.yard.props;
  assert.ok(prop.broken);
  for (let i = 0; i < 50; i++) world.breakables.update(1, { x: 20, z: 0 });
  assert.ok(prop.broken, "not while anyone is near");
  world.breakables.update(1, { x: 400, z: 0 });
  assert.ok(!prop.broken);
});

test("a blast fells what is near and throws cars about", () => {
  const me = car(0, 30),
    other = car(4, 0),
    burning = car(0, 0);
  const world = street(
    [
      [CART[0], 0, -4, CART[3], CART[4].map((b) => [...b])],
      [BIN[0], 0, -30, BIN[3], BIN[4]],
    ],
    [me, other, burning],
  );
  world.physics.step(DT, { active: me, speed: 0 });
  const at = { x: 0, y: 0.4, z: 0, reach: 9, power: 9000 };
  assert.equal(world.breakables.blast(0, 0.4, 0, 9, 4500), 1);
  world.physics.blast({ ...at, source: burning });
  let high = 0;
  for (let i = 0; i < 60 * 8; i++) {
    world.physics.step(DT, { active: me, speed: 0 });
    high = Math.max(high, burning.userData.rollBody?.position.y ?? 0);
  }
  assert.ok(high > 0.2 && high < 4, "the car that blew up jumps: " + high);
  assert.ok(other.position.x > 4.4, "its neighbour is shoved away");
  assert.ok(other.position.x < 25);
  assert.ok((other.userData.damage ?? 0) > 0);
  assert.equal(me.position.z, 30);
});

test("a fire reaches the tank once, and not on a bicycle", () => {
  const root = car(),
    cycle = car(0, 0, 0, { bike: true, bicycle: true });
  let bangs = [];
  const off = onExplosion((r) => bangs.push(r));
  ignite(root);
  ignite(cycle);
  for (let t = 0; t < 60; t += 0.1) {
    stepFire(root, 0.1);
    stepFire(cycle, 0.1);
    if (t < 9) assert.equal(bangs.length, 0);
  }
  off();
  assert.deepEqual(bangs, [root]);
});

test("an explosion takes wheels off; repair puts them back", () => {
  const root = car();
  for (const [x, z] of [
    [-0.7, -1.3],
    [0.7, -1.3],
    [-0.7, 1.3],
    [0.7, 1.3],
  ]) {
    const w = new T.Mesh(
      new T.CylinderGeometry(0.3, 0.3, 0.2).rotateZ(Math.PI / 2),
      new T.MeshStandardMaterial(),
    );
    w.name = "Wheel";
    w.position.set(x, 0.3, z);
    root.add(w);
  }
  const scene = new T.Scene();
  scene.add(root);
  wreck(root);
  const gone = partsOf(root).wheels.filter((w) => w.lost);
  assert.equal(gone.length, 2);
  const hidden = () =>
    root.children.filter((o) => o.name === "Wheel" && !o.visible).length;
  assert.equal(hidden(), 2);
  repair(root);
  assert.equal(hidden(), 0);
});

test("pieces of one thing are grouped by where they are", () => {
  const at = [0, 0.1, 5, 5.1, 9].map((x) => new T.Vector3(x, 0, 0));
  const of = cluster(at, 3);
  assert.equal(of[0], of[1]);
  assert.equal(of[2], of[3]);
  assert.equal(new Set(of).size, 3);
});

test("wreckage keeps its batches packed as pieces come and go", () => {
  const scene = new T.Scene(),
    wreckage = createWreckage(scene),
    geometry = new T.BoxGeometry(),
    material = new T.MeshStandardMaterial();
  const add = (x) =>
    wreckage.add(
      [
        {
          geometry,
          material,
          matrix: new T.Matrix4().makeTranslation(x, 0, 0),
          color: new T.Color(x / 100, 0, 0),
        },
      ],
      new T.Matrix4(),
    );
  const drawn = Array.from({ length: 70 }, (_, i) => add(i));
  drawn.filter((_, i) => i % 2).forEach((d) => d.free());
  drawn[2].move(new T.Matrix4().makeTranslation(0, 3, 0));
  wreckage.flush();
  assert.equal(wreckage.batches.size, 1);
  const { mesh } = [...wreckage.batches.values()][0];
  assert.equal(mesh.count, 35);
  const m = new T.Matrix4(),
    xs = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    xs.push(m.elements[12]);
    if (m.elements[12] === 2) assert.equal(m.elements[13], 3);
  }
  assert.deepEqual(
    xs.sort((a, b) => a - b),
    Array.from({ length: 35 }, (_, i) => 2 * i),
  );
});

test("a wheel that keeps being hit comes off, but never the last two", () => {
  const root = car();
  const { wheels } = partsOf(root);
  const whole = condition(root).top;
  for (let i = 0; i < 60; i++)
    for (const w of wheels)
      damageVehicle(root, 12, -Math.sign(w.x), 0, w.x * 1.2, w.z);
  const on = wheels.filter((w) => !w.lost).length;
  assert.equal(on, 2);
  assert.ok(condition(root).top < 0.5 * whole);
  repair(root);
  assert.ok(partsOf(root).wheels.every((w) => !w.lost));
});

// The way a tree comes down is partly chance: the same chances every run.
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("a tree snaps off its stump and comes to lie on the ground", (t) => {
  // The last three drop the trunk against the moving car, which once sent it
  // off at 100 km/h.
  for (const seed of [1, 2, 3, 122, 2142, 2770]) {
    t.mock.method(Math, "random", seeded(seed));
    const world = street([tree(9)]);
    run(world, 17, 6);
    const [prop] = world.yard.props,
      [trunk] = world.breakables.pieces,
      [me] = world.cars;
    assert.ok(prop.broken);
    assert.equal(world.breakables.pieces.length, 1, "in one piece");
    assert.ok(Math.abs(upright(trunk)) < 0.35, "lies down: " + upright(trunk));
    const { x, y, z } = trunk.body.translation();
    assert.ok(Math.hypot(x, z + 8) < 8, "near where it stood");
    assert.ok(y < 1.8, "on the ground: " + y);
    assert.ok(
      Math.abs(me.position.x) < 2 && me.position.z > -22,
      "the car is not flung away: " + me.position.toArray(),
    );
    const drawn = world.scene.children.filter(
      (o) => o.name === "Wreckage" && o.count,
    ).length;
    world.breakables.reset();
    assert.ok(drawn >= 2, "trunk and stump");
    assert.ok(
      world.scene.children.every((o) => o.name !== "Wreckage" || !o.count),
      "the stump goes when the tree is back",
    );
  }
});

test("the bigger the tree, the more it takes to fell", () => {
  const fells = (h, speed) => {
    const world = street([tree(h)]);
    run(world, speed, 1.5);
    return world.smashes.length === 1;
  };
  assert.ok(fells(5, 7));
  assert.ok(!fells(9, 7));
  assert.ok(fells(9, 14));
});

test("a lamp post coming down breaks the stall it lands on", () => {
  // Without its head, which would twist it as it falls.
  const post = ["fortLamp", 0, -8, LAMP[3], [LAMP[4][0]]],
    stall = [CART[0], 0, -2.2, CART[3], CART[4]];
  const world = street([post, stall], [car(0, 60)]);
  const { breakables, physics, yard } = world;
  const [lamp, cart] = yard.props;
  const hitter = car(0, -13, Math.PI);
  breakables.strike(hitter, { x: 0, y: 0, z: -10 }, { x: 0, z: 8, w: 0 });
  assert.ok(lamp.broken && !cart.broken);
  // Tip it towards the cart, whichever way the blow sent it.
  breakables.pieces[0].body.setLinvel({ x: 0, y: 0, z: 1 }, true);
  breakables.pieces[0].body.setAngvel({ x: 1, y: 0, z: 0 }, true);
  for (let i = 0; i < 240; i++) {
    physics.step(DT, { active: world.cars[0], speed: 0 });
    breakables.update(DT, null);
  }
  assert.ok(cart.broken);
  assert.equal(world.smashes.at(-1).cause, "debris");
});

test("pieces that hit something hard come apart further", () => {
  const world = street([CART]);
  run(world, 10, 0.8);
  const { breakables, physics } = world;
  const big = breakables.pieces.find((p) => p.parts.length > 1);
  assert.ok(big);
  const parts = breakables.pieces.reduce((n, p) => n + p.parts.length, 0);
  space(big, { x: 0, y: 30, z: -60 });
  function space({ body }, at) {
    physics.space.place(body, at.x, 1.5, at.z);
    body.setLinvel({ x: 0, y: -14, z: 0 }, true);
  }
  for (let i = 0; i < 30; i++) {
    physics.step(DT, { active: world.cars[0], speed: 0 });
    breakables.update(DT, null);
  }
  assert.ok(!breakables.pieces.includes(big), "split");
  assert.equal(
    breakables.pieces.reduce((n, p) => n + p.parts.length, 0),
    parts,
    "nothing is lost or drawn twice",
  );
});

test("a holed gas cylinder goes up a moment later, a nudged one doesn't", () => {
  const BOTTLES = [
    "cylinders",
    0,
    -8,
    { w: 0.8, d: 0.4, h: 0.9 },
    [[0.4, 0.3, 0.8, 0.3]],
  ];
  const world = street([BOTTLES]);
  const { breakables, yard } = world,
    [prop] = yard.props;
  for (let i = 0; i < 20 && !prop.broken; i++)
    breakables.hit({ x: 0, y: 0.4, z: -8 }, new T.Vector3(0, 0, -1), 3);
  assert.ok(prop.broken);
  assert.equal(world.bursts.length, 0);
  for (let i = 0; i < 60; i++) breakables.update(DT, null);
  assert.equal(world.bursts.length, 1);
  assert.ok(Math.hypot(world.bursts[0].x, world.bursts[0].z + 8) < 0.01);

  const slow = street([BOTTLES]);
  slow.breakables.strike(
    slow.cars[0],
    { x: 0, y: 0, z: -5.7 },
    { x: 0, z: -3, w: 0 },
  );
  for (let i = 0; i < 60; i++) slow.breakables.update(DT, null);
  assert.ok(slow.yard.props[0].broken);
  assert.equal(slow.bursts.length, 0);
});

test("a falling trunk knocks down who stands under it", () => {
  const agent = { x: 0.4, y: 0, z: -11, role: "walker" },
    hits = [];
  const crowd = {
    agents: [agent],
    impact: (a, nx, nz, speed) => hits.push([a, speed]),
  };
  const world = street([tree(7)], [car(0, 40)], { crowd: () => crowd });
  const { breakables, physics } = world;
  breakables.strike(car(0, 0), { x: 0, y: 0, z: -5.9 }, { x: 0, z: -13, w: 0 });
  const [trunk] = breakables.pieces;
  // Straight at them.
  trunk.body.setAngvel({ x: -1, y: 0, z: 0 }, true);
  trunk.body.setLinvel({ x: 0, y: 0, z: -3 }, true);
  for (let i = 0; i < 180; i++) {
    physics.step(DT, { active: world.cars[0], speed: 0 });
    breakables.update(DT, null);
  }
  assert.ok(hits.length > 0);
  assert.ok(hits.every(([a, v]) => a === agent && v > 1 && v <= 8));
});

test("rubble falls at the foot of the wall and is cleared away", () => {
  const world = street([]);
  const { breakables, physics } = world;
  const lump = {
    shape: "chunk",
    size: [0.2, 0.2, 0.2],
    mass: 9,
    tint: new T.Color(1, 1, 1),
    stuff: "stone",
  };
  breakables.spill(
    { x: 0, y: 0.6, z: -20 },
    new T.Vector3(0, 0, 1),
    14,
    Array.from({ length: 9 }, () => lump),
    { wide: 0.5, low: -0.3, high: 0.9 },
  );
  assert.equal(breakables.pieces.length, 9);
  for (let i = 0; i < 300; i++) {
    physics.step(DT, { active: world.cars[0], speed: 0 });
    breakables.update(DT, null);
  }
  for (const { body } of breakables.pieces) {
    const { x, y, z } = body.translation();
    assert.ok(y < 0.4 && Math.hypot(x, z + 20) < 14);
  }
  for (let i = 0; i < 40; i++) breakables.update(1, null);
  assert.equal(breakables.pieces.length, 0);
  assert.equal(physics.space.loose.size, 0);
});

test("fruit rolls on where a box stays put", () => {
  const world = street([]);
  const { breakables, physics } = world;
  const ware = (shape) => ({
    shape,
    size: [0.2, 0.2, 0.2],
    mass: 1,
    tint: new T.Color(1, 1, 1),
    stuff: "plastic",
  });
  breakables.spill(
    { x: 0, y: 0.3, z: -20 },
    new T.Vector3(0, 0, 1),
    0,
    [ware("ball"), ware("box")],
    { wide: 0, low: 0, high: 0 },
  );
  const [ball, box] = breakables.pieces.map((p) => p.body);
  ball.setTranslation({ x: -3, y: 0.15, z: -20 }, true);
  box.setTranslation({ x: 3, y: 0.15, z: -20 }, true);
  for (const body of [ball, box]) {
    body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 3 }, true);
  }
  for (let i = 0; i < 120; i++) {
    physics.step(DT, { active: world.cars[0], speed: 0 });
    breakables.update(DT, null);
  }
  const went = (body) => body.translation().z + 20;
  assert.ok(went(ball) > 2 * went(box), `${went(ball)} and ${went(box)}`);
});
