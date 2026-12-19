import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as T from "three";
import { SIGHTS, isOpen } from "../../src/world/open/geo.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { AVENUES, HALF, STOP, STREETS } from "../../src/world/fort-plan.ts";
import { createFareMap } from "../../src/gameplay/fare-map.ts";

// world.ts builds a canvas texture at import time; give it an inert canvas.
const inert = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : inert),
  apply: () => inert,
});
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => inert }),
};
const { createFares, chooseCityStop, stopFree } =
  await import("../../src/gameplay/fares.ts");
delete globalThis.document; // fares.ts then skips its HUD and textures

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map);
const city = createFareMap({
  streets,
  covers: isOpen,
  places: map.places,
});
const onStreet = (sight) => {
  const { street, s } = streets.nearest(sight.x, sight.z, 900),
    q = streets.along(street, s, {});
  return { x: q.x, z: q.z };
};

test("stops line the streets all over the map", () => {
  assert.ok(city.stops.length > 2000, `${city.stops.length} stops`);
  assert.ok(new Set(city.stops.map((s) => s.area)).size > 80);
  for (const s of city.stops) {
    assert.ok(s.name && s.area);
    assert.doesNotMatch(s.name, /flyover|bridge/i);
    if (s.street.fort) continue;
    assert.ok(isOpen(s.x, s.z));
    const on = streets.surfaceAt(s.x, s.z);
    assert.ok(on && !on.kerb, `${s.name} is off the asphalt`);
  }
});

test("every block of the Fort has stops on both sides of its streets", () => {
  const inFort = city.stops.filter((s) => s.street.fort);
  // A stretch between two crossings has a stop on each side.
  assert.equal(inFort.length, 2 * 22);
  for (const s of inFort) {
    const across = Math.min(...AVENUES.map((x) => Math.abs(s.x - x))),
      up = Math.min(...STREETS.map((z) => Math.abs(s.z - z)));
    assert.ok(Math.min(across, up) < HALF - 1.3, "on the carriageway");
    assert.ok(Math.max(across, up) > STOP + 5, "clear of the crossing");
  }
});

test("routes join the two stops along the asphalt", () => {
  for (let k = 0; k < city.stops.length; k += 37) {
    const a = city.stops[k],
      b = city.stops[(k * 7 + 900) % city.stops.length],
      { pts, len } = city.route(a, b);
    assert.deepEqual(pts[0], [a.x, a.z]);
    assert.deepEqual(pts.at(-1), [b.x, b.z]);
    assert.ok(Math.abs(len - city.from(a)(b)) < 40);
    for (let n = 1; n < pts.length; n++) {
      const [x, z] = pts[n - 1],
        [u, w] = pts[n],
        steps = Math.ceil(Math.hypot(u - x, w - z) / 10);
      for (let j = 0; j <= steps; j++) {
        const px = x + ((u - x) * j) / steps,
          pz = z + ((w - z) * j) / steps;
        assert.ok(
          !isOpen(px, pz) || streets.surfaceAt(px, pz),
          `${a.name} to ${b.name} leaves the road at ${px}, ${pz}`,
        );
      }
    }
  }
});

test("routes cross between the Fort and the map both ways", () => {
  const far = city.stops.filter((_, k) => k % 211 === 0);
  for (const a of city.stops.filter((s) => s.street.fort && s.s < 35)) {
    const reach = city.from(a);
    for (const b of far) {
      const out = city.route(a, b),
        back = city.route(b, a);
      assert.deepEqual(out.pts[0], [a.x, a.z]);
      assert.deepEqual(out.pts.at(-1), [b.x, b.z]);
      assert.deepEqual(back.pts[0], [b.x, b.z]);
      assert.deepEqual(back.pts.at(-1), [a.x, a.z]);
      assert.ok(Math.abs(out.len - back.len) < 40);
      assert.ok(Math.abs(out.len - reach(b)) < 60);
    }
  }
});

test("a vehicle far from any street still gets a route", () => {
  const { pts, len } = city.route({ x: -2000, z: -13000 }, city.stops[0]);
  assert.ok(pts.length >= 2 && Number.isFinite(len));
});

test("a vehicle parked across a stop on the map blocks it", () => {
  const stop = city.stops[500],
    car = new T.Group();
  car.position.set(stop.x + stop.dx * 4, stop.y, stop.z + stop.dz * 4);
  assert.equal(stopFree(stop, [car]), false);
  assert.equal(stopFree(stop, [car], car), true);
  car.position.set(stop.x + stop.dx * 12, stop.y, stop.z + stop.dz * 12);
  assert.equal(stopFree(stop, [car]), true);
});

test("a stop with something solid on it is passed over", () => {
  const from = onStreet(SIGHTS[1]),
    blocked = new Set(),
    strict = { ...city, free: (s) => !blocked.has(s) };
  for (let k = 0; k < 5; k++) {
    const s = chooseCityStop(strict, from, { min: 40, max: 230, limit: 900 });
    assert.ok(s && !blocked.has(s));
    blocked.add(s);
  }
});

for (const kind of ["taxi", "auto"])
  test(`${kind} fares run from pickup to payment at every sight`, () => {
    for (const sight of SIGHTS) {
      const scene = new T.Scene(),
        target = new EventTarget(),
        fares = createFares(scene, { target, city }),
        cab = new T.Group(),
        start = onStreet(sight);
      cab.userData.half = kind === "auto" ? 0.7 : 1.19;
      cab.position.set(start.x, streets.surfaceAt(start.x, start.z).y, start.z);
      scene.add(cab);
      const wait = (seconds, speed = 0) => {
        for (let t = 0; t < seconds; t += 0.05) fares.update(0.05, cab, speed);
      };
      wait(0.1);
      fares.request();
      assert.equal(fares.state.stage, "pickup", sight.name);
      const { pickup } = fares.state;
      assert.ok(city.from(start)(pickup) <= 900);
      wait(0.1, 9);
      // On the road under the stop is not at the stop.
      cab.position.set(pickup.x, pickup.y - 8, pickup.z);
      wait(3);
      assert.equal(fares.state.stage, "pickup");
      cab.position.y = pickup.y;
      wait(3);
      assert.equal(fares.state.stage, "ride", sight.name);
      const trip = city.from(pickup)(fares.state.dest);
      assert.ok(trip >= 300, `${trip} m`);
      assert.ok(trip <= (kind === "auto" ? 4800 : 12000), `${trip} m`);
      cab.position.set(
        fares.state.dest.x,
        fares.state.dest.y ?? 0,
        fares.state.dest.z,
      );
      wait(3);
      assert.equal(fares.state.rides, 1, sight.name);
      assert.ok(fares.state.earned > 0);
      fares.dispose();
    }
  });
