import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import {
  armWeights,
  CARRY,
  carriedPosture,
  gaitOf,
  packArms,
  packGait,
  SWAY,
} from "../../src/crowd/gait.ts";
import { loadCrowd, POSE } from "../../src/crowd/crowd.ts";
import { PIECES } from "../../src/crowd/crowd-outfits.ts";

globalThis.self = globalThis;
globalThis.fetch = async (url) => {
  const b = await readFile(new URL("../../public" + url, import.meta.url));
  return {
    arrayBuffer: async () =>
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
  };
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

const seeds = Array.from({ length: 400 }, (_, i) => (i * 0.618034 + 0.013) % 1);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const crowd = (who) =>
  seeds.map((s) => gaitOf(s, { mask: 0, grey: 0, ...who }));

test("nobody walks quite like the next, and the old take short slow steps", () => {
  const young = crowd({ walking: true }),
    old = crowd({ walking: true, grey: 0.9 }),
    sari = crowd({ female: true, mask: PIECES.long });
  assert.ok(new Set(young.map((g) => g.reach)).size >= 4);
  const reach = (list) => mean(list.map((g) => g.reach)),
    speed = (list) => mean(list.map((g) => g.speed));
  assert.ok(reach(old) < reach(young) - 0.1);
  assert.ok(speed(old) < speed(young) - 0.15);
  assert.ok(reach(sari) < 0.8);
  for (const g of [...young, ...old, ...sari]) {
    assert.ok(g.reach >= 0.66 && g.reach <= 1.12, `reach ${g.reach}`);
    assert.ok(g.speed > 0.55 && g.speed < 1.6, `speed ${g.speed}`);
    // Between 80 and 130 steps a minute.
    const steps = (g.speed / (1.388 * g.reach)) * 120;
    assert.ok(steps > 80 && steps < 130, `${steps} steps a minute`);
  }
});

test("arms are carried as age and clothes allow", () => {
  const has = (list, carry) => list.filter((g) => g.carry === carry).length;
  const old = crowd({ walking: true, grey: 0.9 }),
    young = crowd({ walking: true });
  assert.ok(has(old, CARRY.behind) > 2 * has(young, CARRY.behind));
  for (const walking of [young, old]) {
    assert.equal(has(walking, CARRY.folded) + has(walking, CARRY.hips), 0);
    assert.equal(has(walking, CARRY.strap), 0, "no bag, no strap");
  }
  const packed = crowd({ mask: PIECES.pack });
  assert.ok(has(packed, CARRY.strap) > 100);
  assert.equal(has(packed, CARRY.behind), 0, "the pack is there");
  assert.ok(crowd({ child: true }).every((g) => g.carry === CARRY.free));
  assert.ok(has(crowd({ female: true }), CARRY.behind) === 0);
});

test("the gait packs beside the shoes, the arms beside the beat", () => {
  for (const g of crowd({ grey: 0.5 })) {
    const packed = Math.fround(0.95 + packGait(g));
    assert.equal(Math.floor(packed / 16), g.carry);
    assert.ok(
      Math.abs(0.66 + 0.03 * (Math.floor(packed) % 16) - g.reach) < 1e-6,
    );
    assert.ok(Math.floor(packed) % 16 > 0, "0 is the plain walk");
  }
  for (const phase of [0, 1.99, 4.5, 7.999])
    for (const part of [0.02, 0.5, 1]) {
      const w = -Math.fround(carriedPosture(part, phase));
      assert.ok(w >= 4);
      assert.ok(Math.abs((w % 1) / 0.98 - part) < 1e-3);
      assert.ok(Math.abs(Math.floor(w - 4) / 32 - phase) <= 1 / 32);
    }
});

test("arms are told from the flank beside them", () => {
  // A trunk and a sleeve side by side that only meet above the armpit.
  const rest = [],
    index = [],
    rows = [];
  for (let y = 0.9; y < 1.6; y += 0.02) {
    const row = [];
    for (const x of [
      -0.26, -0.21, -0.16, -0.15, -0.05, 0.05, 0.15, 0.16, 0.21, 0.26,
    ]) {
      row.push(rest.length / 3);
      rest.push(x, y, 0);
    }
    const last = rows.at(-1);
    if (last)
      for (let c = 0; c + 1 < row.length; c++) {
        if ((c === 2 || c === 6) && y < 1.43) continue;
        index.push(
          last[c],
          last[c + 1],
          row[c],
          row[c],
          last[c + 1],
          row[c + 1],
        );
      }
    rows.push(row);
  }
  const w = armWeights(rest, index, false);
  const at = (x, y) =>
    w[
      rows[Math.round((y - 0.9) / 0.02)][
        [-0.26, -0.21, -0.16, -0.15, -0.05].indexOf(x)
      ]
    ];
  assert.equal(at(-0.16, 1.2), 1);
  assert.equal(at(-0.15, 1.2), 0);
  assert.ok(at(-0.21, 1.46) > at(-0.15, 1.46), "less towards the neck");
  assert.ok(w.every((v) => v >= 0 && v <= 1));

  const zone = new T.BufferAttribute(new Float32Array(w.length * 4).fill(1), 4),
    packed = packArms(zone, w);
  assert.equal(packed.getX(rows[5][2]) % 2, 1, "the shirt is still there");
  assert.equal(Math.floor(packed.getX(rows[5][2]) / 2), 63);
});

/** Where the trunk is at each key of the walk: how far, and how far round. */
function trunkSway(poses, female) {
  const rest = poses[0],
    chest = female ? 1.27 : 1.36,
    at = [];
  for (let i = 0; i < rest.length; i += 3)
    if (Math.abs(rest[i]) < 0.12 && Math.abs(rest[i + 1] - chest) < 0.09)
      at.push(i);
  const middle = (p) => {
    const m = [0, 0, 0];
    for (const i of at)
      for (let c = 0; c < 3; c++) m[c] += p[i + c] / at.length;
    return m;
  };
  const still = middle(rest);
  return Array.from({ length: 8 }, (_, k) => {
    const p = poses[POSE.walk + k],
      m = middle(p);
    let sin = 0,
      cos = 0;
    for (const i of at) {
      const x0 = rest[i] - still[0],
        z0 = rest[i + 2] - still[2],
        x = p[i] - m[0],
        z = p[i + 2] - m[2];
      sin += z0 * x - x0 * z;
      cos += x0 * x + z0 * z;
    }
    return [
      m[0] - still[0],
      m[1] - still[1],
      m[2] - still[2],
      Math.atan2(sin, cos),
    ];
  });
}

test("carried arms move with the trunk of the scan they are on", async () => {
  for (const [scan, id] of ["a46bc9", "acf520"].entries()) {
    const { frames } = await loadCrowd(id);
    const sway = trunkSway(
      frames.map((f) => f.attributes.position.array),
      scan === 1,
    );
    for (const [k, now] of sway.entries())
      for (const [c, v] of now.entries())
        assert.ok(
          Math.abs(v - SWAY[scan][k][c]) < 0.001,
          `${id} key ${k}: ${now.map((x) => x.toFixed(4))}`,
        );
  }
});
