import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import {
  COUNTER_HEIGHT,
  createVendorModels,
} from "../../src/districts/chowpatty-vendors.ts";
import { MENU } from "../../src/districts/chowpatty.ts";
import { createCityCast } from "../../src/gameplay/shot-world.ts";
import { createWares } from "../../src/gameplay/wares.ts";
import { createBreakables } from "../../src/physics/breakables.ts";
import { shelvesIn } from "../../src/physics/shelves.ts";
import RAPIER, { FRUIT, GROUND, groups } from "../../src/physics/rapier.ts";
import { createSpace } from "../../src/physics/space.ts";
import { districts } from "../../src/world/open/district-layout.ts";
import { createOpenWorld } from "../../src/world/open/index.ts";
import { teaCounter } from "../../src/world/tea-house.ts";

const DT = 1 / 60;
const dir = new URL("../../public/mumbai/", import.meta.url);

function loadMap(t) {
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture(),
  );
  t.mock.method(T.ImageLoader.prototype, "loadAsync", async () => ({}));
  t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response(readFileSync(new URL(url.slice("/mumbai/".length), dir))),
  );
  const scene = new T.Scene();
  return createOpenWorld(scene, {
    seaMaterial: new T.MeshBasicMaterial(),
    quality: "low",
  }).then((open) => ({ open, scene }));
}

const matrixOf = ({ mesh, index }) => {
  const m = new T.Matrix4();
  mesh.updateWorldMatrix(true, false);
  if (index === undefined) return mesh.matrixWorld.clone();
  mesh.getMatrixAt(index, m);
  return m.premultiply(mesh.matrixWorld);
};
/** The world box of a ware, from the vertices that draw it. */
function boundsOf(ware) {
  const box = new T.Box3(),
    p = new T.Vector3();
  for (const piece of ware.pieces) {
    const { mesh, run } = piece,
      m = matrixOf(piece);
    if (mesh.material.isMeshBasicMaterial && mesh.material.transparent)
      continue;
    const { index, attributes } = mesh.geometry,
      from = run?.start ?? 0,
      n = run?.count ?? (index ?? attributes.position).count;
    for (let i = from; i < from + n; i++)
      box.expandByPoint(
        p
          .fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
          .applyMatrix4(m),
      );
  }
  return box;
}
/** Every way one might aim at a ware from a couple of metres off. */
function* aims(ware) {
  const middle = boundsOf(ware).getCenter(new T.Vector3());
  for (const up of [0.15, 0.6, -0.12, 1.2, 4])
    for (let a = 0; a < 12; a++) {
      const way = new T.Vector3(
        Math.sin((a * Math.PI) / 6),
        -up,
        Math.cos((a * Math.PI) / 6),
      ).normalize();
      yield { from: middle.clone().addScaledVector(way, -2.2), way, middle };
    }
}

test("a shot at the green coconuts on a handcart knocks one off", async (t) => {
  const { open, scene } = await loadMap(t);
  await open.prime(400, -2200);
  open.update(400, -2200);
  const carts = [...open.shelves].filter(
    (s) => s.prop?.kind === "cart" && s.prop.variant < 1 / 3,
  );
  assert.ok(carts.length, "there are coconut carts near the J.J. flyover");
  const cart = carts[0],
    { prop } = cart;
  const space = createSpace({ ground: () => prop.y }),
    wares = createWares(scene, { space, shelves: () => open.shelves });
  const cast = createCityCast({
    objects: [],
    ground: () => prop.y,
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
    walls: open.shot,
    wares,
  });
  // From the road, at the front row.
  const aim = boundsOf(cart.wares[14]).getCenter(new T.Vector3()),
    from = aim.clone().add(new T.Vector3(3 * prop.sin, 0.5, 3 * prop.cos));
  const way = aim.clone().sub(from).normalize();
  assert.ok(open.ray(from, way, 6) < 3, "people still keep off the cart");
  assert.ok(open.shot(from, way, 6) > 3.2, "bullets do not");
  const hit = cast(from, from.clone().addScaledVector(way, 6));
  assert.equal(hit?.kind, "ware");
  assert.equal(hit.ref.ware.stuff, "fruit");
  const there = matrixOf(hit.ref.ware.pieces[0]);
  wares.shoot(hit.ref, hit.point, way.clone().multiplyScalar(300));
  assert.equal(
    matrixOf(hit.ref.ware.pieces[0]).determinant(),
    0,
    "gone from the cart",
  );
  assert.ok(wares.count >= 1);
  for (let i = 0; i < 60 * 12; i++) {
    space.step(DT);
    wares.update(DT);
  }
  let moved = 0;
  for (const { body, reach } of space.loose) {
    const p = space.at(body, { x: 0, y: 0, z: 0 });
    assert.ok(p.y > prop.y, "fell through the road: " + (p.y - prop.y));
    assert.ok(p.y < prop.y + 1.6, "flew off");
    assert.ok(body.isSleeping(), "still rolling");
    assert.ok(Math.hypot(p.x - prop.x, p.z - prop.z) < 12 + reach);
    if (Math.hypot(p.x - aim.x, p.y - aim.y, p.z - aim.z) > 0.15) moved++;
  }
  assert.ok(moved > 0, "it went somewhere");
  wares.reset();
  assert.equal(wares.count, 0);
  assert.equal(space.loose.size, 0);
  assert.deepEqual(
    matrixOf(hit.ref.ware.pieces[0]).elements,
    there.elements,
    "back on the cart",
  );
  assert.equal(cast(from, from.clone().addScaledVector(way, 6)).ref, hit.ref);
});

/**
 * Shoot the wares of a shelf, each from a full shelf, and see them leave.
 * Returns the names of those no shot can reach.
 */
function shootAll(shelf, wares, walls = () => Infinity, every = 1) {
  const cast = createCityCast({
    objects: [],
    ground: () => -100,
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
    walls,
    wares,
  });
  const missed = [];
  for (const [i, ware] of shelf.wares.entries()) {
    if (i % every) continue;
    let hit = null;
    for (const { from, way } of aims(ware)) {
      hit = cast(from, from.clone().addScaledVector(way, 5));
      if (hit?.kind === "ware" && hit.ref.ware === ware) break;
      hit = null;
    }
    if (!hit) {
      missed.push(i);
      continue;
    }
    const { burst } = wares.shoot(
      hit.ref,
      hit.point,
      new T.Vector3(0, 0, -300),
    );
    assert.equal(hit.ref.there, false);
    if (!burst) assert.ok(wares.count > 0);
    wares.reset();
    assert.equal(hit.ref.there, true);
  }
  return missed;
}

test("everything on the streamed street stalls can be shot off", async (t) => {
  const { open, scene } = await loadMap(t);
  const space = createSpace({ ground: () => -100 }),
    wares = createWares(scene, { space, shelves: () => open.shelves });
  const seen = new Map();
  for (const [x, z] of [
    [400, -2200],
    [300, -1000],
    [500, -3000],
  ]) {
    await open.prime(x, z);
    open.update(x, z);
    for (const shelf of open.shelves) {
      const { kind, variant } = shelf.prop ?? {};
      if (!kind) continue;
      const name =
        kind +
        (kind === "cart" ? Math.floor(3 * variant) : "") +
        (kind === "kiosk" ? +(variant < 0.5) : "");
      if (seen.has(name)) continue;
      const missed = shootAll(shelf, wares, open.shot);
      seen.set(name, [missed.length, shelf.wares.length]);
      assert.ok(
        missed.length <= 0.25 * shelf.wares.length,
        name + " out of reach: " + missed,
      );
    }
  }
  for (const name of [
    "cart0",
    "cart1",
    "cart2",
    "kiosk0",
    "kiosk1",
    "papers",
    "juice",
    "books",
    "pottery",
    "fish",
  ])
    assert.ok(seen.has(name), name + " not among " + [...seen.keys()]);
  t.diagnostic(JSON.stringify([...seen]));
});

test("everything on the district stalls can be shot off", async (t) => {
  const { open, scene } = await loadMap(t);
  const space = createSpace({ ground: () => -100 }),
    wares = createWares(scene, { space, shelves: () => open.shelves });
  const report = {};
  for (const name of ["Dharavi", "Juhu", "Borivali", "Bandra", "Aarey"]) {
    const s = districts.find((d) => d.name.startsWith(name));
    assert.ok(s, name + ": " + districts.map((d) => d.name));
    await open.prime(s.x, s.z);
    open.update(s.x, s.z);
    const here = [...open.shelves].filter(
      (shelf) =>
        !shelf.prop &&
        Math.hypot(shelf.sphere.center.x - s.x, shelf.sphere.center.z - s.z) <
          90,
    );
    assert.ok(here.length, name + " has stalls");
    let missed = 0,
      total = 0;
    for (const shelf of here) {
      missed += shootAll(shelf, wares, open.shot, 5).length;
      total += Math.ceil(shelf.wares.length / 5);
    }
    report[name] = [here.length, missed, total];
    assert.ok(missed <= 0.2 * total, name + ": " + missed + " of " + total);
  }
  t.diagnostic(JSON.stringify(report));
});

test("everything on the beach and tea counters can be shot off", (t) => {
  const model = createVendorModels(),
    report = {};
  for (const kind of [...MENU.map((m) => m[4]), "roaster"])
    for (const side of [1, -1]) {
      const scene = new T.Scene(),
        counter = model(kind);
      counter.rotation.y = -Math.PI / 2;
      counter.scale.x = side;
      counter.position.set(40, COUNTER_HEIGHT, 10);
      scene.add(counter);
      const before = counter.children.map((m) => m.geometry);
      const shelf = model.shelf(kind, counter, []);
      const space = createSpace({ ground: () => -100 }),
        wares = createWares(scene, { space, shelves: () => [shelf] });
      const missed = shootAll(shelf, wares);
      report[kind] = [missed.length, shelf.wares.length];
      assert.ok(shelf.wares.length > 5, kind);
      assert.ok(missed.length <= 0.1 * shelf.wares.length, kind + missed);
      assert.deepEqual(
        counter.children.map((m) => m.geometry),
        before,
        "counters share their geometry again",
      );
      assert.equal(scene.getObjectByName("Loose ware"), undefined);
    }
  const scene = new T.Scene();
  teaCounter(scene, () => {});
  const shelves = shelvesIn(scene);
  assert.equal(shelves.length, 7, "two counters and five strips of snacks");
  const space = createSpace({ ground: () => 0 }),
    wares = createWares(scene, { space, shelves: () => shelves });
  for (const shelf of shelves)
    assert.ok(shootAll(shelf, wares).length <= 0.1 * shelf.wares.length);
  t.diagnostic(JSON.stringify(report));
});

test("a thing shot off a merged counter lands and is drawn where it lies", () => {
  const model = createVendorModels(),
    scene = new T.Scene(),
    counter = model("coco"),
    twin = model("coco");
  counter.position.set(0, COUNTER_HEIGHT, 0);
  twin.position.set(6, COUNTER_HEIGHT, 0);
  scene.add(counter, twin);
  const bed = new T.Matrix4()
    .makeScale(2.6, COUNTER_HEIGHT, 1.66)
    .setPosition(0, COUNTER_HEIGHT / 2, 0);
  const shelf = model.shelf("coco", counter, [bed]);
  const space = createSpace(),
    wares = createWares(scene, { space, shelves: () => [shelf] });
  const whole = twin.children.map((m) => m.geometry);
  // A coconut from the top of the pile at the back.
  const top = shelf.wares
    .map((ware) => ({ ware, box: boundsOf(ware) }))
    .sort((a, b) => b.box.max.y - a.box.max.y)[0];
  const middle = top.box.getCenter(new T.Vector3());
  const ray = new T.Ray(
    middle.clone().add(new T.Vector3(0, 0, 3)),
    new T.Vector3(0, 0, -1),
  );
  const hit = wares.cast(ray, 6);
  assert.equal(hit.ref.ware, top.ware);
  wares.shoot(hit.ref, hit.point, new T.Vector3(0, 0, -300));
  const goods = counter.children[0];
  assert.notEqual(goods.geometry, whole[0]);
  assert.equal(
    goods.geometry.attributes.position,
    whole[0].attributes.position,
    "no vertices were copied",
  );
  assert.deepEqual(
    twin.children.map((m) => m.geometry),
    whole,
    "the next stall keeps its own",
  );
  for (let i = 0; i < 60 * 12; i++) {
    space.step(DT);
    wares.update(DT);
  }
  scene.updateMatrixWorld();
  const [first] = space.loose,
    at = space.at(first.body, { x: 0, y: 0, z: 0 });
  assert.ok(at.y < 0.2 && at.y > 0.05, "it lies on the sand: " + at.y);
  const drawn = new T.Box3();
  for (const { mesh } of first.own)
    drawn.union(
      mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld),
    );
  assert.ok(drawn.min.y > -0.12 && drawn.max.y < 0.45, JSON.stringify(drawn));
  assert.ok(drawn.getCenter(new T.Vector3()).distanceTo(at) < 0.12);
  // Nothing sank into the counter, and the rest of the pile stayed put.
  for (const { body, reach } of space.loose) {
    const p = space.at(body, { x: 0, y: 0, z: 0 });
    assert.ok(p.y > 0.03, "sank: " + p.y + " of " + reach);
  }
  assert.ok(space.loose.size < 8);
  // Shot again where it lies, it jumps.
  const again = wares.cast(
    new T.Ray(new T.Vector3(at.x, 2, at.z), new T.Vector3(0, -1, 0)),
    4,
  );
  assert.equal(again.ref, first);
  wares.shoot(again.ref, again.point, new T.Vector3(200, -50, 0));
  assert.ok(first.body.linvel().x > 1);
});

test("wares fly off a stall that breaks, and are back when it stands again", async (t) => {
  const { open, scene } = await loadMap(t);
  await open.prime(400, -2200);
  open.update(400, -2200);
  const shelf = [...open.shelves].find((s) => s.prop?.kind === "cart"),
    { prop } = shelf;
  const space = createSpace({ ground: () => prop.y }),
    wares = createWares(scene, { space, shelves: () => open.shelves });
  const breakables = createBreakables({
    space,
    yards: [open.yard],
    scene,
    onGive: wares.spill,
    onMend: wares.restock,
  });
  const before = shelf.wares.map((w) => matrixOf(w.pieces[0]).elements);
  const aim = new T.Vector3(prop.x, prop.y + 0.76, prop.z);
  for (let i = 0; i < 40 && !prop.broken; i++)
    breakables.hit(aim, new T.Vector3(1, 0, 0), 4.4);
  assert.ok(prop.broken);
  assert.ok(wares.count > 8, "loose: " + wares.count);
  for (const w of shelf.wares)
    assert.equal(matrixOf(w.pieces[0]).determinant(), 0);
  for (let i = 0; i < 60 * 10; i++) {
    space.step(DT);
    breakables.update(DT, prop);
    wares.update(DT);
  }
  for (const { body } of space.loose)
    assert.ok(space.at(body, { x: 0, y: 0, z: 0 }).y > prop.y - 0.02);
  breakables.reset();
  assert.equal(wares.count, 0);
  assert.equal(space.loose.size, 0);
  assert.deepEqual(
    shelf.wares.map((w) => matrixOf(w.pieces[0]).elements),
    before,
  );
});

test("a round flat basket lies on the road and does not sink through", () => {
  const g = new T.CylinderGeometry(0.236, 0.236, 0.106, 12),
    hull = new Float32Array(g.attributes.position.array);
  for (let n = 0; n < 12; n++) {
    const space = createSpace(),
      body = space.add(
        RAPIER.RigidBodyDesc.dynamic()
          .setCcdEnabled(true)
          .setAngvel({ x: n % 5, y: 0, z: (n % 3) - 1 }),
        1 + 0.53 * n,
        0.9,
        2 + 0.31 * n,
      );
    space.world.createCollider(
      RAPIER.ColliderDesc.convexHull(hull)
        .setDensity(420)
        .setCollisionGroups(groups(FRUIT, GROUND)),
      body,
    );
    space.loose.add({ body, reach: 0.25 });
    for (let i = 0; i < 180; i++) space.step(DT);
    assert.ok(space.at(body, {}).y > 0.03, "sank at " + n);
    space.free();
  }
});

/**
 * Shoot down at a spread of wares from the front of a stall. Returns how far
 * each got within two seconds.
 */
function scatter(shelf, wares, space, front) {
  const went = [];
  const eye = shelf.sphere.center.clone().addScaledVector(front, 2.2);
  const step = Math.max(1, Math.floor(shelf.wares.length / 12));
  for (let i = 0; i < shelf.wares.length; i += step) {
    const c = boundsOf(shelf.wares[i]).getCenter(new T.Vector3()),
      from = eye.clone().setY(c.y + 0.55),
      way = c.sub(from).normalize();
    const hit = wares.cast(new T.Ray(from, way), 5);
    if (hit?.kind !== "ware") continue;
    const was = hit.ref.box.getCenter(new T.Vector3()),
      { burst } = wares.shoot(
        hit.ref,
        hit.point,
        way.clone().multiplyScalar(300),
      );
    if (!burst) {
      const [shot] = space.loose;
      let far = 0;
      for (let k = 0; k < 120; k++) {
        space.step(DT);
        wares.update(DT);
        far = Math.max(far, was.distanceTo(space.at(shot.body, {})));
        const v = shot.body.linvel();
        assert.ok(Math.hypot(v.x, v.y, v.z) < 12, "blown away");
      }
      went.push(far);
    }
    wares.reset();
  }
  return went.sort((a, b) => a - b);
}

test("what is shot leaves its place, however tightly it is packed", async (t) => {
  let seed = Number(process.env.SEED ?? 1);
  t.mock.method(Math, "random", () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  const { open, scene } = await loadMap(t);
  const seen = new Set(),
    check = (name, went) => {
      // Pots and bottles break where they stand.
      if (!went.length) return;
      const stuck = went.filter((d) => d < 0.1).length;
      assert.ok(stuck <= 0.25 * went.length, name + ": " + went);
      assert.ok(went[went.length >> 1] > 0.2, name + ": " + went);
    };
  for (const [x, z] of [
    [400, -2200],
    [300, -1000],
  ]) {
    await open.prime(x, z);
    open.update(x, z);
    for (const shelf of open.shelves) {
      const { prop } = shelf;
      if (!prop) continue;
      const name = prop.kind + Math.floor(3 * prop.variant);
      if (seen.has(name)) continue;
      seen.add(name);
      const space = createSpace({ ground: () => prop.y }),
        wares = createWares(scene, { space, shelves: () => [shelf] });
      const front = new T.Vector3(prop.sin, 0, prop.cos);
      check(name, scatter(shelf, wares, space, front));
    }
  }
  const model = createVendorModels();
  for (const kind of MENU.map((m) => m[4])) {
    const beach = new T.Scene(),
      counter = model(kind);
    counter.position.y = COUNTER_HEIGHT;
    beach.add(counter);
    const bed = new T.Matrix4()
      .makeScale(2.6, COUNTER_HEIGHT, 1.66)
      .setPosition(0, COUNTER_HEIGHT / 2, 0);
    const shelf = model.shelf(kind, counter, [bed]),
      space = createSpace(),
      wares = createWares(beach, { space, shelves: () => [shelf] });
    check(kind, scatter(shelf, wares, space, new T.Vector3(0, 0, 1)));
  }
});

test("a clay pot goes to pieces when shot, and when it comes down hard", async (t) => {
  const { open, scene } = await loadMap(t);
  let shelf = null;
  for (const [x, z] of [
    [400, -2200],
    [300, -1000],
    [500, -3000],
  ]) {
    await open.prime(x, z);
    open.update(x, z);
    shelf = [...open.shelves].find((s) => s.prop?.kind === "pottery");
    if (shelf) break;
  }
  assert.ok(shelf, "a pottery stall somewhere");
  const { prop } = shelf;
  const pots = shelf.wares.filter((w) => w.stuff === "clay");
  assert.ok(pots.length >= 15, "pots and bells: " + pots.length);
  const space = createSpace({ ground: () => prop.y }),
    broke = [];
  const wares = createWares(scene, {
    space,
    shelves: () => open.shelves,
    onShatter: (box, color, push) => broke.push({ box, color, push }),
  });
  const breakables = createBreakables({
    space,
    yards: [open.yard],
    scene,
    onGive: wares.spill,
    onMend: wares.restock,
  });
  // Shot: nothing is left of it but the pieces.
  const missed = shootAll(shelf, wares, open.shot);
  assert.ok(missed.length <= 0.25 * shelf.wares.length, "out of reach");
  assert.ok(broke.length >= pots.length - missed.length - 2, "" + broke.length);
  for (const { box, color } of broke) {
    assert.ok(!box.isEmpty() && box.getSize(new T.Vector3()).y < 1);
    assert.ok(color.r > color.b, "terracotta, not " + color.getHexString());
  }
  // The stall falls apart: what flies off breaks where it lands.
  broke.length = 0;
  for (let i = 0; i < 40 && !prop.broken; i++)
    breakables.hit(
      new T.Vector3(prop.x, prop.y + 0.76, prop.z),
      new T.Vector3(1, 0, 0),
      4.4,
    );
  assert.ok(prop.broken);
  for (let i = 0; i < 60 * 6; i++) {
    space.step(DT);
    breakables.update(DT, prop);
    wares.update(DT);
  }
  assert.ok(broke.length > 5, "broke on landing: " + broke.length);
  for (const { box } of broke) {
    const y = box.getCenter(new T.Vector3()).y;
    assert.ok(y > prop.y - 0.1 && y < prop.y + 3, "where it landed: " + y);
  }
  breakables.reset();
  assert.equal(wares.count, 0);
});
