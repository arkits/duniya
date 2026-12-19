// Node unit test for fares.ts: `node fares.test.mjs`
import assert from "node:assert/strict";
import fs from "node:fs";
import { createStreets } from "../../src/world/open/streets.ts";
import { isOpen } from "../../src/world/open/geo.ts";
import { createFareMap } from "../../src/gameplay/fare-map.ts";

// world.ts builds a canvas texture at import time; give it an inert canvas.
const inert = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : inert),
  apply: () => inert,
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => inert }),
};

const T = await import("three");
const { blocks, canMove } = await import("../../src/world/world.ts");
const { createFares, stopFree, chooseCityStop } =
  await import("../../src/gameplay/fares.ts");

delete globalThis.document; // fares.ts then skips its HUD and textures

// Mirror world.ts block footprints so canMove sees the buildings.
for (let i = 0; i < 3; i++)
  for (let j = -3; j < 3; j++)
    blocks.push([i * 72 + 36 - 24, j * 84 + 42 - 30, 48, 60]);

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const city = createFareMap({
  streets: createStreets(map),
  covers: isOpen,
  places: map.places,
});
const inFort = city.stops.filter((s) => s.street.fort);

// Every stop is drivable for a car body, and they are all different places.
for (const s of inFort)
  assert.ok(canMove(s, 1.3), "stop blocked " + s.x + ", " + s.z);
assert.equal(new Set(inFort.map((s) => s.x + "," + s.z)).size, inFort.length);

// Parked vehicles across a stop make it unavailable; lane traffic does not.
const car = (x, z, half = 1.19) => {
  const g = new T.Group();
  g.userData.half = half;
  g.position.set(x, 0.015, z);
  return g;
};
const s0 = inFort.find((s) => s.dz && s.x > 0 && s.x < 8);
assert.equal(stopFree(s0, [car(s0.x + 1.4, s0.z + 3)]), false);
assert.equal(stopFree(s0, [car(s0.x - 3, s0.z)]), true);
for (let k = 0; k < 40; k++) {
  const parked = inFort.slice(0, 20).map((s) => car(s.x, s.z));
  const c = chooseCityStop(
    city,
    { x: 0, z: 30 },
    { min: 40, max: 230, vehicles: parked },
  );
  assert.ok(c && !inFort.slice(0, 20).includes(c));
}

// Full loop: request, drive to pickup, stop, drive to destination, stop.
const scene = new T.Scene();
const target = new EventTarget();
const key = (code) => {
  const e = new Event("keydown");
  Object.defineProperties(e, {
    code: { value: code },
    repeat: { value: false },
  });
  target.dispatchEvent(e);
};
const taxi = car(-2, 30);
scene.add(taxi, car(6.5, -9, 0.65), car(-6.55, 27.65));
const fares = createFares(scene, { target, city });
assert.equal(scene.getObjectByName("fare-marker").visible, false);
fares.update(1 / 60, null, 0);
key("KeyF"); // on foot: ignored
assert.equal(fares.state.stage, "off");
fares.update(1 / 60, taxi, 0);
key("KeyF");
let st = fares.state;
assert.equal(st.stage, "pickup");
const d0 = city.route(taxi.position, st.pickup).len;
assert.ok(d0 >= 40 && d0 <= 240, "pickup distance " + d0);
assert.ok(scene.getObjectByName("fare-marker").visible);

function driveTo(stop) {
  const { pts } = city.route(taxi.position, stop);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1],
      [bx, bz] = pts[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (10 / 60));
    for (let k = 1; k <= n; k++) {
      taxi.position.set(ax + ((bx - ax) * k) / n, 0, az + ((bz - az) * k) / n);
      fares.update(1 / 60, taxi, 10);
    }
  }
  // Streets out in the city climb.
  taxi.position.y = stop.y;
  for (let k = 0; k < 120; k++) fares.update(1 / 60, taxi, 0);
}
driveTo(st.pickup);
st = fares.state;
assert.equal(st.stage, "ride");
assert.equal(st.meter, 32);
assert.ok(st.dest && st.dest !== st.pickup);
const trip = city.route(st.pickup, st.dest).len;
assert.ok(trip >= 290, "trip " + trip);
// Rolling through the marker without stopping does not complete the fare.
fares.update(1 / 60, taxi, 10);
driveTo(st.dest);
st = fares.state;
assert.equal(st.stage, "idle");
assert.equal(st.rides, 1);
assert.equal(st.meter, 0);
assert.ok(st.earned >= 32 + 0.12 * trip * 0.9, "earned " + st.earned);

// Cancel with F, then leaving the vehicle clears a job.
key("KeyF");
assert.equal(fares.state.stage, "pickup");
key("KeyF");
assert.equal(fares.state.stage, "idle");
key("KeyF");
fares.update(1 / 60, null, 0);
assert.equal(fares.state.stage, "off");
assert.equal(scene.getObjectByName("fare-marker").visible, false);
fares.update(1 / 60, taxi, 0);
assert.equal(fares.state.stage, "idle");
key("KeyF");
fares.reset();
assert.equal(fares.state.stage, "idle");
assert.equal(fares.state.rides, 1, "earnings survive reset");

// Minimap drawing inside a world transform, with a far-away rim pin.
key("KeyF");
fares.update(1 / 60, taxi, 0);
const calls = [];
const ctx = new Proxy(
  {
    canvas: { width: 400 },
    getTransform: () => ({
      a: 2.55,
      b: 0,
      c: 0,
      d: 2.55,
      e: 200 - 2.55 * taxi.position.x,
      f: 200 - 2.55 * taxi.position.z,
    }),
  },
  {
    get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])),
    set: () => true,
  },
);
fares.drawMap(ctx);
assert.ok(
  calls.some(([k]) => k === "stroke") && calls.some(([k]) => k === "arc"),
);
assert.equal(calls.at(-1)[0], "restore");

fares.dispose();
assert.equal(scene.getObjectByName("fare-marker"), undefined);
key("KeyF"); // listener removed: no throw, no change
console.log("Passed fares test");
