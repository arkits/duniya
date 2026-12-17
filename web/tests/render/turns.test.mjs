import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { nextTurn } from "../../src/render/turns.ts";

test("a texture written every frame takes turns with its twins", () => {
  const first = new T.DataTexture(
    new Float32Array(8),
    2,
    1,
    T.RGBAFormat,
    T.FloatType,
  );
  const seen = [first];
  for (let i = 0; i < 3; i++) seen.push(nextTurn(seen.at(-1)));
  assert.equal(new Set(seen).size, 3);
  assert.equal(seen[3], first);
  for (const t of seen) {
    assert.equal(t.image.data, first.image.data);
    assert.equal(t.format, first.format);
    assert.equal(t.type, first.type);
  }
  // Each turn is uploaded afresh.
  const { version } = seen[1];
  nextTurn(first);
  assert.ok(seen[1].version > version);
  const gone = new Set();
  for (const t of seen) t.addEventListener("dispose", () => gone.add(t));
  seen[1].dispose();
  assert.equal(gone.size, 3);
});
