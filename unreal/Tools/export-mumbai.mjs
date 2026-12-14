import * as T from "three";
import { detailVehicles } from "./vehicle-detail.mjs";
import { fitJunctions } from "./fort-junctions.mjs";
import { addFortLeaves } from "./fort-leaves.mjs";
import { dressFort } from "./fort-frontages.mjs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Build the same scene as main.js without a browser or WebGL renderer.
const root = fileURLToPath(new URL("../../web/public/", import.meta.url));
const out = fileURLToPath(new URL("../Content/MumbaiData/", import.meta.url));
mkdirSync(out, { recursive: true });
globalThis.document = { createElement: () => createCanvas(1, 1) };
globalThis.self = globalThis;
globalThis.ProgressEvent = class {};
globalThis.createImageBitmap = async (blob) =>
  loadImage(Buffer.from(await blob.arrayBuffer()));
T.ImageLoader.prototype.loadAsync = (url) => loadImage(root + url);
const sources = new Map();
T.TextureLoader.prototype.loadAsync = async (url) => {
  const image = await loadImage(root + url);
  sources.set(image, url);
  return new T.Texture(image);
};
GLTFLoader.prototype.loadAsync = async function (url) {
  const bytes = readFileSync(root + url);
  return this.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
};
const { world, shadow, blocks, posts, canMove } =
  await import("../../web/src/world/world.js");
const { architecture } = await import("../../web/src/world/architecture.js");
const { createGateway } = await import("../../web/src/districts/gateway.js");
const { createChowpatty, layout } = await import("../../web/src/districts/chowpatty.js");
const { createSeaLink } = await import("../../web/src/districts/sealink.js");
const { createBridgeTraffic } = await import("../../web/src/vehicles/bridge-traffic.js");
const { fitCoachwork } = await import("../../web/src/vehicles/coachwork.js");
const { waterfront } = await import("../../web/src/world/coast.js");
const { groundHeight, solidAt } = await import("../../web/src/world/grounding.js");

const scene = new T.Scene();
await world(scene, architecture());
console.log("Fort streets", fitJunctions(scene, posts));
addFortLeaves(scene);
const sites = {
  gateway: await createGateway(scene),
  chowpatty: await createChowpatty(scene),
  sealink: await createSeaLink(scene),
};
sites.gateway.update(0, 0);

// Collect the original crowd batches in overlapping visibility cells.
// Match the five poses of each model in crowd.js and deduplicate cell edges.
const { populate } = await import("../../web/src/crowd/crowd.js");
const crowd = new T.Scene();
const fetchAsset = globalThis.fetch;
globalThis.fetch = (url) =>
  typeof url === "string" && url.startsWith("/crowd/")
    ? Promise.resolve(new Response(readFileSync(root + url)))
    : fetchAsset(url);
const place = await populate(crowd, sites, shadow, []);
globalThis.fetch = fetchAsset;
const residents = new Set();
const poses = crowd.children.filter((o) => o.name === "Residents");
if (poses.length !== 10) throw Error("Unexpected Mumbai crowd pose set");
const instances = poses.map(() => []);
const pose = new T.Matrix4(),
  dye = new T.Color();
for (const [x, z] of [
  [76.74, 31],
  [-23.33, 132.6],
  [-93, -90],
  [-30, 45],
  [-30, 210],
  [-60, -180],
]) {
  place(0, new T.Vector3(x, 0, z), new T.Vector3(x, 2, z + 4));
  for (const [slot, batch] of poses.entries()) {
    if (!batch.visible) continue;
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, pose);
      const e = pose.elements;
      const key = e[12] + ":" + e[14];
      if (residents.has(key)) continue;
      residents.add(key);
      batch.getColorAt(i, dye);
      const yaw = Math.atan2(e[8], e[10]);
      instances[slot].push([
        -e[14] * 100,
        e[12] * 100,
        e[13] * 100,
        90 - (yaw * 180) / Math.PI,
        Math.hypot(e[0], e[2]),
        e[5],
        dye.r,
        dye.g,
        dye.b,
      ]);
    }
  }
}
console.log(
  "Residents",
  residents.size,
  instances.map((list) => list.length),
);
const parked = [
  ["models/premier", 78.55, 27.32],
  ["auto", 6.5, -9, 1],
  ["auto", -6.3, -65],
  ["models/omni", 6.4, 39, 1],
  ["kaali", 65.7, -35],
  ["kaali", -6.55, 27.65],
  ["auto", 78.45, 40, 1],
  ["auto", 65.54, 26, 1],
  ["auto", 65.7, -18],
  ["models/omni", 65.5, 35],
  ["kaali", 78.5, -84, 1],
  ["models/premier", 65.6, 9],
  ["best", 65.66, 17],
];
const models = new Map();
for (const name of new Set(parked.map(([id]) => id))) {
  models.set(
    name,
    (await new GLTFLoader().loadAsync("/" + name + ".glb")).scene,
  );
}
// Fit the original detailed wheels, badges, glass, trim and enamel before
// cloning. Unreal supplies the reflections in place of the WebGL probe.
fitCoachwork(
  Array.from(models.values(), (scene) => ({ scene })),
  null,
);
detailVehicles(models);
for (const [name, x, z, reverse] of parked) {
  const car = models.get(name).clone();
  car.position.set(x, 0.015, z);
  if (reverse) car.rotation.y = Math.PI;
  car.traverse((o) => {
    o.userData.parked = true;
    if (o.isMesh) o.castShadow = true;
  });
  scene.add(car);
}
// Store local geometry once per vehicle type and the seeded lane placements
// separately. Unreal moves the roots over the same sampled deck.
const bridge = createBridgeTraffic(
  sites.sealink,
  (x, z, yaw) => {
    const vehicle = new T.Group();
    vehicle.position.set(x, 0, z);
    vehicle.rotation.y = yaw;
    vehicle.userData.half = 1.19;
    return vehicle;
  },
  { perLane: 10 },
);
if (
  bridge.traffic.some(
    (c) => c.root.position.x >= -8 || c.root.position.x <= -805,
  )
)
  throw Error("Traffic spawned outside the bridge");
for (const [type, name] of [
  "kaali",
  "models/omni",
  "models/premier",
].entries()) {
  const template = models.get(name).clone();
  template.traverse((o) => {
    o.userData.traffic = type + 1;
    if (o.name === "RoofRack") o.visible = false;
    if (name === "kaali" && ["24262a", "e6a21a"].includes(o.material?.name)) {
      o.material = o.material.clone();
      o.material.color.set(0xb9bec0);
    }
  });
  scene.add(template);
}
scene.updateMatrixWorld(true);
// Each market tree used three intersecting image planes. Keep the original
// anchor and the size of the first plane for the native Nanite instance.
const trees = new Map();
const treeKey = (x, z) => x.toFixed(2) + ":" + z.toFixed(2);
scene.traverse((o) => {
  if (!o.isInstancedMesh || sources.get(o.material.map?.image) !== "/tree.png")
    return;
  const transform = new T.Matrix4();
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, transform);
    const m = transform.elements,
      key = treeKey(m[12], m[14]);
    if (!trees.has(key))
      trees.set(key, [-100 * m[14], 100 * m[12], Math.hypot(m[0], m[2]) / 8.6]);
  }
  o.visible = false;
});
if (trees.size !== 24) throw Error("Market tree anchors changed");
// The cylinder batches also contain utility poles. Only omit the matching trunks.
scene.traverse((o) => {
  if (
    !o.isInstancedMesh ||
    o.geometry.type !== "CylinderGeometry" ||
    !o.instanceColor
  )
    return;
  const transform = new T.Matrix4(),
    rgb = new T.Color();
  let n = 0;
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, transform);
    o.getColorAt(i, rgb);
    const m = transform.elements;
    if (rgb.getHex() === 0x534434 && trees.has(treeKey(m[12], m[14]))) continue;
    if (n !== i) {
      o.setMatrixAt(n, transform);
      o.setColorAt(n, rgb);
    }
    n++;
  }
  o.count = n;
  if (!n) o.visible = false;
});
dressFort(scene, sources);
scene.updateMatrixWorld(true);
const meshes = [];
scene.traverseVisible((o) => {
  if (
    o.isMesh &&
    o.geometry.attributes.position &&
    !o.material.isShaderMaterial &&
    !(
      o.material.isMeshBasicMaterial &&
      o.material.transparent &&
      o.material.map
    )
  )
    meshes.push(o);
});
const stats = meshes.map((o) => ({
  name: o.name || o.parent.name || o.geometry.type,
  n: o.count || 1,
  v: o.geometry.attributes.position.count * (o.count || 1),
  tri:
    ((o.geometry.index?.count || o.geometry.attributes.position.count) *
      (o.count || 1)) /
    3,
}));
console.log(
  "Meshes",
  meshes.length,
  "geometries",
  new Set(meshes.map((o) => o.geometry)).size,
  "textures",
  new Set(meshes.map((o) => o.material.map?.image)).size,
  "vertices",
  stats.reduce((a, o) => a + o.v, 0),
  "triangles",
  stats.reduce((a, o) => a + o.tri, 0),
  "posts",
  posts.length,
  "blocks",
  blocks.length,
);

// UE uses centimetres and Z up. The reflection (x,y,z) -> (-z,x,y)
// also converts Three's counterclockwise winding to UE's clockwise winding.
const images = [
  ...new Set(meshes.map((o) => o.material.map?.image).filter(Boolean)),
];
for (const pose of poses) {
  if (!images.includes(pose.material.map.image))
    images.push(pose.material.map.image);
}
const detail = [];
for (const url of [
  "/asphalt.jpg",
  "/concrete.jpg",
  "/patchwork.jpg",
  "/chowpatty/sand_n.jpg",
  "/chowpatty/paving_n.jpg",
]) {
  const image =
    [...sources].find(([, path]) => path === url)?.[0] ??
    (await loadImage(root + url));
  if (!images.includes(image)) images.push(image);
  detail.push(images.indexOf(image));
}
// Keep the semantic surface types across the JS / Unreal boundary.
function finish(o) {
  const m = o.material,
    path = sources.get(m.map?.image);
  if (path === "/asphalt.jpg") return 1;
  if (o.name === "FortKerbs") return 17;
  if (o.name === "FortStopLines") return 12;
  if (m.name === "SignalNorth") return 18;
  if (m.name === "SignalEast") return 19;
  if (path === "/stone.jpg") return 20;
  if (["/b7d3.jpg", "/market.jpg", "/fort.jpg"].includes(path)) return 15;
  if (path === "/chowpatty/footprints.jpg") return 2;
  if (path === "/chowpatty/paving.jpg") return 3;
  if (path === "/plaza.jpg" || o.name === "gateway-paving") return 10;
  if (o.userData.parked || o.userData.traffic) {
    if (o.userData.traffic && o.name.startsWith("Wheel")) return 16;
    if (o.geometry.attributes.finish) return 14;
    if (["324859", "43545a"].includes(m.name)) return 11;
    if (
      ["PremierPaint", "OmniPaint", "a73829", "e6a21a", "24262a"].includes(
        m.name,
      )
    )
      return 13;
    return 5;
  }
  // world.js batches road paint separately from masonry, all at 11-12 mm.
  if (
    o.isInstancedMesh &&
    o.geometry.type === "BoxGeometry" &&
    m.roughness === 0.93
  ) {
    const y = o.instanceMatrix.array[13];
    if (y > 0.01 && y < 0.013) return 12;
  }
  if (m === sites.sealink.materials.road || m === sites.sealink.materials.plaza)
    return 6;
  if (m.isMeshBasicMaterial && !m.map && o.isInstancedMesh) return 7;
  if (o.name.startsWith("gateway-") || m === sites.sealink.materials.concrete)
    return 8;
  if (path === "/frond.png" || path === "/tree.png") return 9;
  return 0;
}
const chunks = [];
const ints = (...v) => chunks.push(Buffer.from(new Int32Array(v).buffer));
const floats = (...v) => chunks.push(Buffer.from(new Float32Array(v).buffer));
ints(0x4d554d39, images.length);
for (const image of images) {
  const ratio = Math.min(1, 1536 / Math.max(image.width, image.height));
  const canvas = createCanvas(
    Math.round(image.width * ratio),
    Math.round(image.height * ratio),
  );
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toBuffer("image/png");
  ints(data.length);
  chunks.push(data);
}

const byte = (x) => Math.min(255, Math.max(0, Math.round(x * 255)));
const pos = new T.Vector3(),
  normal = new T.Vector3(),
  uv = new T.Vector2();
const instance = new T.Matrix4(),
  transform = new T.Matrix4(),
  matrix = new T.Matrix3();
const tint = new T.Color(),
  color = new T.Color();
ints(...detail);
ints(trees.size);
for (const data of trees.values()) floats(...data);
ints(layout.lights.length);
for (const [x, y, z, r, red, green, blue] of layout.lights) {
  floats(-z * 100, x * 100, y * 100, r * 100, red, green, blue);
}
// One texel per vertex per pose, including all eight stride keys.
for (const id of ["a46bc9", "acf520"]) {
  const data = readFileSync(root + "/crowd/" + id + ".bin");
  const count = data.readUInt32LE(),
    indices = data.readUInt32LE(4);
  if (count > 128 * 128) throw Error("Resident animation texture too small");
  const frames = new Float32Array(
    data.buffer,
    data.byteOffset + 8 + indices * 2 + count * 8,
    count * 3 * 12,
  );
  const samples = new Float32Array(128 * 128 * 12 * 4);
  for (let frame = 0; frame < 12; frame++) {
    for (let i = 0; i < count; i++) {
      const input = (frame * count + i) * 3;
      const output = (frame * 128 * 128 + i) * 4;
      samples[output] = frames[input];
      samples[output + 1] = frames[input + 1];
      samples[output + 2] = frames[input + 2];
    }
  }
  chunks.push(Buffer.from(samples.buffer));
}
for (const [slot, list] of instances.entries()) {
  ints(images.indexOf(poses[slot].material.map.image), list.length);
  for (const person of list) floats(...person);
}
ints(bridge.traffic.length);
for (const [i, car] of bridge.traffic.entries()) {
  ints(1 + (i % 3));
  floats(
    -car.lane.z * 100,
    car.root.position.x * 100,
    car.lane.dir * car.cruise * 100,
  );
}
ints(meshes.length);
for (const o of meshes) {
  const g = o.geometry,
    m = o.material,
    map = m.map;
  const kind = finish(o);
  if (!g.attributes.normal) g.computeVertexNormals();
  const a = g.attributes,
    count = a.position.count,
    n = o.isInstancedMesh ? o.count : 1;
  const size = g.index?.count ?? count;
  const vertices = Buffer.alloc(count * n * 28),
    indices = Buffer.alloc(size * n * 4);
  map?.updateMatrix();
  for (let j = 0; j < n; j++) {
    if (o.isInstancedMesh) o.getMatrixAt(j, instance);
    else instance.identity();
    transform.multiplyMatrices(o.matrixWorld, instance);
    matrix.getNormalMatrix(transform);
    tint.setRGB(1, 1, 1);
    if (o.instanceColor) o.getColorAt(j, tint);
    if (m.color) tint.multiply(m.color);
    for (let i = 0; i < count; i++) {
      pos.fromBufferAttribute(a.position, i).applyMatrix4(transform);
      if (kind === 12) pos.y *= 0.13;
      normal.fromBufferAttribute(a.normal, i).applyNormalMatrix(matrix);
      color.copy(tint);
      if (a.color && m.vertexColors) {
        color.r *= a.color.getX(i);
        color.g *= a.color.getY(i);
        color.b *= a.color.getZ(i);
      }
      if (map && a.uv) {
        uv.fromBufferAttribute(a.uv, i).applyMatrix3(map.matrix);
        if (map.flipY) uv.y = 1 - uv.y;
      } else uv.set(0, 0);
      const k = (j * count + i) * 28;
      vertices.writeFloatLE(-pos.z * 100, k);
      vertices.writeFloatLE(pos.x * 100, k + 4);
      vertices.writeFloatLE(pos.y * 100, k + 8);
      vertices.writeFloatLE(uv.x, k + 12);
      vertices.writeFloatLE(uv.y, k + 16);
      vertices[k + 20] = byte(0.5 - 0.5 * normal.z);
      vertices[k + 21] = byte(0.5 + 0.5 * normal.x);
      vertices[k + 22] = byte(0.5 + 0.5 * normal.y);
      vertices[k + 24] = byte(color.r);
      vertices[k + 25] = byte(color.g);
      vertices[k + 26] = byte(color.b);
      // Coachwork keeps its metalness and roughness in the spare byte and
      // alpha. Resident meshes have a separate native format.
      if (a.finish) {
        vertices[k + 23] = byte(a.finish.getX(i));
        vertices[k + 27] = byte(a.finish.getY(i));
      } else {
        vertices[k + 27] = 255;
      }
    }
    for (let i = 0; i < size; i++)
      indices.writeUInt32LE(
        j * count + (g.index ? g.index.getX(i) : i),
        4 * (j * size + i),
      );
  }
  ints(
    images.indexOf(map?.image),
    count * n,
    size * n,
    kind !== 12 && (o.castShadow || o.userData.traffic) ? 1 : 0,
    o.userData.traffic ?? 0,
  );
  const emission = m.emissive
    ? Math.max(...m.emissive.toArray()) * m.emissiveIntensity
    : 0;
  floats(
    kind === 7 ? 12 : Math.min(3, emission),
    Math.min(1, m.roughness ?? 0.75),
    kind === 11 ? 0.08 : kind === 13 ? 0.24 : (m.metalness ?? 0),
    kind,
  );
  chunks.push(vertices, indices);
}

// Sample the original gameplay queries, including all four waterfront entrances.
// Preserve a 25 cm grid and centimetre heights, with -32768 for blocked cells.
const coast = waterfront(sites, {
  height: groundHeight,
  clear: (p, r) => canMove(p, r) && !solidAt(p.x, p.z, r, p.y),
});
const radius = 0.28,
  width = 4313,
  height = 2113;
const grid = new Int16Array(width * height).fill(-32768);
for (let row = 0; row < height; row++) {
  const z = row / 4 - 264;
  const start = Math.abs(z) <= 11 ? 0 : (850 + (z > 0 ? -80 : -126)) * 4;
  for (let col = start; col < width; col++) {
    const x = col / 4 - 850;
    const y = coast.height(x, z, radius);
    if (!Number.isFinite(y) || !coast.clear({ x, y, z }, radius)) continue;
    const obstacle =
      x > 0 &&
      parked.find(
        ([name, cx, cz]) =>
          Math.abs(x - cx) <
            (name === "best" ? 1.55 : name === "auto" ? 1 : 1.17) &&
          Math.abs(z - cz) <
            (name === "best" ? 4.4 : name === "auto" ? 1.65 : 2.44),
      );
    if (obstacle) {
      const name = obstacle[0];
      // Preserve the roof height for the camera without opening a walking path.
      grid[row * width + col] =
        -32000 +
        (name === "best"
          ? 340
          : name === "auto" || name === "models/omni"
            ? 205
            : 161);
      continue;
    }
    grid[row * width + col] = Math.round(y * 100);
  }
}
ints(width, height);
chunks.push(Buffer.from(grid.buffer));
const locations = [
  { x: 76.74, z: 31, yaw: 0.518 },
  sites.chowpatty.spawn,
  { x: -240, z: 4.48, yaw: Math.PI / 2 },
  sites.gateway.spawn,
];
// Prove that keyboard travel is optional. Flood-fill using the pawn's step limit.
const reachable = new Uint8Array(grid.length),
  queue = new Int32Array(grid.length);
const cell = (x, z) =>
  Math.round((z + 264) * 4) * width + Math.round((x + 850) * 4);
let head = 0,
  tail = 1;
queue[0] = cell(locations[0].x, locations[0].z);
reachable[queue[0]] = 1;
const neighbours = [1, -1, width, -width];
while (head < tail) {
  const p = queue[head++];
  for (const d of neighbours) {
    const next = p + d;
    if (
      next < 0 ||
      next >= grid.length ||
      reachable[next] ||
      grid[next] < -31000 ||
      Math.abs(grid[p] - grid[next]) > 31
    )
      continue;
    reachable[next] = 1;
    queue[tail++] = next;
  }
}
console.log("Connected walkable cells", tail);
for (const { x, z, yaw } of locations) {
  const floor = grid[cell(x, z)];
  if (floor === -32768 || !reachable[cell(x, z)])
    throw Error("Unreachable arrival at " + x + "," + z);
  floats(-z * 100, x * 100, floor, (-yaw * 180) / Math.PI);
}
const city = Buffer.concat(chunks);
writeFileSync(out + "Mumbai.tmp", city);
renameSync(out + "Mumbai.tmp", out + "Mumbai.bin");
console.log("Mumbai baked", city.length, "bytes");
