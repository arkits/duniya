import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });

// glTF duplicates vertices at UV seams. Reconnect matching positions before
// checking which joints deform the same continuous piece of fabric or skin.
function surfaces({ geometry, skeleton }) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const parent = new Int32Array(position.count);
  const positions = new Map();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].join();
    if (!positions.has(key)) positions.set(key, i);
    parent[i] = positions.get(key);
  }
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const a = root(index[i]);
    parent[root(index[i + 1])] = a;
    parent[root(index[i + 2])] = a;
  }
  const bones = new Map();
  for (let i = 0; i < position.count; i++) {
    const id = root(i);
    if (!bones.has(id)) bones.set(id, new Set());
    for (let j = 0; j < 4; j++) {
      if (skinWeight.getComponent(i, j) > 0.5)
        bones.get(id).add(skeleton.bones[skinIndex.getComponent(i, j)].name);
    }
  }
  return [...bones.values()];
}

for (const name of ["Kabir", "Mira"]) {
  test(
    name + " has connected sleeves, trouser legs and articulated hands",
    async () => {
      const file = new URL(
        "../../public/" + name.toLowerCase() + ".glb",
        import.meta.url,
      );
      const data = await readFile(file);
      const { scene } = await new GLTFLoader().parseAsync(
        new Uint8Array(data).buffer,
        "",
      );
      const pieces = (part) =>
        surfaces(scene.getObjectByName(name + "_" + part));
      function connected(parts, joints) {
        assert.ok(
          parts.some((part) => joints.every((joint) => part.has(joint))),
          joints.join(", "),
        );
      }
      connected(pieces("Cloth"), ["LeftArm", "Spine2", "RightArm"]);
      connected(pieces("Denim"), ["LeftLeg", "Hips", "RightLeg"]);
      const skin = pieces("Skin");
      for (const side of ["Left", "Right"])
        connected(skin, [
          side + "ForeArm",
          side + "Hand",
          ...["Thumb", "Index", "Middle", "Ring", "Pinky"].map(
            (finger) => side + "Hand" + finger + "3",
          ),
        ]);
    },
  );
}
