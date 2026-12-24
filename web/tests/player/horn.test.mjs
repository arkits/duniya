import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createHornPress } from "../../src/player/horn-press.ts";
import { seatDriver } from "../../src/player/driver.ts";
import { mountRider } from "../../src/player/rider.ts";
import { cabinFor, steeringWheel } from "../../src/vehicles/cabin-layout.ts";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
async function load(name) {
  const b = await readFile(
    new URL("../../public/" + name + ".glb", import.meta.url),
  );
  return new GLTFLoader().parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
    "",
  );
}

test("the horn is reached at once, held while it sounds, and let go", () => {
  const horn = createHornPress();
  const run = (s) => {
    for (let t = 0; t < s; t += 0.01) horn.update(0.01);
    return horn.amount;
  };
  assert.equal(run(1), 0);
  horn.press(0.6);
  assert.equal(run(0.12), 1);
  assert.equal(run(0.2), 1);
  assert.equal(run(0.6), 0);
  // A lorry's is leant on for longer.
  horn.press(1.8);
  assert.equal(run(1.4), 1);
  // Pressing again lifts the hand off and puts it back.
  horn.press(0.6);
  const lifted = run(0.07);
  assert.ok(lifted > 0.6 && lifted < 0.8, "lifted to " + lifted);
  assert.equal(run(0.09), 1);
  horn.reset();
  assert.equal(horn.amount, 0);
});

// As in rider.ts.
const BUTTONS = {
  bike: ["Left", [-0.226, 1.081, -0.347]],
  scooter: ["Left", [-0.225, 1.011, -0.299]],
  cruiser: ["Left", [-0.243, 1.079, -0.172]],
  auto: ["Left", [-0.238, 1.199, -0.645]],
  bicycle: ["Right", [0.226, 1.091, -0.29]],
};
for (const name of ["kabir", "mira"]) {
  const model = await load(name);
  const driver = seatDriver(model);
  test(
    name + " puts a palm on the horn of every cabin and takes the wheel again",
    () => {
      for (const cabin of [
        "Taxi",
        "Swift",
        "Maruti800",
        "Nano",
        "Punjab",
        "Konkan",
        "WaterTanker",
        "Tempo",
        "Ambulance",
        "Innova",
        "City",
        "Creta",
        "Ace",
        "FireEngine",
      ]) {
        const car = new T.Group();
        car.userData = { model: cabin };
        car.position.set(40, 2, -7);
        car.rotation.y = 2.2;
        const layout = cabinFor(car);
        driver.userData.fit(layout);
        car.add(driver);
        const at = (bone) =>
          car.worldToLocal(
            driver.getObjectByName(bone).getWorldPosition(new T.Vector3()),
          );
        const { centre, tilt } = steeringWheel(layout);
        const hub = new T.Vector3(...centre),
          axis = new T.Vector3(0, 0, 1).applyAxisAngle(
            new T.Vector3(1, 0, 0),
            tilt,
          );
        const face = driver.userData.updateFace;
        for (const steer of [0, 0.6, -0.6]) {
          face(1 / 60, 8, steer, 0);
          const right = at("RightHand"),
            left = at("LeftHand"),
            finger = at("RightHandMiddle3");
          for (let i = 1; i <= 10; i++) {
            face(1 / 60, 8, steer, i / 10);
            // It never dips through the rim on its way.
            const height = at("RightHand").sub(hub).dot(axis);
            assert.ok(height > 0, cabin + " wrist at " + height);
          }
          const palm = at("RightHand").lerp(at("RightHandMiddle1"), 0.6);
          palm.sub(hub);
          const off = palm.dot(axis);
          const across = palm.addScaledVector(axis, -off).length();
          assert.ok(
            across < 0.035 && off > 0.04 && off < 0.11,
            [cabin, steer, across, off].join(" "),
          );
          assert.ok(at("LeftHand").distanceTo(left) < 1e-3, "left hand stays");
          face(1 / 60, 8, steer, 0);
          assert.ok(at("RightHand").distanceTo(right) < 1e-3);
          assert.ok(at("RightHandMiddle3").distanceTo(finger) < 1e-3);
        }
      }
    },
  );
  test(name + "'s thumb lands on the button of each handlebar", () => {
    for (const [pose, [side, button]] of Object.entries(BUTTONS)) {
      const rider = mountRider(model, pose);
      const at = (n) =>
        rider
          .getObjectByName(side + "Hand" + n)
          .getWorldPosition(new T.Vector3());
      // The end of the thumb, fixed to its last joint.
      const last = rider.getObjectByName(side + "HandThumb3");
      const end = last.worldToLocal(at("Thumb3").lerp(at("Thumb2"), -0.65));
      const miss = () =>
        last.localToWorld(end.clone()).distanceTo(new T.Vector3(...button));
      const rest = miss(),
        finger = at("Index3");
      rider.userData.updateFace(1 / 60, 0, 0, 1);
      assert.ok(miss() < 0.012, pose + " misses by " + miss());
      assert.ok(rest - miss() > 0.012, pose + " thumb hardly moves");
      assert.ok(at("Index3").distanceTo(finger) < 1e-6);
      rider.userData.updateFace(1 / 60, 0, 0, 0);
      assert.ok(Math.abs(miss() - rest) < 1e-6);
    }
  });
  test(name + " presses the boss of the tractor's wheel", () => {
    const rider = mountRider(model, "tractor");
    const palm = () => {
      const at = (n) =>
        rider.getObjectByName(n).getWorldPosition(new T.Vector3());
      return at("RightHand").lerp(at("RightHandMiddle1"), 0.6);
    };
    const hub = new T.Vector3(0, 1.464, 0.283);
    assert.ok(palm().distanceTo(hub) > 0.12);
    rider.userData.updateFace(1 / 60, 0, 0, 1);
    assert.ok(palm().distanceTo(hub) < 0.085);
  });
}
