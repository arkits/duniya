import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createStreets } from "../../src/world/open/streets.ts";
import { FOOTPATH } from "../../src/world/open/geo.ts";
import { WEAR, createRoadBumps } from "../../src/world/road-bumps.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map),
  bumps = createRoadBumps(streets);
const potholes = bumps.all.filter((b) => b.kind === "pothole"),
  breakers = bumps.all.filter((b) => b.kind === "breaker");

test("every neighbourhood with roads of its own kind is on the map", () => {
  const names = new Set(map.places.map((p) => p.name));
  for (const name of Object.keys(WEAR)) assert.ok(names.has(name), name);
});

test("the worst kept neighbourhoods have many times the potholes", () => {
  /** Potholes to 100 m of street. */
  const density = (name) => {
    const here = (x, z) => streets.places[streets.district(x, z)].name === name;
    let long = 0;
    for (const street of streets.streets)
      for (let s = 5; s < street.length; s += 10) {
        const p = streets.along(street, s);
        if (here(p.x, p.z)) long += 10;
      }
    return (100 * potholes.filter((b) => here(b.x, b.z)).length) / long;
  };
  for (const poor of ["Dharavi", "Govandi East", "Malwani"])
    for (const rich of ["Malabar Hill", "Bandra West", "Cumballa Hill"])
      assert.ok(density(poor) > 6 * density(rich), `${poor} and ${rich}`);
});

test("Dharavi is riddled with them, its main roads too", () => {
  const { x, z } = map.places.find((p) => p.name === "Dharavi"),
    near = (p) => Math.hypot(p.x - x, p.z - z) < 450;
  const kinds = [(street) => street.class === 0, (street) => street.class > 0];
  for (const kind of kinds) {
    let long = 0;
    for (const street of streets.streets.filter(kind))
      for (let s = 5; s < street.length; s += 10)
        if (near(streets.along(street, s))) long += 10;
    const here = potholes.filter((b) => b.street && kind(b.street) && near(b)),
      dense = (100 * here.length) / long;
    assert.ok(dense > 20, `${kind} ${dense} to 100 m`);
  }
});

test("they lie on the asphalt of one street, clear of the next", () => {
  assert.ok(breakers.length > 500 && potholes.length > 2000);
  for (const b of bumps.all) {
    if (!b.street) continue;
    const on = streets.surfaceAt(b.x, b.z);
    assert.ok(on && !on.kerb, `${b.kind} at ${b.x}, ${b.z}`);
    assert.ok(!streets.paved(b.x, b.z, b.street, FOOTPATH));
    if (b.kind === "breaker")
      assert.ok(
        b.street.crossings.every((s) => {
          const p = streets.along(b.street, s);
          return Math.hypot(p.x - b.x, p.z - b.z) > 4;
        }),
      );
  }
});

test("Fort's breakers lie across its streets, and its traffic sees them", () => {
  const laid = breakers.filter((b) => !b.street);
  assert.equal(laid.length, 4);
  for (const b of laid) {
    // Fort's streets are straight.
    const on = streets.fort.flatMap((street) => {
      const p = streets.along(street, 0),
        s = (b.x - p.x) * p.dx + (b.z - p.z) * p.dz,
        aside = (b.x - p.x) * p.dz - (b.z - p.z) * p.dx,
        across = Math.abs(b.dx * p.dx + b.dz * p.dz) > 0.99;
      // Clear of the junctions at either end.
      return across && Math.abs(aside) < 0.1 && s > 15 && s < street.length - 15
        ? [{ street, s }]
        : [];
    });
    assert.equal(on.length, 1, `${b.x}, ${b.z}`);
    const [{ street, s }] = on;
    for (const way of [-1, 1])
      assert.ok(
        Math.abs(bumps.breakerAhead(street, s - 10 * way, way) - 10) < 0.1,
      );
  }
});

test("a breaker lifts and a pothole lowers the road", () => {
  for (const [b, sign] of [
    [breakers[0], 1],
    [potholes[0], -1],
  ]) {
    assert.ok(Math.abs(bumps.at(b.x, b.z) - sign * b.size) < 0.002);
    assert.equal(bumps.at(b.x + b.dx * 4, b.z + b.dz * 4), 0);
    // Not for someone up on a flyover.
    assert.equal(bumps.at(b.x, b.z, b.y + 6), 0);
  }
});

test("either kind can be switched off and on again", () => {
  const [hump] = breakers,
    [hole] = potholes,
    felt = () => [bumps.at(hump.x, hump.z) > 0, bumps.at(hole.x, hole.z) < 0];
  const s = hump.street.length / 2,
    ahead = () =>
      Math.min(
        bumps.breakerAhead(hump.street, 0, 1),
        bumps.breakerAhead(hump.street, s, 1),
      );
  assert.ok(ahead() < Infinity);
  bumps.show.breakers = false;
  assert.deepEqual(felt(), [false, true]);
  assert.equal(ahead(), Infinity);
  assert.ok(!bumps.shown(hump) && bumps.shown(hole));
  bumps.show.breakers = true;
  bumps.show.potholes = false;
  assert.deepEqual(felt(), [true, false]);
  bumps.show.potholes = true;
  assert.deepEqual(felt(), [true, true]);
});

test("the same on every visit", () => {
  assert.deepEqual(
    createRoadBumps(streets).all.map(({ x, z }) => [x, z]),
    bumps.all.map(({ x, z }) => [x, z]),
  );
});
