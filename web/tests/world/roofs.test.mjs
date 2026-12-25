import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { loadMap } from "./load-map.mjs";
import { fly, flightState } from "../../src/vehicles/flight.ts";
import { STYLE } from "../../src/world/open/geo.ts";
import { foundations } from "../../src/world/open/landmarks.ts";
import { roofOf } from "../../src/world/open/rooftops.ts";
import { strike, topAt } from "../../src/world/roofs.ts";
import { TERRACE_LOT, landOn, spots } from "./rooftop-kit.mjs";

const noop = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : noop),
  apply: () => noop,
});

/** A streamed neighbourhood with its buildings, nearest first. */
async function around(t, x, z) {
  const scene = new T.Scene(),
    open = await loadMap(t, scene);
  await open.prime(x, z);
  for (let i = 0; i < 300; i++) open.update(x, z, 0, 0, 50);
  scene.updateMatrixWorld(true);
  const held = [...open.streamer.held.values()].filter((h) => h.tile?.ready);
  const list = held
    .flatMap((h) => h.tile.buildings.map((b) => ({ b, drawn: h.handle })))
    .sort(
      (p, q) =>
        Math.hypot(p.b.x - x, p.b.z - z) - Math.hypot(q.b.x - x, q.b.z - z),
    );
  return { open, list };
}

test("a helicopter lands on flat roofs, and its pilot can walk about up there", async (t) => {
  const { open, list } = await around(t, 0, -4400);
  const flat = list.filter(({ b }) => roofOf(b).flat).slice(0, 60);
  let landed = 0;
  for (const { b } of flat) {
    const { y } = roofOf(b),
      f = landOn(b, y, open);
    if (!f) continue;
    landed++;
    assert.ok(f.perched && !f.airborne && f.altitude === 0);
    assert.ok(Math.abs(f.y - y - 0.085) < 1e-9 || f.y > y + 3, "on the floor");
    // Somewhere on it to step out, and nowhere to sink through it.
    const floor = f.y - 0.085,
      beside = [1.75, -1.75].flatMap((u) =>
        [2.3, 3.4, -2.6, -4.3].map((v) => ({
          x: f.x + Math.sign(u) * 2.75 * Math.cos(f.yaw) + v * Math.sin(f.yaw),
          z: f.z - Math.sign(u) * 2.75 * Math.sin(f.yaw) + v * Math.cos(f.yaw),
          y: floor,
        })),
      );
    assert.ok(
      beside.some(
        (p) => open.height(p.x, p.z, floor) === floor && open.clear(p, 0.32),
      ),
      "no way out at " + [b.x, b.z],
    );
    // Down in the street the building is as solid as it was.
    assert.equal(open.clear({ x: b.x, z: b.z, y: b.y }, 0.32), false);
    assert.equal(open.clear({ x: b.x, z: b.z }, 0.32), false);
  }
  assert.ok(landed >= 54, landed + " of " + flat.length);
});

test("tiled, sheeted and unfinished roofs hold a helicopter off", async (t) => {
  const { open, list } = await around(t, 600, -1500);
  const styles = new Set();
  for (const { b } of list.filter(({ b }) => !roofOf(b).flat).slice(0, 40)) {
    styles.add(b.style);
    assert.equal(landOn(b, roofOf(b).y, open), null);
  }
  assert.ok(styles.size > 1);
});

test("the roofs that are walked on are the ones that are drawn", async (t) => {
  const { open, list } = await around(t, 0, -4400);
  const ray = new T.Raycaster();
  let seen = 0,
    all = 0;
  for (const { b, drawn } of list.slice(0, 40)) {
    if (!roofOf(b).flat || b.style === STYLE.tower) continue;
    for (const p of spots(b)) {
      ray.set(new T.Vector3(p.x, b.y + b.h + 40, p.z), new T.Vector3(0, -1, 0));
      const [hit] = ray.intersectObject(drawn, true),
        { y } = open.roof(p.x, p.z, b.y + b.h + 40);
      // Aerials and washing are only for looking at.
      seen += Math.abs(hit.point.y - y) < 0.13;
      all++;
    }
  }
  assert.ok(all > 100 && seen > all * 0.85, seen + " of " + all);
});

test("walking off a roof clears the wall, and a parked helicopter the street", async (t) => {
  const { open, list } = await around(t, 1500, -9000);
  const { b } = list.find(
    ({ b }) => b.style === STYLE.tower && b.h > 20 && roofOf(b).flat,
  );
  const { y } = roofOf(b),
    edge = (off) => ({
      x: b.x + (b.w / 2 + off) * b.cos,
      z: b.z - (b.w / 2 + off) * b.sin,
      y,
    });
  assert.equal(open.height(edge(0.2).x, edge(0.2).z, y), y);
  assert.ok(open.clear(edge(0.2), 0.32));
  const fallen = edge(0.36);
  assert.ok(open.height(fallen.x, fallen.z, y) < y - 15);
  assert.ok(open.clear({ ...fallen, y: y - 10 }, 0.32));

  const plane = open.airplanes.find((a) => a.f.id === "helicopter");
  plane.board();
  Object.assign(plane.f, edge(-1.2), { y: y + 0.085, perched: true, yaw: 0 });
  plane.park();
  const { x, z } = plane.f;
  assert.equal(open.clear({ x, z, y }, 0.32), false);
  for (const d of [-7, -5, 2]) {
    const under = { x, z: z + d, y: open.height(x, z + d) };
    plane.board();
    const free = open.clear(under, 0.32);
    plane.park();
    assert.equal(open.clear(under, 0.32), free);
  }
  plane.park(true);
  assert.equal(plane.f.perched, false);
});

test("hangars, the car park and Terminal 2 have roofs to land on", async (t) => {
  const { open } = await around(t, 1700, -5950);
  for (const [x, z, high] of [
    [1255, -5891, 15],
    [1511, -5905, 15],
    [1700, -6007, 15],
    [1700, -5887, 21.5],
  ]) {
    await open.prime(x, z);
    open.update(x, z);
    const top = open.roof(x, z, 200);
    assert.ok(top.flat);
    assert.ok(Math.abs(top.y - open.height(x, z) - high) < 1.5, String(top.y));
    const f = landOn(
      { x, z, w: 20, d: 20, yaw: 0, cos: 1, sin: 0 },
      top.y,
      open,
    );
    assert.ok(f?.perched);
    assert.equal(open.height(x, z, top.y), top.y);
  }
});

const beside = (b, u, v) => ({
  x: b.x + u * b.cos + v * b.sin,
  z: b.z - u * b.sin + v * b.cos,
});

test("Terminal 1, CSMT and Antilia can be landed on, and walked over as drawn", async (t) => {
  const scene = new T.Scene(),
    open = await loadMap(t, scene),
    ray = new T.Raycaster(),
    down = new T.Vector3(0, -1, 0);
  for (const [id, spots] of [
    // The middle vault, an end one, and the canopy over the kerb.
    [
      "terminal1",
      [
        [0, 0, 14.15],
        [45, 12, 14.15],
        [-30, 34, 8.28],
      ],
    ],
    // The lanterns either side of the dome.
    [
      "csmt",
      [
        [-20, -8, 17.15],
        [20, -8, 17.15],
      ],
    ],
    ["antilia", [[-2, -1, 86.9]]],
  ]) {
    const { x, z } = open.landmarks.find((s) => s.id === id);
    await open.prime(x, z);
    for (let i = 0; i < 400; i++) open.update(x, z, 0, 0, 50);
    scene.updateMatrixWorld(true);
    const { tile, handle } = [...open.streamer.held.values()].find((h) =>
        h.tile?.landmarks?.some((s) => s.id === id),
      ),
      s = tile.landmarks.find((l) => l.id === id),
      frame = { x, z, cos: Math.cos(s.yaw), sin: Math.sin(s.yaw) };
    for (const [u, v, high] of spots) {
      const at = beside(frame, u, v);
      for (const turn of [0, 1, 2, 3]) {
        const b = { ...at, w: 0, d: 0, yaw: s.yaw + (turn * Math.PI) / 2 },
          f = landOn({ ...b, cos: 1, sin: 0 }, s.y + high, open);
        assert.ok(f?.perched, `${id} ${u},${v}`);
        assert.ok(Math.abs(f.y - s.y - high - 0.085) < 0.01);
      }
    }
    const roofs = foundations(s).filter((b) => b.flat);
    let same = 0,
      all = 0;
    for (const b of roofs)
      for (let i = -4; i <= 4; i++)
        for (let j = -4; j <= 4; j++) {
          const p = beside(b, (i / 8) * (b.w - 0.6), (j / 8) * (b.d - 0.6)),
            top = b.y + b.h + 40;
          ray.set(new T.Vector3(p.x, top, p.z), down);
          const [hit] = ray.intersectObject(handle, true);
          same += Math.abs(hit.point.y - open.roof(p.x, p.z, top).y) < 0.05;
          all++;
        }
    assert.ok(same > all * 0.9, `${id} ${same} of ${all}`);
  }
});

test("a pilot walks up and down the slopes of a roof", async (t) => {
  const open = await loadMap(t, new T.Scene());
  for (const [id, from, to, rises] of [
    ["csmt", [0, -21], [0, -9], 3], // up the tiles to the ridge
    ["csmt", [10, -20], [10, 4], 3], // and down the far side
    ["terminal1", [-52, 3], [52, 3], 2.8], // over all seven vaults
  ]) {
    const { x, z } = open.landmarks.find((s) => s.id === id);
    await open.prime(x, z);
    open.update(x, z);
    const s = open.streamer.tileAt(x, z).landmarks.find((l) => l.id === id),
      frame = { x, z, cos: Math.cos(s.yaw), sin: Math.sin(s.yaw) };
    let y = s.y + 40,
      low = Infinity,
      high = -Infinity;
    const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.1);
    for (let i = 0; i <= n; i++) {
      const p = beside(
        frame,
        from[0] + ((to[0] - from[0]) * i) / n,
        from[1] + ((to[1] - from[1]) * i) / n,
      );
      assert.ok(open.clear({ ...p, y }, 0.32), `${id} stuck at ${i} of ${n}`);
      y = open.height(p.x, p.z, y);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    assert.ok(low > s.y + 11, "still up there");
    assert.ok(high - low > rises);
  }
});

test("rays meet a pitched roof where it is, not the box round it", () => {
  const b = {
    x: 5,
    y: 0,
    z: 0,
    w: 20,
    d: 30,
    h: 10,
    yaw: 0,
    cos: 1,
    sin: 0,
    profile: [
      [-10, 5],
      [0, 0],
      [10, 5],
    ],
  };
  const down = (x) => strike(b, { x, y: 30, z: 0 }, { x: 0, y: -1, z: 0 }, 0);
  assert.ok(Math.abs(down(5) - 20) < 1e-9);
  assert.ok(Math.abs(down(11) - 23) < 1e-9);
  assert.equal(topAt(b, 11, 0), 7);
  assert.equal(topAt(b, 40, 0), 5);
  const level = (y) => strike(b, { x: -20, y, z: 0 }, { x: 1, y: 0, z: 0 }, 0);
  assert.ok(Math.abs(level(8) - 21) < 1e-9);
  assert.equal(level(11), Infinity);
  assert.ok(Math.abs(level(2) - 15) < 1e-9);
});

test("the Fort's lots stop a helicopter and its tower blocks carry one", async () => {
  globalThis.document ??= {
    createElement: () => ({ width: 0, height: 0, getContext: () => noop }),
  };
  const { loadAsync } = T.TextureLoader.prototype;
  T.TextureLoader.prototype.loadAsync = async () => new T.Texture();
  const { world, fortRoofs, frontage } =
    await import("../../src/world/world.ts");
  const scene = new T.Scene();
  await world(scene);
  T.TextureLoader.prototype.loadAsync = loadAsync;
  scene.updateMatrixWorld(true);
  const lots = frontage.filter((l) => !l.pitched);
  assert.ok(lots.length > 40);
  const ray = new T.Raycaster(),
    down = new T.Vector3(0, -1, 0);
  let same = 0,
    all = 0;
  const air = {
    height: () => 0,
    clear: () => true,
    ray: fortRoofs.ray,
    roof: fortRoofs.under,
  };
  for (const { a, b, height } of lots.slice(0, 30)) {
    for (const [u, v] of TERRACE_LOT) {
      ray.set(new T.Vector3(a + u, height + 60, b + v), down);
      const y = ray.intersectObject(scene, true)[0].point.y;
      same += Math.abs(y - fortRoofs.under(a + u, b + v, height + 60).y) < 0.2;
      all++;
    }
    assert.ok(
      fortRoofs.ray({ x: a - 9, y: 2, z: b }, { x: 1, y: 0, z: 0 }, 9, 0) < 9.1,
    );
    assert.equal(fortRoofs.walked(a, b, 0), null);
  }
  assert.ok(same > all * 0.85, same + " of " + all);
  // The terraces are mostly too tight for the rotor. The tower blocks are not.
  for (const [x, z] of [
    [35, 47],
    [108, 48],
  ]) {
    const { y } = fortRoofs.under(x, z, 200);
    assert.ok(y > 30);
    const f = landOn({ x, z, w: 4, d: 4, yaw: 0, cos: 1, sin: 0 }, y, air);
    assert.ok(f?.perched);
    assert.equal(fortRoofs.walked(x + 1, z, y).y, y);
    assert.equal(fortRoofs.blocked(x + 1, z, 0.32, y), false);
  }
});

test("a slow touch stops a helicopter where a fast one ends the flight", () => {
  const world = {
    height: () => 0,
    clear: () => true,
    ray: () => Infinity,
    roof: () => ({ y: 10, flat: false }),
  };
  const start = () =>
    Object.assign(
      flightState({ id: "helicopter", x: 1000, z: -5700, yaw: 0 }),
      {
        y: 12,
        power: 1,
        airborne: true,
        altitude: 2,
      },
    );
  const f = start();
  let result = null;
  for (let i = 0; i < 300 && !result; i++)
    result = fly(f, 1 / 60, new Set(["KeyX"]), world);
  assert.equal(result, "held");
  assert.ok(f.airborne && f.y > 10 && f.speed === 0);
  for (let i = 0; i < 60; i++) fly(f, 1 / 60, new Set(["Space"]), world);
  assert.ok(f.y > 13, "free to climb away");
  const hard = Object.assign(start(), { y: 10.1, climb: -9 });
  assert.equal(fly(hard, 1 / 60, new Set(["KeyX"]), world), "crash");
});
