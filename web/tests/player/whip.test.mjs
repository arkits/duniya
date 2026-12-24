import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { WHIP } from "../../src/gameplay/melee.ts";
import { createLash } from "../../src/player/whip.ts";

const V = T.Vector3,
  dt = 1 / 60;

test("the lash trails on the ground, and its end cracks where the blow lands", () => {
  const lash = createLash(() => 0),
    hand = new V(0.3, 1.1, -0.3),
    way = new V(0, 0.4, -1).normalize(),
    end = lash.points.at(-1);
  for (let i = 0; i < 120; i++) lash.update(dt, hand, way, null);
  assert.ok(lash.points[0].distanceTo(hand) < 0.05);
  assert.ok(end.y < 0.1);
  for (const { x, y, z } of lash.points) {
    assert.ok(Number.isFinite(x + y + z));
    assert.ok(y > -0.02);
  }
  const target = new V(0, 1.3, -2.6);
  for (const blow of WHIP) {
    let nearest = Infinity,
      when = 0;
    for (let t = 0; t < 1; t += dt / blow.time) {
      lash.update(dt, hand, way, { blow, t, target });
      const away = end.distanceTo(target);
      if (away < nearest) [nearest, when] = [away, t];
    }
    assert.ok(nearest < 0.6, `${blow.name} ${nearest}`);
    assert.ok(
      Math.abs(when - blow.strike / blow.time) < 0.2,
      `${blow.name} ${when}`,
    );
    for (let i = 0; i < 90; i++) lash.update(dt, hand, way, null);
    assert.ok(end.y < 0.2, blow.name);
  }
});
