// What a constable on foot does within arm's reach of the player.
import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createFootPolice } from "../../src/gameplay/foot-police.ts";

const DT = 1 / 30;
// Limbs that are wherever they are asked to be.
const rig = new Proxy(
  {},
  {
    get: (_, k) =>
      k === "length"
        ? () => 1
        : (x, y, z) => new T.Vector3(+x || 0, +y || 0, +z || 0),
  },
);
/** Ten seconds of one, with the player `up` metres above the same street. */
function beat(up, guarding) {
  let blows = 0,
    cuffs = 0;
  const foot = createFootPolice({
    figure() {
      const root = new T.Group();
      root.userData.lathi = new T.Object3D();
      return { h: { root, update() {} }, rifle: null };
    },
    rigFor: () => rig,
    ground: () => 0,
    clear: () => true,
    sight: () => true,
    knocks: {
      dead: () => false,
      busy: () => false,
      reset() {},
      state: () => null,
    },
    struck: () => !!++blows,
    hurt() {},
    fire() {},
    arrest: () => cuffs++,
  });
  const m = foot.enlist("police"),
    pos = new T.Vector3(0, up, 0),
    suspect = { pos, speed: 0, facing: 0, guarding };
  foot.post(m, { x: 0.9, z: 0 }, -Math.PI / 2, 0.1);
  m.o.state = "chase";
  for (let t = 0; t < 10; t += DT) {
    foot.begin(DT, suspect, { seenAt: pos, known: true, firing: 0 });
    foot.step(m, DT, { recall: false, door: null });
    foot.end(DT);
  }
  return { blows, cuffs };
}

test("a constable strikes or arrests only somebody on their own level", () => {
  assert.ok(beat(0, false).cuffs > 0);
  assert.ok(beat(0, true).blows > 0);
  assert.deepEqual(beat(5.8, false), { blows: 0, cuffs: 0 });
  assert.deepEqual(beat(5.8, true), { blows: 0, cuffs: 0 });
});
