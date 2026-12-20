import assert from "node:assert/strict";
import test from "node:test";
import { intact } from "../../src/vehicles/shadow-proxy.ts";

const car = (wear = {}, panels = {}, lost = false) => ({
  parts: {
    front: 0,
    rear: 0,
    left: 0,
    right: 0,
    roof: 0,
    wheels: [{ lost: false }, { lost }],
    ...wear,
  },
  panels,
});

test("a car that was never hit is intact", () => {
  assert.ok(intact({}));
  assert.ok(intact(car()));
});

test("a dent leaves the outline, a caved-in side does not", () => {
  assert.ok(intact(car({ front: 0.4 })));
  assert.ok(!intact(car({ front: 0.6 })));
  assert.ok(!intact(car({ front: 0.4 }), 0.2));
});

test("nor is it intact without a wheel or with its bonnet up", () => {
  assert.ok(!intact(car({}, {}, true)));
  assert.ok(intact(car({}, { bonnet: { state: "on" } })));
  assert.ok(!intact(car({}, { bonnet: { state: "open" } })));
});
