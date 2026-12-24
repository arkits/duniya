import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  ATLAS,
  DEEPEST,
  RELIEF,
  SHACK,
  SHEET,
  TOWER,
  layOut,
  roomWalls,
} from "../../src/world/open/facade-relief.ts";
import { FACADE } from "../../src/world/open/facades.ts";
import { STYLE } from "../../src/world/open/geo.ts";

const ALL = [
  ...Object.entries(FACADE),
  ...[0, 1, 2, 3].map((k) => [`old ${k}`, SHEET + k]),
  ...[0, 1, 2].map((k) => [`tower ${k}`, TOWER + k]),
  ...[0, 1, 2].map((k) => [`shack ${k}`, SHACK + k]),
];

test("every facade photograph has its openings measured, all inside the photo", () => {
  for (const [name, id] of ALL) {
    const { openings, hoods = [], condensers = [] } = RELIEF[id] ?? {};
    assert.ok(openings?.length, name);
    for (const { depth, rects } of openings) {
      assert.ok(depth > 0 && depth <= DEEPEST, name);
      assert.ok(rects.length, name);
    }
    for (const [x0, x1, y0, y1] of [
      ...openings.flatMap((o) => o.rects),
      ...hoods.map((h) => h.rect),
      ...condensers,
    ])
      assert.ok(
        0 <= x0 && x0 < x1 && x1 <= 1000 && 0 <= y0 && y0 < y1 && y1 <= 1000,
        `${name} ${[x0, x1, y0, y1]}`,
      );
  }
});

test("no lamp of the evening lights half a window", () => {
  for (const [name, id] of ALL) {
    const walls = roomWalls(RELIEF[id]);
    // The shader has room for four.
    assert.ok(walls.length >= 1 && walls.length <= 4, name);
    for (const { rects } of RELIEF[id].openings)
      for (const [x0, x1] of rects)
        // Glass across the whole building is shared by several rooms.
        if (x1 - x0 < 900)
          assert.ok(!walls.some((x) => x > x0 && x < x1), `${name} ${x0}`);
  }
});

test("the depth map was made from those openings", async () => {
  const image = await loadImage(
    new URL("../../public/facade-relief.png", import.meta.url),
  );
  const ctx = createCanvas(image.width, image.height).getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  const cell = image.width / ATLAS.columns;
  assert.equal(image.height, ATLAS.rows * cell);
  assert.ok(ALL.every(([, id]) => id < ATLAS.columns * ATLAS.rows));
  const at = (id, x, y) => {
    const place = (t) => 4 + (t / 1000) * (cell - 8);
    const i = (id % ATLAS.columns) * cell + Math.floor(place(x)),
      j = Math.floor(id / ATLAS.columns) * cell + Math.floor(place(y));
    return data.subarray(4 * (j * image.width + i));
  };
  for (const [name, id] of ALL)
    for (const { depth, rects } of RELIEF[id].openings)
      for (const [x0, x1, y0, y1] of rects) {
        const [red, green, blue] = at(id, (x0 + x1) / 2, y0 * 0.3 + y1 * 0.7);
        assert.ok(Math.abs((red / 255) * DEEPEST - depth) < 0.006, name);
        assert.ok(green > 0 && blue > 0, name);
      }
});

test("hoods and condensers follow the photograph across a building's front", () => {
  const b = { w: 25, d: 15, h: 19, style: STYLE.flats };
  for (let tint = 0; tint < 256; tint++) {
    const plan = layOut({ ...b, tint }, FACADE.ochre);
    assert.equal(plan.panels, 2);
    assert.equal(plan.floors, 5);
    const above = new Set();
    // The hoods of one column, which every storey of the photograph has.
    for (const { rect } of RELIEF[FACADE.ochre].hoods.filter(
      (h) => h.rect[0] === 14,
    ))
      for (const { u, y, w } of plan.spots(rect)) {
        assert.ok(Math.abs(u) + w / 2 < b.w / 2 + 0.01);
        assert.ok(y > plan.start && y < b.h);
        const key = `${u.toFixed(2)} ${Math.floor((y - plan.start) / plan.storey)}`;
        assert.ok(!above.has(key), "one hood to a window");
        above.add(key);
      }
    assert.equal(above.size, plan.panels * plan.floors);
  }
});

test("the tower's photograph is eleven whole storeys, for walls of any height", async () => {
  const { width, height } = await loadImage(
    new URL("../../public/tower.webp", import.meta.url),
  );
  assert.equal(height % 11, 0);
  // A storey to three metres and a third to four windows, near enough.
  assert.ok(Math.abs(width / height - 34 / 33) < 0.03);
  for (const k of [0, 1, 2]) {
    const { openings } = RELIEF[TOWER + k];
    const columns = openings.flatMap((o) =>
      o.rects.slice(0, o.rects.length / 3),
    );
    assert.equal(columns.length, 4);
    // No room runs on past the edge of a third, where another may follow.
    for (const [x0, x1] of columns) assert.ok(x0 > 15 && x1 < 985);
  }
});
