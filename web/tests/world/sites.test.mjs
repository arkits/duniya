import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CHOWPATTY,
  GATEWAY,
  SEA_LINK,
  onMap,
  siteAt,
  siteLight,
  toMapX,
  toMapZ,
  toSiteX,
  toSiteZ,
} from "../../src/world/sites.ts";
import { isOpen, toWorld } from "../../src/world/open/geo.ts";
import { createStreets } from "../../src/world/open/streets.ts";
import { DECK, LEVEL } from "../../src/districts/sealink.ts";
import { locationAt, waterfront } from "../../src/world/coast.ts";

const place = (frame, x, z) => ({
  x: toMapX(frame, x, z),
  z: toMapZ(frame, x, z),
});

test("the hand-built places stand where they do in Mumbai", () => {
  // Latitude and longitude of the real ones, against the model's own spot.
  for (const [name, at, lat, lon] of [
    ["Gateway of India", place(GATEWAY, -80, -160), 18.922, 72.8347],
    ["Girgaum Chowpatty", place(CHOWPATTY, -24, 125), 18.9545, 72.8145],
    // Halfway between its two cable-stayed spans.
    ["sea link towers", place(SEA_LINK, -450, 0), 19.0315, 72.8158],
  ]) {
    const real = toWorld(lat, lon),
      off = Math.hypot(at.x - real.x, at.z - real.z);
    assert.ok(off < 160, `${name} is ${off.toFixed(0)} m out`);
  }
});

test("a point goes onto the map and back", () => {
  for (const f of [GATEWAY, CHOWPATTY, SEA_LINK]) {
    const p = place(f, -31, 140);
    assert.ok(Math.abs(toSiteX(f, p.x, p.z) + 31) < 1e-9);
    assert.ok(Math.abs(toSiteZ(f, p.x, p.z) - 140) < 1e-9);
  }
});

test("each place keeps its own ground and the streamed map has the rest", () => {
  const plaza = place(GATEWAY, -50, -100),
    sand = place(CHOWPATTY, -40, 120),
    span = place(SEA_LINK, -400, 4);
  assert.equal(siteAt(plaza.x, plaza.z), "gateway");
  assert.equal(siteAt(sand.x, sand.z), "chowpatty");
  assert.ok(!isOpen(plaza.x, plaza.z) && !isOpen(sand.x, sand.z));
  assert.equal(locationAt(span.x, span.z), "sealink");
  assert.ok(isOpen(span.x, span.z));
  // Beside the Fort, where they used to stand, there is only the sea.
  for (const z of [-120, 0, 120]) {
    assert.equal(locationAt(-60, z), null);
    assert.ok(isOpen(-60, z));
  }
});

test("a place answers for points of the map, turned with it", () => {
  const calls = [];
  const site = onMap(CHOWPATTY, {
    height: (x, z) => x * 1000 + z,
    clear: (x, z, r) => calls.push([x, z, r]) > 0,
    footfall: (...a) => calls.push(a),
    update: (dt, t, at) => calls.push(at),
    spawn: { x: -20, z: 100, yaw: 0.5 },
  });
  const p = place(CHOWPATTY, -30, 80);
  assert.ok(Math.abs(site.height(p.x, p.z) + 29920) < 1e-6);
  site.clear(p.x, p.z, 0.4);
  site.footfall("walker", 1, p.x, p.z, CHOWPATTY.yaw + 0.2, 1);
  site.update(0.1, 1, p);
  site.update(0.1, 1);
  assert.ok(Math.abs(calls[0][0] + 30) < 1e-9 && calls[0][2] === 0.4);
  assert.ok(Math.abs(calls[1][4] - 0.2) < 1e-9);
  assert.ok(Math.abs(calls[2].z - 80) < 1e-9);
  assert.equal(calls[3], undefined);
  assert.equal(site.spawn.yaw, 0.5 + CHOWPATTY.yaw);
  assert.equal(site.waterLevel(0, 0), -Infinity);
});

test("only the places carry their own light", () => {
  const lit = (f, x, z) => siteLight(...Object.values(place(f, x, z)));
  assert.equal(lit(CHOWPATTY, -40, 120).night, 1);
  assert.equal(lit(SEA_LINK, -400, 0).bridge, 1);
  assert.equal(lit(GATEWAY, -80, -160).harbour, 1);
  assert.deepEqual(siteLight(72, 56), { night: 0, bridge: 0, harbour: 0 });
});

test("the causeways reach the sea link's deck from both shores", () => {
  const map = JSON.parse(
    readFileSync(
      new URL("../../public/mumbai/map.json", import.meta.url),
      "utf8",
    ),
  );
  const streets = createStreets(map);
  const spans = streets.streets.filter((s) => s.span);
  assert.ok(spans.length > 0);
  for (const x of [DECK.x0, DECK.x1])
    for (const side of [-12, 12]) {
      const p = place(SEA_LINK, x + side, 4),
        on = streets.surfaceAt(p.x, p.z);
      assert.ok(on && !on.kerb, `no road at ${x + side}`);
      assert.ok(Math.abs(on.y - LEVEL) < 0.6, `${on.y} at ${x + side}`);
    }
});

test("the armour is walked on but not driven on, and swum up to", () => {
  const front = waterfront({}, { height: () => 0.14, clear: () => true }, null);
  assert.ok(front.clear({ x: -14.5, z: 60 }, 0.3));
  assert.equal(front.clear({ x: -14.5, z: 60 }, 0.3, true), false);
  assert.ok(front.height(-14.5, 60) < 0.94);
  assert.ok(front.swim({ x: -19, z: 60 }, 0.3));
  assert.equal(front.swim({ x: -13.5, z: 60 }, 0.3), false);
  assert.ok(front.height(-11, 60) > 0);
});
