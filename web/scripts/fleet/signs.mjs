// Shared registration plates and hand-painted bodywork. Canvas coordinates
// run down from the top left and are baked into the glTF without a Y flip.
import { createCanvas } from "@napi-rs/canvas";
import * as T from "three";
const width = 2048,
  height = 1024;
const c = createCanvas(width, height).getContext("2d");
const rects = new Map();
const ink = "#121d33",
  gold = "#ffbd23",
  ivory = "#fff3cb",
  red = "#be2e1f",
  blue = "#0a6971";
function tile(key, x, y, w, h, bg, paint) {
  rects.set(key, [
    (x + 1) / width,
    (y + 1) / height,
    (w - 2) / width,
    (h - 2) / height,
  ]);
  c.save();
  c.translate(x, y);
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  paint(w, h);
  c.restore();
}
function border(w, h, color, d = 6, t = 4) {
  c.strokeStyle = color;
  c.lineWidth = t;
  c.strokeRect(d, d, w - d * 2, h - d * 2);
}
function text(str, x, y, size, w, color, shadow = false) {
  c.font = "900 " + size + "px Liberation Sans, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  if (shadow) {
    c.lineWidth = size * 0.08;
    c.strokeStyle = ink;
    c.strokeText(str, x + 3, y + 5, w);
  }
  c.fillStyle = color;
  c.fillText(str, x, y, w);
}
function flower(x, y, r) {
  c.save();
  c.translate(x, y);
  for (let i = 0; i < 10; i++) {
    c.rotate(Math.PI / 5);
    c.beginPath();
    c.ellipse(0, r * 0.58, r * 0.172, r * 0.43, 0, 0, Math.PI * 2);
    c.fillStyle = i % 2 ? ivory : gold;
    c.fill();
    c.strokeStyle = ink;
    c.lineWidth = 2;
    c.stroke();
  }
  c.beginPath();
  c.arc(0, 0, r * 0.27, 0, Math.PI * 2);
  c.fillStyle = red;
  c.fill();
  c.restore();
}
const numbers = [
  "MH 01 AB 1972",
  "MH 02 K 8043",
  "MH 03 BN 2525",
  "MH 04 JF 3672",
  "MH 01 CT 9431",
  "MH 12 QG 1210",
  "MH 43 AR 6805",
  "MH 02 BV 5971",
  "MH 01 MA 1300",
  "MH 04 GX 4021",
  "MH 03 KA 2730",
  "MH 14 DV 0575",
  "MH 02 BG 8716",
];
numbers.forEach((number, i) => {
  tile(
    "plate" + i,
    (i % 7) * 290,
    Math.floor(i / 7) * 128,
    290,
    128,
    i === 5 || i === 6 ? gold : "#edece3",
    (w, h) => {
      c.scale(w / 512, 1);
      border(512, h, "#141416", 6, 5);
      text(number, 269, 67, 83, 438, "#151414");
      c.fillStyle = "#243875";
      c.fillRect(12, 12, 33, 104);
      text("IND", 28, 86, 18, 29, ivory);
      text("✦", 28, 47, 31, 31, "#fff");
    },
  );
});
tile("distance", 1740, 128, 290, 128, ink, (w, h) => {
  border(w, h, gold);
  text("KEEP  DISTANCE", 145, 68, 72, 265, ivory);
});
for (const i of [0, 1]) {
  const bg = i ? red : blue,
    accent = i ? blue : red;
  tile("banner" + i, 0, 256 + i * 128, 1024, 128, bg, (w, h) => {
    border(w, h, gold, 6, 8);
    flower(68, 64, 45);
    flower(956, 64, 45);
    text(
      i ? "KONKAN   EXPRESS" : "PUNJAB   ROADWAYS",
      512,
      66,
      96,
      770,
      ivory,
      true,
    );
  });
  tile("horn" + i, 1024, 256 + i * 256, 1024, 256, accent, (w, h) => {
    border(w, h, ivory, 8, 8);
    border(w, h, gold, 22);
    flower(100, 126, 68);
    flower(924, 126, 68);
    text("HORN   OK   PLEASE", 512, 111, 119, 649, ivory, true);
    text(
      "★    A L L   I N D I A   P E R M I T    ★",
      512,
      194,
      42,
      675,
      gold,
      true,
    );
  });
  tile("panel" + i, 512 * i, 512, 512, 512, bg, (w, h) => {
    border(w, h, ink, 6, 12);
    border(w, h, gold, 19, 9);
    border(w, h, ivory, 32);
    for (const x of [72, 440]) for (const y of [72, 440]) flower(x, y, 33);
    c.save();
    c.translate(256, 256);
    c.rotate(Math.PI / 4);
    c.fillStyle = accent;
    c.fillRect(-149, -149, 298, 298);
    c.translate(-149, -149);
    border(298, 298, ivory, 6, 9);
    border(298, 298, gold, 18, 6);
    c.restore();
    flower(256, 256, 129);
  });
}
// Miniature sunset landscape alternating with the rosettes on the load bed.
tile("ghats", 1280, 768, 256, 256, gold, (w, h) => {
  c.fillStyle = ivory;
  c.beginPath();
  c.arc(153, 88, 46, 0, 2 * Math.PI);
  c.fill();
  function ridge(color, points) {
    c.beginPath();
    c.moveTo(0, h);
    for (const [x, y] of points) c.lineTo(x, y);
    c.lineTo(w, h);
    c.fillStyle = color;
    c.fill();
  }
  ridge(red, [
    [0, 110],
    [82, 56],
    [155, 145],
    [216, 80],
    [256, 84],
  ]);
  ridge(blue, [
    [0, 119],
    [49, 98],
    [144, 155],
    [217, 109],
    [256, 133],
  ]);
  c.fillStyle = "#6ebdb6";
  c.fillRect(0, 160, w, 96);
  for (let i = 0; i < 7; i++) {
    c.fillStyle = i % 2 ? gold : ivory;
    c.fillRect(133 + (i % 3) * 8, 164 + 8 * i, 34 - i * 2, 3);
  }
  ridge(ink, [
    [0, 159],
    [71, 178],
    [118, 202],
    [161, 216],
    [256, 166],
  ]);
  for (const [x, y] of [
    [53, 94],
    [78, 134],
    [207, 124],
  ]) {
    for (let k = 0; k < 3; k++) {
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(x, y + 15 * k);
      c.lineTo(x - 14 - 4 * k, y + 37 + 15 * k);
      c.lineTo(x + 14 + 4 * k, y + 37 + 15 * k);
      c.fill();
    }
    c.fillRect(x - 3, y + 61, 6, 41);
  }
  border(w, h, red, 7, 14);
  border(w, h, ivory, 13, 5);
  border(w, h, ink, 18, 4);
});
tile("permit", 1024, 768, 256, 128, gold, () => {
  c.scale(0.5, 0.5);
  border(512, 256, ink, 10, 7);
  text("NATIONAL", 256, 82, 95, 462, red);
  text("P E R M I T", 256, 183, 86, 448, ink);
});
tile("goods", 1536, 768, 512, 128, red, (w, h) => {
  border(w, h, ivory);
  text("GOODS CARRIER", 256, 66, 74, 475, ivory, true);
});
tile("stop", 1536, 896, 512, 128, red, (w, h) => {
  border(w, h, ivory);
  text("S T O P", 256, 67, 96, 443, ivory, true);
});
[
  "Nano",
  "Swift",
  "WagonR",
  "Esteem",
  "Thar",
  "Scorpio",
  "Omni",
  "575 DI",
].forEach((name, i) => {
  tile(
    name,
    1024 + (i % 2) * 128,
    896 + Math.floor(i / 2) * 32,
    128,
    32,
    "#242729",
    (w, h) => {
      border(w, h, "#c0c4c8", 2, 2);
      text(
        name === "Nano" ? "nano" : name.toUpperCase(),
        64,
        16,
        25,
        109,
        "#edf1ee",
      );
    },
  );
});
export const atlas = new T.DataTexture(
  c.getImageData(0, 0, width, height).data,
  width,
  height,
);
atlas.magFilter = T.LinearFilter;
atlas.minFilter = T.LinearMipmapLinearFilter;
atlas.colorSpace = T.SRGBColorSpace;
export const uvRect = (key) => rects.get(key);
