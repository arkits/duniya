import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { populate, POSE } from "../../src/crowd/crowd.js";
import * as beach from "../../src/districts/chowpatty.js";
import * as plaza from "../../src/districts/gateway.js";

test("the shipped poses drive visible vendors, mat groups, photos and walking groups in the actual districts", async (t) => {
  t.mock.method(globalThis, "fetch", async (path) => {
    const file = new URL("../../public" + path, import.meta.url);
    return new Response(await readFile(file));
  });
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture(),
  );
  const scene = new T.Scene();
  const chowpatty = {
    ...beach.layout,
    height: beach.beachHeight,
    clear: beach.beachClear,
    spawn: beach.SPAWN,
  };
  const gateway = {
    height: plaza.height,
    clear: plaza.clear,
    people: plaza.PEOPLE,
    spawn: plaza.SPAWN,
  };
  const update = await populate(
    scene,
    { chowpatty, gateway },
    () => new T.Mesh(new T.PlaneGeometry()),
    [],
  );
  assert.equal(typeof update.impact, "function");
  const picnics = update.agents.filter((a) => a.role === "picnic");
  assert.ok(picnics.length >= chowpatty.mats.length);
  for (const p of picnics) {
    assert.ok(p.seated);
    assert.ok(Math.abs(p.y - beach.sandY(p.x, p.z) - 0.025) < 0.01);
    assert.ok(
      chowpatty.mats.some((m) => {
        const x = p.x - m.x,
          z = p.z - m.z,
          c = Math.cos(m.yaw),
          s = Math.sin(m.yaw);
        return (
          Math.abs(c * x - s * z) < m.w / 2 && Math.abs(s * x + c * z) < m.d / 2
        );
      }),
    );
  }
  for (const site of [chowpatty, gateway]) {
    const local = update.agents.filter((a) => a.site?.height === site.height);
    assert.ok(
      local.some(
        (a) =>
          a.group?.kind === "photo" &&
          a.group.members.some((b) => b.role === "poser"),
      ),
    );
    assert.ok(
      local.some((a) => a.group?.kind === "walk" && a.group.members.length > 1),
    );
  }
  const v = update.agents.find(
    (a) => a.site?.height === chowpatty.height && a.pose === POSE.vend,
  );
  const focus = new T.Vector3(v.x - 5, 0, v.z);
  const cam = focus.clone().add(new T.Vector3(-2, 2, 0));
  const sample = () => {
    update(1 / 30, focus, cam);
    const matrix = new T.Matrix4();
    for (const mesh of scene.children) {
      if (mesh.name !== "Residents" || !mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        if (
          Math.hypot(matrix.elements[12] - v.x, matrix.elements[14] - v.z) >
          0.01
        )
          continue;
        const weights = { morphTargetInfluences: [0, 0] };
        mesh.getMorphAt(i, weights);
        return weights.morphTargetInfluences;
      }
    }
    assert.fail("vendor omitted from rendered pose batches");
  };
  const start = sample();
  for (let i = 0; i < 15; i++) update(1 / 30, focus, cam);
  assert.notDeepEqual(sample(), start);

  const residents = () =>
    scene.children.reduce(
      (total, mesh) =>
        total + (mesh.name === "Residents" && mesh.visible ? mesh.count : 0),
      0,
    );
  focus.set(beach.SPAWN.x, 0, beach.SPAWN.z);
  cam.copy(focus).add(new T.Vector3(0, 2, 0));
  update(1 / 30, focus, cam);
  const surrounding = residents();
  const view = new T.PerspectiveCamera(50, 1.5, 0.08, 200);
  view.position.copy(cam);
  for (const sign of [-1, 1]) {
    view.lookAt(focus.x, 1, focus.z + sign * 50);
    const behind = update.sim.active.filter(
      (a) =>
        a.moving &&
        (a.z - focus.z) * sign < -14 &&
        Math.hypot(a.x - focus.x, a.z - focus.z) < 70,
    );
    const phases = behind.map((a) => a.phase);
    update(1 / 30, focus, cam, view);
    assert.ok(residents() > 0 && residents() < surrounding);
    assert.ok(
      behind.some((a, i) => a.phase !== phases[i]),
      "offscreen walkers keep moving",
    );
  }
});
