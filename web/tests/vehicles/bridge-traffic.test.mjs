import test from "node:test";
import assert from "node:assert/strict";
import { LANES, deckHeight } from "../../src/districts/sealink.ts";
import { createBridgeTraffic } from "../../src/vehicles/bridge-traffic.ts";

const link = {
  lanes: LANES,
  height: (x, z) =>
    x <= -8 && x >= -850 && Math.abs(z) <= 11 ? deckHeight(x) : -Infinity,
};
const make = (x, z, yaw, small) => ({
  position: { x, y: 0, z },
  rotation: { x: 0, y: yaw, order: "XYZ" },
  userData: { half: small ? 0.65 : 1.19 },
});
const far = { x: 200, y: 0, z: 200 };

test("cars stay on the bridge, keep their gap and follow the deck", () => {
  const { traffic, update } = createBridgeTraffic(link, make);
  assert.equal(traffic.length, 16);
  for (let i = 0; i < 4000; i++) update(1 / 30, far);
  for (const car of traffic) {
    const p = car.root.position;
    assert.ok(p.x <= -8 && p.x >= -850, `x ${p.x}`);
    assert.equal(p.z, car.lane.z);
    assert.ok(Math.abs(p.y - deckHeight(p.x) - 0.015) < 0.3);
    for (const other of traffic)
      if (other !== car && other.lane === car.lane)
        assert.ok(
          Math.abs(other.root.position.x - p.x) > 3,
          "cars overlap in lane",
        );
  }
  assert.ok(
    traffic.some((c) => c.v > 10),
    "traffic moves",
  );
});

test("near the bridge mouth eastbound cars queue instead of vanishing", () => {
  const { traffic, update } = createBridgeTraffic(link, make);
  const player = { x: -6, y: 0, z: 14 };
  const westbound = () =>
    traffic.filter((c) => c.lane.dir < 0).map((c) => c.root.position.x);
  for (let i = 0; i < 3000; i++) {
    update(1 / 30, player);
    // Nothing appears at the westbound entry while the player is watching.
    assert.ok(westbound().every((x) => x < -10 - 1e-9 || x > -9));
  }
  assert.ok(
    traffic.some((c) => c.lane.dir > 0 && c.root.position.x > -30),
    "a queue formed",
  );
  for (const c of traffic) assert.ok(c.root.position.x <= -14 + 1e-9);
});

test("cars stop behind the player's car in their lane", () => {
  const { traffic, update } = createBridgeTraffic(link, make, { perLane: 1 });
  const car = traffic.find((c) => c.lane.z === 6.25);
  const blocker = { position: { x: car.root.position.x - 30, y: 0, z: 6.25 } };
  for (let i = 0; i < 600; i++) update(1 / 30, far, blocker);
  const gap = car.root.position.x - blocker.position.x;
  assert.ok(gap > 4 && gap < 10, `gap ${gap}`);
  assert.ok(car.v < 0.5);
});

test("reset puts every car back where it started, wrecks included", () => {
  const { traffic, update, reset } = createBridgeTraffic(link, make);
  const places = () =>
    traffic.map((c) => [c.root.position.x, c.root.position.z, c.lane]);
  const before = places();
  for (let i = 0; i < 1200; i++) update(1 / 30, far);
  traffic[3].wreck = true;
  traffic[3].offset = 2;
  traffic[3].root.userData.parts = { engine: 1 };
  assert.notDeepEqual(places(), before);
  reset();
  assert.deepEqual(places(), before);
  assert.ok(traffic.every((c) => !c.wreck && !c.knocked && c.v === 0));
  assert.equal(traffic[3].root.userData.parts, undefined);
});
