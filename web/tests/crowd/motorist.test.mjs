import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { loadCrowd, populate } from "../../src/crowd/crowd.ts";
import { openRest } from "../../src/crowd/hands.ts";
import { rollGroup } from "../../src/physics/rollover.ts";
import { BIKE_STEERING } from "../../src/vehicles/vehicle-visuals.ts";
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
  "Ambassador Maruti800 Bolero Nano Swift WagonR Esteem EvoIX Santro Indica Octavia Corolla Thar Scorpio Punjab Konkan WaterTanker MarutiOmni Padmini Ambulance Innova City Creta Ace Traveller FireEngine Taxi Omni Tempo PatrolSUV CIDSUV ArmyALSV BESTBus".split(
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
      const { position } = mesh.geometry.attributes,
        keys = mesh.geometry.morphAttributes.position;
      const blend = { morphTargetInfluences: keys.map(() => 0) };
      mesh.getMorphAt(i, blend);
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
const rest = openRest(frames[0]);
const { zone } = frames[0].attributes;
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

// Where both hands are with the front wheels turned this far.
function handsAt(w, i, meshes, steered) {
  const { root } = w.movers[i];
  root.userData.steered = steered;
  w.draw(i);
  root.updateMatrixWorld(true);
  const points = body(meshes, root);
  return [-1, 1].map((side) => middle(part(points, 0.43, 0.48, side)));
}
const STEERS = [0.55, 0.3, 0.12, -0.12, -0.3, -0.55];

test("hands go round with the steering wheel and stay on its rim", async () => {
  const w = await street(MODELS.map((model) => ({ model })));
  const X = new T.Vector3(1, 0, 0);
  for (const [i, { root }] of w.movers.entries()) {
    const name = root.userData.model;
    const { centre, radius, tilt } = steeringWheel(cabinFor(root));
    // Into the plane of the wheel, as its driver sees it.
    const onWheel = (steered) =>
      handsAt(w, i, w.drivers, steered).map((hand) =>
        hand.sub(new T.Vector3(...centre)).applyAxisAngle(X, -tilt),
      );
    const angle = ({ x, y }) => Math.atan2(y, x);
    const straight = onWheel(0);
    for (const steered of STEERS)
      for (const [side, hand] of onWheel(steered).entries()) {
        const at = [name, steered, side].join(" ");
        const off = Math.hypot(Math.hypot(hand.x, hand.y) - radius, hand.z);
        assert.ok(off < 0.06, at + " off the rim by " + off);
        // Anticlockwise for a turn to the left.
        const turned = angle(hand) - angle(straight[side]);
        const around = Math.atan2(Math.sin(turned), Math.cos(turned));
        assert.ok(
          Math.abs(around - 1.6 * steered) < 0.16,
          at + " turned " + around,
        );
      }
  }
});

const SCOOTER = { bike: true, scooter: true, half: 0.48 },
  CRUISER = { bike: true, riderPose: "cruiser", half: 0.65 };

test("an auto's driver and everyone on two wheels keep hold of turned bars", async () => {
  const w = await street([
    { auto: true, half: 0.65 },
    { bike: true, half: 0.65 },
    SCOOTER,
    CRUISER,
  ]);
  // Column in coachwork.ts, forks in motorbike.py, scooter.ts and cruiser.mjs.
  for (const [i, meshes, pivot, axis, share] of [
    [0, w.drivers, [0, 1.16, -0.72], [0, 1, 0], 0.5],
    [1, w.bikers, [0, 0.318, -0.68], BIKE_STEERING, 1],
    [2, w.bikers, [0, 0.222, -0.58], [0, 0.755, 0.203], 1],
    [3, w.bikers, [0, 0.297, -0.745], [0, 1, 0.625], 1],
  ]) {
    const about = new T.Vector3(...pivot),
      line = new T.Vector3(...axis).normalize();
    const straight = handsAt(w, i, meshes, 0);
    for (const steered of STEERS)
      for (const [side, hand] of handsAt(w, i, meshes, steered).entries()) {
        const grip = straight[side]
          .clone()
          .sub(about)
          .applyAxisAngle(line, share * steered)
          .add(about);
        const off = hand.distanceTo(grip);
        assert.ok(off < 0.02, [i, steered, side, off].join(" "));
      }
  }
});

test("riders of scooters and cruisers reach the bars and the footrests", async () => {
  const w = await street([SCOOTER, CRUISER]);
  // The middle of the left grip, and the right ankle of rider.ts.
  for (const [i, grip, ankle, crown] of [
    [0, [-0.292, 0.973, -0.3], [0.126, 0.337, -0.036], 1.79],
    [1, [-0.326, 1.061, -0.19], [0.218, 0.361, -0.233], 1.67],
  ]) {
    const { root } = w.movers[i];
    w.draw(i);
    root.updateMatrixWorld(true);
    const points = body(w.bikers, root);
    // Scans face +z, so their left is the machine's left, -x.
    for (const side of [1, -1]) {
      const hand = middle(part(points, 0.43, 0.48, side));
      const at = new T.Vector3(...grip).setX(side * grip[0]);
      assert.ok(hand.distanceTo(at) < 0.06, [i, side, hand.x, hand.y, hand.z]);
      const shins = points.filter((_, k) => {
        const h = rest.getY(k) / height;
        return h > 0.045 && h < 0.06 && rest.getX(k) * side > 0;
      });
      const foot = middle(shins),
        peg = new T.Vector3(...ankle).setX(-side * ankle[0]);
      assert.ok(foot.distanceTo(peg) < 0.1, [i, side, foot.x, foot.y, foot.z]);
    }
    const top = Math.max(...part(points, 0.9, 1).map((p) => p.y));
    assert.ok(Math.abs(top - crown) < 0.08, i + " crown " + top);
  }
});

test("a motorcyclist's fingers close round the grips", async () => {
  const w = await street([{ bike: true, half: 0.65 }]);
  const [{ root }] = w.movers;
  // Ends of the left grip in motorbike.py, and the line the fork turns about.
  const ends = [
    [-0.24, 1.048, -0.372],
    [-0.363, 1.048, -0.35],
  ];
  const axle = new T.Vector3(0, 0.318, -0.68),
    line = new T.Vector3(...BIKE_STEERING).normalize();
  // Trousers reach as low and as wide as the fingers do.
  const skin = (points) =>
    points.map((p, i) =>
      zone.getZ(i) + zone.getW(i) < 0.5 ? p : new T.Vector3(NaN, 0, 0),
    );
  for (const steered of [0, ...STEERS]) {
    root.userData.steered = steered;
    w.draw(0);
    root.updateMatrixWorld(true);
    const points = skin(body(w.bikers, root));
    // Scans face +z, so their left hand is on the bike's left, -x.
    for (const side of [1, -1]) {
      const [a, b] = ends.map(([x, y, z]) =>
        new T.Vector3(side * x, y, z)
          .sub(axle)
          .applyAxisAngle(line, steered)
          .add(axle),
      );
      const along = b.clone().sub(a).normalize();
      const at = [steered, side].join(" ");
      // All round it: over the top, down the front and back underneath.
      const sides = { over: 0, front: 0, under: 0 };
      for (const p of part(points, 0.43, 0.475, side)) {
        if (Number.isNaN(p.x)) continue;
        const off = p.sub(a).projectOnPlane(along);
        const r = off.length();
        assert.ok(r < 0.075, at + " finger " + r + " from the grip");
        if (off.y > 0.02) sides.over++;
        if (off.y < -0.02) sides.under++;
        if (
          off
            .clone()
            .setY(0)
            .dot(new T.Vector3(0, 0, -1)) > 0.02
        )
          sides.front++;
      }
      for (const [where, n] of Object.entries(sides))
        assert.ok(n > 3, [at, where, n].join(" "));
    }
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
