import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { retargetClip } from "../../web/src/player/retarget.js";

const input = (name) =>
  name === "kabir"
    ? new URL("./source/Kabir.glb", import.meta.url)
    : new URL("../../web/public/" + name + ".glb", import.meta.url);
const output = new URL("../Saved/Import/", import.meta.url);
mkdirSync(output, { recursive: true });

function read(name) {
  const b = readFileSync(input(name));
  const end = 20 + b.readUInt32LE(12);
  return { json: JSON.parse(b.subarray(20, end)), bin: b.subarray(end + 8) };
}

function glb(json, data) {
  const txt = Buffer.from(JSON.stringify(json));
  const padded = Buffer.alloc((txt.length + 3) & ~3, 32);
  txt.copy(padded);
  const words = (...values) => Buffer.from(new Uint32Array(values).buffer);
  return Buffer.concat([
    words(
      0x46546c67,
      2,
      28 + padded.length + data.length,
      padded.length,
      0x4e4f534a,
    ),
    padded,
    words(data.length, 0x004e4942),
    data,
  ]);
}

// Three needs only the skeleton and keyframes here. Preserve the original
// embedded textures in the file we pass to Unreal's Interchange importer.
async function rig({ json, bin }) {
  const copy = structuredClone(json);
  delete copy.textures;
  delete copy.images;
  copy.materials = copy.materials.map(() => ({}));
  const bytes = glb(copy, bin);
  return new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
}

// The Unreal materials and ribbon grooming below require the original UVs.
const original = read("kabir");
const [src, dst] = await Promise.all([rig(read("Xbot")), rig(original)]);
const { json, bin } = original;
// Fit the original rig in its T pose. Shape the body, clothes and strap
// together before skinning so the extra volume follows every animation.
function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
for (const mesh of json.meshes) {
  const attributes = mesh.primitives[0].attributes;
  function data(attr, dim) {
    const a = json.accessors[attributes[attr]],
      v = json.bufferViews[a.bufferView];
    if (a.componentType !== 5126 || v.byteStride)
      throw Error("Unexpected Kabir vertex layout");
    return new Float32Array(
      bin.buffer,
      bin.byteOffset + v.byteOffset + (a.byteOffset || 0),
      a.count * dim,
    );
  }
  const p = data("POSITION", 3),
    n = data("NORMAL", 3),
    uv = data("TEXCOORD_0", 2);
  const bounds = json.accessors[attributes.POSITION];
  const ribbon = mesh.name === "Kabir_Hair" ? p.slice() : null;
  bounds.min = [Infinity, Infinity, Infinity];
  bounds.max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < bounds.count; i++) {
    const j = i * 3,
      x = p[j],
      y = p[j + 1],
      z = p[j + 2],
      r = Math.abs(x);
    if (ribbon) {
      // Each ribbon runs from root to tip in six pairs. Leave the lash
      // geometry (a single UV at the bottom of the sheet) untouched.
      if (uv[i * 2 + 1] < 0.94) {
        const strand = Math.floor(i / 12),
          tip = (0.92 - uv[i * 2 + 1]) / 0.9;
        const lift = Math.sin(strand * 47.79) * 0.0037 * tip;
        const normal = [x * 1.24, (y - 1.657) * 0.89, z - 0.012];
        const len = Math.hypot(...normal);
        const width = 0.87 - tip * tip * 0.38;
        const other = (i ^ 1) * 3;
        for (let k = 0; k < 3; k++) {
          // Smoother highlight across adjacent locks and finer tapered tips.
          const delta = (ribbon[other + k] - ribbon[j + k]) * 0.5 * (1 - width);
          p[j + k] += delta + (normal[k] / len) * lift;
          n[j + k] = normal[k] / len;
        }
        p[j + 1] -= 0.007 * smooth(1.686, 1.79, y);
      }
    } else {
      const upper = smooth(1.01, 1.36, y) * (1 - smooth(1.42, 1.53, y));
      const trunk = (1 - smooth(0.164, 0.265, r)) * upper;
      const arm = smooth(0.17, 0.246, r) * (1 - smooth(0.56, 0.668, r));
      const sleeve = 0.078 + 0.071 * smooth(0.49, 0.56, r);
      p[j] += x * trunk * 0.081;
      p[j + 1] += (y - 1.402) * sleeve * arm;
      p[j + 2] += z * trunk * 0.069 + (z + 0.047) * sleeve * arm;
      if (mesh.name === "Kabir_Denim") {
        const thigh = smooth(0.39, 0.69, y) * (1 - smooth(0.79, 0.98, y));
        p[j] += (x - Math.sign(x) * 0.081) * 0.068 * thigh;
        p[j + 2] += z * 0.058 * thigh;
      }
      if (mesh.name === "Kabir_Leather" && y > 0.84 && r < 0.24 && z < 0) {
        const pouch = smooth(0.005, 0.103, -z) * (1 - smooth(1.055, 1.29, y));
        p[j] += pouch * (0.053 + 0.19 * (x + 0.085));
        p[j + 1] += pouch * (0.163 + 0.3 * (y - 0.975) + 0.138 * (x + 0.085));
        p[j + 2] -= 0.041 * pouch;
      }
    }
    for (let k = 0; k < 3; k++) {
      bounds.min[k] = Math.min(bounds.min[k], p[j + k]);
      bounds.max[k] = Math.max(bounds.max[k], p[j + k]);
    }
  }
}
const buffers = [bin];
let offset = bin.length;
function accessor(values, type) {
  const bytes = Buffer.from(
    values.buffer,
    values.byteOffset,
    values.byteLength,
  );
  const view =
    json.bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: bytes.length,
    }) - 1;
  offset += bytes.length;
  buffers.push(bytes);
  const times = type === "SCALAR";
  return (
    json.accessors.push({
      bufferView: view,
      componentType: 5126,
      type,
      count: values.length / (times ? 1 : type === "VEC3" ? 3 : 4),
      ...(times && { min: [values[0]], max: [values.at(-1)] }),
    }) - 1
  );
}

const clips = ["idle", "run", "walk"].map((name) =>
  retargetClip(
    src.animations.find((a) => a.name === name),
    src.scene,
    dst.scene,
  ),
);
json.animations = clips.map((clip) => {
  const { name } = clip;
  const samplers = [],
    channels = [];
  for (const track of clip.tracks) {
    const [bone, property] = track.name.split(".");
    const rotation = property === "quaternion";
    const node = json.nodes.findIndex((n) => n.name === bone);
    if (node < 0) throw Error(bone);
    channels.push({
      sampler: samplers.length,
      target: { node, path: rotation ? "rotation" : "translation" },
    });
    samplers.push({
      input: accessor(track.times, "SCALAR"),
      output: accessor(track.values, rotation ? "VEC4" : "VEC3"),
    });
  }
  if (channels.length < 20) throw Error("Missing Kabir tracks");
  console.log(name, channels.length, clip.duration);
  return { name, channels, samplers };
});
json.buffers[0].byteLength = offset;
writeFileSync(new URL("Kabir.glb", output), glb(json, Buffer.concat(buffers)));
