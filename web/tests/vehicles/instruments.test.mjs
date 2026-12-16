import test from "node:test";
import assert from "node:assert/strict";
import { instruments } from "../../src/vehicles/instruments.ts";
import { specFor } from "../../src/vehicles/handling.ts";

test("estimated gears shift with speed and hold through the overlap", () => {
  const swift = { userData: { model: "Swift" } };
  const top = specFor(swift).top;
  assert.equal(instruments(swift, 0).gear, "N");
  assert.equal(instruments(swift, -1).gear, "R");
  assert.equal(instruments(swift, top * 0.18).gear, "1");
  const second = instruments(swift, top * 0.2);
  assert.equal(second.gear, "2");
  assert.equal(instruments(swift, top * 0.18, second.gear).gear, "2");
  assert.equal(instruments(swift, top * 0.16, second.gear).gear, "1");
  assert.equal(instruments(swift, top).gear, "5");
});

test("the scooter has a continuous dial and a bicycle has no engine readout", () => {
  const scooter = { userData: { bike: true, scooter: true } };
  const bicycle = { userData: { bike: true, bicycle: true } };
  assert.equal(instruments(scooter, 9).gear, "D");
  assert.equal(instruments(bicycle, 9).gear, "");
  for (const car of [
    scooter,
    bicycle,
    { userData: { bike: true } },
    { userData: { half: 0.65 } },
  ]) {
    for (const speed of [-80, -1, 0, 10, 80]) {
      const { dial } = instruments(car, speed);
      assert.ok(dial >= 0 && dial <= 1);
    }
  }
});
