import assert from "node:assert/strict";
import test from "node:test";
import { avenueLamps, moreLamps } from "../../src/world/fort-lamps.ts";
import { AVENUES, HALF, STREETS } from "../../src/world/fort-plan.ts";

const fromKerb = ({ x, z }) =>
  Math.min(
    ...AVENUES.map((a) => Math.abs(Math.abs(x - a) - HALF)),
    ...STREETS.map((s) => Math.abs(Math.abs(z - s) - HALF)),
  );

test("lamps line both kerbs of every street in the Fort", () => {
  const first = avenueLamps(),
    more = moreLamps(first.map(({ x, z }) => [x, z]));
  assert.equal(first.length, 36);
  assert.equal(more.length, 36 + 40);
  const all = [...first, ...more];
  for (const l of all) {
    assert.ok(fromKerb(l) < 0.4, `at the kerb: ${l.x}, ${l.z}`);
    // The arm reaches over the asphalt.
    const over = { x: l.x + 2 * l.arm[0], z: l.z + 2 * l.arm[1] };
    assert.ok(
      AVENUES.some((a) => Math.abs(over.x - a) < HALF) ||
        STREETS.some((s) => Math.abs(over.z - s) < HALF),
    );
    const near = all.filter((o) => Math.hypot(o.x - l.x, o.z - l.z) < 12);
    assert.equal(near.length, 1, "none stand together");
  }
  for (const x of AVENUES)
    for (const side of [-1, 1])
      assert.equal(
        all.filter((l) => l.arm[0] === -side && Math.abs(l.x - x) < 9).length,
        12,
      );
});

test("a lamp makes way for what stands there, or stays away", () => {
  const [lamp] = moreLamps([]);
  const { x, z } = lamp;
  const [moved] = moreLamps([[x, z]]);
  assert.ok(Math.hypot(moved.x - x, moved.z - z) >= 1.3);
  assert.equal(moved.x, x, "along its kerb");
  const row = Array.from({ length: 13 }, (_, i) => [x, z - 6 + i]);
  assert.equal(moreLamps(row).length, moreLamps([]).length - 1);
});
