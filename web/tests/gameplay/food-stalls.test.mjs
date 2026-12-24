import test from "node:test";
import assert from "node:assert/strict";
import {
  REACH,
  createFoodStalls,
  dishOf,
  distanceTo,
} from "../../src/gameplay/food-stalls.ts";
import { DISHES } from "../../src/gameplay/stomach.ts";
import { createYard } from "../../src/world/yard.ts";

const shape = { w: 2.1, d: 1, h: 2.55, yaw: Math.PI / 2 };

test("what each cart sells", () => {
  const sells = (kind, variant) => dishOf({ kind, variant });
  assert.equal(sells("vadapav", 0.5), "vadapav");
  assert.equal(sells("juice", 0.5), "sugarcane");
  assert.equal(sells("kiosk", 0.2), "chai");
  assert.equal(sells("kiosk", 0.7), "orange");
  assert.equal(sells("cart", 0.1), "coconut");
  assert.equal(sells("cart", 0.5), null, "flowers");
  assert.equal(sells("cart", 0.9), "soda");
  assert.equal(sells("cart"), "fruit", "the Fort's");
  for (const kind of ["bench", "fish", "books", "bin"])
    assert.equal(sells(kind, 0.1), null);
});

test("a stall serves from its edge, unless it is in pieces", () => {
  const yard = createYard([]);
  const stand = yard.declare("vadapav", 5000, 5000, shape, () => {}),
    stalls = createFoodStalls([yard]);
  // Turned a quarter: 0.5 m deep along x, 1.05 m wide along z.
  assert.ok(
    Math.abs(distanceTo({ ...stand }, { x: 5002, z: 5000 }) - 1.5) < 1e-9,
  );
  const at = (x, z, y = 0) => stalls.near({ x, y, z });
  assert.equal(at(5000.5 + REACH - 0.1, 5000)?.dish, DISHES.vadapav);
  assert.equal(at(5000.5 + REACH + 0.1, 5000), null);
  assert.equal(at(5000, 5001.05 + REACH - 0.1)?.prop, stand);
  assert.equal(at(5001, 5000, 4), null, "on a roof above it");
  stand.broken = true;
  assert.equal(at(5001, 5000), null);
});

test("the nearer of two serves", () => {
  const yard = createYard([]);
  yard.declare("vadapav", 5000, 5000, { ...shape, yaw: 0 }, () => {});
  const cart = yard.declare(
    "cart",
    5000,
    5003,
    { w: 1.1, d: 1.98, h: 2.7 },
    () => {},
  );
  const stalls = createFoodStalls([yard]);
  assert.equal(stalls.near({ x: 5000, y: 0, z: 5001.5 }).prop, cart);
});

test("the hand-built places have their own menus", () => {
  const { all } = createFoodStalls([]);
  const names = new Set(all.map((s) => s.dish.name));
  for (const name of ["vada pav", "pani puri", "cutting chai", "bhel puri"])
    assert.ok(names.has(name), name);
  assert.ok(
    all.every((s) => [s.x, s.z, s.yaw, s.w, s.d].every(Number.isFinite)),
  );
});
