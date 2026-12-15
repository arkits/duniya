// Run with node web/scripts/mumbai/frontages.mjs. Packs the game's shop
// interiors and chawl windows alongside painted signs and new shop displays.
// The shipped atlas keeps the game independent of local font availability.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const asset = (name) => new URL("../../public/" + name, import.meta.url);
// The full-quality originals: public/ has compressed copies.
const original = (name) =>
  new URL("../source/textures/" + name, import.meta.url);
const [chai, fruit, chemist, repair, windows] = await Promise.all(
  ["shops/chai", "shops/fruit", "shops/chemist", "shops/repair", "market"].map(
    (name) => loadImage(original(name + ".jpg")),
  ),
);
const size = 384;
const canvas = createCanvas(size * 4, size * 4);
const c = canvas.getContext("2d");
let seed = 274;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rect = (x, y, w, h, fill) => {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
};
function lettering(text, y, height, ink, marathi = false) {
  c.font =
    "bold " +
    height +
    'px "' +
    (marathi ? "Noto Sans Devanagari" : "DejaVu Sans") +
    '"';
  c.textAlign = "center";
  c.fillStyle = ink;
  c.fillText(text, 256, y, 460);
}
const colours = [
  "#ba4236",
  "#e4b649",
  "#7f984e",
  "#487588",
  "#ffe0b8",
  "#ef8140",
  "#268d80",
  "#be4770",
];
const shops = [
  ["सागर चहा", "SAGAR  •  TEA HOUSE", "#98241b", chai],
  ["आनंद फळ भांडार", "ANAND FRUIT MART", "#226338", fruit],
  ["सेवा औषधालय", "SEVA  +  CHEMIST", "#007675", chemist],
  ["प्रकाश इलेक्ट्रॉनिक्स", "PRAKASH ELECTRONICS", "#224980", repair],
  ["रंगोली साडी सेंटर", "RANGOLI SAREES", "#912951"],
  ["दीपक बुक डेपो", "DEEPAK BOOK DEPOT", "#145563"],
  ["नवजीवन किराणा", "NAVJEEVAN STORES", "#a34218"],
  ["फुलांची दुनिया", "PHOOL  •  FLOWERS", "#702955"],
  ["मिलन टेलर्स", "MILAN TAILORS", "#305777"],
  ["स्टार सायकल मार्ट", "STAR CYCLE MART", "#7d321d"],
];

function display(id) {
  // Cloth bolts, books and tins against dark shelves.
  rect(0, 100, 512, 412, "#211918");
  for (let row = 0; row < 5; row++) {
    const y = 185 + row * 65;
    for (let x = 16; x < 490;) {
      const w = id === 4 ? 26 : id === 5 ? 5 + random() * 10 : 21;
      const h = id === 6 ? 34 : 40 + random() * 15;
      const tint = colours[Math.floor(random() * colours.length)];
      rect(x, y - h, w - 2, h, tint);
      rect(x, y - h, 2, h, "#ffffff4c");
      rect(x + w * 0.65, y - h, w * 0.32, h, "#170f164f");
      rect(x, y - 10, w - 2, 3, "#fddda4b8");
      rect(x, y - h + 3, w - 2, id === 6 ? 12 : 2, "#fff4d6b0");
      x += w;
    }
    rect(0, y, 512, 8, "#634335");
    rect(0, y, 512, 2, "#b79063");
  }
  for (const x of [12, 175, 334, 488]) rect(x, 120, 10, 334, "#493429");
  rect(0, 382, 512, 128, "#503228");
  for (let x = 0; x < 512; x += 11) rect(x, 380, 2, 132, "#2c1d17");
  rect(0, 372, 512, 13, "#be9770");
  if (id === 7) {
    for (let x = 25; x < 500; x += 14) {
      const tint = ["#f8920a", "#facc32", "#f1e8b3", "#bd273b"][
        Math.floor(random() * 4)
      ];
      for (let j = 0; j < 16 + random() * 10; j++) {
        rect(x + random() * 5, 120 + j * 9, 13, 10, tint);
        rect(x + random() * 8, 120 + j * 9, 4, 3, "#fff3d668");
      }
    }
  }
}

function shutter(id) {
  const paint = id === 8 ? "#577777" : id === 9 ? "#897055" : "#526675";
  rect(0, 0, 512, 512, paint);
  for (let y = 0; y < 512; y += 10) {
    rect(0, y, 512, 3, "#11182095");
    rect(0, y + 3, 512, 1, "#ffeece91");
  }
  for (const x of [45, 430]) {
    rect(x, 450, 36, 14, "#1f262a");
    rect(x + 3, 454, 30, 6, "#959491");
  }
  if (id === 11) {
    rect(0, 0, 512, 65, "#343f44");
    for (let x = 20; x < 500; x += 32) rect(x, 22, 20, 21, "#b3c8cc");
    for (let x = 0; x < 512; x += 44) rect(x, 474, 22, 21, "#e0ae29");
  }
}

for (let i = 0; i < 16; i++) {
  c.save();
  c.translate((i % 4) * size, Math.floor(i / 4) * size);
  c.scale(size / 512, size / 512);
  c.beginPath();
  c.rect(0, 0, 512, 512);
  c.clip();
  if (i < 10) {
    const [local, english, bg, image] = shops[i];
    if (image) c.drawImage(image, 0, 100, 512, 412);
    else if (i < 8) display(i);
    else shutter(i);
    rect(0, 0, 512, 118, bg);
    rect(9, 8, 494, 3, "#ffd77d");
    rect(9, 105, 494, 3, "#ffd77d");
    lettering(local, 65, 52, "#fff6db", true);
    lettering(english, 96, 24, "#ffe39a");
  } else if (i === 10) {
    const glass = c.createLinearGradient(0, 0, 135, 512);
    glass.addColorStop(0, "#193540");
    glass.addColorStop(0.43, "#70878b");
    glass.addColorStop(0.52, "#344852");
    glass.addColorStop(1, "#18252b");
    rect(0, 0, 512, 512, glass);
    for (const x of [0, 128, 256, 384, 508]) {
      rect(x, 0, 6, 512, "#1b2428");
      rect(x, 0, 2, 512, "#a7a49e");
    }
    rect(0, 88, 512, 8, "#152631");
    rect(0, 298, 512, 35, "#d7e8df80");
    for (const x of [239, 272]) rect(x, 266, 4, 83, "#e9d5a5");
  } else if (i === 11) shutter(i);
  else if (i < 15) {
    for (let j = 0; j < 4; j++) {
      const w = windows.width / 4,
        h = windows.height / 3;
      c.drawImage(
        windows,
        j * w,
        (i - 12) * h,
        w,
        h,
        (j % 2) * 256,
        Math.floor(j / 2) * 256,
        256,
        256,
      );
    }
    c.restore();
    continue;
  } else {
    rect(0, 0, 512, 512, "#ece1c3");
    rect(0, 0, 512, 138, "#a82b20");
    lettering("बस थांबा", 77, 62, "#fff4d1", true);
    lettering("B E S T    •    BUS STOP", 118, 30, "#fff4d1");
    for (let j = 0; j < 4; j++) {
      rect(35 + j * 119, 163, 13, 299, colours[j]);
      for (let y = 180; y < 462; y += 37) {
        rect(31 + j * 119, y, 21, 12, "#233f43");
        rect(60 + j * 119, y, 30 + random() * 49, 5, "#465756");
      }
    }
  }
  const shadow = c.createLinearGradient(0, 0, 512, 0);
  for (const [x, colour] of [
    [0, "#150d08b5"],
    [0.08, "#150d0800"],
    [0.88, "#150d0800"],
    [1, "#150d0894"],
  ])
    shadow.addColorStop(x, colour);
  rect(0, 0, 512, 512, shadow);
  for (const x of [0, 498]) rect(x, 0, 14, 512, "#342e28");
  rect(0, 0, 512, 6, "#35271b");
  rect(0, 500, 512, 12, "#7c7366");
  for (let k = 0; k < 9500; k++)
    rect(
      random() * 512,
      random() * 512,
      random() * 3,
      random() * 5,
      random() < 0.5 ? "#41261317" : "#ffebd111",
    );
  c.restore();
}
writeFileSync(asset("shops/frontages.webp"), canvas.toBuffer("image/webp", 90));
