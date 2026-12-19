// The two runways at Juhu, and what is parked on them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  HALF,
  PARKED,
  RISE,
  SOCKS,
  STRIPS,
  airfieldWalls,
  pointOn,
  tarmacUnder,
} from "../../src/world/open/juhu-airfield.ts";
import { TILE } from "../../src/world/open/geo.ts";
import {
  madeGround,
  prepareLandmarks,
} from "../../src/world/open/landmarks.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { decodeTile, groundAt } from "../../src/world/open/tile.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const streets = createStreets(
  JSON.parse(readFileSync(new URL("map.json", dir))),
);
const tiles = new Map();
function tileAt(x, z) {
  const at = [Math.floor(x / TILE), Math.floor(z / TILE)],
    key = at.join("_");
  if (!tiles.has(key)) {
    const b = readFileSync(new URL(`tiles/${key}.bin`, dir));
    tiles.set(
      key,
      prepareLandmarks(
        decodeTile(
          b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
          ...at,
        ),
      ),
    );
  }
  return tiles.get(key);
}

test("the tarmac lies over the ground, clear of streets and buildings", () => {
  for (const s of STRIPS)
    for (let v = 0.5; v < s.long; v += 6)
      for (const off of [0.1 - HALF, -9, 0, 9, HALF - 0.1]) {
        const p = pointOn(s, v, off),
          tile = tileAt(p.x, p.z),
          at = `${s.names[0]} at ${v}, ${off}`;
        assert.equal(streets.surfaceAt(p.x, p.z), null, at);
        assert.ok(groundAt(tile, p.x, p.z) < p.y - RISE / 3, at);
        assert.ok(Math.abs(madeGround(tile, p.x, p.z) - p.y) < 0.02, at);
        for (const b of tile.buildings) {
          const dx = p.x - b.x,
            dz = p.z - b.z;
          assert.ok(
            Math.abs(dx * b.cos - dz * b.sin) > b.w / 2 ||
              Math.abs(dx * b.sin + dz * b.cos) > b.d / 2,
            at,
          );
        }
      }
});

test("the longest runway is left clear, and the rest hold the aircraft", () => {
  const [main] = STRIPS;
  for (const p of PARKED) {
    assert.ok(tarmacUnder(p.x, p.z) !== null, p.kind);
    const off = (p.z - main.z) * main.dx - (p.x - main.x) * main.dz;
    assert.ok(Math.abs(off) > HALF + 17, p.kind);
  }
  for (const p of SOCKS) assert.equal(tarmacUnder(p.x, p.z), null);
  // They stand apart, but for the tug.
  for (const a of PARKED)
    for (const b of PARKED) {
      if (a === b || /tug/.test(a.kind + b.kind)) continue;
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 11, a.kind + b.kind);
    }
  const { x, z } = PARKED[0],
    tile = tileAt(x, z);
  assert.ok(airfieldWalls(tile).some((b) => b.w > 5));
});
