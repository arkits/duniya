import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { cloneFigure } from "../../src/player/clone-figure.ts";
import { createMounting } from "../../src/player/mounting.ts";
import { rotate } from "../../src/player/limb.ts";
import { mountRider } from "../../src/player/rider.ts";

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
const dt = 1 / 60,
  JOINTS = ["Hips", "Head", "LeftHand", "RightHand", "LeftFoot", "RightFoot"];
/** Standing with the arms down, not stretched out as in the file. */
function stand(model) {
  const figure = new T.Group();
  figure.add(cloneFigure(model.scene));
  for (const [side, sign] of [
    ["Left", 1],
    ["Right", -1],
  ])
    rotate(
      figure.getObjectByName(side + "Arm"),
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -sign * 1.4),
    );
  return figure;
}
const where = (figure) =>
  JOINTS.map((n) =>
    figure.getObjectByName(n).getWorldPosition(new T.Vector3()),
  );
const apart = (a, b) => Math.max(...a.map((p, i) => p.distanceTo(b[i])));

for (const name of ["kabir", "mira"]) {
  const model = await load(name);
  const bike = new T.Group();
  bike.position.set(12, 0.4, -30);
  bike.rotation.y = 2.3;
  for (const pose of ["bike", "scooter", "cruiser", "bicycle"])
    for (const side of [-1, 1])
      test(`${name} gets on and off a ${pose}, side ${side}, in one movement`, () => {
        const player = stand(model);
        bike.updateMatrixWorld(true);
        player.position.copy(
          bike.localToWorld(new T.Vector3(side * 1.5, 0, 0.6)),
        );
        player.rotation.y = 0.8;
        const rider = mountRider(model, pose);
        bike.clear();
        bike.add(rider);
        const seated = where(rider),
          standing = where(player);
        const mounting = createMounting();
        // Through all of it, nothing jumps and nothing goes into the road.
        const play = (figure, from, to) => {
          let last = from,
            frames = 0;
          const base = figure === player ? player.position.y : 0.4;
          for (; frames < 200; frames++) {
            mounting.restore();
            mounting.update(dt);
            const now = where(figure);
            assert.ok(
              apart(now, last) < (frames ? 0.24 : 0.75),
              `frame ${frames}: ${now.map((p, i) => p.distanceTo(last[i]).toFixed(2))}`,
            );
            for (const p of now) assert.ok(p.y > base + 0.03);
            last = now;
            if (apart(now, to) < 1e-6 && frames > 20) break;
          }
          assert.ok(frames > 30 && frames < 120, `${frames} frames`);
        };
        mounting.on(player, rider, bike);
        assert.ok(mounting.boarding);
        play(rider, standing, seated);
        assert.ok(!mounting.boarding);

        const seat = mounting.seat(rider, bike);
        mounting.off(player, seat);
        assert.ok(!mounting.boarding, "the bike is not being ridden");
        play(player, seated, standing);
      });
}

test("stopping half way leaves the rider properly seated and helmeted", async () => {
  const model = await load("mira"),
    bike = new T.Group(),
    player = stand(model);
  player.position.x = 1.4;
  const rider = mountRider(model, "bike");
  bike.add(rider);
  const { helmet, strands } = rider.userData,
    seated = where(rider),
    mounting = createMounting();
  mounting.on(player, rider, bike);
  for (let i = 0; i < 4; i++) mounting.update(dt);
  assert.ok(strands.visible && apart(where(rider), seated) > 0.3);
  mounting.stop();
  assert.ok(apart(where(rider), seated) < 1e-6);
  assert.ok(helmet.visible && !strands.visible);
});
