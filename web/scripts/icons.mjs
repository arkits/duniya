// Draws the home screen icons from public/favicon.svg. Run it after changing
// the favicon:
//
//   node scripts/icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const BACKGROUND = "#102229"; // the favicon's own tile
const at = (path) => new URL("../public/" + path, import.meta.url);
const svg = readFileSync(at("favicon.svg"), "utf8");

// `scale` below 1 fills the square and shrinks the drawing, for systems that
// cut the icon to their own shape. Android may crop to the middle 80%.
async function icon(name, size, scale = 1) {
  const canvas = createCanvas(size, size),
    g = canvas.getContext("2d"),
    side = Math.round(size * scale),
    sized = svg.replace("<svg ", `<svg width="${side}" height="${side}" `);
  if (scale < 1) {
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, size, size);
  }
  const inset = (size - side) / 2;
  g.drawImage(await loadImage(Buffer.from(sized)), inset, inset, side, side);
  writeFileSync(at(`icons/${name}.png`), await canvas.encode("png"));
}

mkdirSync(at("icons"), { recursive: true });
await icon("icon-192", 192);
await icon("icon-512", 512);
await icon("maskable-512", 512, 0.7);
await icon("apple-touch-icon", 180, 0.86);
