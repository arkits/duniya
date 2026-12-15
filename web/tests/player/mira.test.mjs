// Contract checks for public/mira.glb (built by scripts/mira.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const FILE = new URL("../../public/mira.glb", import.meta.url);
const buf = readFileSync(FILE);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const bin = buf.subarray(20 + jsonLen + 8);

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function floats(accIndex) {
  const acc = json.accessors[accIndex];
  const view = json.bufferViews[acc.bufferView];
  const n = COMPONENTS[acc.type];
  const stride = view.byteStride || n * 4;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const out = [];
  for (let i = 0; i < acc.count; i++)
    for (let k = 0; k < n; k++)
      out.push(bin.readFloatLE(base + i * stride + k * 4));
  return out;
}

test("glb container: magic, size budget, no compression extensions", () => {
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.ok(statSync(FILE).size <= 15 * 1024 * 1024, "GLB <= 15 MB");
  const used = json.extensionsUsed || [];
  for (const ext of [
    "KHR_draco_mesh_compression",
    "KHR_texture_basisu",
    "EXT_meshopt_compression",
  ])
    assert.ok(!used.includes(ext), `${ext} not used`);
});

test("one skinned character within triangle and material budgets", () => {
  assert.equal(json.skins.length, 1);
  let tris = 0;
  for (const mesh of json.meshes)
    for (const p of mesh.primitives) {
      assert.ok(
        p.attributes.JOINTS_0 !== undefined &&
          p.attributes.WEIGHTS_0 !== undefined,
        "skinned primitive",
      );
      tris += json.accessors[p.indices].count / 3;
    }
  assert.ok(tris <= 70000, `tris ${tris} <= 70k`);
  assert.ok(
    json.materials.length <= 7,
    `materials ${json.materials.length} <= 7`,
  );
});

test("Mixamo bone names without prefix", () => {
  const names = new Set(json.skins[0].joints.map((j) => json.nodes[j].name));
  const sides = ["Left", "Right"];
  const need = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"];
  for (const s of sides)
    for (const b of [
      "Shoulder",
      "Arm",
      "ForeArm",
      "Hand",
      "UpLeg",
      "Leg",
      "Foot",
      "ToeBase",
      "HandIndex1",
      "HandThumb1",
    ])
      need.push(s + b);
  for (const n of need) assert.ok(names.has(n), `bone ${n}`);
  for (const n of names)
    assert.ok(!n.includes("mixamorig") && !/_\d+$/.test(n), `clean name ${n}`);
});

test("braid and lashes are opaque, separate skinned meshes", () => {
  for (const name of ["Mira_Hair", "Mira_Strands"]) {
    const [p] = json.meshes.find((mesh) => mesh.name === name).primitives;
    const material = json.materials[p.material];
    assert.equal(material.name, name);
    assert.equal(material.alphaMode ?? "OPAQUE", "OPAQUE");
    const height = json.accessors[p.attributes.POSITION];
    if (name === "Mira_Strands") {
      assert.ok(height.min[1] < 1.26 && height.max[1] > 1.7, "braid to crown");
    } else {
      assert.ok(p.targets[0].POSITION != null, "blinking lashes");
    }
  }
});

test("textures are JPEG/PNG", () => {
  for (const img of json.images)
    assert.ok(
      ["image/jpeg", "image/webp"].includes(img.mimeType),
      img.mimeType,
    );
});

test("feet at y=0, about 1.72 m tall (bind pose)", () => {
  let minY = Infinity,
    maxY = -Infinity;
  for (const mesh of json.meshes)
    for (const p of mesh.primitives) {
      const acc = json.accessors[p.attributes.POSITION];
      minY = Math.min(minY, acc.min[1]);
      maxY = Math.max(maxY, acc.max[1]);
    }
  assert.ok(Math.abs(minY) < 0.005, `min y ${minY}`);
  assert.ok(Math.abs(maxY - minY - 1.72) < 0.02, `height ${maxY - minY}`);
});

test("T-pose rest facing +Z: arms along X, toes ahead of heels", () => {
  const skin = json.skins[0];
  const ibm = floats(skin.inverseBindMatrices);
  const pos = {};
  skin.joints.forEach((j, i) => {
    // inverse bind matrix of a rigid transform: world position = -R^T t
    const m = ibm.slice(i * 16, i * 16 + 16);
    const t = [m[12], m[13], m[14]];
    pos[json.nodes[j].name] = [0, 1, 2].map(
      (r) => -(m[r * 4] * t[0] + m[r * 4 + 1] * t[1] + m[r * 4 + 2] * t[2]),
    );
  });
  const arm = pos.LeftArm,
    hand = pos.LeftHand;
  assert.ok(hand[0] - arm[0] > 0.4, "left hand far out along +X");
  assert.ok(Math.abs(hand[1] - arm[1]) < 0.08, "arm horizontal");
  assert.ok(pos.LeftToeBase[2] > pos.LeftFoot[2], "toes toward +Z");
});
