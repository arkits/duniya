import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadCrowd, populate } from "../../src/crowd/crowd.ts";
import { rollGroup } from "../../src/physics/rollover.ts";
import { cabinFor, steeringWheel } from "../../src/vehicles/cabin-layout.ts";

// Load the crowd bakes from public/ without a browser.
const root = new URL("../../public", import.meta.url);
globalThis.fetch = async (url) => {
  const data = readFileSync(new URL("." + url, root + "/"));
  return {
    arrayBuffer: async () =>
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  };
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();

const MODELS =
  "Ambassador Maruti800 Bolero Nano Swift WagonR Esteem Thar Scorpio Punjab Konkan MarutiOmni Padmini Ambulance Taxi Omni Tempo PatrolSUV".split(
    " ",
  );
const shadow = (w, d) =>
  new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial());

async function street(list) {
  const scene = new T.Scene();
  const movers = list.map((data, i) => {
    const root = new T.Group();
    // Short cars count as small vehicles too, like the autos.
    root.userData = { half: 0.8, ...data };
    root.position.set(4 * i, 0.015, 0);
    return { root, v: 0, live: true };
  });
  const update = await populate(scene, {}, shadow, movers);
  // Close enough for the full scan rather than its distant version.
  const draw = (i, near = true) => {
    const at = movers[i].root.position;
    update(1 / 60, at, at.clone().setZ(near ? 3 : 40));
  };
  const drivers = scene.children.filter((o) => o.name === "Traffic drivers");
  const bikers = scene.children.filter((o) => o.name === "Traffic riders");
  return { movers, draw, drivers, bikers };
}
const { height, frames } = await loadCrowd("a46bc9");

// Vertices of whoever is drawn at `root`, in its own space.
function body(meshes, root) {
  const m = new T.Matrix4();
  for (const mesh of meshes)
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      m.premultiply(root.matrixWorld.clone().invert());
      if (Math.abs(m.elements[12]) > 1) continue;
      const blend = { morphTargetInfluences: [0, 0] };
      mesh.getMorphAt(i, blend);
      const { position } = mesh.geometry.attributes,
        keys = mesh.geometry.morphAttributes.position;
      const p = new T.Vector3(),
        q = new T.Vector3();
      return Array.from({ length: position.count }, (_, k) => {
        p.fromBufferAttribute(position, k);
        const at = p.clone();
        for (const [j, w] of blend.morphTargetInfluences.entries())
          at.addScaledVector(q.fromBufferAttribute(keys[j], k).sub(p), w);
        return at.applyMatrix4(m);
      });
    }
  return null;
}
const rest = frames[0].attributes.position;
/** The part of a body that has this share of the height when standing. */
const part = (points, low, high, side = 0) =>
  points.filter((_, i) => {
    const h = rest.getY(i) / height;
    return (
      h >= low && h <= high && (!side || rest.getX(i) * side > 0.1 * height)
    );
  });
const middle = (points) =>
  points
    .reduce((sum, p) => sum.add(p), new T.Vector3())
    .divideScalar(points.length);

test("everyone in traffic sits at the wheel, below the roof", async () => {
  const w = await street(MODELS.map((model) => ({ model })));
  for (const [i, { root }] of w.movers.entries()) {
    w.draw(i);
    root.updateMatrixWorld(true);
    const name = root.userData.model,
      layout = cabinFor(root),
      [x, y, z] = layout.eye;
    const points = body(w.drivers, root);
    assert.ok(points, name + " has a driver");
    const head = part(points, 0.9, 1);
    const top = Math.max(...head.map((p) => p.y));
    assert.ok(top > y + 0.05 && top < y + 0.2, name + " crown " + (top - y));
    if (layout.roof) assert.ok(top < layout.roof, name + " through the roof");
    assert.ok(Math.abs(middle(head).x - x) < 0.04, name + " across");
    assert.ok(Math.abs(middle(head).z - z) < 0.2, name + " along");
    const { centre, radius, tilt } = steeringWheel(layout);
    const axis = new T.Vector3(0, 0, 1).applyAxisAngle(
      new T.Vector3(1, 0, 0),
      tilt,
    );
    // Scans face +z, so their left hand is on the car's left, -x.
    for (const side of [-1, 1]) {
      const hand = middle(part(points, 0.43, 0.48, side)).sub(
        new T.Vector3(...centre),
      );
      assert.ok(hand.x * side < 0, name + " hands uncrossed");
      const off = hand.dot(axis),
        r = hand.addScaledVector(axis, -off).length();
      assert.ok(
        Math.hypot(r - radius, off) < 0.05,
        [name, side, r - radius, off].join(" "),
      );
    }
  }
});

test("an auto's driver sits under the hood with both hands on the bars", async () => {
  const w = await street([{ auto: true, half: 0.65 }]);
  w.draw(0);
  const [{ root }] = w.movers;
  root.updateMatrixWorld(true);
  const points = body(w.drivers, root);
  // The hood lining is at 1.668 m.
  assert.ok(Math.max(...points.map((p) => p.y)) < 1.66);
  for (const side of [-1, 1]) {
    const hand = middle(part(points, 0.43, 0.48, side));
    const grip = new T.Vector3(-side * 0.285, 1.17, -0.666);
    assert.ok(hand.distanceTo(grip) < 0.05, hand.toArray().join(" "));
  }
});

test("a driver goes over with their car", async () => {
  const w = await street([{ model: "Swift" }]);
  const [{ root }] = w.movers;
  const roll = rollGroup(root);
  roll.position.y = 1.5;
  roll.rotation.z = Math.PI;
  w.draw(0);
  root.updateMatrixWorld(true);
  const [x, y] = cabinFor(root).eye;
  const head = middle(part(body(w.drivers, root), 0.9, 1));
  assert.ok(Math.abs(head.x + x) < 0.04 && Math.abs(head.y - 1.5 + y) < 0.1);
});

test("who is at the controls follows what becomes of the vehicle", async () => {
  const w = await street([
    { model: "Maruti800" },
    { model: "PatrolSUV" },
    { bike: true, half: 0.65 },
    { riderPose: "cart" },
  ]);
  const drawn = () => {
    w.draw(1);
    const count = (list) => list.reduce((n, mesh) => n + mesh.count, 0);
    return [count(w.drivers), count(w.bikers)];
  };
  const [car, patrol] = w.movers;
  patrol.police = true;
  assert.deepEqual(drawn(), [2, 1]);
  patrol.parked = true; // the crew is out
  assert.deepEqual(drawn(), [1, 1]);
  car.root.userData.fire = { heat: 0 };
  assert.deepEqual(drawn(), [1, 1], "only smoking");
  car.root.userData.fire.heat = 0.4;
  assert.deepEqual(drawn(), [0, 1]);
  // Another body for the same entry, as after a carjacking.
  car.root = new T.Group();
  car.root.userData = { bike: true, half: 0.65 };
  patrol.parked = false;
  assert.deepEqual(drawn(), [1, 2]);
});
