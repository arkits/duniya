// Node unit test for fares.js: `node fares.test.mjs`
import assert from "node:assert/strict";

// world.js builds a canvas texture at import time; give it an inert canvas.
const inert = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : inert),
  apply: () => inert,
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => inert }),
};

const T = await import("three");
const { blocks, canMove } = await import("../../src/world/world.js");
const { createFares, STOPS, route, stopFree, chooseStop } =
  await import("../../src/gameplay/fares.js");

delete globalThis.document; // fares.js then skips its HUD and textures

// Mirror world.js block footprints so canMove sees the buildings.
for (let i = 0; i < 3; i++)
  for (let j = -3; j < 3; j++)
    blocks.push([i * 72 + 36 - 24, j * 84 + 42 - 30, 48, 60]);

// Every stop is drivable for a car body, off intersections and unique.
for (const s of STOPS) {
  assert.ok(canMove(s, 1.3), "stop blocked " + JSON.stringify(s));
  const mod = ((s.z % 84) + 84) % 84;
  if (s.axis === "z") assert.ok(mod > 9 && mod < 75, "stop in junction");
}
assert.equal(new Set(STOPS.map((s) => s.x + "," + s.z)).size, STOPS.length);

// Routes follow the grid.
const r1 = route({ x: 5, z: 30 }, { x: 77, z: -100 });
assert.equal(r1.pts.length, 4); // any cross street between them is optimal
assert.equal(r1.len, 30 + 72 + 100);
const r2 = route({ x: 0, z: 10 }, { x: 0, z: 60 });
assert.equal(r2.len, 50);
const r3 = route({ x: 30, z: 5 }, { x: 110, z: 89 });
assert.equal(r3.pts.length, 4);
for (const { pts } of [r1, r2, r3])
  for (let i = 1; i < pts.length; i++)
    assert.ok(
      pts[i][0] === pts[i - 1][0] ||
        pts[i][1] === pts[i - 1][1] ||
        i === pts.length - 1,
    );

// Parked vehicles across a stop make it unavailable; lane traffic does not.
const car = (x, z, half = 1.19) => {
  const g = new T.Group();
  g.userData.half = half;
  g.position.set(x, 0.015, z);
  return g;
};
const s0 = STOPS.find((s) => s.axis === "z" && s.x === 5);
assert.equal(stopFree(s0, [car(s0.x + 1.4, s0.z + 3)]), false);
assert.equal(stopFree(s0, [car(2.15, s0.z)]), true);
for (let k = 0; k < 40; k++) {
  const parked = STOPS.slice(0, 20).map((s) => car(s.x, s.z));
  const c = chooseStop(
    { x: 0, z: 30 },
    { min: 40, max: 230, vehicles: parked },
  );
  assert.ok(c && STOPS.indexOf(c) >= 20);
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
const fares = createFares(scene, { target });
assert.equal(scene.getObjectByName("fare-marker").visible, false);
fares.update(1 / 60, null, 0);
key("KeyF"); // on foot: ignored
assert.equal(fares.state.stage, "off");
fares.update(1 / 60, taxi, 0);
key("KeyF");
let st = fares.state;
assert.equal(st.stage, "pickup");
const d0 = route(taxi.position, st.pickup).len;
assert.ok(d0 >= 25 && d0 <= 230, "pickup distance " + d0);
assert.ok(scene.getObjectByName("fare-marker").visible);

function driveTo(stop) {
  const { pts } = route(taxi.position, stop);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1],
      [bx, bz] = pts[i];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (10 / 60));
    for (let k = 1; k <= n; k++) {
      taxi.position.set(ax + ((bx - ax) * k) / n, 0, az + ((bz - az) * k) / n);
      fares.update(1 / 60, taxi, 10);
    }
  }
  for (let k = 0; k < 120; k++) fares.update(1 / 60, taxi, 0);
}
driveTo(st.pickup);
st = fares.state;
assert.equal(st.stage, "ride");
assert.equal(st.meter, 32);
assert.ok(st.dest && st.dest !== st.pickup);
const trip = route(st.pickup, st.dest).len;
assert.ok(trip >= 100, "trip " + trip);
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
