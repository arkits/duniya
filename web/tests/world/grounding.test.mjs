import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as T from "three";
import { AVENUES, COLUMNS, FRONT, KERB } from "../../src/world/fort-plan.ts";
import {
  layoutFrontage,
  parkedScooters,
  parkedBicycles,
} from "../../src/world/street-layout.ts";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  STEP,
  groundHeight,
  furnitureHeight,
  solidAt,
  soleOffset,
  surfaceKind,
  streetSolids,
} from "../../src/world/grounding.ts";

// --- Build the real world.ts scene headlessly so the tables can be checked
// against the geometry that is actually rendered.
const noop = new Proxy(function () {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : noop),
  apply: () => noop,
});
globalThis.document ??= {
  createElement: () => ({ width: 0, height: 0, getContext: () => noop }),
};
T.TextureLoader.prototype.loadAsync = async () => new T.Texture();
const { streetDress } = await import("../../src/world/street-dress.ts");
const { world, canMove, blocks, posts, propHeight, frontage, fronts } =
  await import("../../src/world/world.ts");
const scene = new T.Scene();
await world(scene);

test("Fort display windows, projecting signs and shop stock agree", () => {
  const trades = "chai fruit chemist repair cloth books grocer flowers".split(
    " ",
  );
  const displays = new Set(),
    signs = new Set();
  const matrix = new T.Matrix4(),
    colour = new T.Color();
  scene.traverse((mesh) => {
    if (
      !mesh.isInstancedMesh ||
      mesh.material.customProgramCacheKey() !== "shop-displays"
    )
      return;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getColorAt(i, colour);
      mesh.getMatrixAt(i, matrix);
      const { r: id, g: part } = colour;
      assert.ok(id >= 0 && id < 32);
      const window = part === 0;
      // Bring the board back to the opening plane and query the registered shop.
      const pos = new T.Vector3(0, 0, window ? 0 : -0.422).applyMatrix4(matrix);
      pos.y = 1;
      const front = fronts.at(pos);
      assert.equal(front?.trade, trades[id % 8]);
      (window ? displays : signs).add(front.key + " " + id);
    }
  });
  assert.ok(displays.size > 200);
  assert.deepEqual(displays, signs);
  assert.equal(new Set(fronts.list.map((f) => f.trade)).size, 8);
});

const low = []; // world-space AABBs of every box/pole that reaches below head height
const land = [];
const box3 = new T.Box3(),
  matrix = new T.Matrix4();
scene.traverse((mesh) => {
  if (!mesh.isInstancedMesh) return;
  const kind = mesh.geometry.type;
  // Boxes and the straight 9-sided poles; bent palm trunks (12 sides) are
  // canMove() posts whose bounding boxes lean away from their base.
  if (kind !== "BoxGeometry" && mesh.geometry.parameters?.radialSegments !== 9)
    return;
  mesh.geometry.computeBoundingBox();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    box3.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
    if (box3.min.y < -1.55 && box3.max.y >= -0.1) land.push(box3.clone());
    if (box3.min.y < 1.7 && box3.max.y > 0.03)
      low.push({ kind, min: box3.min.clone(), max: box3.max.clone() });
  }
});

const X0 = -12.69,
  X1 = FRONT.x - 0.01,
  Z = FRONT.z - 0.01;
const reachable = ({ min, max }) =>
  max.x > X0 &&
  min.x < X1 &&
  max.z > -Z &&
  min.z < Z &&
  // Ignore boxes buried inside building footprints.
  !blocks.some(
    ([a, b, w, d]) =>
      min.x >= a && max.x <= a + w && min.z >= b && max.z <= b + d,
  );
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

test("the scene has the expected low geometry to check against", () => {
  assert.ok(low.length > 1000, "found " + low.length);
  assert.ok(streetSolids.some((s) => s.kind === "crate"));
  assert.ok(streetSolids.some((s) => s.kind === "bench"));
});

test("the inland skyline stands on continuous land up to the seawall", () => {
  for (let x = -13; x <= 350; x += 3)
    for (let z = -390; z <= 390; z += 3) {
      if (x < FRONT.x && Math.abs(z) < FRONT.z) continue;
      assert.ok(
        land.some(
          ({ min, max }) =>
            min.x <= x && x <= max.x && min.z <= z && z <= max.z,
        ),
        `missing land at ${x},${z}`,
      );
    }
  assert.ok(
    !land.some((bounds) => bounds.containsPoint(new T.Vector3(-20, -1, 262))),
  );
});

test("outer roads end at walkable pavements backed by walls or shops", () => {
  const walls = low.filter(({ min, max }) => min.y < 0.5 && max.y > 0.5);
  function check(x, z, dx, dz) {
    assert.equal(surfaceKind(x - dx, z - dz), "road");
    assert.equal(surfaceKind(x, z), "curb");
    assert.equal(surfaceKind(x + 2 * dx, z + 2 * dz), "sidewalk");
    assert.ok(!canMove({ x: x + 4 * dx, z: z + 4 * dz }, 0.2));
    const a = x + 4.25 * dx,
      b = z + 4.25 * dz;
    assert.ok(
      walls.some(
        ({ min, max }) => min.x <= a && a <= max.x && min.z <= b && b <= max.z,
      ),
      `exposed edge at ${a},${b}`,
    );
  }
  for (let z = 2 - KERB.z; z < KERB.z; z += 3) check(KERB.x, z, 1, 0);
  for (const s of [-1, 1])
    for (let x = -6; x < KERB.x; x += 3) check(x, s * KERB.z, 0, s);
});

test("bicycles and scooters have separate kerb spaces and room to pull away", () => {
  const parked = [
    { position: { x: 78.55, z: 27.32 }, userData: { half: 1.19 } },
  ];
  for (const [kind, layout] of [
    ["scooter", parkedScooters],
    ["bicycle", parkedBicycles],
  ]) {
    const slots = layout(frontage, parked);
    const stock = layoutFrontage(frontage).clutter.filter(
      (c) => c.kind === kind,
    );
    assert.ok(stock.length > 0);
    assert.equal(slots.length, stock.length);
    for (const { x, z, yaw } of slots) {
      for (const d of [-0.48, 0, 0.48, 1.48, 2.48]) {
        const a = x - Math.sin(yaw) * d,
          b = z - Math.cos(yaw) * d;
        assert.equal(groundHeight(a, b, 0.42), 0);
        assert.ok(canMove({ x: a, z: b }, 0.42) && !solidAt(a, b, 0.42));
      }
      assert.ok(
        parked.every(({ position: p }) => Math.hypot(x - p.x, z - p.z) >= 3.8),
      );
      parked.push({ position: { x, z }, userData: { half: 0.5 } });
    }
  }
});

test("parked scooters rest on both tyres and the stand, clear of shop crates", () => {
  const point = new T.Vector3();
  let scooters = 0;
  // The headless world builds the frontages without the optional street art.
  streetDress({
    frontage,
    posts: [],
    art: { posters: [] },
    staticBikes: true,
    beam() {},
    put(geometry, _material, _color, x, y, z, w, h, d, yaw) {
      if (!geometry?.name.startsWith("Scooter ")) return;
      const positions = geometry.attributes.position;
      const transform = new T.Matrix4()
        .makeRotationY(yaw)
        .scale(new T.Vector3(w, h, d))
        .setPosition(x, y, z);
      const contacts = new Set();
      for (let j = 0; j < positions.count; j++) {
        point.fromBufferAttribute(positions, j).applyMatrix4(transform);
        if (point.y < 0.12) {
          assert.equal(surfaceKind(point.x, point.z, 0), "sidewalk");
          const gap = point.y - groundHeight(point.x, point.z, 0);
          assert.ok(gap >= -0.001, `buried at ${x},${z}`);
          if (gap < 0.002) {
            const u = positions.getX(j);
            contacts.add(u < -0.4 ? "rear" : u > 0.4 ? "front" : "stand");
          }
        }
        if (solidAt(point.x, point.z, 0, point.y, 0.001))
          assert.fail(`scooter clips furniture at ${point.toArray()}`);
      }
      if (geometry.name === "Scooter wheels and upholstery") {
        assert.deepEqual(contacts, new Set(["rear", "front", "stand"]));
        scooters++;
      }
    },
  });
  assert.ok(scooters > 0);
});

test("every steppable box top is covered by groundHeight", () => {
  let checked = 0;
  for (const b of low.filter(reachable)) {
    const top = b.max.y;
    if (b.kind !== "BoxGeometry" || top > STEP) continue;
    // Sample the centre and inset corners that lie inside the play area.
    const xs = [b.min.x + 0.01, (b.min.x + b.max.x) / 2, b.max.x - 0.01],
      zs = [b.min.z + 0.01, (b.min.z + b.max.z) / 2, b.max.z - 0.01];
    for (const x of xs)
      for (const z of zs) {
        if (x < X0 || x > X1 || Math.abs(z) > Z) continue;
        if (top < 0.03) continue; // road paint, flush with the asphalt
        const h = groundHeight(x, z, 0);
        assert.ok(
          h >= top - 1e-4,
          `ground ${h} below box top ${top} at ${x.toFixed(2)},${z.toFixed(2)}`,
        );
        checked++;
      }
  }
  assert.ok(checked > 5000, "checked " + checked);
});

test("every tall low obstacle is blocked by canMove or solidAt", () => {
  let checked = 0;
  for (const b of low.filter(reachable)) {
    if (b.max.y <= STEP) continue;
    // A point inside both the obstacle and the play area.
    const x = clamp(
        (b.min.x + b.max.x) / 2,
        Math.max(b.min.x, X0),
        Math.min(b.max.x, X1),
      ),
      z = clamp(
        (b.min.z + b.max.z) / 2,
        Math.max(b.min.z, -Z),
        Math.min(b.max.z, Z),
      );
    const blocked = !canMove({ x, z }, 0) || solidAt(x, z, 0.02);
    assert.ok(
      blocked,
      `${b.kind} at ${x.toFixed(2)},${z.toFixed(2)} (y ${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)}) is walkable`,
    );
    checked++;
  }
  assert.ok(checked > 400, "checked " + checked);
});

test("curbs, sidewalks, steps and the promenade have the right heights", () => {
  assert.equal(groundHeight(0, 0), 0); // avenue centre
  assert.equal(groundHeight(40, 42), 0.109); // sidewalk interior
  assert.equal(groundHeight(64, 42, 0), 0.2); // east curb of the first block
  assert.equal(groundHeight(36, 76, 0), 0.2); // north curb
  // Standing on the road with a toe over the curb lifts the foot onto it...
  assert.equal(groundHeight(64.145 + 0.1, 42), 0.2);
  // ...but a point sample at the same spot is still road.
  assert.equal(groundHeight(64.145 + 0.1, 42, 0), 0);
  assert.equal(surfaceKind(64, 42), "curb");
  assert.equal(groundHeight(-10, 15, 0), 0.1395);
  assert.equal(groundHeight(-8, 15, 0), 0.199); // promenade curb
  assert.equal(groundHeight(-4.18, 31), 0); // player spawn on the road
  // Shop threshold in front of the westmost building of the first block.
  assert.equal(groundHeight(11.6, 21, 0), 0.2465);
  assert.equal(surfaceKind(11.6, 21, 0), "step");
});

test("benches, sign poles and wire poles are solid; jumping clears a bench", () => {
  assert.ok(solidAt(-11.8, 17)); // bench at z = -3*84+11+6 ... first k=0 at 17
  assert.ok(!solidAt(-11.8, 17, 0.19, 1.2)); // feet above the backrest
  assert.ok(solidAt(8.3, 11)); // sign pole
  assert.ok(solidAt(8.22, 16)); // wire pole
  assert.ok(!solidAt(8.8, 11 + 0.7)); // still room beside it
});

test("walk lanes, roads and parking stay open", () => {
  const lanes = [
    ...[-10.8, -10, -9.6, 9.8].map((x) => (z) => [x, z]), // promenade + walkers
    ...AVENUES.flatMap((r) =>
      [-6.5, -3.75, 0, 3.75, 6.5].map((o) => (z) => [r + o, z]),
    ), // every lane and kerbside parking line
    ...COLUMNS.flatMap((i) =>
      [-27, -26, 26, 27].map((o) => (z) => [i * 72 + 36 + o, z]),
    ), // middle and outer sidewalk lines (crates reach 0.85 m out from the shops)
  ];
  for (const lane of lanes)
    for (let z = 2 - FRONT.z; z < FRONT.z - 1; z += 0.25) {
      const [x, zz] = lane(z);
      if (!canMove({ x, z: zz }, 0.32)) continue;
      assert.ok(!solidAt(x, zz, 0.32), `lane blocked at ${x},${zz}`);
    }
  // Cars parked in main.ts
  for (const [x, z] of [
    [-6.55, 27.65],
    [6.5, -9],
    [-6.3, -65],
    [6.4, 39],
    [65.7, -35],
    [78.4, 16],
  ])
    assert.ok(!solidAt(x, z, 1.2));
});

test("cross streets between blocks are road level", () => {
  for (let x = 10; x < 138; x += 3) assert.equal(groundHeight(x, 0, 0), 0);
});

test("queries are cheap", () => {
  const start = performance.now();
  for (let i = 0; i < 20000; i++) {
    groundHeight(i % 156, (i % 360) - 180);
    solidAt(i % 156, (i % 360) - 180);
  }
  assert.ok(performance.now() - start < 250);
});

// --- Feet
function rig(scale = 1) {
  const root = new T.Group(),
    hips = new T.Bone(),
    foot = new T.Bone(),
    toe = new T.Bone();
  hips.name = "Hips";
  foot.name = "LeftFoot";
  toe.name = "LeftToeBase";
  hips.position.y = 1;
  foot.position.y = 0.126 - 1;
  toe.position.set(0, 0.042 - 0.126, 0.1);
  root.add(hips);
  hips.add(foot);
  foot.add(toe);
  root.scale.setScalar(scale);
  root.position.set(3, 0.2, 4);
  return { root, foot };
}

test("soleOffset is zero for a planted foot and negative when it sinks", () => {
  const { root, foot } = rig();
  assert.ok(Math.abs(soleOffset(root)) < 1e-9);
  foot.position.y -= 0.02;
  assert.ok(Math.abs(soleOffset(root) + 0.02) < 1e-9);
  const scaled = rig(0.9);
  assert.ok(Math.abs(soleOffset(scaled.root)) < 1e-9);
  assert.equal(soleOffset(new T.Group()), 0);
});

test("soleOffset matches the commuter rig's bind pose", async () => {
  // Parse the GLB without its textures (no DOM image decoding in node).
  const b = fs.readFileSync(
    new URL("../../public/commuter.glb", import.meta.url),
  );
  const len = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + len));
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const m of json.materials ?? []) {
    for (const k of Object.keys(m)) if (k.endsWith("Texture")) delete m[k];
    for (const k of Object.keys(m.pbrMetallicRoughness ?? {}))
      if (k.endsWith("Texture")) delete m.pbrMetallicRoughness[k];
  }
  const bin = b.subarray(20 + len + 8, 20 + len + 8 + b.readUInt32LE(20 + len));
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const out = Buffer.alloc(28 + text.length + bin.length);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(text.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  text.copy(out, 20);
  out.writeUInt32LE(bin.length, 20 + text.length);
  out.writeUInt32LE(0x004e4942, 24 + text.length);
  bin.copy(out, 28 + text.length);
  const gltf = await new Promise((res, rej) =>
    new GLTFLoader().parse(
      out.buffer.slice(out.byteOffset, out.byteOffset + out.length),
      "",
      res,
      rej,
    ),
  );
  const offset = soleOffset(gltf.scene);
  assert.ok(Math.abs(offset) < 0.005, "bind sole offset " + offset);
});

test("the promenade and its seawall run unbroken past the Fort", () => {
  for (let z = -140; z <= 140; z += 0.5) {
    assert.ok(groundHeight(-11, z, 0) > 0.1, `promenade at ${z}`);
    assert.ok(solidAt(-13, z, 0.3), `seawall at ${z}`);
  }
});

test("late street props block their full radius across grid cells and allow clearance above", () => {
  const q = { x: 0.38, y: 0, z: 0 };
  assert.ok(canMove(q, 0.2));
  posts.push([-0.1, 0, 0.32, 0.82]);
  try {
    assert.equal(canMove(q, 0.2), false);
    assert.ok(canMove({ ...q, y: 0.84 }, 0.2));
    assert.equal(propHeight(q.x, q.z, 0.2, 0.81), 0);
    assert.equal(propHeight(q.x, q.z, 0.2, 0.82), 0.82);
    assert.ok(canMove({ ...q, z: 0.5 }, 0.2));
  } finally {
    posts.pop();
  }
  assert.ok(canMove(q, 0.2));
});

test("jumping above a produce crate allows landing on it without stepping up through its side", () => {
  const {
    box: [x0, x1, z0, z1],
    y1,
  } = streetSolids.find((s) => s.kind === "crate");
  const x = (x0 + x1) / 2,
    z = (z0 + z1) / 2;
  assert.equal(furnitureHeight(x, z, 0.32, y1 - 0.01), 0);
  assert.equal(furnitureHeight(x, z, 0.32, y1), y1);
  assert.equal(solidAt(x, z, 0.32, y1), false);
});
