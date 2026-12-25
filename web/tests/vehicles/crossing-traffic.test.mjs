// Cars and the trains that cut across their streets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as T from "three";
import { createRailway } from "../../src/gameplay/railway.ts";
import { createStreetTraffic } from "../../src/vehicles/street-traffic.ts";
import { isOpen } from "../../src/world/open/geo.ts";
import { createSignals } from "../../src/world/open/signals.ts";
import { createStreets } from "../../src/world/open/streets.ts";

const DT = 1 / 30;
const streets = createStreets(
  JSON.parse(
    readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
  ),
);

test("traffic waits at the gates, is not hit, and drives on", () => {
  const railway = createRailway({
      streets,
      vehicles: () => [],
      charge: () => 0,
      pay() {},
      say() {},
    }),
    { crossings } = railway.crossings,
    // One of the wide roads over the Western line.
    place = crossings
      .filter((c) => c.at[0].leg.service.id === "western")
      .sort((a, b) => b.gates.length - a.gates.length)[0],
    pos = new T.Vector3(place.x + 30, 0, place.z),
    signals = createSignals(streets),
    sim = createStreetTraffic(
      {
        streets,
        signals,
        covers: isOpen,
        streamer: { tileAt: () => ({ ready: true }) },
        height: (x, z, feet) => streets.surfaceAt(x, z, feet)?.y ?? 0,
      },
      () => {
        const root = new T.Group();
        root.userData.half = 1.19;
        return root;
      },
      { count: 30, gates: railway.crossings },
    ),
    since = new Map(),
    over = new Set();
  let waited = 0,
    hits = 0,
    longest = 0;
  for (let k = 0; k < 30 * 420; k++) {
    signals.tick(DT);
    railway.step(DT, { x: 1e6, y: 0, z: 1e6 }, false, null);
    sim.update(DT, pos, [], { x: 0, z: -1 }, [], []);
    for (const c of sim.traffic) {
      if (!c.live) {
        since.delete(c);
        continue;
      }
      const at = c.root.position,
        still = c.v < 0.2 ? (since.get(c) ?? 0) + DT : 0;
      since.set(c, still);
      longest = Math.max(longest, still);
      if (railway.strikes(at, 1)) hits++;
      if (Math.hypot(at.x - place.x, at.z - place.z) > 40) continue;
      if (place.closed && c.v < 0.2) waited++;
      if (Math.hypot(at.x - place.x, at.z - place.z) < 4) over.add(c);
    }
  }
  assert.equal(hits, 0);
  assert.ok(waited > 300, `${waited} frames at the gate`);
  assert.ok(over.size > 4, `${over.size} drove across`);
  assert.ok(longest < 150, `one stood for ${longest} s`);
});
