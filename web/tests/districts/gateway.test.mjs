import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { policeJeep } from "../../src/districts/gateway-police.ts";
import {
  createGateway,
  height,
  clear,
  SEA,
  PLAZA,
  STEPS,
  PONTOON_Y,
  SPAWN,
  PEOPLE,
  TREES,
} from "../../src/districts/gateway.ts";

const scene = new T.Scene();
const t0 = performance.now();
const g = await createGateway(scene);
const buildMs = performance.now() - t0;
// Bounds on the Gateway's own axes, as it stands turned on the map.
g.root.updateMatrixWorld(true);
const toLocal = g.root.matrixWorld.clone().invert();

test("patrol SUV keeps its tread on the plaza and maps all four panel textures", () => {
  const maps = Object.fromEntries(
    ["boleroSide", "boleroRear", "boleroNose", "boleroRim"].map((k) => [
      k,
      new T.Texture(),
    ]),
  );
  const car = policeJeep(maps);
  const bounds = new T.Box3().setFromObject(car);
  assert.ok(Math.abs(bounds.min.y) < 0.002);
  assert.ok(bounds.min.z >= -2.2 && bounds.max.z <= 2.25);
  assert.ok(car.children.length <= 10);
  for (const map of Object.values(maps)) {
    const mesh = car.children.find((m) => m.material.map === map);
    assert.ok(mesh);
    const { position, uv, normal } = mesh.geometry.attributes;
    assert.equal(position.count, uv.count);
    assert.ok(uv.array.every((n) => n >= 0 && n <= 1));
    assert.ok(normal.array.every(Number.isFinite));
  }
});

test("createGateway returns the integration contract", () => {
  for (const k of ["height", "clear", "update"])
    assert.equal(typeof g[k], "function");
  for (const k of ["x", "z", "yaw"]) assert.ok(Number.isFinite(g.spawn[k]));
  assert.ok(g.people.length >= 40, "people " + g.people.length);
  for (const p of g.people)
    for (const k of ["x", "z", "yaw"]) assert.ok(Number.isFinite(p[k]));
  assert.ok(buildMs < 4000, "build took " + buildMs);
});

test("heights: sea, plaza, gateway plinth, landing steps and pontoon", () => {
  assert.equal(height(-115, -120), SEA);
  assert.equal(height(-80, -230), SEA); // the bay
  assert.equal(height(-50, -100), PLAZA);
  assert.equal(height(-50, -220), PLAZA); // Taj forecourt
  assert.equal(height(-80, -160), 0.59); // inside the arch
  assert.equal(height(-80, -149.5), 0.44);
  assert.equal(height(-80, -148.5), 0.29);
  assert.equal(height(-80, -196), PONTOON_Y);
  // Walking from the gateway down to the jetty never rises or drops > 0.3 per step.
  let prev = height(-80, -150);
  for (let z = -150; z > -214; z -= 0.05) {
    const h = height(-80, z);
    assert.ok(Math.abs(h - prev) <= 0.3 + 1e-9, `jump ${prev}→${h} at z=${z}`);
    assert.ok(clear(-80, z, 0.35), "blocked at z=" + z);
    prev = h;
  }
  assert.ok(
    Math.abs(
      height(-80, STEPS.z0 - STEPS.run * STEPS.n + 0.01) -
        (PLAZA - STEPS.rise * STEPS.n),
    ) < 1e-9,
  );
});

test("Taj arcade soffits are one surface, not basalt and sandstone in one plane", () => {
  const ray = new T.Raycaster();
  for (const z of [-240.2, -214.72, -189.24])
    for (const dir of [
      [0, 0, 1],
      [0, 0, -1],
      [0, 1, 0],
    ]) {
      ray.set(
        g.root.localToWorld(new T.Vector3(-47.7, PLAZA + 2, z)),
        new T.Vector3(...dir).transformDirection(g.root.matrixWorld),
      );
      ray.far = 4;
      const hits = ray.intersectObject(g.root, true);
      assert.ok(hits.length, `arch at ${z} has a soffit`);
      const first = hits.filter((h) => h.distance < hits[0].distance + 0.02);
      assert.equal(
        new Set(first.map((h) => h.object)).size,
        1,
        `arch at ${z}, towards ${dir}`,
      );
    }
});

test("spawn is on open plaza looking at the Gateway", () => {
  assert.ok(clear(SPAWN.x, SPAWN.z, 0.5));
  assert.equal(height(SPAWN.x, SPAWN.z), PLAZA);
  const fx = -Math.sin(SPAWN.yaw),
    fz = -Math.cos(SPAWN.yaw);
  const dx = -80 - SPAWN.x,
    dz = -160 - SPAWN.z,
    d = Math.hypot(dx, dz);
  assert.ok((fx * dx + fz * dz) / d > 0.99, "spawn faces the gateway");
});

test("walls, piers and water edges block; passages and promenade openings do not", () => {
  // Gateway piers solid, both passages open.
  assert.ok(!clear(-90, -165));
  assert.ok(!clear(-70, -155));
  assert.ok(clear(-80, -165, 0.4)); // main arch passage
  assert.ok(clear(-92, -160, 0.4)); // cross passage
  for (let x = -97; x < -63; x += 0.25)
    assert.ok(clear(x, -160, 0.4), "cross passage at " + x);
  // Water and balustrades.
  assert.ok(!clear(-101, -100));
  assert.ok(!clear(-99.6, -100, 0.3));
  assert.ok(!clear(-50, -23.5));
  assert.ok(!clear(-62, -180, 0.3)); // bay water beside the steps
  assert.ok(!clear(-63.8, -181, 0.3)); // step cheek wall
  assert.ok(!clear(-84, -200, 0.3)); // off the pontoon edge
  // Taj is solid.
  assert.ok(!clear(-30, -210));
  assert.ok(!clear(-48, -200, 0.3));
  // East seawall: only the two openings allow passage onto the promenade.
  for (const z of [-168, -84]) {
    for (let x = -16; x < -10; x += 0.1)
      assert.ok(clear(x, z, 0.35), `opening z=${z} x=${x}`);
  }
  for (const z of [-150, -120, -60, -30, -176, -200])
    assert.ok(!clear(-13, z, 0.35), "wall at " + z);
  assert.ok(!clear(-12.9, -120, 0.3));
  // Outside the region entirely.
  assert.ok(!clear(-130, -100));
});

test("people anchors are walkable and spread over the plaza and jetty", () => {
  for (const p of PEOPLE) {
    assert.ok(clear(p.x, p.z, 0.5), JSON.stringify(p));
    assert.ok(height(p.x, p.z) > SEA + 0.2);
  }
  assert.ok(
    PEOPLE.some((p) => height(p.x, p.z) === PONTOON_Y),
    "someone on the jetty",
  );
  assert.ok(
    PEOPLE.some((p) => p.x < -97),
    "someone at the sea wall",
  );
});

test("plaza trees stay in their planters and clear of pedestrians and the Taj", () => {
  const crowns = g.root.children.filter((o) => o.name.endsWith("-foliage"));
  assert.equal(crowns.length, TREES.length);
  assert.equal(new Set(crowns.map((o) => o.name)).size, 4);
  for (const [x, z, kind] of TREES) {
    const crown = crowns.find((o) => o.position.x === x && o.position.z === z);
    assert.equal(crown.name, kind + "-foliage");
    assert.ok(crown.castShadow && crown.material.alphaTest > 0);
    assert.ok(!clear(x, z) && clear(x + 1.8, z, 0.3));
    const bounds = new T.Box3()
      .setFromObject(crown, true)
      .applyMatrix4(toLocal);
    assert.ok(bounds.min.y > PLAZA + 2.2);
    if (z < -184) assert.ok(bounds.max.x < -48.2);
  }
});

test("geometry stays inside the region and within a frame budget", () => {
  let tris = 0,
    calls = 0;
  const box = new T.Box3();
  scene.traverse((o) => {
    if (!o.isMesh && !o.isLineSegments) return;
    calls++;
    const geo = o.geometry,
      n = geo.index ? geo.index.count : geo.attributes.position.count;
    tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
    if (o.isMesh && !o.isInstancedMesh) {
      geo.computeBoundingBox();
      box.union(
        geo.boundingBox
          .clone()
          .applyMatrix4(o.matrixWorld)
          .applyMatrix4(toLocal),
      );
      for (const v of geo.attributes.position.array)
        assert.ok(Number.isFinite(v), o.name);
    }
  });
  console.log(
    `gateway: ${calls} draw calls, ${Math.round(tris)} triangles, built in ${buildMs.toFixed(0)} ms`,
  );
  assert.ok(calls < 70, "draw calls " + calls);
  assert.ok(tris < 1_350_000, "triangles " + tris);
  assert.ok(
    box.min.x >= -125.5 && box.max.x <= -12.5,
    `x ${box.min.x}..${box.max.x}`,
  );
  assert.ok(
    box.min.z >= -245.6 && box.max.z <= -18,
    `z ${box.min.z}..${box.max.z}`,
  );
  assert.ok(box.max.y > 50 && box.max.y < 60, "Taj dome top " + box.max.y);
});

test("update animates boats, pigeons and the flag without errors", () => {
  const t1 = performance.now();
  for (let i = 0; i < 600; i++) g.update(1 / 30, i / 30);
  const ms = (performance.now() - t1) / 600;
  assert.ok(ms < 2, "update " + ms + " ms");
});

test("only disturbed pigeons spread wings and all wing transforms settle", () => {
  const wings = scene.getObjectByName("Pigeon wings");
  assert.equal(wings.count, 0);
  for (let i = 0; i < 20; i++) g.update(1 / 60, i / 60, { x: -88.5, z: -95.4 });
  assert.ok(wings.visible && wings.count > 0 && wings.count <= 44);
  assert.equal(wings.count % 2, 0);
  for (const attr of [wings.instanceMatrix, wings.instanceColor])
    assert.ok(
      attr.array
        .subarray(0, attr.itemSize * wings.count)
        .every(Number.isFinite),
    );
  for (let i = 0; i < 480; i++) g.update(1 / 60, 1 + i / 60);
  assert.equal(wings.count, 0);
  assert.equal(wings.visible, false);
});

test("whatever reads colours from its vertices has some there, or it is black", () => {
  g.root.traverse((o) => {
    if (o.isMesh && [o.material].flat().some((m) => m.vertexColors))
      assert.ok(o.geometry.attributes.color, o.name || o.material.name);
  });
});
