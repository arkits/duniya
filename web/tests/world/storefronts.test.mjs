import test from "node:test";
import assert from "node:assert/strict";
import { Color } from "three";
import {
  SHOP_BAYS,
  bays,
  cityFront,
  createFronts,
  shedDoor,
  washOf,
} from "../../src/world/storefronts.ts";
import { STYLE } from "../../src/world/open/geo.ts";
import { DISPLAY_CELL } from "../../src/world/shop-displays.ts";

const house = (extra = {}) => {
  const yaw = extra.yaw ?? 0;
  return {
    x: 100,
    y: 2,
    z: 50,
    w: 14.5,
    d: 10,
    h: 12,
    style: STYLE.flats,
    tint: 20,
    cos: Math.cos(yaw),
    sin: Math.sin(yaw),
    ...extra,
    yaw,
  };
};
// A point on the building's wall: u m along its front, v m out from its middle.
const on = (b, u, v, y = 1) => ({
  x: b.x + u * b.cos + v * b.sin,
  y: b.y + y,
  z: b.z - u * b.sin + v * b.cos,
});

test("the bays of a street front follow the order of the sheet", () => {
  // Three bays of 4.83 m; the seed starts at shop 20 % 10 and goes up by one.
  for (const yaw of [0, 0.7, -2.4]) {
    const b = house({ yaw }),
      at = (u) => cityFront(b, on(b, u, 5));
    assert.equal(at(-5).trade, "chai");
    assert.equal(at(0).trade, "fruit");
    assert.equal(at(5).trade, "chemist");
    assert.notEqual(at(0).key, at(5).key);
    const { x, z, half } = at(5.5),
      middle = on(b, 14.5 / 3, 5);
    assert.ok(Math.hypot(x - middle.x, z - middle.z) < 1e-6);
    assert.ok(half > 2 && half < 14.5 / 6);
  }
});

test("backs have shutters, side walls and upper floors are plain", () => {
  const b = house();
  const back = cityFront(b, on(b, 0, -5));
  assert.equal(back.trade, "shutter");
  assert.ok(back.paint.r > 0 && back.paint.r < 1);
  assert.equal(cityFront(b, on(b, 7.25, 1)), null);
  assert.equal(cityFront(b, on(b, 0, 5, 6)), null);
});

test("towers stand in glass, bungalows and landmarks have no shops", () => {
  const tower = house({ style: STYLE.tower, tint: 21, h: 60 });
  assert.equal(cityFront(tower, on(tower, 7.25, 1)).trade, "glass");
  const home = house({ style: STYLE.bungalow });
  assert.equal(cityFront(home, on(home, 0, 5)), null);
  assert.equal(cityFront({ ...home, style: undefined }, on(home, 0, 5)), null);
});

test("a shed has its canopies where its doors are", () => {
  let doors = 0;
  for (let tint = 0; tint < 256; tint += 5)
    for (const w of [9.5, 23, 46.5]) {
      const b = house({ style: STYLE.shed, w, tint }),
        count = bays(w);
      for (let i = 0; i < count; i++) {
        const door = cityFront(b, on(b, ((i + 0.5) / count - 0.5) * w, 5));
        assert.equal(shedDoor(tint, i), door !== null);
        if (door) doors++;
      }
    }
  assert.ok(doors > 50);
});

test("the Fort's shops are found by where they stand", () => {
  const fronts = createFronts();
  fronts.add(10, 20, Math.PI / 2, 3, 1); // faces +x, 3 m along
  assert.equal(fronts.at({ x: 16, y: 1, z: 17 }).trade, "fruit");
  assert.equal(fronts.at({ x: 16, y: 1, z: 23 }), null);
  assert.equal(fronts.at({ x: 16, y: 5, z: 17 }), null);
});

// The little GLSL that SHOP_BAYS is written in, read as JavaScript.
function glsl(source) {
  const js = source
    .replace(/\/\/.*$/gm, "")
    .replace(/^(?:float|vec3) (\w+)\(([^)]*)\)\{/gm, (_, name, list) => {
      const names = list.split(",").map((p) => p.trim().split(" ")[1]);
      return `function ${name}(${names.join()}){`;
    })
    .replace(/\b(?:float|bool) (\w+)=/g, "let $1=");
  const env = {
    max: Math.max,
    min: Math.min,
    floor: Math.floor,
    cos: Math.cos,
    mod: (a, b) => a - b * Math.floor(a / b),
    mix: (a, b, t) => a + (b - a) * t,
    vec3: (...v) => v,
  };
  return new Function(
    ...Object.keys(env),
    js + "\nreturn { oBays, oStorey, oShop, oTint, oDisplayCell };",
  )(...Object.values(env));
}

test("the shader paints the shops that cityFront() finds", () => {
  const { oBays, oStorey, oShop, oTint, oDisplayCell } = glsl(
    SHOP_BAYS + DISPLAY_CELL,
  );
  // The order of frontages.webp.
  const sheet =
    "chai fruit chemist repair cloth books grocer flowers shutter shutter glass shutter".split(
      " ",
    );
  const shutters = [
    0x274c40, 0xa65523, 0x812457, 0x255686, 0x427a79, 0xbba489, 0x27394d,
    0x687075,
  ];
  const seen = new Set();
  const cells = new Set();
  for (let style = 0; style < 6; style++)
    for (let tint = 0; tint < 256; tint++) {
      const w = 4 + (tint % 41) / 2,
        d = 5 + (tint % 23) / 2,
        h = 3 + (tint % 17),
        b = house({ style, tint, w, d, h, yaw: tint });
      for (const [nx, nz] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ]) {
        const wide = nx ? d : w,
          bays = oBays(wide);
        for (let k = 0; k < bays; k++) {
          const across = ((k + 0.37) / bays - 0.5) * wide,
            u = nx ? (nx * w) / 2 : across * nz,
            v = nx ? -across * nx : (nz * d) / 2;
          const got = cityFront(b, on(b, u, v)),
            id = oShop(style, tint / 255, (across / wide + 0.5) * bays, bays, {
              x: nx,
              y: 0,
              z: nz,
            });
          const where = JSON.stringify({ style, tint, nx, nz, k });
          assert.equal(got?.trade ?? null, sheet[id] ?? null, where);
          if (!got) continue;
          seen.add(got.trade);
          if (id !== 11) {
            for (let theme = 0; theme < 4; theme++) {
              const cell = oDisplayCell(id, tint, k, theme);
              cells.add(cell);
              const trade =
                cell < 32 ? sheet[cell % 8] : cell < 40 ? "shutter" : "glass";
              assert.equal(trade, got.trade, where);
            }
          }
          if (got.trade !== "shutter") continue;
          const base = new Color(
              id === 11
                ? 0x5f788c
                : shutters[oDisplayCell(id, tint, k, 0) - 32],
            ),
            wash = oTint(washOf(tint));
          ["r", "g", "b"].forEach((c, i) =>
            assert.ok(Math.abs(got.paint[c] - base[c] * wash[i]) < 1e-4, where),
          );
        }
      }
      // Both stop at the same height.
      if (style === 2) {
        const top = oStorey(h);
        assert.ok(cityFront(b, on(b, 0, d / 2, top - 0.01)));
        assert.equal(cityFront(b, on(b, 0, d / 2, top + 0.01)), null);
      }
    }
  assert.equal(seen.size, 10);
  assert.deepEqual(cells, new Set(Array.from({ length: 48 }, (_, i) => i)));
});
