import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { createCricket } from "../../src/crowd/cricket.ts";
import { createSim } from "../../src/crowd/crowd-ai.ts";
import {
  cricketGrounds,
  outfield,
} from "../../src/world/open/cricket-layout.ts";

function setup() {
  const scene = new T.Scene(),
    sim = createSim({ rnd: () => 0.45 });
  const match = createCricket(scene, (x, z, yaw) =>
    sim.add({ x, z, yaw, role: "cricket", ground: () => 2 }),
  );
  const ball = scene.getObjectByName("Cricket ball"),
    bats = scene.getObjectByName("Cricket bats");
  const dummy = new T.Object3D();
  function tick(site, dt) {
    sim.update(dt, site);
    match.update(dt, site);
    for (const [a, p] of match.playing) {
      if (!p.bat) continue;
      dummy.position.set(a.x, a.y + 0.006, a.z);
      dummy.rotation.y = a.yaw;
      dummy.updateMatrix();
      match.bat(p, dummy.matrix);
    }
  }
  return { match, tick, ball, bats };
}

test("each pitch has a full or local side, two batters and a clear run between wickets", () => {
  const { match, tick, bats, ball } = setup();
  for (const site of cricketGrounds) {
    tick(site, 0.01);
    assert.equal(
      match.playing.size,
      site.cricket === "maidan" ? 9 : 13,
      site.name,
    );
    const pair = [...match.playing.keys()].filter(
      (a) => match.playing.get(a).bat,
    );
    const along = (a) =>
      (a.x - site.x) * Math.sin(site.yaw) + (a.z - site.z) * Math.cos(site.yaw);
    const first = pair.find((a) => along(a) < 0);
    let closest = Infinity;
    for (let frame = 0; frame < 330; frame++) {
      tick(site, 1 / 30);
      assert.equal(bats.count, 2);
      assert.ok(bats.instanceMatrix.array.every(Number.isFinite));
      for (const [a, p] of match.playing) {
        assert.ok(
          Math.hypot(a.x - site.x, a.z - site.z) < outfield(site.cricket),
        );
        assert.ok(p.morphTargetInfluences.every((v) => v >= 0 && v <= 1));
      }
      closest = Math.min(
        closest,
        Math.hypot(pair[0].x - pair[1].x, pair[0].z - pair[1].z),
      );
      if (ball.visible) assert.ok(ball.position.y > 2.038);
    }
    assert.ok(closest > 1);
    assert.ok(along(first) > 9, site.name);
  }
  tick({ x: 0, z: 0 }, 0.01);
  assert.equal(match.playing.size, 0);
  assert.ok(!bats.visible && !ball.visible);
});

test("delivery bounces on the pitch, meets the blade, flies out and comes back", () => {
  const { tick, ball, bats } = setup();
  const s = cricketGrounds[0];
  let time = 0;
  function advance(to) {
    while (time < to) {
      const dt = Math.min(0.02, to - time);
      tick(s, dt);
      time += dt;
    }
    assert.ok(ball.visible);
    return ball.position.clone();
  }
  const high = advance(2.45);
  assert.ok(high.y > 4);
  const bounce = advance(3.01);
  assert.ok(Math.abs(bounce.y - 2.098) < 0.001);
  const impact = advance(3.24);
  const bat = new T.Matrix4();
  bats.getMatrixAt(0, bat);
  const local = impact.applyMatrix4(bat.invert());
  assert.ok(
    local.y < -0.14 &&
      local.y > -0.75 &&
      Math.abs(local.x) < 0.06 &&
      Math.abs(local.z) < 0.093,
  );
  const field = advance(5.34);
  assert.ok(Math.hypot(field.x - s.x, field.z - s.z) > 21 && field.y < 2.3);
  const returned = advance(7.29);
  assert.ok(Math.hypot(returned.x - s.x, returned.z - s.z) < 9);
});

test("a disturbed player stays under crowd control until returning", () => {
  const { match, tick, ball } = setup();
  const site = cricketGrounds[0];
  for (let i = 0; i < 26; i++) tick(site, 0.1);
  assert.ok(ball.visible);
  const batter = [...match.playing.values()].find((p) => p.bat).a;
  batter.mode = "fallen";
  batter.timer = 5;
  tick(site, 0.05);
  assert.equal(batter.mode, "fallen");
  assert.ok(!match.playing.has(batter) && !ball.visible);
  batter.mode = "idle";
  tick(site, 0.05);
  assert.ok(match.playing.has(batter) && ball.visible);
});
