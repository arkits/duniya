import test from "node:test";
import assert from "node:assert/strict";
import { Object3D, PerspectiveCamera, Vector3 } from "three";
import {
  createChaseCamera,
  carDims,
  _internal,
} from "../../src/player/camera.ts";

const { POST_R } = _internal;
const DT = 1 / 60;
const vehicle = (x, z, ry = 0, small = false) => {
  const c = new Object3D();
  c.userData.half = small ? 0.65 : 1.19;
  c.position.set(x, 0.015, z);
  c.rotation.y = ry;
  return c;
};
const cam = () => new PerspectiveCamera(51, 16 / 9, 0.08, 1050);
// Camera point inside the vehicle's real (un-inflated) box, plus near-plane slack.
const insideCar = (car, p, slack = 0.05) => {
  car.updateMatrixWorld();
  const q = car.worldToLocal(p.clone()),
    dim = carDims(car);
  return (
    Math.abs(q.x) < dim.halfW + slack &&
    Math.abs(q.z) < car.userData.half + dim.extraL + slack &&
    q.y > -slack &&
    q.y < dim.top + slack
  );
};
const insideBlock = ([x, z, w, d], p, slack = 0.12) =>
  p.x > x - slack &&
  p.x < x + w + slack &&
  p.z > z - slack &&
  p.z < z + d + slack;
const run = (chase, frames, args) => {
  const out = [];
  for (let i = 0; i < frames; i++) {
    chase.update({ dt: DT, ...(typeof args === "function" ? args(i) : args) });
    out.push(chase.camera?.position.clone());
  }
  return out;
};

test("initial on-foot shot matches the original framing", () => {
  const c = cam();
  const chase = createChaseCamera(c, { cars: [vehicle(-6.55, 27.65)] });
  const pos = new Vector3(-4.18, 0, 31);
  chase.update({ dt: DT, pos, active: null, yaw: 0, pitch: 0.078, speed: 0 });
  const focus = new Vector3(-4.18, 1.16, 31);
  const off = new Vector3(0, Math.sin(0.078), Math.cos(0.078));
  const expected = focus.clone().addScaledVector(off, 4.38);
  assert.ok(
    c.position.distanceTo(expected) < 1e-9,
    c.position.toArray().join(),
  );
  assert.equal(c.fov, 50);
});

test("the arrest pullback respects walls and resets to the walking shot", () => {
  const c = cam();
  const blocks = [];
  const chase = createChaseCamera(c, {
    blocks,
    walking: { height: 1.445, dist: 3.51 },
  });
  const pos = new Vector3();
  const shot = { pos, pitch: 0.5, pullBack: 1.85 };
  assert.ok(Math.abs(chase.update(shot).dist - 5.36) < 1e-6);
  blocks.push([-3, 4, 6, 2]);
  chase.update(shot);
  assert.ok(c.position.z < 4);
  chase.reset();
  assert.equal(chase.update({ pos }).dist, 3.51);
});

test("on foot beside a parked taxi, the camera never enters it", () => {
  const taxi = vehicle(0, 0);
  const c = cam();
  const chase = createChaseCamera(c, { cars: [taxi] });
  let prev, prevPos;
  // Walk a loop the game allows (clearOnFoot) with the boom aimed across the car.
  for (let i = 0; i < 1440; i++) {
    const a = (i / 1440) * Math.PI * 4;
    const pos = new Vector3(Math.sin(a) * 1.65, 0, Math.cos(a) * 3.35);
    const yaw = a + Math.PI; // camera behind player => across the car
    chase.update({ dt: DT, pos, active: null, yaw, pitch: 0.078 });
    assert.ok(
      !insideCar(taxi, c.position),
      `frame ${i}: ${c.position.toArray()}`,
    );
    if (prev) {
      const pop = c.position.distanceTo(prev) - pos.distanceTo(prevPos);
      assert.ok(pop < 0.5, `pop of ${pop.toFixed(2)} m at frame ${i}`);
    }
    prev = c.position.clone();
    prevPos = pos.clone();
  }
});

test("parked taxi behind the player lifts the boom instead of collapsing it", () => {
  const taxi = vehicle(0, 4, Math.PI / 2);
  const c = cam();
  const chase = createChaseCamera(c, { cars: [taxi] });
  const pos = new Vector3(0, 0, 2.2);
  run(chase, 120, { pos, yaw: 0, pitch: 0.078 });
  assert.ok(!insideCar(taxi, c.position));
  assert.ok(
    c.position.distanceTo(new Vector3(0, 1.16, 2.2)) > 3,
    "boom kept long",
  );
  assert.ok(c.position.y > carDims(taxi).top, "camera goes over the roof");
});

test("walking along a wall keeps the camera out of the building", () => {
  const block = [2, -50, 20, 100];
  const c = cam();
  const chase = createChaseCamera(c, { blocks: [block] });
  for (let i = 0; i < 600; i++) {
    const pos = new Vector3(1.6, 0, -20 + i * 0.05);
    const yaw = -Math.PI / 2 + Math.sin(i / 40) * 1.2; // swing across the wall
    chase.update({ dt: DT, pos, yaw, pitch: 0.1 });
    assert.ok(!insideBlock(block, c.position), `frame ${i}`);
  }
});

test("camera slides around poles instead of sitting inside them", () => {
  const posts = [[0, 4.3]];
  const c = cam();
  const chase = createChaseCamera(c, { posts });
  for (let i = 0; i < 300; i++) {
    const pos = new Vector3(-1.5 + i * 0.01, 0, 0);
    chase.update({ dt: DT, pos, yaw: 0, pitch: 0.05 });
    const r = Math.hypot(c.position.x - 0, c.position.z - 4.3);
    assert.ok(r >= POST_R - 1e-9, `frame ${i}: r=${r}`);
  }
});

test("driving with a wall right behind keeps the camera out of the car and the wall", () => {
  const car = vehicle(0, 0);
  const block = [-20, 3.6, 40, 10]; // wall 3.6 m behind the car centre
  const c = cam();
  const chase = createChaseCamera(c, { blocks: [block], cars: [car] });
  for (let i = 0; i < 240; i++) {
    car.position.z = Math.min(0.8, i * 0.01);
    car.updateMatrixWorld();
    chase.update({
      dt: DT,
      pos: car.position,
      active: car,
      yaw: 0,
      pitch: 0.078,
      speed: 3,
    });
    assert.ok(
      !insideCar(car, c.position),
      `frame ${i}: ${c.position.toArray()}`,
    );
    assert.ok(!insideBlock(block, c.position), `frame ${i}`);
  }
});

test("traffic is avoided, the active car is followed without being entered", () => {
  const car = vehicle(0, 0);
  const npc = vehicle(0, 6);
  const c = cam();
  const chase = createChaseCamera(c, { cars: [car], traffic: [{ root: npc }] });
  for (let i = 0; i < 300; i++) {
    npc.position.z = 6 + Math.sin(i / 30) * 2;
    npc.updateMatrixWorld();
    car.updateMatrixWorld();
    chase.update({
      dt: DT,
      pos: car.position,
      active: car,
      yaw: 0,
      pitch: 0.078,
      speed: 10,
    });
    assert.ok(!insideCar(car, c.position), `own car, frame ${i}`);
    assert.ok(!insideCar(npc, c.position), `traffic, frame ${i}`);
  }
});

test("jump height moves the camera with the player", () => {
  const c = cam();
  const chase = createChaseCamera(c, {});
  const pos = new Vector3(0, 0, 0);
  run(chase, 30, { pos, yaw: 0, pitch: 0.078 });
  const y0 = c.position.y;
  pos.y = 1.2;
  run(chase, 60, { pos, yaw: 0, pitch: 0.078 });
  assert.ok(Math.abs(c.position.y - y0 - 1.2) < 0.02, `${c.position.y - y0}`);
});

test("boom lets out smoothly once an obstacle clears (no pop)", () => {
  const block = [-5, 2, 10, 4];
  const blocks = [block];
  const c = cam();
  const chase = createChaseCamera(c, { blocks });
  const pos = new Vector3(0, 0, 0);
  run(chase, 30, { pos, yaw: 0, pitch: 0.078 });
  const focus = new Vector3(0, 1.16, 0);
  assert.ok(c.position.distanceTo(focus) < 2);
  blocks.length = 0;
  let prev = c.position.distanceTo(focus);
  for (let i = 0; i < 120; i++) {
    chase.update({ dt: DT, pos, yaw: 0, pitch: 0.078 });
    const d = c.position.distanceTo(focus);
    assert.ok(d - prev < 0.2, `jump ${d - prev} at frame ${i}`);
    prev = d;
  }
  assert.ok(prev > 4.2);
});

test("entering a vehicle eases the focus and FOV instead of snapping", () => {
  const car = vehicle(-2, 0);
  const c = cam();
  const chase = createChaseCamera(c, { cars: [car] });
  const pos = new Vector3(0, 0, 0);
  run(chase, 30, { pos, yaw: 0, pitch: 0.078 });
  let prev = c.position.clone();
  for (let i = 0; i < 90; i++) {
    chase.update({
      dt: DT,
      pos: car.position,
      active: car,
      yaw: 0,
      pitch: 0.078,
      speed: 20,
    });
    assert.ok(c.position.distanceTo(prev) < 0.5, `frame ${i}`);
    prev = c.position.clone();
  }
  assert.ok(c.fov > 50 && c.fov <= 59);
});

test("speed widens the lens and keeps the car about the same size", () => {
  const shot = (speed) => {
    const car = vehicle(0, 0);
    const c = cam();
    const chase = createChaseCamera(c, { cars: [car] });
    const frame = { pos: car.position, active: car, yaw: 0, pitch: 0.1, speed };
    run(chase, 240, frame);
    const dist = c.position.distanceTo(car.position);
    return { fov: c.fov, size: 1 / (dist * Math.tan((c.fov * Math.PI) / 360)) };
  };
  const still = shot(0),
    town = shot(14),
    fast = shot(33);
  assert.ok(still.fov < town.fov && town.fov < fast.fov);
  assert.ok(fast.fov > 63 && fast.fov < 68, `${fast.fov}`);
  assert.ok(fast.size > 0.75 * still.size);
});

test("reset snaps back to the configured shot", () => {
  const c = cam();
  const chase = createChaseCamera(c, {});
  run(chase, 30, { pos: new Vector3(50, 0, 50), yaw: 1, pitch: 0.5 });
  chase.reset();
  chase.update({
    dt: DT,
    pos: new Vector3(-4.18, 0, 31),
    yaw: 0,
    pitch: 0.078,
  });
  const expected = new Vector3(-4.18, 1.16, 31).add(
    new Vector3(0, Math.sin(0.078), Math.cos(0.078)).multiplyScalar(4.38),
  );
  assert.ok(c.position.distanceTo(expected) < 1e-9);
});

test("wheel zoom eases to portrait framing on foot and resets on travel", () => {
  const c = cam(),
    chase = createChaseCamera(c);
  const pos = new Vector3(1, 0, 2);
  chase.update({ pos });
  chase.zoomBy(3);
  const first = chase.update({ pos });
  assert.ok(first.dist > 3.5 && first.dist < 4.38);
  run(chase, 180, { pos });
  assert.ok(Math.abs(c.fov - 20) < 0.01);
  assert.ok(Math.abs(c.position.z - pos.z - 1.41) < 0.01);
  assert.ok(Math.abs(c.position.y - 1.57) < 0.01);
  chase.reset();
  assert.equal(chase.update({ pos }).dist, 4.38);
  assert.equal(c.fov, 50);
});

test("low street props below the lens do not deflect a portrait or chase shot", () => {
  const camera = cam();
  const chase = createChaseCamera(camera, { posts: [[0.1, 4.38, 0.31, 0.82]] });
  chase.update({ pos: new Vector3(), pitch: 0 });
  assert.equal(camera.position.x, 0);
  assert.equal(camera.position.z, 4.38);
});

test("on a roof the camera swings out over the block that walls off the street", () => {
  const camera = cam(),
    blocks = [[-20, -20, 40, 40]],
    pull = (y, walls) => {
      const chase = createChaseCamera(camera, {
        blocks,
        walls,
        ground: () => y,
      });
      return chase.update({
        dt: DT,
        pos: new Vector3(0, y, 0),
        pitch: 0.2,
      }).dist;
    };
  assert.ok(pull(30, () => Infinity) > 3);
  assert.ok(pull(30, () => 1) <= 1, "a stair head is still in the way");
  assert.ok(pull(0, () => Infinity) < 1);
});
