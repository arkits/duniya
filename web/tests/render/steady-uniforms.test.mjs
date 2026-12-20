import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  isNews,
  lightsNothing,
  moment,
  parkIdle,
  rememberLights,
  skipRepeats,
} from "../../src/render/steady-uniforms.ts";

const { elements } = new T.PerspectiveCamera(60, 1.5, 0.1, 500)
  .projectionMatrix;
const light = (x, y, z, distance = 10, color = 0xffffff) => ({
  color: new T.Color(color),
  position: new T.Vector3(x, y, z),
  distance,
});

test("an array is sent again only once it differs", () => {
  const at = {},
    values = [1, 2, 3];
  assert.equal(isNews(at, values), true);
  assert.equal(isNews(at, [1, 2, 3]), false);
  values[2] = 4; // three reuses its arrays
  assert.equal(isNews(at, values), true);
  assert.equal(isNews(at, values), false);
  assert.equal(isNews(at, [1, 2]), true);
  // A uniform that the shader does not use has no place.
  assert.equal(isNews(null, values), false);
});

test("each place in a program is remembered on its own", () => {
  const sent = [];
  const gl = { uniform3fv: (at, values) => sent.push([at.name, ...values]) };
  for (const name of ["uniform1fv", "uniform4fv", "uniformMatrix4fv"])
    gl[name] = () => {};
  skipRepeats(gl);
  const a = { name: "a" },
    b = { name: "b" };
  for (const at of [a, b, a, b]) gl.uniform3fv(at, [1, 2, 3]);
  assert.deepEqual(sent, [
    ["a", 1, 2, 3],
    ["b", 1, 2, 3],
  ]);
});

test("a light counts as long as its reach touches the view", () => {
  assert.equal(lightsNothing(light(0, 0, -20), elements), false);
  assert.equal(lightsNothing(light(0, 0, -20, 10, 0), elements), true);
  // Behind the camera: near enough to light what is in front, or too far.
  assert.equal(lightsNothing(light(0, 0, 5), elements), false);
  assert.equal(lightsNothing(light(0, 0, 40), elements), true);
  assert.equal(lightsNothing(light(60, 0, -20), elements), true);
  assert.equal(lightsNothing(light(0, 60, -20), elements), true);
  // No limit to its reach.
  assert.equal(lightsNothing(light(60, 0, -20, 0), elements), false);
});

test("lights that light nothing all look the same", () => {
  const lamps = [light(0, 0, 40), light(9, 1, 70), light(0, 0, -20)];
  parkIdle(lamps, elements);
  const [a, b, lit] = lamps;
  assert.deepEqual([a.dark, b.dark, lit.dark], [true, true, false]);
  assert.deepEqual(a.position, b.position);
  assert.deepEqual(a.color, b.color);
  assert.equal(lit.position.z, -20);
});

test("a program gets the shadow matrices once a render", () => {
  const sent = [];
  const uniform = {
    id: "directionalShadowMatrix",
    setValue: (_gl, value) => sent.push(value),
  };
  rememberLights({ seq: [uniform] });
  moment.now++;
  uniform.setValue(null, "first");
  uniform.setValue(null, "again");
  moment.now++;
  uniform.setValue(null, "moved");
  assert.deepEqual(sent, ["first", "moved"]);
});

test("a dark light is sent as it goes out and as it comes on", () => {
  const sent = [];
  const each = { id: 0, setValue: (_gl, { dark }) => sent.push(dark) };
  rememberLights({ seq: [{ id: "pointLights", seq: [each], setValue() {} }] });
  for (const dark of [false, true, true, true, false, false])
    each.setValue(null, { dark });
  assert.deepEqual(sent, [false, true, false, false]);
});
