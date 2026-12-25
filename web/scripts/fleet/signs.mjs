// Shared registration plates and hand-painted bodywork. Canvas coordinates
// run down from the top left and are baked into the glTF without a Y flip.
import { createCanvas } from "@napi-rs/canvas";
import * as T from "three";
const width = 2048,
  height = 2048;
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
// Civilian badges, ambulance graphics and the cruiser instrument face.
const white = "#f5f6f3",
  green = "#075646",
  navy = "#183861";
for (const [i, plate] of [
  "MH 01 P 1983",
  "MH 02 ER 6108",
  "MH 04 LK 0220",
  "MH 01 AP 0909",
  "MH 02 BX 1086",
  "MH 04 DE 1405",
  "MH 01 BA 1910",
  "MH 02 AY 1794",
].entries())
  tile(
    "plate" + (13 + i),
    (i < 3 ? i : i - 3) * 340,
    i < 3 ? 1024 : 1536,
    340,
    104,
    white,
    (w, h) => {
      border(w, h, ink, 4, 4);
      text(plate, 179, 54, 58, 288, ink);
      c.fillStyle = navy;
      c.fillRect(9, 9, 19, 86);
      text("IND", 18, 64, 11, 17, white);
    },
  );
tile("padmini", 1020, 1024, 338, 104, ink, () =>
  text("P A D M I N I", 169, 52, 62, 304, ivory),
);
tile("force", 1358, 1024, 340, 104, white, () =>
  text("F O R C E", 170, 54, 81, 301, ink),
);
tile("cruise", 1698, 1024, 350, 104, "#1c1e26", () => {
  c.transform(1, 0, -0.24, 1, 14, 0);
  text("CRUISE  220", 175, 53, 65, 325, white);
});
tile("emergency", 0, 1128, 768, 128, red, () => {
  c.translate(768, 0);
  c.scale(-1, 1);
  text("AMBULANCE", 384, 66, 112, 724, white);
});
tile("ambulance", 768, 1128, 768, 128, white, () => {
  text("AMBULANCE", 384, 66, 115, 739, red);
});
tile("rescue", 1536, 1128, 512, 128, white, () => {
  c.font = "bold 94px Noto Sans Devanagari";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = red;
  c.fillText("रुग्णवाहिका", 256, 77, 481);
});
tile("service", 0, 1256, 912, 280, white, () => {
  text("MAHARASHTRA", 456, 44, 83, 816, red);
  text("EMERGENCY MEDICAL SERVICES", 456, 114, 53, 868, red);
  c.fillStyle = green;
  c.fillRect(48, 154, 816, 6);
  text("GOVERNMENT OF MAHARASHTRA", 456, 213, 48, 810, navy);
});
tile("108", 912, 1256, 546, 280, white, () => {
  border(546, 280, green, 9, 9);
  text("108", 267, 109, 203, 407, red);
  text("EMERGENCY", 271, 233, 48, 426, navy);
});
tile("star", 1458, 1256, 280, 280, white, () => {
  c.translate(140, 140);
  c.fillStyle = "#185490";
  for (let i = 0; i < 3; i++) {
    c.fillRect(-36, -123, 72, 246);
    c.rotate(Math.PI / 3);
  }
  c.fillStyle = white;
  c.fillRect(-5, -91, 10, 182);
  c.strokeStyle = white;
  c.lineWidth = 8;
  c.beginPath();
  for (let i = 0; i < 100; i++) c.lineTo(Math.sin(i * 0.15) * 22, i * 1.5 - 74);
  c.stroke();
});
tile("dial", 1738, 1256, 280, 280, ink, () => {
  c.translate(140, 140);
  for (let i = 0; i <= 40; i++) {
    c.save();
    c.rotate(-2.3 + (4.6 * i) / 40);
    c.fillStyle = i > 33 ? "#ee6558" : white;
    c.fillRect(-2, -124, 4, i % 5 ? 9 : 18);
    if (i % 5 === 0) text(String(i * 4), 0, -89, 21, 42, white);
    c.restore();
  }
  text("km/h", 0, 41, 19, 78, white);
  c.fillStyle = "#76aeb0";
  c.fillRect(-48, 61, 96, 27);
  text("05182.7", 0, 75, 19, 85, ink);
});
for (const [i, [key, badge]] of [
  ["EvoIX", "EVOLUTION IX"],
  ["Santro", "SANTRO Xing"],
  ["Indica", "Indica V2"],
  ["Octavia", "OCTAVIA"],
  ["Corolla", "COROLLA"],
  ["Maruti800", "MARUTI 800"],
].entries())
  tile(
    key,
    1700 + (i % 2) * 174,
    1536 + Math.floor(i / 2) * 42,
    174,
    42,
    "#22262a",
    (w, h) => {
      border(w, h, "#b7baba", 2, 2);
      text(badge, w / 2, h / 2, 31, w - 14, white);
    },
  );
// Plates, badges and lettering of the newer cars and the working vehicles.
for (const [i, [plate, bg]] of [
  ["MH 01 BT 4417", white],
  ["MH 02 CB 7290", white],
  ["MH 04 HX 3158", white],
  ["MH 03 CP 8821", gold],
  ["MH 01 AP 0101", white],
  ["MH 04 FK 6606", gold],
  ["MH 43 L 2209", gold],
].entries())
  tile("plate" + (21 + i), i * 290, 1664, 290, 104, bg, (w, h) => {
    border(w, h, ink, 4, 4);
    text(plate, 156, 54, 50, 244, ink);
    c.fillStyle = navy;
    c.fillRect(8, 9, 18, 86);
    text("IND", 17, 64, 11, 16, white);
  });
for (const [i, [key, badge]] of [
  ["Innova", "INNOVA"],
  ["City", "City  VTEC"],
  ["Creta", "CRETA"],
  ["Ace", "TATA  ACE"],
  ["Traveller", "TRAVELLER"],
].entries())
  tile(key, i * 174, 1768, 174, 42, "#22262a", (w, h) => {
    border(w, h, "#b7baba", 2, 2);
    text(badge, w / 2, h / 2, 31, w - 14, white);
  });
tile("bullet", 870, 1768, 348, 42, "#17171a", (w, h) => {
  text("ROYAL ENFIELD", w / 2, h / 2 + 1, 35, w - 20, "#e0b45c");
});
tile("plateBullet", 1218, 1768, 160, 42, white, (w, h) => {
  border(w, h, ink, 2, 2);
  text("MH 01 AE 350", w / 2, h / 2 + 1, 25, w - 14, ink);
});
tile("fire", 0, 1810, 1024, 119, "#b01c17", (w, h) => {
  text("MUMBAI  FIRE  BRIGADE", w / 2, h / 2 + 3, 82, 968, ivory);
});
tile("fireMarathi", 1024, 1810, 512, 119, "#b01c17", (w, h) => {
  c.font = "bold 78px Noto Sans Devanagari";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = gold;
  c.fillText("अग्निशमन दल", w / 2, h / 2 + 5, 480);
});
tile("fireFront", 1536, 1810, 340, 119, "#b01c17", (w, h) => {
  // Reads the right way round in the mirror of the car ahead.
  c.translate(w, 0);
  c.scale(-1, 1);
  text("FIRE", w / 2, h / 2 + 3, 104, 316, ivory);
});
tile("101", 1876, 1810, 172, 119, ivory, (w, h) => {
  text("101", w / 2, h / 2 + 3, 92, 154, "#b01c17");
});
tile("tours", 0, 1929, 768, 119, white, (w, h) => {
  text("SAHYADRI  TOURS", w / 2, 45, 66, 720, "#0b5c78");
  text("MUMBAI  ·  LONAVALA  ·  MAHABALESHWAR", w / 2, 95, 27, 700, red);
});
tile("tourist", 768, 1929, 340, 119, ink, (w, h) => {
  text("TOURIST", w / 2, h / 2 + 3, 72, 316, gold);
});
tile("milk", 1108, 1929, 460, 119, "#0f4f86", (w, h) => {
  border(w, h, ivory, 6, 4);
  c.font = "bold 58px Noto Sans Devanagari";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = ivory;
  c.fillText("जय मल्हार", w / 2, h / 2 + 4, 420);
});
tile("loader", 1568, 1929, 300, 119, "#1b1c1e", (w, h) => {
  text("BL 3DX", w / 2, h / 2 + 3, 74, 276, gold);
});
tile("hazard", 1868, 1929, 180, 119, gold, (w, h) => {
  c.fillStyle = "#17181a";
  for (let i = -2; i < 6; i++) {
    c.beginPath();
    c.moveTo(i * 60, h);
    c.lineTo(i * 60 + 30, h);
    c.lineTo(i * 60 + 30 + h, 0);
    c.lineTo(i * 60 + h, 0);
    c.fill();
  }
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
