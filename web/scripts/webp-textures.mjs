// Re-encode the textures inside GLB files as WebP (EXT_texture_webp, which
// GLTFLoader reads by itself). PNG photographs shrink about sixfold. Geometry
// and everything else is copied byte for byte. Run it after exporting a model
// with a painted or photographed texture:
//
//   node scripts/webp-textures.mjs public/kabir.glb public/mira.glb
//
// Not worth it for small swatch palettes, which PNG already packs tightly.
import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const QUALITY = 92;
const EXT = "EXT_texture_webp";
const pad = (n) => (n + 3) & ~3;

async function convert(file) {
  const glb = readFileSync(file),
    jsonLength = glb.readUInt32LE(12),
    json = JSON.parse(glb.toString("utf8", 20, 20 + jsonLength)),
    bin = glb.subarray(28 + jsonLength);
  const replaced = new Map(); // bufferView -> webp bytes
  for (const image of json.images ?? []) {
    if (image.bufferView === undefined || image.mimeType === "image/webp")
      continue;
    const view = json.bufferViews[image.bufferView],
      at = view.byteOffset ?? 0,
      source = await loadImage(bin.subarray(at, at + view.byteLength)),
      canvas = createCanvas(source.width, source.height);
    canvas.getContext("2d").drawImage(source, 0, 0);
    const webp = await canvas.encode("webp", QUALITY);
    if (webp.length >= view.byteLength) continue;
    replaced.set(image.bufferView, webp);
    image.mimeType = "image/webp";
    const index = json.images.indexOf(image);
    for (const texture of json.textures)
      if (texture.source === index) {
        delete texture.source;
        texture.extensions = {
          ...texture.extensions,
          [EXT]: { source: index },
        };
      }
  }
  if (!replaced.size) return console.log(file + ": nothing to gain");
  for (const key of ["extensionsUsed", "extensionsRequired"])
    json[key] = [...new Set([...(json[key] ?? []), EXT])];

  const parts = [];
  let length = 0;
  for (const [i, view] of json.bufferViews.entries()) {
    const at = view.byteOffset ?? 0,
      data = replaced.get(i) ?? bin.subarray(at, at + view.byteLength);
    view.byteOffset = length;
    view.byteLength = data.length;
    parts.push(data, Buffer.alloc(pad(data.length) - data.length));
    length += pad(data.length);
  }
  json.buffers[0].byteLength = length;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([
    text,
    Buffer.alloc(pad(text.length) - text.length, 32),
  ]);
  const head = Buffer.alloc(20),
    binHead = Buffer.alloc(8);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write("JSON", 16);
  binHead.writeUInt32LE(length, 0);
  binHead.write("BIN\0", 4);
  writeFileSync(file, Buffer.concat([head, text, binHead, ...parts]));
  const mb = (n) => (n / 1e6).toFixed(2);
  console.log(
    `${file}: ${mb(glb.length)} -> ${mb(28 + text.length + length)} MB`,
  );
}

for (const file of process.argv.slice(2)) await convert(file);
