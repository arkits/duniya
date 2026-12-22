// Electricity poles and wires along the streets of the streamed map.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FOOTPATH, TILE, tileKey } from "../../src/world/open/geo.ts";
import { offPoles, scatter } from "../../src/world/open/scatter.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { finish } from "../../src/world/open/steps.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile } from "../../src/world/open/tile.ts";
import { POLE, createWiring } from "../../src/world/open/wires.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map),
  signals = createSignals(streets),
  wiring = createWiring(streets, signals);
const tileOf = (key) => {
  const b = readFileSync(new URL(`tiles/${key}.bin`, dir));
  return decodeTile(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    ...key.split("_").map(Number),
  );
};
const inside = (b, x, z, r = 0) => {
  const dx = x - b.x,
    dz = z - b.z;
  return (
    Math.abs(dx * b.cos - dz * b.sin) < b.w / 2 + r &&
    Math.abs(dx * b.sin + dz * b.cos) < b.d / 2 + r
  );
};

test("every street on the ground carries a line of poles", () => {
  let street = 0,
    lined = 0,
    poles = 0;
  for (const s of streets.streets) {
    if (s.span || s.length < 80 || /flyover|bridge|sea link/i.test(s.name))
      continue;
    street++;
    const line = wiring.plan(s);
    if (line.length > 1) lined++;
    poles += line.length;
    for (let i = 1; i < line.length; i++)
      assert.ok(line[i].s - line[i - 1].s >= 18, `${s.name} crowded`);
  }
  assert.ok(lined / street > 0.85, `${lined} of ${street} streets lined`);
  assert.ok(poles > 5000, `${poles} poles`);
});

test("each pole and span belongs to one tile, clear of buildings", () => {
  const seen = new Set();
  let wires = 0;
  for (const key of map.tiles) {
    const tile = tileOf(key);
    const roof = (x, z) => {
      const b = tile.buildings.find((b) => inside(b, x, z));
      return b ? b.y + b.h : null;
    };
    const drawn = finish(wiring.tile(key, roof));
    wires += drawn.wires.length;
    for (const p of drawn.poles) {
      assert.ok(!seen.has(p), "drawn twice");
      seen.add(p);
      assert.ok(
        !tile.buildings.some((b) => inside(b, p.x, p.z, 0.2)),
        `pole in a building at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`,
      );
      const on = streets.surfaceAt(p.x, p.z);
      assert.ok(on?.kerb, "on the footpath");
      assert.ok(Math.abs(on.y - p.y) < 0.1, "standing on it");
    }
    for (const w of drawn.wires) {
      const span = Math.hypot(w.b[0] - w.a[0], w.b[2] - w.a[2]);
      assert.ok(span < 60, `a ${span.toFixed(0)} m span`);
      assert.ok(Math.min(w.a[1], w.b[1]) - w.sag > -0.1, "above ground");
    }
  }
  const planned = streets.streets.reduce(
    (n, s) => n + wiring.plan(s).reduce((m, p) => m + (p.twin ? 2 : 1), 0),
    0,
  );
  assert.equal(seen.size, planned, "every pole drawn once");
  assert.ok(wires > 30000, `${wires} wires`);
});

test("poles keep off the carriageway, the lamps and the traffic lights", () => {
  const lights = signals.junctions.flat();
  for (const key of ["0_-1", "0_-6", "2_-22", "8_-18"]) {
    const tile = tileOf(key);
    const { posts, trees } = scatter(tile, streets, key, () => false);
    const { poles } = finish(wiring.tile(key, () => null));
    assert.ok(poles.length > 10, key);
    // Hardly any lamp has to give way to one.
    const lamps = offPoles(posts, poles);
    assert.ok(lamps.length > posts.length * 0.95, key);
    for (const p of poles) {
      assert.ok(!streets.paved(p.x, p.z), "on the asphalt");
      assert.ok(streets.surfaceAt(p.x, p.z).edge > FOOTPATH - 1, "at the kerb");
      for (const q of [...lamps, ...trees, ...lights])
        assert.ok(
          Math.hypot(q.x - p.x, q.z - p.z) > 2,
          `pole at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} on top of another`,
        );
      // Under no flyover.
      assert.equal(streets.deckNear(p.x, p.z, 2).length, 0);
    }
  }
});

test("the wires hang from the crossarm and the cable clamp", () => {
  const key = tileKey(Math.floor(60 / TILE), Math.floor(-330 / TILE));
  const { poles, wires } = finish(wiring.tile(key, () => null));
  const tops = new Set(
    poles.flatMap((p) => [
      +(p.y + POLE.wire).toFixed(2),
      +(p.y + POLE.clamp).toFixed(2),
    ]),
  );
  // Each conductor leaves a pin at the height of the insulators.
  const conductors = wires.filter((w) => w.r === 0.01);
  assert.ok(conductors.length >= 4);
  for (const w of conductors) assert.ok(tops.has(+w.a[1].toFixed(2)));
});
