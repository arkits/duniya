import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStreets } from "../../src/world/open/streets.ts";
import {
  alley,
  litterDensity,
  scatterLitter,
  SACK,
  CUP,
} from "../../src/world/litter.ts";
import { CHOWPATTY, GATEWAY, toMapX, toMapZ } from "../../src/world/sites.ts";

const streets = createStreets(
  JSON.parse(
    readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
  ),
);
function collect(at, radius) {
  const pieces = [];
  scatterLitter(streets, at, radius, (p) => pieces.push(p));
  return pieces;
}

test("road maintenance and visitor traffic independently affect litter", () => {
  const density = (name) => {
    const { x, z } = streets.places.find((p) => p.name === name);
    return litterDensity(streets.places, x, z);
  };
  assert.ok(density("Dharavi") > 4 * density("Malabar Hill"));
  assert.ok(density("Govandi East") > 3 * density("Bandra West"));
  assert.ok(
    litterDensity(streets.places, 0, 0) >
      2 * litterDensity(streets.places, 110, 0),
  );
  assert.ok(litterDensity(streets.places, 1700, -5800) < 0.1);
});

test("even quiet roads get scattered litter, with much more on market streets", () => {
  function roadside(name) {
    const { x, z } = streets.places.find((p) => p.name === name);
    const near = streets.nearest(x, z);
    return collect(streets.along(near.street, near.s), 42).filter(
      (p) => p.street,
    );
  }
  const quiet = roadside("Malabar Hill");
  assert.ok(quiet.length > 100);
  assert.ok(roadside("Dharavi").length > 3 * quiet.length);
  // Keep enough scraps in view past the parked cars at the starting taxi.
  const fort = collect({ x: 76.74, z: 31 }, 14);
  assert.ok(fort.filter((p) => Math.abs(p.x - 72) < 5).length > 50);
});

test("patches stay put through a change of streaming radius across a tile boundary", () => {
  const at = { x: 0, z: 0 };
  const here = collect(at, 35);
  const next = collect({ x: -12, z: -10 }, 68).filter(
    (p) => Math.hypot(p.x, p.z) <= 35,
  );
  assert.ok(here.length > 20);
  assert.deepEqual(here, next);
  assert.equal(new Set(here.map((p) => [p.x, p.z].join())).size, here.length);
  assert.ok(
    here.every((p) => p.street.fort && !p.street.span && !p.street.deck),
  );
});

test("the market drains collect sacks while the waterfront rows get takeaway litter", () => {
  const market = collect(alley, 24).filter((p) => !p.street);
  assert.ok(market.length > 400 && market.some((p) => p.kind === SACK));
  for (const [site, u, v] of [
    [GATEWAY, -93, -90],
    [CHOWPATTY, -21, 120],
  ]) {
    const food = collect(
      { x: toMapX(site, u, v), z: toMapZ(site, u, v) },
      27,
    ).filter((p) => !p.street);
    assert.ok(food.length > 250 && food.some((p) => p.kind === CUP));
    assert.ok(food.every((p) => p.kind !== SACK));
  }
});
