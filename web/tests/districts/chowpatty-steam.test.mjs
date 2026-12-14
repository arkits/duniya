import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  cookingSteam,
  steamSource,
} from "../../src/districts/chowpatty-steam.js";

test("steam follows the mirrored griddle and skips cold counters", () => {
  const cart = new T.Group();
  cart.position.set(-15.1, 1.25, 115);
  cart.rotation.y = -Math.PI / 2;
  const left = steamSource(cart, "bhaji");
  cart.scale.x = -1;
  const right = steamSource(cart, "bhaji");
  assert.equal(left.x, right.x);
  assert.equal(left.y, right.y);
  assert.equal(left.z, 114.625);
  assert.equal(right.z, 115.375);
  assert.equal(steamSource(cart, "gola"), null);
  const time = { value: 0 };
  const steam = cookingSteam([left, right], time);
  assert.equal(steam.material.uniforms.time, time);
  assert.ok(
    steam.boundingSphere.containsPoint(
      right.clone().add(new T.Vector3(0, 1, 0)),
    ),
  );
});
