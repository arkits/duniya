import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { bendHands, handsOf, openRest } from "../../src/crowd/hands.ts";
import { loadCrowd, policeModel, POSE } from "../../src/crowd/crowd.ts";

globalThis.self = globalThis;
globalThis.fetch = async (url) => {
  const b = await readFile(new URL("../../public" + url, import.meta.url));
  return {
    arrayBuffer: async () =>
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
  };
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

const scans = await Promise.all(
  ["a46bc9", "acf520"].map((id) => loadCrowd(id)),
);
const vertex = (a, i) => new T.Vector3().fromBufferAttribute(a, i);

for (const [k, scan] of scans.entries()) {
  const [frame] = scan.frames,
    open = openRest(frame),
    // Which vertices are legs is all that matters of the packed zones.
    hands = handsOf(open.array, frame.index.array, frame.attributes.zone, !!k);

  test(`scan ${k} has five fingers on each hand, thumb first`, () => {
    for (const { fingers, side, palm } of hands) {
      assert.equal(fingers.length, 5);
      const [thumb, ...others] = fingers.map((f) => f.tip);
      for (const tip of others) assert.ok(tip.y < thumb.y - 0.02);
      for (let i = 1; i < 4; i++) assert.ok(others[i].z < others[i - 1].z);
      // Palms face the body.
      assert.ok(palm.x * side < -0.8);
    }
  });

  test(`scan ${k} lets its fingers hang loosely, off the line of the hand`, () => {
    const now = frame.attributes.position;
    for (const { fingers, palm, still } of hands) {
      for (const f of fingers.slice(1)) {
        const last = [...f.own].sort(
          (a, b) => vertex(open, b).dot(f.along) - vertex(open, a).dot(f.along),
        )[0];
        const moved = vertex(now, last).sub(vertex(open, last));
        assert.ok(moved.dot(palm) > 0.02, "towards the palm");
        assert.ok(moved.length() < 0.09);
      }
      for (const i of still.flat())
        assert.ok(vertex(now, i).distanceTo(vertex(open, i)) < 2e-5);
    }
  });

  test(`scan ${k} gets its open hands back`, () => {
    const p = open.array.slice();
    bendHands(hands, open.array, p, [1, 2]);
    assert.ok(p.some((v, i) => Math.abs(v - open.array[i]) > 0.02));
    bendHands(hands, open.array, p, [1, 2], true);
    assert.ok(p.every((v, i) => Math.abs(v - open.array[i]) < 5e-5));
  });
}

test("an officer's lathi hand closes and the other hangs", () => {
  const officer = policeModel(scans[0]),
    [frame] = scans[0].frames,
    open = openRest(frame),
    hands = handsOf(
      open.array,
      frame.index.array,
      frame.attributes.zone,
      false,
    );
  for (const pose of [0, POSE.walk + 2]) {
    const p = officer.frames[pose].attributes.position;
    const reach = hands.map(({ fingers, still }) => {
      const at = (list) =>
        list
          .reduce((sum, i) => sum.add(vertex(p, i)), new T.Vector3())
          .divideScalar(list.length);
      const tips = [...fingers[2].own].filter(
        (i) => vertex(open, i).distanceTo(fingers[2].tip) < 0.015,
      );
      return at(tips).distanceTo(at(still[0]));
    });
    assert.ok(reach[0] < reach[1] - 0.02, `${pose}: ${reach}`);
  }
});
