import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  aircraft,
  airportBays,
  gates,
  helipad,
  runways,
  taxiways,
  trainers,
} from "../../src/world/open/airport-layout.ts";
import {
  FENCE,
  airsideWalls,
  equipment,
  fences,
  gateways,
  placed,
} from "../../src/world/open/airside.ts";
import { FOOTPATH } from "../../src/world/open/geo.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile } from "../../src/world/open/tile.ts";
import { loadMap } from "./load-map.mjs";

const dir = new URL("../../public/mumbai/", import.meta.url);
const network = createStreets(
  JSON.parse(readFileSync(new URL("map.json", dir))),
);
const tiles = [1, 2, 3].flatMap((tx) =>
  [-11, -12].map((tz) =>
    decodeTile(
      new Uint8Array(readFileSync(new URL(`tiles/${tx}_${tz}.bin`, dir)))
        .buffer,
      tx,
      tz,
    ),
  ),
);
const walls = tiles.flatMap(airsideWalls);

/** Every metre or so from a to b. */
function* along([x, z], [u, v], step = 1) {
  const n = Math.ceil(Math.hypot(u - x, v - z) / step);
  for (let i = 0; i <= n; i++)
    yield [x + ((u - x) * i) / n, z + ((v - z) * i) / n];
}
/** m from a point to a box, 0 within it. */
function reach(b, x, z) {
  const dx = x - b.x,
    dz = z - b.z;
  return Math.hypot(
    Math.max(0, Math.abs(dx * b.cos - dz * b.sin) - b.w / 2),
    Math.max(0, Math.abs(dx * b.sin + dz * b.cos) - b.d / 2),
  );
}
const nearest = (x, z) => Math.min(...walls.map((b) => reach(b, x, z)));

test("the runways, taxiways, stands and helipad have nothing solid on them", () => {
  for (const { x, z, endX, endZ, width } of runways) {
    const yaw = Math.atan2(endX - x, endZ - z);
    for (const [u, v] of along([x, z], [endX, endZ], 5))
      for (let off = -width / 2; off <= width / 2; off += width / 8) {
        const at = placed({ x: u, z: v, yaw }, off, 0);
        assert.ok(nearest(...at) > 3, `runway at ${at}`);
      }
  }
  for (const way of taxiways)
    for (let i = 1; i < way.length; i++)
      for (const [x, z] of along(way[i - 1], way[i], 4))
        // The stub to gate 1 is its driveway.
        if (!gateways.some((g) => Math.hypot(g.x - x, g.z - z) < 20))
          assert.ok(nearest(x, z) > 8, `taxiway at ${x}, ${z}`);
  assert.ok(nearest(helipad.x, helipad.z) > 14);
  for (const bay of [...airportBays, ...trainers])
    assert.ok(nearest(bay.x, bay.z) > 6);
  // Room to push back: the aircraft's own length behind it, over its span.
  for (const { id, x, z, yaw } of gates) {
    const { length, span } = aircraft[id];
    for (let v = -length * 1.2; v <= length * 0.47; v += 3)
      for (const u of [-span / 2, 0, span / 2]) {
        const at = placed({ x, z, yaw }, v > length * 0.2 ? 0 : u, v);
        assert.ok(nearest(...at) > 0.5, `${id} at ${at}`);
      }
  }
});

test("the fences keep off the roads and their pavements", () => {
  const near = network.streets
    .filter((s) => {
      const { x, z } = network.along(s, s.length / 2);
      return x > 700 && x < 2150 && z < -5250 && z > -6250;
    })
    .flatMap((s) =>
      Array.from({ length: Math.floor(s.length / 2) + 1 }, (_, i) => ({
        ...network.along(s, i * 2),
        half: s.half,
        name: s.name,
      })),
    );
  assert.ok(near.length > 500);
  for (const { points } of fences)
    for (let i = 1; i < points.length; i++)
      for (const [x, z] of along(points[i - 1], points[i]))
        for (const p of near)
          assert.ok(
            Math.hypot(p.x - x, p.z - z) > p.half + FOOTPATH,
            `${p.name} at ${x}, ${z}`,
          );
});

test("the fences shut everybody out but at the gateways, which take a car", async (t) => {
  const open = await loadMap(t);
  const go = async (x, z) => {
    await open.prime(x, z);
    open.update(x, z);
  };
  for (const { points } of fences)
    for (let i = 1; i < points.length; i++) {
      await go(...points[i]);
      for (const [x, z] of along(points[i - 1], points[i], 2.2))
        assert.ok(!open.clear({ x, z }, 0.3, true), `gap at ${x}, ${z}`);
    }
  for (const g of gateways) {
    await go(g.x, g.z);
    assert.ok(g.wide > 9);
    for (let v = -4; v <= 14; v += 0.5)
      for (const u of [-1.8, 0, 1.8]) {
        const [x, z] = placed(g, u, v);
        assert.ok(open.clear({ x, z }, 0.96, true), `${g.name} at ${v}`);
      }
  }
});

test("nothing on the apron stands inside a building or an aircraft", async (t) => {
  const open = await loadMap(t);
  const kinds = new Set();
  for (const p of equipment) {
    kinds.add(p.kind);
    await open.prime(p.x, p.z);
    open.update(p.x, p.z);
    const own = walls.filter((b) => reach(b, p.x, p.z) === 0);
    if (!own.length) {
      assert.ok(/cones|papi/.test(p.kind), p.kind);
      assert.ok(open.clear(p, 0.5, true), `${p.kind} at ${p.x}, ${p.z}`);
      continue;
    }
    assert.equal(own.length, 1, `${p.kind} at ${p.x}, ${p.z}`);
    // Somebody can walk all the way round it.
    const [{ w, d }] = own;
    for (const [u, v] of [
      [w / 2 + 0.45, 0],
      [-w / 2 - 0.45, 0],
      [0, d / 2 + 0.45],
      [0, -d / 2 - 0.45],
    ]) {
      const [x, z] = placed(p, u, v);
      assert.ok(open.clear({ x, z }, 0.3, true), `${p.kind} at ${x}, ${z}`);
    }
  }
  assert.ok(kinds.size >= 14);
  assert.ok(open.root.getObjectByName("Airport fence"));
  const net = open.root.getObjectByName("Airport netting");
  assert.ok(net.material.transparent && !net.material.depthWrite);
  net.geometry.computeBoundingBox();
  const { min, max } = net.geometry.boundingBox;
  assert.ok(max.y - min.y > FENCE.high);
});
