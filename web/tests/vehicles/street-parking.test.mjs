import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  createStreetParking,
  parkingBays,
} from "../../src/vehicles/street-parking.ts";
import { loadMap } from "../world/load-map.mjs";

for (const low of [false, true])
  test(
    "walking past parked cars, none close by is left a stand-in" +
      (low ? " (low)" : ""),
    async (t) => {
      const open = await loadMap(t);
      const start = { x: 400, z: -2200 };
      await open.prime(start.x, start.z);
      for (let i = 0; i < 7; i++) open.update(start.x, start.z);
      // A busy kerb: the bay with the most others within 60 m.
      const bays = parkingBays(open.streets, []).filter(
        (b) => Math.hypot(b.x - start.x, b.z - start.z) < 150,
      );
      const crowded = (b) =>
        bays.filter((o) => Math.hypot(o.x - b.x, o.z - b.z) < 60).length;
      const bay = bays.reduce((a, b) => (crowded(b) > crowded(a) ? b : a));
      assert.ok(crowded(bay) > 10, "parked cars: " + crowded(bay));
      const cars = [],
        shown = new Map();
      const parking = createStreetParking(open, [], cars, () => new T.Group(), {
        low,
        shares: [1, 1, 1],
        far: (kind, places) => shown.set(kind, places),
      });
      // Along the kerb, a pace beside the parked cars.
      const along = { x: Math.sin(bay.yaw), z: Math.cos(bay.yaw) },
        across = { x: Math.cos(bay.yaw), z: -Math.sin(bay.yaw) },
        where = new T.Vector3();
      let late = 0,
        worst = Infinity;
      for (let s = -60; s <= 60; s += 0.1) {
        const p = {
          x: bay.x + along.x * s + across.x * 2.2,
          z: bay.z + along.z * s + across.z * 2.2,
        };
        open.update(p.x, p.z);
        parking.update(p, null, []);
        if (s < -50) continue;
        for (const places of shown.values())
          for (const m of places) {
            where.setFromMatrixPosition(m);
            const d = Math.hypot(where.x - p.x, where.z - p.z);
            if (d < 15) late++;
            worst = Math.min(worst, d);
          }
      }
      assert.equal(late, 0, "a stand-in " + worst.toFixed(1) + " m off");
      assert.ok(cars.length > 3, "real cars: " + cars.length);
      // None was put down on top of the player.
      for (const c of cars) assert.ok(c.position.y > -500);
    },
  );

test("whoever arrives in a parking bay finds it empty, until they are gone", async (t) => {
  const open = await loadMap(t);
  const start = { x: 400, z: -2200 };
  await open.prime(start.x, start.z);
  for (let i = 0; i < 7; i++) open.update(start.x, start.z);
  const cars = [],
    shown = new Map(),
    where = new T.Vector3();
  const parking = createStreetParking(open, [], cars, () => new T.Group(), {
    far: (kind, places) => shown.set(kind, places),
  });
  const nearest = (p) =>
    Math.min(
      ...[
        ...cars.map((c) => c.position),
        ...[...shown.values()]
          .flat()
          .map((m) => where.setFromMatrixPosition(m).clone()),
      ].map((at) => Math.hypot(at.x - p.x, at.z - p.z)),
    );
  parking.update(start, null, []);
  const bay = cars
    .map((c) => c.position.clone())
    .find((at) => Math.hypot(at.x - start.x, at.z - start.z) > 20);
  assert.ok(bay);
  // Back again, from far away, to where that car was.
  parking.update({ x: start.x + 5000, z: start.z }, null, []);
  parking.update(bay, null, []);
  assert.ok(cars.length > 3, "parked cars: " + cars.length);
  assert.ok(nearest(bay) > 2.5, "a car " + nearest(bay).toFixed(1) + " m off");
  // Nor does one turn up beside them once they step off.
  for (let s = 0; s < 30; s += 0.1)
    parking.update({ x: bay.x + s, z: bay.z }, null, []);
  assert.ok(nearest(bay) > 2.5, "a car came as they left");
  parking.update({ x: start.x + 5000, z: start.z }, null, []);
  parking.update({ x: bay.x + 20, z: bay.z }, null, []);
  assert.ok(nearest(bay) < 0.1, "the bay stayed empty");
});
