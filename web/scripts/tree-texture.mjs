// Bake four branch tips in one cutout texture. The meshes supply the colour.
// Run with node web/scripts/tree-texture.mjs from the workspace.
import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const canvas = createCanvas(1024, 1024);
const c = canvas.getContext("2d");
let seed = 726;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const grey = (v) => `rgb(${v},${v},${v})`;

function stem(x, y, width) {
  c.strokeStyle = "#918673";
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(x, y);
  c.stroke();
}

function leaf(x, y, angle, length, width, broad = false) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(width, length);
  const value = 160 + random() * 75;
  for (const side of [-1, 1]) {
    const g = c.createLinearGradient(0, 0, 0, -1);
    g.addColorStop(0, grey(value * 0.56));
    g.addColorStop(0.7, grey(value + side * 17));
    g.addColorStop(1, grey(value * 0.9));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(side * 0.68, -0.24, side * 1.42, -0.94, 0, -1);
    c.fill();
    if (broad) {
      c.strokeStyle = "#ffffff38";
      c.lineWidth = 0.009;
      for (let j = 1; j <= 8; j++) {
        const t = j / 10;
        c.beginPath();
        c.moveTo(0, -t);
        c.quadraticCurveTo(side * 0.42, -t - 0.05, side * 0.67, -t - 0.16);
        c.stroke();
      }
    }
  }
  c.restore();
}

// A rib with paired leaflets. Gulmohar has much finer divisions than rain tree.
function compound(x, y, angle, length, pairs) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  stem(0, -length, 3);
  const step = length / pairs;
  for (let i = 0; i < pairs; i++) {
    for (const side of [-1, 1]) {
      const l = step * (1.6 + random() * 0.6) * (1 - 0.42 * (i / pairs) ** 3);
      leaf(
        0,
        -step * (i + random() * 0.42),
        side * (0.78 + random() * 0.62),
        l,
        step * 0.53,
      );
    }
  }
  c.restore();
}

for (const tile of [0, 1, 2, 3]) {
  c.save();
  c.translate(256 + (tile % 2) * 512, 508 + Math.floor(tile / 2) * 512);
  stem(0, -340, 6);
  if (tile === 1) {
    // Desi badam leaves grow in broad rosettes.
    for (let j = 0; j < 3; j++) {
      const x = [81, -89, 0][j],
        y = [-139, -210, -330][j];
      stem(x, y, 5);
      for (let i = 0; i < 8; i++)
        leaf(
          x,
          y,
          i * 0.785 + random() * 0.55,
          92 + random() * 54,
          33 + random() * 16,
          true,
        );
    }
  } else if (tile === 3) {
    for (let j = 0; j < 32; j++) {
      const x = (random() - 0.5) * 360,
        y = -130 - random() * 279 + Math.abs(x) * 0.39;
      c.save();
      c.translate(0, -95);
      stem(x, y + 95, 3);
      c.translate(x, y + 95);
      c.rotate(random() * 6);
      const r = 23 + 22 * random();
      for (let k = 0; k < 5; k++) leaf(0, 0, k * 1.257, r, r * 0.68);
      c.fillStyle = "#fffce4";
      c.beginPath();
      c.arc(0, 0, r * 0.28, 0, 2 * Math.PI);
      c.fill();
      c.restore();
    }
  } else {
    const pairs = tile ? 11 : 6;
    for (let i = 0; i < 6; i++)
      for (const side of [-1, 1])
        compound(
          0,
          -62 - 49 * i - random() * 22,
          side * (1.24 - i * 0.12 + random() * 0.26),
          209 - i * 7,
          pairs,
        );
    compound(0, -340, 0.06, 125, pairs);
  }
  c.restore();
}
writeFileSync(
  new URL("../public/sprays.png", import.meta.url),
  canvas.toBuffer("image/png"),
);
