import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas } from "@napi-rs/canvas";
import { parkingBays } from "../../src/vehicles/street-parking.ts";
import {
  STORE,
  displays,
  shopkeeper,
  storeSolids,
} from "../../src/world/open/gun-store-layout.ts";
import {
  STORE_NAME,
  atStoreDoor,
  fromStore,
  gunStores,
  inStore,
  paintStores,
} from "../../src/world/open/gun-stores.ts";
import { petrolPumps } from "../../src/world/open/petrol.ts";
import { loadMap } from "./load-map.mjs";

test("every gun store can be walked into from the road and browsed", async (t) => {
  const open = await loadMap(t),
    parked = parkingBays(open.streets, []);
  assert.equal(gunStores.size, 10);
  for (const [key, s] of gunStores) {
    assert.ok(!petrolPumps.has(key), key);
    await open.streamer.prime(s.x, s.z, 0);
    open.update(s.x, s.z, 0, 0, 0);
    const tile = open.streamer.tileAt(s.x, s.z);
    assert.equal(tile.armoury, s, key);
    assert.equal(open.place(s.x, s.z), STORE_NAME);
    const stands = (u, v) => {
      const q = fromStore(s, u, 0, v);
      return { ...q, y: open.height(q.x, q.z) };
    };
    // In a straight line to the counter, with no step too high to take.
    let last = null;
    for (let v = STORE.depth / 2 + 4; v > -1; v -= 0.1) {
      const q = stands(0, v);
      assert.ok(open.clear(q, 0.35), `${key} way in ${v.toFixed(1)}`);
      if (last != null)
        assert.ok(Math.abs(q.y - last) < 0.25, `${key} step ${v.toFixed(1)}`);
      last = q.y;
      if (v < 3.5) assert.equal(q.y, s.y, key);
    }
    for (const { x, z, overhead } of storeSolids)
      if (!overhead)
        assert.equal(open.clear(stands(x, z), 0.3), false, `${key} ${x},${z}`);
    // Room to stand within reach of each weapon (REACH in gun-shop.ts).
    const floor = [];
    for (let u = -4; u <= 4; u += 0.2)
      for (let v = -2; v <= 3.8; v += 0.2)
        if (open.clear(stands(u, v), 0.35)) floor.push([u, v]);
    for (const [kind, d] of Object.entries(displays))
      assert.ok(
        floor.some(([u, v]) => Math.hypot(u - d.x, v - d.z) < 2),
        `${key} ${kind}`,
      );
    assert.ok(open.clear(stands(shopkeeper.x, shopkeeper.z), 0.25), key);
    for (const b of [...tile.trees, ...tile.posts, ...tile.furniture])
      assert.ok(!atStoreDoor(b.x, b.z) && !inStore(b.x, b.z), key);
    assert.ok(!parked.some((b) => inStore(b.x, b.z, 1)), key);
  }
});

test("a store is marked on the minimap and the zoomed city map only", () => {
  const [s] = gunStores.values(),
    pixel = (unit) => {
      const ctx = createCanvas(40, 40).getContext("2d");
      ctx.translate(20 - s.x, 20 - s.z);
      paintStores(ctx, s.x - 20, s.x + 20, s.z - 20, s.z + 20, unit);
      return ctx.getImageData(20, 19, 1, 1).data[3];
    };
  assert.equal(pixel(0), 255);
  assert.equal(pixel(1), 255);
  assert.equal(pixel(20), 0);
});
