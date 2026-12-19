import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  airportBays,
  airportDistance,
  airportLevel,
  gates,
  runways,
} from "../../src/world/open/airport-layout.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile, groundAt } from "../../src/world/open/tile.ts";
import { laneOffset } from "../../src/vehicles/street-traffic.ts";
import { loadMap } from "./load-map.mjs";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const network = createStreets(map);

test("the Mumbai airfield has no residential blocks and both runway widths stay level across tile seams", () => {
  const tiles = new Map();
  for (const tx of [1, 2, 3])
    for (const tz of [-11, -12]) {
      const key = tx + "_" + tz;
      const tile = decodeTile(
        new Uint8Array(readFileSync(new URL("tiles/" + key + ".bin", dir)))
          .buffer,
        tx,
        tz,
      );
      tiles.set(key, tile);
      for (const b of tile.buildings)
        assert.ok(airportDistance(b.x, b.z) < 0, key);
    }
  for (const { x, z, endX, endZ, width } of runways) {
    const dx = endX - x,
      dz = endZ - z,
      l = Math.hypot(dx, dz);
    for (let i = 0; i <= 200; i++)
      for (const d of [-width / 2, 0, width / 2]) {
        const u = x + (dx * i) / 200 + (d * dz) / l,
          v = z + (dz * i) / 200 - (d * dx) / l;
        const tile = tiles.get(Math.floor(u / 512) + "_" + Math.floor(v / 512));
        assert.ok(
          Math.abs(groundAt(tile, u, v) - airportLevel) < 0.01,
          `${u}, ${v}`,
        );
      }
  }
});

test("both terminal loops meet the existing approaches and clear cars on the upper and lower lanes", async (t) => {
  const open = await loadMap(t);
  const domestic = network.streets.filter((s) => s.name === "Terminal 1 Road");
  assert.equal(domestic.length, 4);
  assert.ok(
    network.at(domestic[0].a).some((s) => s.name === "Western Express Highway"),
  );
  const deck = network.decks.find((s) => s.name === "Terminal 2 Departures");
  const ground = network.streets.find((s) => s.name === "Terminal 2 Arrivals");
  const sahar = network.decks.find((s) => s.name === "Sahar Elevated Road");
  assert.ok(network.at(sahar.b).some((s) => s.b === deck.a));
  assert.deepEqual([ground.a, ground.b], [deck.a, deck.b]);
  for (const roads of [domestic, [ground, deck]]) {
    const { x, z } = network.along(roads[0], roads[0].length / 2);
    await open.prime(x, z);
    open.update(x, z);
    for (const street of roads)
      for (let i = 12; i < street.length - 12; i += 5) {
        const p = network.along(street, i);
        for (const sign of [-1, 1]) {
          const off = laneOffset(street, false) * sign;
          const pos = { x: p.x - off * p.dz, z: p.z + off * p.dx, y: p.y };
          assert.ok(open.clear(pos, 0.96, true), street.name + " at " + i);
          assert.ok(
            Math.abs(open.height(pos.x, pos.z, pos.y) - p.y) < 0.26,
            street.name + " at " + i,
          );
        }
      }
  }
});
test("the stands have three aircraft types with solid landing gear and unobstructed runways", async (t) => {
  const open = await loadMap(t);
  assert.equal(new Set(gates.map((g) => g.id)).size, 3);
  for (const bay of airportBays.filter((b) => b.occupied)) {
    await open.prime(bay.x, bay.z);
    open.update(bay.x, bay.z);
    assert.ok(open.clear(bay, 1.2, true));
    assert.ok(Math.abs(open.height(bay.x, bay.z) - bay.y) < 0.01);
  }
  for (const gate of gates) {
    await open.prime(gate.x, gate.z);
    open.update(gate.x, gate.z);
    const mesh = open.root.getObjectByName("Parked " + gate.id);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(!open.clear(gate, 0.9, true), gate.id);
  }
  for (const { x, z, endX, endZ } of runways)
    for (let i = 0; i <= 8; i++) {
      const u = x + ((endX - x) * i) / 8,
        v = z + ((endZ - z) * i) / 8;
      await open.prime(u, v);
      open.update(u, v);
      assert.ok(open.clear({ x: u, z: v }, 1.25, true));
    }
});
