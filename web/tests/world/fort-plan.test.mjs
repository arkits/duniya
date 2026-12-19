import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  AVENUES,
  BLOCKS,
  EXITS,
  FORT,
  FRONT,
  HALF,
  STREETS,
  blockPlots,
} from "../../src/world/fort-plan.ts";
import {
  kerbs,
  openBlocks,
  outerLots,
  pavements,
} from "../../src/world/fort-perimeter.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { chooseExit } from "../../src/vehicles/street-traffic.ts";

const map = JSON.parse(
  fs.readFileSync(new URL("../../public/mumbai/map.json", import.meta.url)),
);
const streets = createStreets(map);
/** Where each of the Fort's streets crosses its edge, and which way it goes. */
const ends = [
  ...AVENUES.flatMap((x) => [
    { x, z: FORT.z0, dx: 0, dz: -1 },
    { x, z: FORT.z1, dx: 0, dz: 1 },
  ]),
  ...STREETS.map((z) => ({ x: FORT.x1, z, dx: 1, dz: 0 })),
];
const covers = ([x, z, w, d], px, pz) =>
  Math.abs(px - x) < w / 2 && Math.abs(pz - z) < d / 2;

test("every street of the Fort runs on into one outside, as wide and in line", () => {
  assert.equal(EXITS.length, ends.length);
  for (const { x, z, dx, dz } of ends) {
    const where = `${x}, ${z}`;
    for (const off of [-HALF + 0.5, 0, HALF - 0.5]) {
      const at = streets.surfaceAt(
        x + 3 * dx - off * dz,
        z + 3 * dz + off * dx,
      );
      assert.ok(at && !at.kerb, where);
    }
    const node = map.nodes.findIndex(
      ([a, , b]) => Math.hypot(a - x, b - z) < 0.2,
    );
    const [street] = streets.at(node);
    assert.equal(street.half, HALF);
    const out = streets.leaving(street, node);
    assert.ok(out.x * dx + out.z * dz > 0.99, where);
    // It leads somewhere: the far end is a junction.
    const far = street.a === node ? street.b : street.a;
    assert.ok(streets.at(far).length > 1, where);
  }
});

test("the way out is clear between its footpaths", () => {
  const walls = openBlocks(FORT, EXITS),
    walks = pavements(EXITS),
    edges = kerbs(EXITS);
  for (const { x, z, dx, dz } of ends)
    for (let back = 1; back < 34; back += 1.5) {
      const px = x - back * dx,
        pz = z - back * dz;
      for (const off of [-HALF + 0.5, 0, HALF - 0.5]) {
        const a = px - off * dz,
          b = pz + off * dx;
        assert.ok(
          !walls.some(
            ([u, v, w, d]) => a > u && a < u + w && b > v && b < v + d,
          ),
        );
        assert.ok(![...walks, ...edges].some((r) => covers(r, a, b)));
      }
      if (back > 23) continue;
      for (const side of [-1, 1]) {
        const a = px - side * (HALF + 2) * dz,
          b = pz + side * (HALF + 2) * dx;
        // The promenade takes the place of a footpath on the sea side.
        assert.equal(
          walks.some((r) => covers(r, a, b)),
          a > 0,
          `${a}, ${b}`,
        );
      }
    }
});

test("the map's buildings fill the blocks and keep off the streets", () => {
  for (const [i, j] of BLOCKS) {
    const plots = blockPlots(i, j);
    assert.equal(
      plots.reduce((sum, [, , w, d]) => sum + w * d, 0),
      48 * 60,
    );
    for (const [x, z, w, d] of plots) {
      assert.ok(x >= 72 * i + 12 && x + w <= 72 * i + 60);
      assert.ok(z >= 84 * j + 12 && z + d <= 84 * j + 72);
    }
  }
  const lots = outerLots(EXITS);
  assert.ok(lots.length > 30);
  for (const { a, b } of lots) {
    assert.ok(a + 6 <= FORT.x1 + 0.2 && Math.abs(b) + 6 <= FORT.z1);
    assert.ok(a - 6 >= FRONT.x || Math.abs(b) - 6 >= FRONT.z);
  }
});

test("traffic never turns into a dead end, and the Fort's streets are none", () => {
  let joins = 0;
  for (const street of streets.streets)
    for (const [dir, node, far] of [
      [1, street.a, street.b],
      [-1, street.b, street.a],
    ]) {
      if (streets.ways(far).length > 1 || streets.ways(node).length < 3)
        continue;
      joins++;
      for (const from of streets.ways(node)) {
        if (from === street) continue;
        const p = streets.along(from, from.b === node ? from.length : 0),
          way = from.b === node ? 1 : -1;
        for (let roll = 0.05; roll < 1; roll += 0.1) {
          const next = chooseExit(
            streets,
            from,
            node,
            { x: p.dx * way, z: p.dz * way },
            roll,
          );
          assert(
            !next || next.street !== street || next.dir !== dir,
            `${from.name} into the end of ${street.name || street.id}`,
          );
        }
      }
    }
  assert(joins > 0, `${joins} dead ends`);
  // 22 stretches between its crossings and one through each gap, where it
  // meets the street outside.
  assert.equal(streets.fort.length, 22 + EXITS.length);
  for (const street of streets.fort)
    for (const node of [street.a, street.b]) {
      const ways = streets.ways(node);
      assert(ways.length > 1, `${streets.nodes[node]} leads nowhere`);
      assert(streets.at(node).every((s) => !s.fort));
    }
});
