// Bake four branch tips in one cutout texture. The meshes supply the colour.
// Run with node scripts/tree-texture.mjs from web/.
//
//   0 broad leaves on a branch, about 2 m of it: rain tree, mango, ficus
//   1 desi badam rosettes, whose leaves are as long as a hand
//   2 feathery leaflets: gulmohar, tamarind
//   3 blossom
//
// Leaves are laid from the back of the spray to the front. The ones behind are
// darker and those in front throw a soft shadow on them, so that a flat card
// reads as a tuft with some depth to it.
import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const SIZE = 1024,
  TILE = SIZE / 2;
let seed = 726;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const range = (lo, hi) => lo + (hi - lo) * random();
const grey = (v, warm = 0) => {
  const k = Math.max(0, Math.min(255, v));
  return `rgb(${k + warm},${k},${k - warm})`;
};

/** One leaf from its stalk at (x, y), `tone` 0 at the back to 1 in front. */
function leaf(c, x, y, angle, length, width, tone, tip = 0.55) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  // Tilted towards the eye or away from it.
  c.scale(width * range(0.55, 1), length * range(0.72, 1));
  const light = 58 + 118 * tone + range(-16, 26),
    sheen = random() < 0.22 ? 42 * tone : 0;
  c.shadowColor = "rgba(0,0,0,.55)";
  c.shadowBlur = length * 0.16;
  c.shadowOffsetY = length * 0.07;
  for (const side of [-1, 1]) {
    // The two halves fold along the rib, so one of them catches more sky.
    const fold = side * 15,
      g = c.createLinearGradient(0, 0, side * 0.5, -1);
    g.addColorStop(0, grey(light * 0.62));
    g.addColorStop(0.45, grey(light + fold));
    g.addColorStop(0.8, grey(light + fold + 14 + sheen));
    g.addColorStop(1, grey(light * 0.86 + sheen));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(side * 0.44, -0.12, side * 0.7, -tip - 0.1, 0, -1);
    c.lineTo(0, 0);
    c.fill();
    c.shadowColor = "transparent";
  }
  if (length > 22) {
    c.strokeStyle = `rgba(255,255,240,${0.1 + 0.2 * tone})`;
    c.lineWidth = 0.05;
    c.beginPath();
    c.moveTo(0, -0.03);
    c.lineTo(0, -0.93);
    c.stroke();
  }
  if (length > 70) {
    c.lineWidth = 0.014;
    for (let j = 1; j < 9; j++)
      for (const side of [-1, 1]) {
        const t = j / 10;
        c.beginPath();
        c.moveTo(0, -t);
        c.quadraticCurveTo(side * 0.2, -t - 0.04, side * 0.36, -t - 0.13);
        c.stroke();
      }
  }
  c.restore();
}

function twig(c, points, width) {
  c.strokeStyle = "#5d5346";
  c.lineCap = c.lineJoin = "round";
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(...points[0]);
  for (const p of points.slice(1)) c.lineTo(...p);
  c.stroke();
}

/** Side shoots along a branch from (0, 0) up to about -470, as polylines. */
function shoots(count, spread, reach, layer) {
  const list = [];
  for (let i = 0; i < count; i++) {
    // Staggered, so that the layers fill each other's gaps.
    const t = (i + 0.2 + 0.3 * layer) / count,
      side = (i + layer) % 2 ? 1 : -1,
      from = [Math.sin(t * 5) * 7, -30 - 325 * t],
      length = reach * (0.62 + 0.55 * Math.sin(Math.PI * (0.2 + 0.72 * t))),
      points = [from];
    let angle = side * spread * (1.12 - 0.62 * t) + range(-0.16, 0.16),
      [x, y] = from;
    for (let k = 0; k < 6; k++) {
      x += (Math.sin(angle) * length) / 6;
      y -= (Math.cos(angle) * length) / 6;
      angle -= side * 0.07;
      points.push([x, y]);
    }
    list.push(points);
  }
  list.push([
    [0, -310],
    [5, -370],
    [-3, -430],
  ]);
  return list;
}
const along = (points, t) => {
  const at = t * (points.length - 1),
    i = Math.min(points.length - 2, Math.floor(at)),
    [a, b] = [points[i], points[i + 1]];
  return [
    a[0] + (b[0] - a[0]) * (at - i),
    a[1] + (b[1] - a[1]) * (at - i),
    Math.atan2(b[0] - a[0], a[1] - b[1]),
  ];
};

function broad(c) {
  for (const depth of [0, 1, 2]) {
    const tone = [0.08, 0.45, 0.9][depth];
    c.save();
    c.scale(1 - 0.05 * depth, 1 - 0.03 * depth);
    const all = shoots(10, 1.2, 205, depth);
    twig(
      c,
      [
        [0, 0],
        [9, -120],
        [-6, -240],
        [4, -400],
      ],
      6 - depth,
    );
    for (const shoot of all) {
      twig(c, shoot, 2.6);
      for (let k = 0; k < 17; k++) {
        const [x, y, way] = along(shoot, 0.1 + 0.9 * (k / 16));
        if (random() < 0.13 + 0.1 * depth) continue;
        leaf(
          c,
          x,
          y,
          way + (k % 2 ? 1 : -1) * range(0.35, 1.25),
          range(33, 53),
          range(21, 30),
          tone + range(-0.12, 0.12),
        );
      }
    }
    c.restore();
  }
}

function feathery(c) {
  for (const depth of [0, 1, 2]) {
    const tone = [0.1, 0.46, 0.88][depth];
    twig(
      c,
      [
        [0, 0],
        [-7, -150],
        [5, -290],
        [0, -400],
      ],
      5 - depth,
    );
    for (const shoot of shoots(10, 1.25, 205, depth)) {
      twig(c, shoot, 2);
      const pairs = 13;
      for (let i = 1; i <= pairs; i++)
        for (const side of [-1, 1]) {
          // Each leaf is divided once more into rows of small leaflets.
          const [x, y, way] = along(shoot, i / pairs),
            turn = way + side * range(0.75, 1.15),
            long = 40 * Math.sin(Math.PI * (0.22 + (0.62 * i) / pairs));
          for (let k = 1; k <= 5; k++)
            for (const s of [-1, 1])
              if (random() > 0.14)
                leaf(
                  c,
                  x + (Math.sin(turn) * long * k) / 5,
                  y - (Math.cos(turn) * long * k) / 5,
                  turn + s * range(0.7, 1.2),
                  range(11, 17),
                  range(6, 8.5),
                  tone + range(-0.14, 0.14),
                );
        }
    }
  }
}

function badam(c) {
  const whorls = [
    [-118, -176, 0.12],
    [112, -150, 0.18],
    [-52, -322, 0.42],
    [96, -300, 0.5],
    [6, -218, 0.78],
    [10, -388, 0.92],
  ];
  for (const [x, y, tone] of whorls) {
    twig(
      c,
      [
        [0, 0],
        [x * 0.3, y * 0.55],
        [x, y],
      ],
      6,
    );
    const turn = random() * 6;
    for (const ring of [0, 1])
      for (let i = 0; i < 8 - ring * 2; i++)
        leaf(
          c,
          x,
          y,
          turn + ring * 0.4 + (i * 6.283) / (8 - ring * 2) + range(-0.14, 0.14),
          range(92, 126) * (1 - 0.26 * ring),
          range(66, 84) * (1 - 0.2 * ring),
          tone + 0.16 * ring + range(-0.1, 0.06),
          0.72,
        );
  }
}

function blossom(c) {
  twig(
    c,
    [
      [0, 0],
      [5, -120],
      [-4, -300],
    ],
    5,
  );
  const heads = [];
  for (let i = 0; i < 118; i++) {
    const a = random() * 6.283,
      r = Math.sqrt(random());
    heads.push([Math.cos(a) * r * 196, -262 + Math.sin(a) * r * 180, i / 118]);
  }
  for (const [x, y] of heads.slice(0, 26))
    twig(
      c,
      [
        [0, -90],
        [x, y],
      ],
      2,
    );
  for (const [x, y, tone] of heads) {
    const r = range(17, 29),
      turn = random() * 6;
    for (let k = 0; k < 5; k++)
      leaf(
        c,
        x,
        y,
        turn + k * 1.257 + range(-0.2, 0.2),
        r * range(0.85, 1.15),
        r * range(0.95, 1.25),
        0.3 + 0.75 * tone,
        0.8,
      );
    c.fillStyle = grey(205, 24);
    c.beginPath();
    c.arc(x, y, r * 0.15, 0, 6.283);
    c.fill();
  }
}

const rgba = new Uint8Array(SIZE * SIZE * 4);
for (const [tile, draw] of [broad, badam, feathery, blossom].entries()) {
  const canvas = createCanvas(TILE, TILE),
    c = canvas.getContext("2d");
  c.translate(TILE / 2, TILE - 3);
  draw(c);
  const { data } = c.getImageData(0, 0, TILE, TILE);
  let sum = 0,
    weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += data[i + 1] * data[i + 3];
    weight += data[i + 3];
  }
  // Under the cutout lies the average leaf rather than black, which would
  // creep into every edge as the picture is scaled down.
  const mean = sum / weight;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const from = (y * TILE + x) * 4,
        to =
          ((y + Math.floor(tile / 2) * TILE) * SIZE + x + (tile % 2) * TILE) *
          4,
        // Shadows on nothing are no leaf, and tiles must not touch.
        rim = Math.min(x, y, TILE - 1 - x) < 3,
        a = rim ? 0 : Math.max(0, (data[from + 3] - 150) / 105) * 255;
      for (let n = 0; n < 3; n++) rgba[to + n] = a ? data[from + n] : mean;
      rgba[to + 3] = a;
    }
  let solid = 0;
  for (let i = 3; i < data.length; i += 4) solid += data[i] > 190;
  console.log("tile", tile, "covers", (solid / TILE / TILE).toFixed(2));
}

/** A canvas would forget the colour of what is clear, so write the PNG here. */
function png(pixels, size) {
  const chunk = (name, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length);
    out.write(name, 4, "latin1");
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size);
  head.writeUInt32BE(size, 4);
  head.set([8, 6], 8);
  const stride = size * 4,
    rows = Buffer.alloc((stride + 1) * size);
  // Each byte less the one a pixel before it, which packs far better.
  for (let y = 0; y < size; y++) {
    rows[y * (stride + 1)] = 1;
    for (let x = 0; x < stride; x++)
      rows[y * (stride + 1) + 1 + x] =
        pixels[y * stride + x] - (x < 4 ? 0 : pixels[y * stride + x - 4]);
  }
  return Buffer.concat([
    Buffer.from("\x89PNG\r\n\x1a\n", "latin1"),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
writeFileSync(
  new URL("../public/sprays.png", import.meta.url),
  png(rgba, SIZE),
);
