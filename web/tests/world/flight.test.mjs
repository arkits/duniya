import assert from "node:assert/strict";
import test from "node:test";
import { loadMap } from "./load-map.mjs";
import {
  fly,
  flightState,
  stopped,
  performanceByType,
} from "../../src/vehicles/flight.ts";
import {
  trainers,
  airportLevel,
  gates,
} from "../../src/world/open/airport-layout.ts";

const flat = {
  height: () => airportLevel,
  clear: () => true,
  ray: () => Infinity,
};
function advance(f, seconds, buttons, world = flat) {
  const keys = new Set(buttons.split(" "));
  for (let i = 0; i < seconds * 60; i++) {
    const result = fly(f, 1 / 60, keys, world);
    if (result) return result;
  }
  return null;
}
test("each plane taxis, takes off at speed, banks, levels, lands and brakes", () => {
  for (const id of Object.keys(performanceByType)) {
    if (id === "helicopter") continue;
    const f = flightState({ ...trainers[0], id });
    advance(f, 1, "KeyW Space");
    assert.ok(!f.airborne);
    advance(f, 10, "KeyW Space");
    assert.ok(f.airborne && f.altitude > 20 && !stopped(f), id);
    const yaw = f.yaw;
    advance(f, 2, "KeyA");
    assert.ok(f.bank > 0 && f.yaw > yaw);
    advance(f, 2, "");
    assert.ok(Math.abs(f.bank) < 0.01 && Math.abs(f.pitch) < 0.01);
    assert.equal(advance(f, 120, "KeyS"), "landed", id);
    advance(f, 2.2, "KeyS");
    assert.ok(stopped(f));
  }
});
test("both trainers lift off along real runway markings and can land and park again", async (t) => {
  const open = await loadMap(t);
  for (const plane of open.airplanes.filter((a) => a.f.id === "cessna")) {
    const { f } = plane;
    await open.prime(f.x, f.z);
    open.update(f.x, f.z);
    const x = f.x,
      z = f.z;
    assert.equal(open.clear(f, 0.3), false);
    assert.ok(
      plane.root.children[0].geometry.attributes.position.array.every(
        Number.isFinite,
      ),
    );
    plane.board();
    assert.equal(open.clear(f, 0.3), true);
    assert.equal(advance(f, 6, "KeyW Space", open), null);
    assert.ok(f.airborne && f.altitude > 9);
    await open.prime(f.x + 100 * Math.sin(f.yaw), f.z + 100 * Math.cos(f.yaw));
    open.update(f.x, f.z);
    assert.equal(advance(f, 15, "KeyS", open), "landed", JSON.stringify(f));
    advance(f, 0.95, "KeyS", open);
    advance(f, 2, "", open);
    assert.ok(stopped(f));
    plane.park();
    assert.equal(open.clear(f, 0.3), false);
    assert.equal(open.clear({ x, z }, 0.3), true);
  }
});
test("every commercial stand can push back clear of the boarding bridge", async (t) => {
  const open = await loadMap(t);
  for (const plane of open.airplanes.slice(-gates.length)) {
    const { f } = plane;
    await open.prime(f.x, f.z);
    open.update(f.x, f.z);
    plane.board();
    assert.equal(advance(f, 6, "KeyS", open), null, JSON.stringify(f));
    assert.ok(Math.hypot(f.x - f.origin.x, f.z - f.origin.z) > 38);
    plane.park(true);
  }
});

test("braking holds at rest until a second press starts reverse", () => {
  const f = flightState(trainers[0]);
  advance(f, 2, "KeyW");
  advance(f, 3, "KeyS");
  assert.equal(f.speed, 0);
  advance(f, 0.3, "");
  advance(f, 1, "KeyS");
  assert.ok(f.speed < 0);
});

test("a wall stops taxiing and an airborne impact calls for recovery", () => {
  const f = flightState(trainers[0]);
  const wall = { ...flat, ray: () => 1 };
  assert.equal(advance(f, 1, "KeyW", wall), "blocked");
  assert.equal(f.x, f.origin.x);
  advance(f, 7, "KeyW Space");
  assert.equal(advance(f, 1, "", wall), "crash");
});

test("a jet can reverse from Terminal 2, turn onto 27 and depart over the city", async (t) => {
  const open = await loadMap(t);
  const plane = open.airplanes.find(({ f }) => f.id === "jet" && f.x === 1700);
  const { f } = plane;
  await open.prime(f.x, f.z);
  open.update(f.x, f.z);
  plane.board();
  assert.equal(advance(f, 14.75, "KeyS", open), null);
  assert.equal(advance(f, 3.62, "KeyS KeyD", open), null);
  assert.ok(Math.abs(f.z + 5671) < 3);
  assert.ok(Math.sin(f.yaw) < -0.99);
  for (let i = 0; i < 16; i++) {
    await open.prime(f.x, f.z);
    open.update(f.x, f.z);
    assert.equal(advance(f, 1, "KeyW Space", open), null, JSON.stringify(f));
  }
  assert.ok(f.altitude > 100 && f.gear === 0 && f.x < 1100);
  plane.pose(1 / 60);
  assert.equal(plane.root.getObjectByName("Gear").visible, false);
});

test("helicopter spools up, climbs vertically, hovers, banks and settles onto its skids", () => {
  const f = flightState({ ...trainers[0], id: "helicopter" });
  advance(f, 2, "Space");
  assert.ok(!f.airborne && f.power > 0);
  advance(f, 4, "ArrowDown");
  assert.ok(f.airborne && f.altitude > 30);
  assert.equal(f.x, f.origin.x);
  assert.equal(f.z, f.origin.z);
  advance(f, 3, "");
  const height = f.y;
  advance(f, 2, "");
  assert.ok(Math.abs(height - f.y) < 0.001);
  advance(f, 3, "KeyW");
  assert.ok(
    f.speed > 20 &&
      f.pitch < 0 &&
      Math.hypot(f.x - f.origin.x, f.z - f.origin.z) > 30,
  );
  advance(f, 0.5, "KeyW KeyA");
  assert.ok(f.bank > 0 && f.yaw > f.origin.yaw);
  advance(f, 5, "");
  assert.equal(f.speed, 0);
  assert.ok(Math.abs(f.bank) + Math.abs(f.pitch) < 0.001);
  assert.equal(advance(f, 15, "KeyX"), "landed");
  assert.ok(stopped(f));
});
test("a rotor tip strike or hard touchdown crashes the helicopter", () => {
  const f = flightState({ ...trainers[0], id: "helicopter", yaw: 0 });
  advance(f, 5, "Space");
  assert.equal(
    advance(f, 1, "", {
      ...flat,
      ray: (o, d) => (d.x > 0.9 && o.x < f.x - 5 ? 0 : Infinity),
    }),
    "crash",
  );
  f.y = airportLevel + 0.12;
  f.climb = -10;
  assert.equal(advance(f, 1, "ArrowUp"), "crash");
});
test("both helicopter stands allow boarding, vertical departure, landing and parking", async (t) => {
  const open = await loadMap(t);
  const helicopters = open.airplanes.filter((a) => a.f.id === "helicopter");
  assert.equal(helicopters.length, 2);
  for (const plane of helicopters) {
    const { f } = plane;
    await open.prime(f.x, f.z);
    open.update(f.x, f.z);
    assert.ok(!open.clear(f, 0.3));
    assert.ok(open.clear({ ...f, x: f.x + 3 }, 0.3));
    plane.board();
    assert.ok(open.clear(f, 0.3));
    assert.equal(advance(f, 6, "Space", open), null, JSON.stringify(f));
    assert.ok(f.altitude > 30);
    plane.pose(0.1);
    assert.ok(plane.root.getObjectByName("Rotor").children[1].visible);
    assert.equal(advance(f, 15, "KeyX", open), "landed");
    assert.ok(stopped(f));
    plane.park();
    assert.ok(!open.clear(f, 0.3));
    plane.park(true);
    assert.equal(f.power, 0);
  }
});
