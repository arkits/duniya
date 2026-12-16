import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, Scene } from "three";
import { createSkidMarks } from "../../src/render/skid-marks.ts";

const car = (skid) => {
  const c = new Object3D();
  Object.assign(c.userData, { half: 1.19, physics: { skid } });
  return c;
};

test("sliding tyres leave two strips on the ground, rolling ones nothing", () => {
  const marks = createSkidMarks(new Scene(), () => 2);
  const c = car(0);
  const roll = (metres) => {
    for (let i = 0; i < metres * 10; i++) {
      c.position.z -= 0.1;
      marks.update(c);
    }
  };
  roll(5);
  assert.equal(marks.count, 0);
  c.userData.physics.skid = 1;
  roll(6);
  assert.ok(marks.count > 30 && marks.count % 2 === 0, `${marks.count}`);
  const { position } = marks.mesh.geometry.attributes;
  for (let i = 0; i < marks.count * 4; i++)
    assert.ok(Math.abs(position.getY(i) - 2.014) < 1e-5);
  // A respawn on the far side of the city is not one long skid.
  const before = marks.count;
  c.position.x = 400;
  marks.update(c);
  assert.equal(marks.count, before);
  roll(1000);
  assert.equal(marks.count, 1200);
  marks.clear();
  assert.equal(marks.count, 0);
});
