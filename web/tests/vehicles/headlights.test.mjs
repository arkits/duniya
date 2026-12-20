import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createHeadlights } from "../../src/vehicles/headlights.ts";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";
import { metalwork } from "../../src/vehicles/coachwork.ts";

function street() {
  const scene = new T.Scene(),
    pos = new T.Vector3(),
    eye = new T.Vector3(0, 1.5, -10);
  const lights = createHeadlights(scene, 8, 4);
  return {
    update: (car, traffic = [], night = 1) =>
      lights.update(car, traffic, pos, eye, night),
    pool: scene.children.filter((o) => o.isSpotLight),
    glow: scene.getObjectByName("HeadlampGlow").geometry,
  };
}

test("the driver's dipped beams follow the car, fade at dawn and go out on exit", () => {
  const { update, pool, glow } = street(),
    car = new T.Group();
  const on = () => pool.filter((l) => l.intensity > 0);
  update(car);
  assert.equal(on().length, 2);
  assert.equal(glow.instanceCount, 2);
  const [left, right] = on();
  assert.ok(left.position.x < 0 && right.position.x > 0);
  assert.ok(left.target.position.y < left.position.y);
  assert.ok(left.target.position.z < left.position.z);
  const full = left.intensity;
  car.rotation.y = Math.PI / 2;
  car.position.set(5, 3, 2);
  update(car, [], 0.5);
  assert.equal(left.intensity, full / 2);
  assert.ok(left.position.y > car.position.y);
  assert.ok(left.target.position.x < left.position.x);
  update(car, [], 0);
  assert.equal(on().length, 0);
  assert.equal(glow.instanceCount, 0);
  update(car);
  update(null);
  assert.equal(on().length, 0);
  assert.ok(pool.every((l) => l.visible));
});

test("traffic stopped at a junction stays lit, parked and inactive vehicles stay dark", () => {
  const { update, pool, glow } = street();
  const traffic = [
    { v: 0 },
    { parked: true },
    { live: false },
    { wreck: true },
  ].map((state) => ({ root: new T.Group(), ...state }));
  update(null, traffic);
  assert.equal(glow.instanceCount, 2);
  assert.equal(pool.filter((l) => l.intensity).length, 1);
  const car = traffic[0].root;
  car.userData.bike = true;
  update(null, traffic);
  assert.equal(glow.instanceCount, 1);
  car.userData.bicycle = true;
  update(null, traffic);
  assert.equal(glow.instanceCount, 0);
  assert.ok(pool.every((l) => !l.intensity));
});

test("shared trim lights only the driven vehicle's lenses and never the whole distant model", () => {
  const evening = { value: 1 },
    trim = metalwork(null, null, evening);
  const car = new T.Group();
  car.add(new T.Mesh(new T.BoxGeometry(), trim));
  const parked = car.clone();
  const drive = animateVehicle(car);
  animateVehicle(parked)(0);
  const material = car.children[0].material;
  const shader = { ...T.ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  drive(0, false, true);
  assert.equal(shader.uniforms.headlamps.value, 1);
  assert.equal(shader.uniforms.evening, evening);
  assert.equal(parked.children[0].material.userData.headlamps.value, 0);
  assert.equal(material.emissive.getHex(), 0);
  car.userData.parts = { front: 0.8 };
  drive(0, false, true);
  assert.equal(shader.uniforms.headlamps.value, 0);
  delete car.userData.parts;
  drive(0, false, true);
  drive(0);
  assert.equal(shader.uniforms.headlamps.value, 0);
});
