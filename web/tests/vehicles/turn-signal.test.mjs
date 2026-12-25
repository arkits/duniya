import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FLASH, turnSignal } from "../../src/vehicles/turn-signal.ts";
import { animateVehicle } from "../../src/vehicles/vehicle-visuals.ts";

const DT = 1 / 60;
/** The sides that light up in `s` seconds of the same. */
const watch = (step, s, driver) => {
  const seen = [];
  for (let t = 0; t < s; t += DT) seen.push(step(DT, driver));
  return seen;
};

test("traffic's signal flashes on its side for as long as it is set", () => {
  const step = turnSignal();
  const left = watch(step, 6 * FLASH, { steer: 0, signal: 1 });
  assert.ok(!left.includes(-1));
  const lit = left.filter(Boolean).length / left.length;
  assert.ok(Math.abs(lit - 0.5) < 0.05, `lit ${lit} of the time`);
  let flashes = 0;
  left.forEach((now, i) => (flashes += now && !left[i - 1] ? 1 : 0));
  assert.ok(flashes === 6 || flashes === 7, `${flashes} flashes`);
  assert.ok(watch(step, 1, { steer: 0.5, signal: 0 }).every((k) => !k));
});

test("the player's signal follows the steering and cancels itself", () => {
  const step = turnSignal();
  // Keeping to the lane, or a twitch, is no turn.
  assert.ok(watch(step, 2, { steer: 0.1 }).every((k) => !k));
  assert.ok(watch(step, 0.2, { steer: 0.5 }).every((k) => !k));
  assert.ok(watch(step, 1, { steer: 0 }).every((k) => !k));
  assert.ok(watch(step, 1, { steer: -0.4 }).includes(-1));
  // It sees its flashes out, and goes over to the other side at once.
  assert.ok(watch(step, 0.6, { steer: 0 }).includes(-1));
  assert.ok(watch(step, 1.5, { steer: 0.4 }).includes(1));
  watch(step, 3 * FLASH, { steer: 0 });
  assert.ok(watch(step, 2, { steer: 0 }).every((k) => !k));
  // Nobody at the wheel.
  watch(step, 1, { steer: 0.4 });
  assert.ok(watch(step, 1, null).every((k) => !k));
});

test("the BEST bus lights its amber and white lamps when they are due", async () => {
  const data = await readFile(
    new URL("../../public/best.glb", import.meta.url),
  );
  const { scene: bus } = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    "",
  );
  const lamps = {},
    ends = {};
  const update = animateVehicle(bus);
  bus.traverse((o) => {
    const name = o.material?.name;
    if (!/Indicator|Reversing/.test(name)) return;
    lamps[name] = o.material;
    o.geometry.computeBoundingBox();
    ends[name] = o.geometry.boundingBox;
  });
  // The nose is at -z and the driver sits on +x.
  const { IndicatorLeft, IndicatorRight, ReversingLamp } = ends;
  assert.ok(IndicatorLeft.max.x < -0.8 && IndicatorRight.min.x > 0.8);
  for (const { min, max } of [IndicatorLeft, IndicatorRight])
    assert.ok(min.z < -5 && max.z > 5, "at both ends");
  assert.ok(ReversingLamp.min.z > 5);

  const brightest = (s, running, dz = 0) => {
    const most = { IndicatorLeft: 0, IndicatorRight: 0, ReversingLamp: 0 };
    for (let t = 0; t < s; t += DT) {
      bus.position.z += dz * DT;
      update(DT, false, running);
      for (const name in most)
        most[name] = Math.max(most[name], lamps[name].emissiveIntensity);
    }
    return Object.values(most).map((k) => k > 1);
  };
  bus.userData.signal = 1;
  assert.deepEqual(brightest(1, true, -5), [true, false, false]);
  bus.userData.signal = -1;
  assert.deepEqual(brightest(1, true, -5), [false, true, false]);
  bus.userData.signal = 0;
  assert.deepEqual(brightest(1, true, 1.2), [false, false, true]);
  // With the player at the wheel.
  bus.userData.physics = { steer: 0.4, speed: -2 };
  assert.deepEqual(brightest(1, true), [true, false, true]);
  assert.deepEqual(brightest(1, false), [false, false, false]);
  bus.userData.parts = { front: 0, rear: 0.9, wheels: [] };
  assert.deepEqual(brightest(1, true), [false, false, false]);
});
