import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { CENTRE, haircuts } from "../../src/crowd/hair.ts";
import { PIECES } from "../../src/crowd/crowd-outfits.ts";

const RADIUS = 0.1;
const ball = Array.from({ length: 900 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 900,
    a = i * 2.39996,
    r = Math.sqrt(1 - y * y);
  return new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r)
    .multiplyScalar(RADIUS)
    .add(CENTRE);
});

for (const female of [false, true])
  test(`${female ? "women" : "men"} have three haircuts that leave the eyes free`, () => {
    const cuts = haircuts(ball, female);
    assert.deepEqual(
      new Set(cuts.map((c) => c.mask)),
      new Set([
        PIECES.part | PIECES.curls | PIECES.crop, // the undercoat
        PIECES.part,
        PIECES.curls,
        PIECES.crop,
      ]),
    );
    let vertices = 0;
    for (const { position, strand, index } of cuts) {
      const count = position.length / 3;
      vertices += count;
      assert.equal(strand.length, 2 * count);
      assert.ok(
        position.every(Number.isFinite) && strand.every(Number.isFinite),
      );
      assert.ok(index.length % 3 === 0 && Math.max(...index) < count);
      const p = new T.Vector3();
      let top = -Infinity;
      for (let i = 0; i < count; i++) {
        p.fromArray(position, 3 * i);
        top = Math.max(top, p.y);
        // The eyes are 3 cm to either side of the origin, looking along +z.
        assert.ok(
          !(p.z > 0.05 && p.y < 0.015 && Math.abs(p.x) < 0.05),
          `hair at ${p.toArray()}`,
        );
      }
      assert.ok(top > CENTRE.y + RADIUS, "the crown is covered");
    }
    // Every near pedestrian draws all three, and hides two.
    assert.ok(vertices < 9000, `${vertices} vertices`);
    assert.deepEqual(haircuts(ball, female), cuts);
  });
