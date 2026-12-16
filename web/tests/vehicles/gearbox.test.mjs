import test from "node:test";
import assert from "node:assert/strict";
import { revs, shiftGear } from "../../src/vehicles/gearbox.ts";
import { MODELS, SPECS } from "../../src/vehicles/handling.ts";

test("the revs drop at each gear change and gears do not hunt", () => {
  for (const spec of [...Object.values(SPECS), ...Object.values(MODELS)]) {
    let gear = 0,
      changes = 0;
    for (let v = 0; v <= spec.top; v += 0.1) {
      const next = shiftGear(spec, gear, v);
      if (next !== gear) {
        changes++;
        assert.ok(revs(spec, next, v) < revs(spec, gear, v));
        // Wavering about the change-up point keeps the gear.
        assert.equal(shiftGear(spec, next, v * 0.95), next);
      }
      gear = next;
    }
    assert.equal(changes, Math.max(0, spec.gears - 1));
    assert.equal(shiftGear(spec, gear, 0), 0);
  }
});
