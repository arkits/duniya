import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import {
  createStreetParking,
  parkingBays,
} from "../../src/vehicles/street-parking.ts";
import { createOpenWorld } from "../../src/world/open/index.ts";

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
  return createOpenWorld(new T.Scene(), {
    quality: "low",
    seaMaterial: new T.MeshBasicMaterial(),
  });
}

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
