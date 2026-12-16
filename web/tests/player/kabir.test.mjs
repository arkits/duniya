// Contract checks for public/kabir.glb (see scripts/kabir.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadImage } from "@napi-rs/canvas";
import { readFileSync, statSync } from "node:fs";

const FILE = new URL("../../public/kabir.glb", import.meta.url);
function readGlb() {
  const buf = readFileSync(FILE);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "glTF magic");
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString("utf8"));
  const binStart = 20 + len + 8;
  return { json, bin: buf.subarray(binStart) };
}
const { json, bin } = readGlb();

function floats(index, components) {
  const a = json.accessors[index];
  assert.equal(a.componentType, 5126);
  const view = json.bufferViews[a.bufferView];
  const offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = view.byteStride ?? components * 4;
  return (i, c) => bin.readFloatLE(offset + i * stride + c * 4);
}

test("the shirt follows the abdomen and the sleeve sits below the shoulder ridge", () => {
  const { attributes } = json.meshes.find((m) => m.name === "Kabir_Cloth")
    .primitives[0];
  const position = floats(attributes.POSITION, 3);
  let waist = 0,
    chest = 0,
    shoulder = 0;
  for (let i = 0; i < json.accessors[attributes.POSITION].count; i++) {
    const x = Math.abs(position(i, 0)),
      y = position(i, 1),
      z = position(i, 2);
    // Sample the exposed shirt inside the jacket opening, away from the strap.
    if (x < 0.04 && y > 1.04 && y < 1.11) waist = Math.max(waist, z);
    if (x < 0.04 && y > 1.28 && y < 1.35) chest = Math.max(chest, z);
    // Check the inner join, clear of the rounded outer deltoid.
    if (x > 0.13 && x < 0.15) shoulder = Math.max(shoulder, y);
  }
  assert.ok(
    chest > 0.11 && waist > 0.9 * chest,
    `waist ${waist}, chest ${chest}`,
  );
  assert.ok(shoulder > 1.44 && shoulder < 1.48, `shoulder height ${shoulder}`);
});

test("both cheeks have texture coverage from the cheekbone back past the ear", () => {
  const { attributes } = json.meshes.find((m) => m.name === "Kabir_Skin")
    .primitives[0];
  const position = floats(attributes.POSITION, 3);
  const uv = floats(attributes.TEXCOORD_0, 2);
  for (const side of [-1, 1]) {
    const columns = [];
    for (let i = 0; i < json.accessors[attributes.POSITION].count; i++) {
      const x = side * position(i, 0),
        y = position(i, 1),
        z = position(i, 2);
      // Check only the upper atlas where the continuous head island lives.
      if (
        y > 1.62 &&
        y < 1.64 &&
        x > 0.05 &&
        z > -0.04 &&
        z < 0.066 &&
        uv(i, 1) < 0.43
      )
        columns.push(uv(i, 0));
    }
    // A frontal projection collapses this entire arc into a narrow streak.
    const span = Math.max(...columns) - Math.min(...columns);
    assert.ok(
      span > 0.05,
      `side ${side} covers only ${span} of the atlas width`,
    );
  }
});

test("file size and no compressed extensions", () => {
  assert.ok(statSync(FILE).size <= 15 * 1024 * 1024);
  const ext = json.extensionsUsed || [];
  for (const e of [
    "KHR_draco_mesh_compression",
    "KHR_texture_basisu",
    "EXT_meshopt_compression",
  ])
    assert.ok(!ext.includes(e), e);
});

test("one skin with plain Mixamo bone names", () => {
  assert.equal(json.skins.length, 1);
  const names = new Set(json.skins[0].joints.map((j) => json.nodes[j].name));
  const required = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"];
  for (const s of ["Left", "Right"])
    required.push(
      ...[
        "Shoulder",
        "Arm",
        "ForeArm",
        "Hand",
        "UpLeg",
        "Leg",
        "Foot",
        "ToeBase",
        "HandThumb1",
        "HandIndex1",
      ].map((n) => s + n),
    );
  for (const n of required) assert.ok(names.has(n), n);
  for (const n of names) assert.ok(!/[_:]\d+$|mixamorig/.test(n), n);
});

test("budget: <= 6 materials, <= 70k triangles, textures <= 2048", async () => {
  assert.ok(json.materials.length <= 6);
  let tris = 0;
  for (const m of json.meshes)
    for (const p of m.primitives) tris += json.accessors[p.indices].count / 3;
  assert.ok(tris <= 70000, `tris ${tris}`);
  for (const img of json.images) {
    const v = json.bufferViews[img.bufferView];
    const { width, height } = await loadImage(
      bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength),
    );
    assert.ok(
      width <= 2048 && height <= 2048,
      `${img.name} ${width}x${height}`,
    );
  }
});

test("Y-up, feet at 0, ~1.78 m tall (bind-pose bounds)", () => {
  let minY = Infinity,
    maxY = -Infinity;
  for (const m of json.meshes)
    for (const p of m.primitives) {
      const a = json.accessors[p.attributes.POSITION];
      minY = Math.min(minY, a.min[1]);
      maxY = Math.max(maxY, a.max[1]);
    }
  assert.ok(Math.abs(minY) < 0.01, `minY ${minY}`);
  assert.ok(maxY > 1.76 && maxY < 1.81, `maxY ${maxY}`);
});

test("Kabir exports opaque locks separately from the beard and eyelashes", () => {
  const locks = json.meshes.find((m) => m.name === "Kabir_Strands")
    .primitives[0];
  const material = json.materials[locks.material];
  assert.equal(material.alphaMode ?? "OPAQUE", "OPAQUE");
  assert.equal(material.alphaCutoff, undefined);
  assert.ok(
    json.accessors[locks.indices].count / 3 > 12000,
    "missing swept locks",
  );
  // Locks need to clear the skin at the back of the neck and reach down
  // towards the collar, including when the head turns.
  const vertex = floats(locks.attributes.POSITION, 3);
  let nape = 0;
  for (let i = 0; i < json.accessors[locks.attributes.POSITION].count; i++)
    if (vertex(i, 1) < 1.575 && vertex(i, 2) < -0.064) nape++;
  assert.ok(nape > 20, "missing hair over the nape");
  const faceHair = json.meshes.find((m) => m.name === "Kabir_Hair")
    .primitives[0];
  const position = json.accessors[faceHair.attributes.POSITION];
  assert.ok(position.min[1] < 1.55 && position.max[1] < 1.67);
  assert.ok(
    json.accessors[faceHair.indices].count / 3 > 5000,
    "missing modeled stubble",
  );
});

test("Kabir exports opaque facial hair, open eyes and embedded texture data", () => {
  const hair = json.materials.find((m) => m.name === "Kabir_Hair");
  assert.equal(hair.alphaMode ?? "OPAQUE", "OPAQUE");
  for (const name of ["Kabir_Skin", "Kabir_Hair"]) {
    const mesh = json.meshes.find((m) => m.name === name);
    const index = mesh.extras.targetNames.indexOf("blink");
    assert.ok(index >= 0);
    assert.equal(mesh.weights[index], 0);
    assert.ok(mesh.primitives[0].targets[index].POSITION != null);
  }
  assert.equal(json.images.length, 1);
  assert.ok(json.images[0].bufferView != null);
  for (const m of json.materials) {
    const { index } = m.pbrMetallicRoughness.baseColorTexture,
      texture = json.textures[index];
    assert.equal(
      texture.source ?? texture.extensions.EXT_texture_webp.source,
      0,
    );
  }
});
