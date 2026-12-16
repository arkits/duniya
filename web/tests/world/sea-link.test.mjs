import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createStreets } from "../../src/world/open/streets.ts";
import { stayTower } from "../../src/world/open/sea-link.ts";

const map = JSON.parse(
  readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const { streets } = createStreets(map);

test("both Sea Link towers follow the deck at each level of detail and clear the lanes", () => {
  const link = streets.find(
    (s) => s.name === "Rajiv Gandhi Sea Link" && s.length > 1000,
  );
  const locations = [];
  for (const fine of [false, true]) {
    const centres = [];
    for (let k = 0; k < link.n - 1; k++) {
      const vertices = [];
      stayTower(link, k, -512, -3072, fine, (a, b, c, d, nx, ny, nz) => {
        assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-5);
        vertices.push(a, b, c, d);
      });
      if (!vertices.length) continue;
      centres.push(k);
      assert.ok(vertices.every((v) => v.every(Number.isFinite)));
      assert.ok(Math.max(...vertices.map((v) => v[1])) > link.y[k] + 47);
      for (const [x, y, z] of vertices) {
        if (y < link.y[k] - 0.5 || y > link.y[k] + 5.5) continue;
        // Check against the nearest segment, including the curve below the stays.
        let distance = Infinity;
        for (let j = 0; j < link.n - 1; j++) {
          const dx = link.x[j + 1] - link.x[j],
            dz = link.z[j + 1] - link.z[j];
          const u = x - 512 - link.x[j],
            v = z - 3072 - link.z[j];
          const t = Math.max(
            0,
            Math.min(1, (dx * u + dz * v) / (dx * dx + dz * dz)),
          );
          distance = Math.min(distance, Math.hypot(u - t * dx, v - t * dz));
        }
        assert.ok(distance > link.half, "tower or cable over traffic");
      }
    }
    assert.equal(centres.length, 2);
    locations.push(centres);
  }
  assert.deepEqual(locations[0], locations[1]);
});
