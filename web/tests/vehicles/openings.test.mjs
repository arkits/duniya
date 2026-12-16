import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { cutOpening } from "../../src/vehicles/openings.ts";
import { fitCoachwork } from "../../src/vehicles/coachwork.ts";
import { isGlass } from "../../src/vehicles/glass.ts";
import { cabinOf, steeringWheel } from "../../src/vehicles/cabin-layout.ts";

function surface(g) {
  const p = g.attributes.position,
    triangle = new T.Triangle();
  let sum = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    triangle.setFromAttributeAndIndices(
      p,
      g.index.getX(i),
      g.index.getX(i + 1),
      g.index.getX(i + 2),
    );
    sum += triangle.getArea();
  }
  return sum;
}

test("an opening takes exactly its own area and blends the cut vertices", () => {
  const box = new T.BoxGeometry(2, 2, 2);
  box.setAttribute(
    "color",
    new T.BufferAttribute(
      new Uint16Array(box.attributes.position.count * 4).fill(65535),
      4,
      true,
    ),
  );
  const rim = [
    [-0.5, -0.25],
    [0.5, -0.25],
    [0.3, 0.5],
    [-0.3, 0.5],
  ];
  const front = (x, y, z) => (z > 0.9 ? [x, y] : null);
  for (const outline of [rim, rim.toReversed()]) {
    const cut = cutOpening(box, outline, front);
    assert.ok(Math.abs(surface(box) - surface(cut) - 0.6) < 1e-6);
    const { position, normal, uv, color } = cut.attributes;
    for (let i = box.attributes.position.count; i < position.count; i++) {
      assert.ok(Math.abs(position.getZ(i) - 1) < 1e-6);
      assert.ok(Math.abs(normal.getZ(i) - 1) < 1e-6);
      assert.ok(Math.abs(uv.getX(i) - (position.getX(i) + 1) / 2) < 1e-6);
      assert.ok(color.getW(i) > 0.9999);
    }
  }
  assert.equal(box.index.count, 36, "the source is left alone");
});

test("the Premier and the tempo have see-through windows and a wheel to hold", async () => {
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
  const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document = {
    createElement: () => ({ getContext: () => context }),
  };
  const load = async (name) => {
    const b = await readFile(
      new URL("../../public/" + name + ".glb", import.meta.url),
    );
    return new GLTFLoader().parseAsync(
      b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
      "",
    );
  };
  const models = await Promise.all(
    ["models/premier", "tempo", "kaali"].map(load),
  );
  fitCoachwork(models, null);
  delete globalThis.document;
  const ray = new T.Raycaster();
  for (const [i, key] of ["Taxi", "Tempo", "Taxi"].entries()) {
    const { scene } = models[i],
      layout = cabinOf(key);
    scene.updateMatrixWorld(true);
    const { centre, radius } = steeringWheel(layout);
    const rim = new T.Vector3(centre[0] + radius, centre[1], centre[2]);
    const trim = scene.getObjectByName("Coachwork").geometry.attributes;
    const p = new T.Vector3();
    let nearest = Infinity;
    for (let k = 0; k < trim.position.count; k++)
      nearest = Math.min(
        nearest,
        p.fromBufferAttribute(trim.position, k).distanceTo(rim),
      );
    assert.ok(nearest < 0.02, key + " steering wheel " + nearest);
    if (i === 2) continue;
    const solid = [],
      panes = [];
    scene.traverse((o) => {
      if (o.isMesh) (isGlass(o, o.material) ? panes : solid).push(o);
    });
    assert.equal(panes.length, 1);
    assert.ok(panes[0].material.transparent);
    // The driver's face from ahead and from either side, through the glass.
    const face = new T.Vector3(...layout.eye);
    face.z -= 0.05;
    for (const from of [
      [face.x, face.y + 0.1, -5],
      [5, face.y, face.z - 0.4],
      [-5, face.y, face.z - 0.4],
    ]) {
      const way = face.clone().sub(p.set(...from));
      const reach = way.length();
      ray.set(p, way.normalize());
      ray.far = reach - 0.02;
      const blocked = ray
        .intersectObjects(solid, false)
        .map((h) => h.object.name + " " + h.point.toArray());
      assert.deepEqual(blocked, [], key + " from " + from);
      assert.ok(ray.intersectObjects(panes, false).length, key + " glazed");
    }
  }
});
