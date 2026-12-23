import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  balconies,
  closedBays,
  frontRelief,
  HOOD,
  REVEAL,
  roofTerrace,
  tiledRoof,
} from "../../src/world/fort-fronts.ts";
import {
  baySide,
  layoutFrontage,
  toWorld,
} from "../../src/world/street-layout.ts";

const triangles = (g) => {
  const { position, normal } = g.attributes;
  const [a, b, c, n] = [0, 0, 0, 0].map(() => new T.Vector3());
  const list = [];
  const at = g.index ? (i) => g.index.getX(i) : (i) => i;
  for (let i = 0; i < (g.index?.count ?? position.count); i += 3) {
    a.fromBufferAttribute(position, at(i));
    b.fromBufferAttribute(position, at(i + 1));
    c.fromBufferAttribute(position, at(i + 2));
    n.fromBufferAttribute(normal, at(i));
    const cross = b.sub(a).cross(c.sub(a));
    list.push({ cross: cross.clone(), normal: n.clone(), z: a.z });
  }
  return list;
};

test("a relief front covers its panel once, with windows behind and hoods before", () => {
  for (const name of ["hooded", "banded", "ochre", "grilled"])
    for (const floors of [3, 1]) {
      const g = frontRelief(name, floors);
      for (const { array } of Object.values(g.attributes))
        assert.ok(array.every(Number.isFinite));
      let area = 0;
      for (const { cross, normal } of triangles(g)) {
        assert.ok(cross.dot(normal) >= -1e-9, "faces the way it is lit");
        if (normal.z === 1) area += cross.z / 2;
      }
      assert.ok(Math.abs(area - 1) < 1e-6, `${name} covers ${area}`);
      const { position, pane, uv } = g.attributes;
      const depths = new Set();
      for (let i = 0; i < position.count; i++) {
        depths.add(Math.round(position.getZ(i) * 100) / 100);
        if (pane.getX(i)) assert.ok(position.getZ(i) < 0);
      }
      assert.equal(Math.min(...depths), -REVEAL);
      assert.equal(Math.max(...depths), HOOD);
      assert.equal(new Set(pane.array).size, 1 + 4 * floors);
      assert.ok(uv.array.every((v) => v >= -0.006 && v <= 1.006));
      assert.ok(g.index.count / 3 < 900, name + " " + g.index.count / 3);
    }
});

test("bays and roofs are finite and cheap enough to repeat", () => {
  for (const g of [
    balconies(5),
    balconies(18),
    closedBays(7),
    closedBays(31),
    roofTerrace(3),
    tiledRoof(),
  ]) {
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    assert.ok(g.index.array.every((i) => i < g.attributes.position.count));
    assert.ok(g.index.count / 3 < 3000);
  }
});

test("boards and wall hoardings keep off the projecting bays", () => {
  const lots = [];
  for (let i = 0; i < 2; i++)
    for (let j = -2; j < 2; j++)
      for (let l = 0; l < 5; l++)
        for (const [k, yaw] of [
          [0, -Math.PI / 2],
          [3, Math.PI / 2],
          ...(l === 4 ? [0, 1, 2, 3].map((k) => [k, 0]) : []),
          ...(l === 0 ? [0, 1, 2, 3].map((k) => [k, Math.PI]) : []),
        ]) {
          const f = { i, j, k, l, yaw, a: 1e3 * lots.length, b: 0 };
          lots.push({
            ...f,
            style: (i + j + k + l + 9) % 4,
            levels: 3,
            height: 30.65,
            relief: HOOD,
            bays: baySide(f),
          });
        }
  const { boards, hoardings } = layoutFrontage(lots);
  assert.ok(boards.length > 5 && hoardings.length > 3);
  for (const s of [...boards, ...hoardings]) {
    const f = lots[Math.round(s.x / 1e3)];
    const [x0, z0] = toWorld(f, 0, 0),
      [x1, z1] = toWorld(f, 1, 0);
    const u = (s.x - x0) * (x1 - x0) + (s.z - z0) * (z1 - z0);
    assert.ok(u * f.bays < 0, "on the other half");
  }
});
