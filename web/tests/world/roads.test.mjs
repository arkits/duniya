import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FOOTPATH, TILE, isOpen } from "../../src/world/open/geo.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { paveStreets } from "../../src/world/open/road-mesh.ts";
import { createStreetTraffic } from "../../src/vehicles/street-traffic.ts";
import { CYCLE, signalAspect } from "../../src/world/signal-cycle.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map),
  signals = createSignals(streets);

/** Every triangle of the streets, by 8 m cell. */
function paveCity(fine) {
  const cells = new Map();
  for (const key of map.tiles) {
    const [tx, tz] = key.split("_").map(Number),
      at = { tx, tz, ox: tx * TILE, oz: tz * TILE },
      mesh = paveStreets(
        streets,
        key,
        at,
        fine,
        () => false,
        () => -Infinity,
      );
    if (!mesh) continue;
    const { position, lane, index } = mesh;
    for (let i = 0; i < index.length; i += 3) {
      const corners = [0, 1, 2].map((k) => {
        const v = index[i + k];
        return {
          x: position[v * 3] + at.ox,
          y: position[v * 3 + 1],
          z: position[v * 3 + 2] + at.oz,
          lane: lane[v * 4],
          half: lane[v * 4 + 2],
        };
      });
      const reach = (axis, pick) =>
        Math.floor(pick(...corners.map((c) => c[axis])) / 8);
      for (let u = reach("x", Math.min); u <= reach("x", Math.max); u++)
        for (let w = reach("z", Math.min); w <= reach("z", Math.max); w++) {
          const cell = `${u}_${w}`;
          if (!cells.has(cell)) cells.set(cell, []);
          cells.get(cell).push(corners);
        }
    }
  }
  /** What is drawn over (x, z). Upright faces do not count. */
  return (x, z) => {
    const found = [];
    for (const [a, b, c] of cells.get(
      `${Math.floor(x / 8)}_${Math.floor(z / 8)}`,
    ) ?? []) {
      const u = (b.x - x) * (c.z - z) - (c.x - x) * (b.z - z),
        v = (c.x - x) * (a.z - z) - (a.x - x) * (c.z - z),
        w = (a.x - x) * (b.z - z) - (b.x - x) * (a.z - z),
        area = u + v + w;
      if (Math.abs(area) < 1e-5 || Math.min(u * area, v * area, w * area) < 0)
        continue;
      const mix = (key) => (a[key] * u + b[key] * v + c[key] * w) / area;
      found.push({ y: mix("y"), own: Math.abs(mix("lane")) - a.half });
    }
    return found;
  };
}

for (const fine of [true, false])
  test(`each street ends where the next begins, ${fine ? "near" : "far"}`, () => {
    const drawnAt = paveCity(fine);
    let points = 0,
      holes = 0,
      wrong = 0,
      steps = 0;
    for (const [node, [x, y, z]] of streets.nodes.entries()) {
      const arms = streets.at(node);
      // Streets that cross at another level are drawn over each other.
      let flat = arms.length > 2 && arms.every((a) => a.length > 45);
      streets.query(x, z, (_s, _d, h) => (flat &&= Math.abs(h - y) < 0.5));
      if (!flat) continue;
      for (let k = 0; k < 160; k++) {
        const r = 24 * Math.sqrt((k + 0.5) / 160),
          px = x + Math.cos(k * 2.4 + 0.1) * r,
          pz = z + Math.sin(k * 2.4 + 0.1) * r;
        // Not within a hand of a kerb or the outer edge.
        let margin = Infinity;
        streets.query(px, pz, (street, d) => {
          const own = d - street.half;
          margin = Math.min(margin, Math.abs(own), Math.abs(own - FOOTPATH));
        });
        const on = streets.surfaceAt(px, pz);
        if (!on || margin < 0.2 || !isOpen(px, pz)) continue;
        const drawn = drawnAt(px, pz);
        points++;
        if (!drawn.length) holes++;
        for (const d of drawn) {
          if (d.own > 0 !== on.kerb) wrong++;
          if (Math.abs(d.y - on.y) > 0.12) steps++;
        }
      }
    }
    assert.ok(points > 15000, `${points} points`);
    assert.ok(holes / points < 0.001, `${holes} of ${points} bare`);
    assert.ok(
      wrong / points < (fine ? 0.001 : 0.004),
      `${wrong} of ${points} show another street's kerb or asphalt`,
    );
    assert.ok(
      steps / points < (fine ? 0.002 : 0.004),
      `${steps} of ${points} at another height`,
    );
  });

test("markings and gutters stop short of a side street", () => {
  // The junction in front of the Fort: node 307.
  const [x, y, z] = streets.nodes[307],
    [a, b] = streets.at(307);
  assert.ok(streets.survey(x, z, a, -a.half, y).cut < 0.1);
  const out = streets.leaving(a, 307),
    far = streets.survey(x + out.x * 30, z + out.z * 30, a, -a.half, y);
  assert.equal(far.cut, 5);
  assert.notEqual(a, b);
});

test("junctions of the streamed map have lights on the kerb, facing traffic", () => {
  assert.ok(signals.junctions.length > 150);
  for (const junction of signals.junctions) {
    const [x, , z] = streets.nodes[junction[0].node];
    assert.deepEqual([...new Set(junction.map((s) => s.axis))].sort(), [0, 1]);
    for (const s of junction) {
      const on = streets.surfaceAt(s.x, s.z);
      assert.ok(on?.kerb, s.street.name);
      assert.ok(!streets.paved(s.x, s.z), s.street.name);
      // Ahead of those who stop for it, beyond the zebra, and on their left.
      const p = streets.along(s.street, s.stop),
        fx = p.dx * s.dir,
        fz = p.dz * s.dir;
      assert.ok((x - p.x) * fx + (z - p.z) * fz > 8, s.street.name);
      assert.ok((s.x - p.x) * fz - (s.z - p.z) * fx > s.street.half);
      assert.ok(-Math.sin(s.yaw) * fx - Math.cos(s.yaw) * fz > 0.999);
      for (const c of s.street.crossings) assert.ok(Math.abs(c - s.stop) > 2.4);
      assert.equal(signals.ahead(s.street, s.dir), s);
    }
  }
  for (let t = 0; t < CYCLE; t += 0.25)
    assert.ok(signalAspect(0, t) === 0 || signalAspect(1, t) === 0);
});

test("cars wait at a red light and go on green", () => {
  const open = {
    streets,
    signals: createSignals(streets),
    covers: isOpen,
    streamer: { tileAt: () => ({ ready: true }) },
    height: (x, z) => streets.surfaceAt(x, z)?.y ?? 0,
  };
  const vector = () => ({
    x: 0,
    y: 0,
    z: 0,
    set(x, y, z) {
      Object.assign(this, { x, y, z });
    },
  });
  const make = () => ({
    position: vector(),
    rotation: vector(),
    userData: { half: 2 },
    visible: true,
  });
  const t = createStreetTraffic(open, make, { count: 26 }),
    [x, , z] = streets.nodes[307];
  let ran = 0,
    passed = 0,
    waited = 0,
    stuck = 0;
  const before = new Map(),
    since = new Map();
  for (let k = 0; k < 30 * 240; k++) {
    open.signals.tick(1 / 30);
    t.update(1 / 30, { x, y: -50, z }, [], { x: 0, z: -1 });
    for (const car of t.traffic) {
      const light = car.live && open.signals.ahead(car.street, car.dir),
        room = light ? (light.stop - car.s) * car.dir : null,
        last = before.get(car);
      if (light && last?.light === light && last.room > 0 && room <= 0) {
        passed++;
        if (open.signals.aspect(light) === 0) ran++;
      }
      before.set(car, { light, room });
      if (light && car.v < 0.1 && room < 6 && room > 0) waited++;
      since.set(car, car.live && car.v < 0.2 ? (since.get(car) ?? 0) + 1 : 0);
      stuck = Math.max(stuck, since.get(car));
    }
  }
  assert.ok(passed > 30, `${passed} cars over the line`);
  // Only one whose nose was already over the line when it changed.
  assert.ok(ran / passed < 0.03, `${ran} of ${passed} on red`);
  assert.ok(waited > 300, `${waited} frames waiting`);
  assert.ok(stuck < 30 * 75, `one stood for ${stuck / 30} s`);
});
