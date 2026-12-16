import test from "node:test";
import assert from "node:assert/strict";
import { onChart, scaleBar, toWorld } from "../../src/gameplay/city-map.ts";

test("scale bar picks a round length that draws at a readable size", () => {
  for (const zoom of [0.32, 0.7, 1.25, 3, 7]) {
    const px = scaleBar(zoom) * zoom;
    assert.ok(px >= 70 && px <= 240, `${zoom}: ${px}px`);
  }
  assert.equal(scaleBar(1.25), 100);
});

test("screen points map back to world points about the view centre", () => {
  const view = { cx: 100, cz: -40, zoom: 2 };
  assert.deepEqual(toWorld(400, 300, view, 800, 600), { x: 100, z: -40 });
  assert.deepEqual(toWorld(600, 100, view, 800, 600), { x: 200, z: -140 });
});

test("only points on the chart can be travelled to", () => {
  assert.ok(onChart({ x: 900, z: -6900 }));
  assert.ok(!onChart({ x: 9000, z: -6900 }));
  assert.ok(!onChart({ x: 900, z: 2500 }));
});
