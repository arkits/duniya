// Convert each of Duniya's shared crowd meshes once. Keep the authored
// vertex order, garment mask and a lookup into the shared animation texture.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as T from "three";

const out = new URL("../Saved/Residents/", import.meta.url);
mkdirSync(out, { recursive: true });
const words = (...nums) => Buffer.from(new Uint32Array(nums).buffer);
for (const [model, id] of ["a46bc9", "acf520"].entries()) {
  const data = readFileSync(
    new URL("../../web/public/crowd/" + id + ".bin", import.meta.url),
  );
  const count = data.readUInt32LE(),
    numIndices = data.readUInt32LE(4);
  const index = new Uint16Array(data.buffer, data.byteOffset + 8, numIndices);
  const offset = data.byteOffset + 8 + numIndices * 2;
  const uv = new Float32Array(data.buffer, offset, count * 2);
  const frame = (i) =>
    new Float32Array(data.buffer, offset + count * (8 + i * 12), count * 3);
  const rest = frame(0);
  for (let pose = 0; pose < 5; ++pose) {
    const name = "Resident" + (model * 5 + pose);
    const positions = frame(pose);
    const g = new T.BufferGeometry();
    g.setIndex(new T.BufferAttribute(index, 1));
    g.setAttribute("position", new T.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    g.computeBoundingBox();
    const buffers = [],
      accessors = [],
      bufferViews = [];
    let size = 0;
    function add(arr, components, bounds = {}) {
      const bytes = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
      bufferViews.push({
        buffer: 0,
        byteOffset: size,
        byteLength: bytes.length,
      });
      buffers.push(bytes);
      size += bytes.length;
      if (size % 4) {
        buffers.push(Buffer.alloc(4 - (size % 4)));
        size += 4 - (size % 4);
      }
      return (
        accessors.push({
          bufferView: bufferViews.length - 1,
          componentType: components === 1 ? 5123 : 5126,
          type: ["", "SCALAR", "VEC2", "VEC3"][components],
          count: arr.length / components,
          ...bounds,
        }) - 1
      );
    }
    const attributes = {
      POSITION: add(positions, 3, {
        min: g.boundingBox.min.toArray(),
        max: g.boundingBox.max.toArray(),
      }),
      NORMAL: add(g.attributes.normal.array, 3),
      TEXCOORD_0: add(uv, 2),
    };
    const channels = Array.from(
      { length: 3 },
      () => new Float32Array(count * 2),
    );
    for (let i = 0; i < count; i++) {
      const y = rest[3 * i + 1];
      const mask =
        T.MathUtils.smoothstep(y, 0.77, 0.93) *
        (1 -
          T.MathUtils.smoothstep(y, model ? 1.34 : 1.48, model ? 1.44 : 1.57));
      // Keep UV1 free for the editor's lightmap generator. UV2 looks up
      // a texel centre in the 128 x 128 block for each stride key.
      const values = [
        uv[2 * i],
        uv[2 * i + 1],
        ((i % 128) + 0.5) / 128,
        (Math.floor(i / 128) + 0.5) / 128,
        mask,
        y,
      ];
      values.forEach((v, j) => (channels[j >> 1][2 * i + (j % 2)] = v));
    }
    channels.forEach((a, i) => (attributes["TEXCOORD_" + (i + 1)] = add(a, 2)));
    const indices = add(index, 1);
    const json = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name, mesh: 0 }],
      meshes: [{ name, primitives: [{ attributes, indices }] }],
      buffers: [{ byteLength: size }],
      bufferViews,
      accessors,
    };
    const str = JSON.stringify(json);
    const text = Buffer.from(str.padEnd(Math.ceil(str.length / 4) * 4));
    writeFileSync(
      new URL(name + ".glb", out),
      Buffer.concat([
        words(0x46546c67, 2, 28 + text.length + size, text.length, 0x4e4f534a),
        text,
        words(size, 0x004e4942),
        ...buffers,
      ]),
    );
  }
}
