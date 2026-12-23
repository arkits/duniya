import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { shoeContacts } from "../../src/crowd/contacts.ts";
import { createFall } from "../../src/crowd/fall.ts";
import { RUN_STRIDE } from "../../src/crowd/crowd-ai.ts";
import { PIECES } from "../../src/crowd/crowd-outfits.ts";
import {
  BODY_TYPES,
  bodyBuild,
  bodyRadius,
} from "../../src/crowd/body-types.ts";
import {
  loadCrowd,
  policeModel,
  populate,
  POSE,
} from "../../src/crowd/crowd.ts";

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

test("reading phones face up toward the reader and camera phones span both hands", async () => {
  for (const id of ["a46bc9", "acf520"]) {
    const { frames, garments } = await loadCrowd(id);
    for (const pose of [POSE.phone, POSE.photo]) {
      const { gAttr, position } = garments[pose].attributes;
      const box = new T.Box3(),
        front = new T.Vector3(),
        back = new T.Vector3();
      for (let i = 0; i < position.count; i++) {
        if (gAttr.getX(i) !== 4) continue;
        const p = new T.Vector3().fromBufferAttribute(position, i);
        box.expandByPoint(p);
        if (gAttr.getY(i) === 1) front.add(p);
        if (gAttr.getY(i) === 0.5) back.add(p);
      }
      const normal = front.sub(back).normalize();
      const size = box.getSize(new T.Vector3());
      assert.ok(normal.z < -0.5);
      if (pose === POSE.phone) assert.ok(normal.y > 0.7 && size.y > size.x);
      else assert.ok(size.x > size.y * 1.9);
      const rest = frames[0].attributes.position,
        posed = frames[pose].attributes.position;
      for (const side of pose === POSE.photo ? [-1, 1] : [-1]) {
        let near = 0;
        for (let i = 0; i < rest.count; i++) {
          if (rest.getX(i) * side < 0.16 || rest.getY(i) > 1) continue;
          const point = new T.Vector3().fromBufferAttribute(posed, i);
          if (box.distanceToPoint(point) < 0.022) near++;
        }
        assert.ok(
          near > 20,
          `${id} pose ${pose} has ${near} vertices near the case`,
        );
      }
    }
  }
});

test("sari runs from waist to shoulder with a level walking hem, and props share the morph topology", async () => {
  const { garments } = await loadCrowd("acf520");
  for (const [key, g] of garments.entries()) {
    const { position, gAttr } = g.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(g.index.array.every((i) => i < position.count));
    for (const target of g.morphAttributes.position ?? [])
      assert.equal(target.count, position.count);
    const front = new T.Box3();
    for (const i of g.index.array) {
      const piece = gAttr.getX(i);
      if (piece === 2 && position.getZ(i) > 0.04)
        front.expandByPoint(new T.Vector3().fromBufferAttribute(position, i));
      if (
        key >= POSE.walk &&
        key < POSE.ride &&
        piece === 0 &&
        gAttr.getY(i) === 1
      )
        assert.ok(position.getY(i) > 0.05 && position.getY(i) < 0.14);
    }
    if (key === 0)
      assert.ok(
        front.min.y < 1.06 &&
          front.max.y > 1.43 &&
          front.min.x < -0.12 &&
          front.max.x > 0.15,
      );
  }
});

test("the police carry pose preserves the chest, trousers, free hand and civilian scan", async () => {
  const scan = await loadCrowd("a46bc9");
  const rest = scan.frames[0].attributes.position.clone();
  const fitted = policeModel(scan);
  assert.deepEqual(scan.frames[0].attributes.position.array, rest.array);
  assert.notEqual(
    fitted.frames[0].attributes.zone,
    scan.frames[0].attributes.zone,
  );
  for (const [pose, frame] of fitted.frames.entries()) {
    const source = scan.frames[pose].attributes.position;
    const { position, normal, patternPoint } = frame.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    assert.equal(patternPoint, fitted.frames[0].attributes.patternPoint);
    let changed = 0;
    for (let i = 0; i < position.count; i++) {
      if (
        Math.hypot(
          source.getX(i) - position.getX(i),
          source.getY(i) - position.getY(i),
          source.getZ(i) - position.getZ(i),
        ) < 5e-5
      )
        continue;
      // Only the right fingers close. Check the scan's limb weights too:
      // the trousers and hand overlap in a front projection.
      const x = rest.getX(i),
        y = rest.getY(i);
      assert.equal(frame.attributes.zone.getZ(i), 0);
      assert.ok(Math.abs(x) > 0.11 && y > (x < 0 ? 0.79 : 0.945) && y < 1.35);
      changed++;
    }
    assert.ok(changed > 300, `pose ${pose} must reshape both sleeves`);
  }
});

test("the wooden lathi follows the palm through gestures, strides and falls", async () => {
  const scan = await loadCrowd("a46bc9");
  const model = policeModel(scan);
  const { start, bottom, top } = model.garments[0].userData.handProp;
  assert.equal(start, scan.garments[0].attributes.position.count);
  const rest = scan.frames[0].attributes.position;
  const fingers = [];
  for (let i = 0; i < rest.count; i++)
    if (rest.getX(i) < -0.2 && rest.getY(i) < 0.86 && rest.getY(i) > 0.8)
      fingers.push(i);
  assert.ok(fingers.length > 100);
  function check(body, gear) {
    const { position, gAttr } = gear.attributes;
    const a = new T.Vector3().fromBufferAttribute(position, start);
    let end = start;
    for (let i = start; i < position.count; i++) {
      assert.equal(gAttr.getX(i), 6);
      assert.ok(position.getY(i) >= -1e-6);
      if (gAttr.getY(i) > gAttr.getY(end)) end = i;
    }
    const b = new T.Vector3().fromBufferAttribute(position, end);
    assert.ok(Math.abs(b.distanceTo(a) - (top - bottom)) < 1e-5);
    const palm = a.lerp(b, -bottom / (top - bottom));
    const finger = new T.Vector3();
    for (const i of fingers)
      assert.ok(
        finger
          .fromBufferAttribute(body.attributes.position, i)
          .distanceTo(palm) < 0.09,
      );
  }
  for (const i of [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, POSE.flinch])
    check(model.frames[i], model.garments[i]);
  for (const i of [0, 1, 2, POSE.walk]) {
    for (const key of model.garments[i].morphAttributes.position)
      assert.equal(key.count, model.garments[i].attributes.position.count);
  }
  const fall = createFall(model, 5, (body, gear) => ({
    mesh: { geometry: body },
    cloth: { geometry: gear },
  }));
  for (let step = 0; step < 24; step++) {
    if (step < 12) fall.fall(1 / 30, new T.Vector3(0, 0, -4));
    else fall.rise((step - 12) / 12);
    fall.pose();
    check(fall.batch.mesh.geometry, fall.batch.cloth.geometry);
  }
});

test("the cap encloses the scalp in every police pose", async () => {
  const { frames, garments } = await loadCrowd("a46bc9");
  const rest = frames[0].attributes.position;
  const attrs = garments[0].attributes.gAttr;
  let band = 0;
  while (band < attrs.count && attrs.getX(band) !== 3) band++;
  assert.ok(band < attrs.count);
  const ray = new T.Raycaster();
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
  for (const frame of [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, POSE.flinch]) {
    const cap = new T.Mesh(garments[frame], material);
    const point = (i) =>
      new T.Vector3().fromBufferAttribute(
        cap.geometry.attributes.position,
        band + i,
      );
    // Shoot from the centre of the lower band through each scalp vertex.
    // Ignore the visor so it can't conceal a hole in the crown.
    const centre = point(0).lerp(point(10), 0.5);
    const up = point(21).lerp(point(31), 0.5).sub(centre).normalize();
    let samples = 0;
    for (let i = 0; i < rest.count; i++) {
      if (rest.getY(i) < 1.735) continue;
      const dir = new T.Vector3()
        .fromBufferAttribute(frames[frame].attributes.position, i)
        .sub(centre);
      if (dir.dot(up) < 0.006) continue;
      const radius = dir.length();
      ray.set(centre, dir.normalize());
      const hit = ray
        .intersectObject(cap, false)
        .find(
          ({ face }) => attrs.getX(face.a) === 3 && attrs.getW(face.a) === 0,
        );
      assert.ok(
        hit && hit.distance > radius + 0.001,
        `pose ${frame}, vertex ${i}`,
      );
      samples++;
    }
    assert.ok(samples > 100);
  }
});

const flat = (people = [], extra = {}) => ({
  clear: (x, z, r = 0.3) =>
    !(x > -15.95 - r && x < -14.25 + r && Math.abs(z - 100) < 1.5 + r),
  height: () => 0.1,
  spawn: { x: 9999, z: 9999 },
  people,
  ...extra,
});

async function world(movers = []) {
  const scene = new T.Scene();
  const chowpatty = flat(
    [
      { x: -13.8, z: 100, yaw: Math.PI / 2, role: "vendor" },
      { x: -19, z: 90, yaw: 0, role: "promenade" },
      { x: -29, z: 121, yaw: 0, role: "picnic" },
    ],
    {
      mats: [{ x: -30, z: 120, yaw: 0.4, w: 2, d: 1.5, col: 0 }],
      sellers: [{ x: -31, z: 92, kind: "balloon" }],
    },
  );
  const gateway = flat([{ x: -70, z: -120, yaw: 0, role: "police" }]);
  const shadow = (w, d) =>
    new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial());
  const update = await populate(scene, { chowpatty, gateway }, shadow, movers);
  return { scene, update };
}

test("traffic helmets stay fitted in a turn and are batched only for visible bikes", async () => {
  const bike = new T.Group(),
    auto = new T.Group();
  bike.userData = { half: 0.65, bike: true };
  bike.position.set(2, 0, 3);
  auto.userData.half = 0.82;
  const { scene, update } = await world([{ root: auto }, { root: bike }]);
  const shell = scene.getObjectByName("Traffic Shell");
  const visor = scene.getObjectByName("Traffic Smoked visor");
  assert.equal(visor.instanceMatrix, shell.instanceMatrix);
  const step = () => update(1 / 60, new T.Vector3(), new T.Vector3(0, 2, 5));
  const matrix = new T.Matrix4();
  for (const yaw of [0, Math.PI / 2]) {
    bike.rotation.y = yaw;
    step();
    assert.equal(shell.count, 1);
    assert.equal(visor.count, 1);
    shell.getMatrixAt(0, matrix);
    const centre = new T.Vector3()
      .setFromMatrixPosition(matrix)
      .applyMatrix4(bike.matrix.clone().invert());
    assert.ok(Math.abs(centre.x) < 0.025 && Math.abs(centre.z) < 0.04);
    assert.ok(centre.y > 1.53 && centre.y < 1.68);
    const forward = new T.Vector3(0, 0, 1).transformDirection(matrix);
    assert.ok(forward.dot(bike.getWorldDirection(new T.Vector3())) < -0.999);
  }
  bike.visible = false;
  step();
  assert.equal(shell.count, 0);
  assert.equal(visor.count, 0);
});

test("live build changes preserve identity, age, stride and independent pose data", async () => {
  const { update } = await world();
  const types = new Set(update.agents.map((a) => a.bodyType));
  assert.deepEqual(types, new Set(BODY_TYPES));
  for (const a of update.agents) {
    assert.deepEqual(a.build, bodyBuild(a.bodyType, a.bodySeed, a.extra[0]));
    assert.equal(a.radius, bodyRadius(a.build, a.extra[0]));
  }
  const adult = update.agents.find((a) => !a.extra[0]);
  const child = update.agents.find((a) => a.extra[0]);
  const identity = (a) => [
    a.portraitId,
    a.kind,
    a.clothColour,
    a.height,
    a.strideScale,
  ];
  const before = identity(adult);
  const tick = (dt) =>
    update(
      dt,
      new T.Vector3(adult.x, 0, adult.z),
      new T.Vector3(adult.x, 2, adult.z + 4),
    );
  update.setBodyType(adult, "slim", 0);
  const slim = adult.build.slice();
  const startRadius = adult.radius;
  update.setBodyType(adult, "heavy", 1);
  for (let i = 0; i < 16; i++) tick(1 / 32);
  const heavy = bodyBuild("heavy", adult.bodySeed);
  assert.deepEqual(
    adult.build,
    slim.map((x, i) => (x + heavy[i]) / 2),
  );
  assert.ok(adult.radius > startRadius && adult.radius < bodyRadius(heavy));
  const midway = adult.build.slice();
  update.setBodyType(adult, "athletic", 0.5);
  assert.deepEqual(adult.build, midway);
  update.setBodyType(child, "heavy", 0);
  for (let i = 0; i < 32; i++) tick(1 / 32);
  assert.deepEqual(adult.build, bodyBuild("athletic", adult.bodySeed));
  assert.deepEqual(identity(adult), before);
  assert.deepEqual(child.build, bodyBuild("heavy", child.bodySeed, true));
  assert.ok(child.build[0] < 0.5 && child.radius < 0.26);
  assert.throws(() => update.setBodyType(adult, "invalid"), RangeError);
});

test("populate exposes live agents and an impact hook on the update function", async () => {
  const { scene, update } = await world();
  assert.equal(typeof update, "function");
  assert.ok(Array.isArray(update.agents) && update.agents.length > 300);
  assert.equal(typeof update.impact, "function");
  for (const a of update.agents)
    for (const k of ["x", "y", "z", "yaw", "radius", "height"])
      assert.ok(Number.isFinite(a[k]), k);
  const roles = new Set(update.agents.map((a) => a.role));
  const children = update.agents.filter((a) => a.extra[0]);
  const identities = update.agents.map((a) => a.portraitId);
  // In this fixture, families, conversation circles and adjacent shop
  // visitors all fit within the available set of faces.
  for (const [index, a] of update.agents.entries()) {
    for (let i = 0; i < index; i++) {
      const b = update.agents[i];
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= 4) continue;
      if (!a.portraitId && (a.model === 1) !== (b.model === 1)) continue;
      assert.notEqual(
        a.portraitId,
        b.portraitId,
        `neighbours ${index} and ${i}`,
      );
    }
  }
  for (let id = 9; id <= 24; id++)
    assert.ok(identities.includes(id), `Mumbai portrait ${id}`);
  assert.ok(
    identities.filter((id) => id >= 9).length > identities.length * 0.7,
  );
  assert.ok(children.length > 0);
  for (const a of children) {
    assert.ok(a.portraitId >= 21 && a.portraitId <= 24);
    assert.ok(a.look3.c[0] & PIECES.clean);
    assert.equal(a.canPhone, false);
  }
  for (const a of update.agents) {
    if (a.role === "vendor") assert.ok(a.look3.c[0] & PIECES.apron);
    if (a.kind === "sari") assert.ok(a.strideScale < 0.88);
  }
  for (const r of [
    "vendor",
    "seller",
    "photographer",
    "poser",
    "picnic",
    "group",
    "walker",
    "police",
  ])
    assert.ok(roles.has(r), r);

  const picnic = update.agents.filter((a) => a.role === "picnic");
  assert.ok(picnic.length >= 2);
  for (const a of picnic) {
    assert.ok(a.seated, "picnickers sit");
    assert.ok(Math.abs(a.y - 0.126) < 1e-6, "on the mat surface " + a.y);
    // Hips inside the mat (local frame of the mat).
    const dx = a.x + 30,
      dz = a.z - 120,
      c = Math.cos(0.4),
      s = Math.sin(0.4);
    assert.ok(
      Math.abs(dx * c - dz * s) < 1 && Math.abs(dx * s + dz * c) < 0.75,
    );
  }
  const vendor = update.agents.find((a) => a.role === "vendor" && a.z === 100);
  assert.equal(vendor.pose, POSE.vend);
  assert.ok(Math.abs(vendor.x + 13.95) < 1e-9);

  // Run two seconds next to the beach: walkers walk, batches fill.
  const pos = new T.Vector3(-25, 0, 110),
    cam = new T.Vector3(-25, 2, 116);
  const walkers = update.agents.filter(
    (a) => a.mode === "wander" && Math.abs(a.z - 110) < 60 && a.x < -15,
  );
  const start = walkers.map((a) => [a.x, a.z]);
  for (let i = 0; i < 120; i++) update(1 / 60, pos, cam);
  assert.deepEqual(
    update.agents.map((a) => a.portraitId),
    identities,
  );
  const moved = walkers.filter(
    (a, i) => Math.hypot(a.x - start[i][0], a.z - start[i][1]) > 1,
  ).length;
  assert.ok(moved > walkers.length * 0.8, `${moved}/${walkers.length} moved`);
  const shown = scene.children.filter(
    (o) => o.name === "Residents" && o.count > 0,
  );
  assert.ok(shown.some((m) => m.geometry === shown[0].geometry));
  const walk = shown.find(
    (m) =>
      m.morphTexture &&
      m.count > 3 &&
      m.geometry.morphAttributes.position.length === 8, // the eighth is spare
  );
  assert.ok(walk, "walking batch drawn");
  const shadows = scene.getObjectByName("Resident contact shadows");
  assert.ok(shadows.count <= shadows.instanceMatrix.count);
  const close = new T.Matrix4();
  let shoeCount = 0;
  for (let i = 0; i < shadows.count; i++) {
    shadows.getMatrixAt(i, close);
    assert.ok(close.elements.every(Number.isFinite));
    const width = new T.Vector3().setFromMatrixColumn(close, 0).length();
    if (width < 0.4) shoeCount++;
  }
  assert.ok(shoeCount > 0, "nearby shoes share the broad shadow batch");
  assert.ok(
    new Set(
      Array.from({ length: walk.count }, (_, i) =>
        walk.geometry.attributes.oPose.getX(i),
      ),
    ).size > 1,
  );
  const mtx = new T.Matrix4(),
    p = new T.Vector3();
  walk.getMatrixAt(0, mtx);
  p.setFromMatrixPosition(mtx);
  assert.ok(
    update.agents.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < 1e-4),
    "instances drawn at agent positions",
  );

  // Physics may move people and shove them.
  const v = update.agents.find(
    (a) =>
      a.role === "idle" &&
      Math.abs(a.x - pos.x) < 30 &&
      Math.abs(a.z - pos.z) < 30,
  );
  v.x += 0.5;
  update.impact(v, 0, 1, 5);
  assert.equal(v.mode, "fallen");
  const z0 = v.z;
  for (let i = 0; i < 30; i++) update(1 / 60, pos, cam);
  assert.ok(v.z > z0 + 0.5);
  assert.equal(v.pose, POSE.lounge);
  const body = scene.getObjectByName("Fallen resident");
  const clothes = scene.getObjectByName("Fallen clothing");
  assert.equal(body.instanceMatrix, clothes.instanceMatrix);
  assert.equal(body.geometry.attributes.oStyle.getX(0) & 16, 0);
  assert.equal(body.geometry.attributes.oPose.getX(0), v.portraitId);
  const startFall = body.geometry.attributes.position.array.slice();
  for (let i = 0; i < 40; i++) update(1 / 60, pos, cam);
  assert.notDeepEqual(body.geometry.attributes.position.array, startFall);
  body.geometry.computeBoundingBox();
  assert.ok(body.geometry.boundingBox.max.y < 0.8);
  for (let i = 0; i < 100; i++) update(0.05, pos, cam);
  assert.equal(body.parent, null);
  assert.equal(clothes.parent, null);
});

test("a resident crossing the camera-to-player line stays in the scene", async () => {
  const { scene, update } = await world();
  const a = update.agents.find((a) => a.role === "vendor");
  const pos = new T.Vector3(a.x, 0, a.z - 2);
  const cam = new T.Vector3(a.x, 1.6, a.z + 2);
  update(1 / 60, pos, cam);
  const matrix = new T.Matrix4();
  assert.ok(
    scene.children.some((mesh) => {
      if (mesh.name !== "Residents") return false;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        if (
          Math.hypot(matrix.elements[12] - a.x, matrix.elements[14] - a.z) <
          0.001
        )
          return mesh.geometry.attributes.oDrape.getW(i) === 0;
      }
      return false;
    }),
  );
});

test("crowd bake: 25 frames, seated frames rest their seat on the ground", () => {
  for (const id of ["a46bc9", "acf520"]) {
    const data = readFileSync(new URL("crowd/" + id + ".bin", root + "/"));
    const buf = data.buffer.slice(
      data.byteOffset,
      data.byteOffset + data.byteLength,
    );
    const [magic, n, m, F] = new Uint32Array(buf, 0, 6);
    assert.equal(magic, 0x32575243);
    assert.equal(F, 25);
    let at = 24 + Math.ceil((m * 2) / 4) * 4 + n * 8;
    const zone = new Float32Array(buf, at, n * 4);
    at += n * 16;
    const frame = (f) =>
      new Int16Array(buf, at + f * Math.ceil((n * 6) / 4) * 4, n * 3);
    for (let f = 0; f < F; f++) {
      const p = frame(f);
      let low = Infinity;
      for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i] / 2000);
      assert.ok(low > -0.002 && low < 0.03, `${id} frame ${f} lowest ${low}`);
    }
    for (const f of [POSE.sit, POSE.lounge]) {
      // Pelvis-weighted vertices reach the ground: no hovering seat.
      const p = frame(f);
      let seat = Infinity;
      for (let i = 0; i < n; i++)
        if (zone[i * 4 + 2] > 0.6 && Math.abs(p[i * 3] / 2000) < 0.13)
          seat = Math.min(seat, p[i * 3 + 1] / 2000);
      assert.ok(seat < 0.02, `${id} frame ${f} seat ${seat}`);
    }
  }
});

test("shoe contacts alternate with the stride and interpolate the same walk keys", async () => {
  for (const id of ["a46bc9", "acf520"]) {
    const { frames } = await loadCrowd(id);
    const sample = shoeContacts(frames);
    const weights = Array(7).fill(0);
    const at = (side) => sample(new T.Vector3(), POSE.walk, side, weights);
    const start = at(0);
    assert.ok(start.x < 0 && start.y < 0.01);
    assert.ok(at(1).x > 0 && at(1).y > 0.03);
    weights[3] = 1;
    const half = at(0);
    assert.ok(half.y > 0.03 && at(1).y < 0.01);
    assert.ok(half.z < start.z - 0.25);
    weights[3] = 0.5;
    assert.ok(at(0).distanceTo(start.lerp(half, 0.5)) < 1e-6);
  }
});

test("coach passengers animate in the cabin and the waiting lines stay on the pavement", async () => {
  const scene = new T.Scene(),
    coach = new T.Group();
  coach.position.set(65.66, 0.015, 17);
  scene.add(coach);
  const fort = {
    coach,
    height: () => 0.11,
    clear: () => true,
    spawn: { x: 76.74, z: 31 },
  };
  const update = await populate(
    scene,
    { fort },
    () => new T.Mesh(new T.PlaneGeometry()),
    [],
  );
  const near = new T.Vector3(70, 1.8, 17);
  update(1 / 30, near, near);
  const waiting = update.agents.filter((a) => a.role === "waiting");
  for (const door of [12.635, 20.395])
    assert.ok(
      waiting.some((a) => Math.abs(a.z - door) < 0.5 && a.x > 63 && a.x < 63.7),
    );

  const cabin = coach.getObjectByName("Bus passengers");
  assert.ok(cabin.visible);
  const occupants = cabin.children.filter(
    (m) => m.isInstancedMesh && m.geometry.attributes.patternPoint,
  );
  assert.equal(
    occupants.reduce((n, m) => n + m.count, 0),
    18,
  );
  const matrix = new T.Matrix4(),
    point = new T.Vector3();
  const wheel = cabin.getObjectByName("Bus steering wheel");
  wheel.updateMatrix();
  const wheelSpace = wheel.matrix.clone().invert();
  const contact = [Infinity, Infinity];
  for (const mesh of occupants) {
    const g = mesh.geometry;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      if (mesh.name === "Window passengers" && matrix.elements[12] < 0)
        for (const z of [-4.365, 3.395])
          assert.ok(Math.abs(matrix.elements[14] - z) > 0.5);
      let crown = 0;
      for (const j of g.index.array) {
        point
          .fromBufferAttribute(g.attributes.position, j)
          .applyMatrix4(matrix);
        crown = Math.max(crown, point.y);
        assert.ok(Math.abs(point.x) < 1.22 && Math.abs(point.z) < 5);
        if (mesh.name === "Bus driver") {
          point.applyMatrix4(wheelSpace);
          if (Math.abs(point.x) > 0.2) {
            const side = +(point.x > 0);
            contact[side] = Math.min(
              contact[side],
              Math.hypot(Math.hypot(point.x, point.y) - 0.27, point.z),
            );
          }
        }
      }
      assert.ok(crown > 2.1 && crown < 2.64);
    }
  }
  assert.ok(
    contact.every((d) => d < 0.02),
    "both hands meet the steering rim",
  );
  const mesh = cabin.getObjectByName("Window passengers");
  const { oExtra, oPose } = mesh.geometry.attributes;
  const look = oExtra.getW(0),
    nod = oPose.getY(1);
  const clothing = cabin.children.find(
    (c) => c.instanceMatrix === mesh.instanceMatrix && c !== mesh,
  );
  assert.equal(clothing.geometry.attributes.oPose, oPose);
  for (let i = 0; i < 18; i++) update(1 / 30, near, near);
  assert.notEqual(oExtra.getW(0), look);
  assert.notEqual(oPose.getY(1), nod);
  update(1 / 30, near, new T.Vector3(65.66, 1.8, 66));
  const fade = mesh.geometry.attributes.oDrape.getW(0);
  assert.ok(fade > 0 && fade < 1);
  const far = new T.Vector3(-90, 1, 0);
  update(1 / 30, far, far);
  assert.equal(cabin.visible, false);
});

test("street sweepers hold the broom in both hands through its stroke", async () => {
  const { streetBrooms, sweepingFrames } =
    await import("../../src/crowd/sweeping.ts");
  const { frames } = await loadCrowd("acf520");
  const scene = new T.Scene(),
    brooms = streetBrooms(scene, 1);
  const keys = sweepingFrames(frames[0]);
  const { position, zone } = frames[0].attributes;
  const m = new T.Matrix4();
  for (const [i, phase] of [-Math.PI / 2, 0, Math.PI / 2].entries()) {
    brooms.reset();
    brooms.sweep(new T.Matrix4(), phase);
    brooms.flush();
    scene.getObjectByName("Palm brooms").getMatrixAt(0, m);
    const tip = new T.Vector3().setFromMatrixPosition(m);
    const shaft = new T.Vector3(0, 1, 0).transformDirection(m);
    assert.ok(Math.abs(tip.y) < 0.001);
    for (const side of [-1, 1]) {
      let near = 0;
      for (let j = 0; j < position.count; j++) {
        if (
          side * position.getX(j) < 0.16 ||
          position.getY(j) > 0.86 ||
          zone.getZ(j) > 0.1
        )
          continue;
        const q = new T.Vector3().fromBufferAttribute(
          keys[i].attributes.position,
          j,
        );
        if (q.sub(tip).cross(shaft).length() < 0.026) near++;
      }
      assert.ok(near > 40, `grip ${side} in key ${i}`);
    }
  }
});

test("a runner's planted foot goes back as fast as the runner goes forward", async () => {
  for (const id of ["a46bc9", "acf520"]) {
    const { frames, garments, height } = await loadCrowd(id);
    const contact = shoeContacts(frames),
      still = Array(7).fill(0);
    const sole = (key, side) =>
      contact(new T.Vector3(), POSE.run + (key % 8), side, still).clone();
    // Down on the right foot for the first two keys, half a stride later on
    // the left.
    for (const [side, key] of [
      [0, 0],
      [1, 4],
    ]) {
      const a = sole(key, side),
        b = sole(key + 1, side);
      for (const p of [a, b])
        assert.ok(Math.abs(p.y) < 0.04, `${id} sole at ${p.y} m`);
      const step = ((RUN_STRIDE / 8) * height) / 1.8595;
      assert.ok(Math.abs(a.z - b.z - step) < 0.04, `${id} ${a.z - b.z} m`);
      // The other one is well clear of the ground.
      assert.ok(sole(key, 1 - side).y > 0.2);
    }
    for (let k = 0; k < 8; k++)
      for (const g of [frames[POSE.run + k], garments[POSE.run + k]]) {
        assert.ok(g.attributes.position.array.every(Number.isFinite));
        assert.equal(
          g.attributes.position.count,
          (g === frames[POSE.run + k] ? frames : garments)[0].attributes
            .position.count,
        );
      }
  }
});

test("a running constable keeps the lathi in his fist", async () => {
  const { frames, garments } = policeModel(await loadCrowd("a46bc9"));
  const { start, centre } = garments[0].userData.handProp;
  const near = [];
  const rest = frames[0].attributes.position,
    p = new T.Vector3();
  for (let i = 0; i < rest.count; i++)
    if (p.fromBufferAttribute(rest, i).distanceTo(centre) < 0.07) near.push(i);
  const middle = (position, list) =>
    list
      .reduce(
        (sum, i) => sum.add(p.fromBufferAttribute(position, i)),
        new T.Vector3(),
      )
      .divideScalar(list.length);
  const grip = [];
  for (let i = start; i < garments[0].attributes.position.count; i++)
    if (
      p
        .fromBufferAttribute(garments[0].attributes.position, i)
        .distanceTo(centre) < 0.08
    )
      grip.push(i);
  const gap = (k) =>
    middle(frames[k].attributes.position, near).distanceTo(
      middle(garments[k].attributes.position, grip),
    );
  assert.ok(near.length > 20 && grip.length > 10);
  for (let k = 0; k < 8; k++)
    assert.ok(Math.abs(gap(POSE.run + k) - gap(0)) < 0.01);
});
