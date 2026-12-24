// Write the game's copies of the painted and photographed textures. The
// full-quality originals are in scripts/source/textures, under the same paths
// as in public/. They are not deployed. Run from web/ after changing one:
//
//   node scripts/compress-jpegs.mjs                  all of them
//   node scripts/compress-jpegs.mjs shops/chai.jpg   just these
//
// Always starts from the original, so running it again loses nothing more.
import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const QUALITY = 85; // about 35 dB from the original, at half the size
const from = new URL("./source/textures/", import.meta.url);
const to = new URL("../public/", import.meta.url);

const names = process.argv.slice(2);
if (!names.length)
  // mumbai/facades.mjs packs those of the open city.
  names.push(...globSync("**/*.jpg", { cwd: from, exclude: ["facades/**"] }));
let before = 0,
  after = 0;
for (const name of names.sort()) {
  const original = readFileSync(new URL(name, from)),
    image = await loadImage(original),
    canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  const small = await canvas.encode("jpeg", QUALITY);
  const out = new URL(name, to);
  mkdirSync(dirname(out.pathname), { recursive: true });
  writeFileSync(out, small);
  before += original.length;
  after += small.length;
  console.log(`${name}: ${original.length >> 10} -> ${small.length >> 10} KB`);
}
console.log(`${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB`);
