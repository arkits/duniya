// Fictional local papers and painted stall signs: four square ones in an atlas,
// and a wide one for the vada pav stands along the bottom.
import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const canvas = createCanvas(768, 960),
  c = canvas.getContext("2d");
const cream = "#fff0c9",
  ink = "#20232b",
  red = "#a21e24";
function rect(x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}
function text(str, y, size, color, face = "DejaVu Sans", width = 346) {
  c.font = "bold " + size + 'px "' + face + '"';
  c.textAlign = "center";
  c.fillStyle = color;
  c.fillText(str, 192, y, width);
}
const dev = "Noto Sans Devanagari";
for (let j = 0; j < 2; j++) {
  c.save();
  c.translate(384 * j, 0);
  rect(0, 0, 384, 384, j ? "#f7ead9" : "#e5e2d5");
  rect(12, 11, 360, 6, j ? red : ink);
  if (j) text("नगर वार्ता", 78, 68, red, dev);
  else text("CITY EXPRESS", 76, 56, ink, "DejaVu Serif");
  rect(12, 89, 360, 4, ink);
  text(
    j ? "मुंबईत पावसाची चाहूल" : "TRAINS BACK ON TRACK",
    130,
    34,
    ink,
    j ? dev : "DejaVu Sans",
  );
  // Waterfront illustration and columns of print.
  const x = j ? 159 : 13;
  rect(x, 146, 210, 95, j ? "#99a7ac" : "#8ca2b5");
  for (let k = 0; k < 15; k++) {
    const h = 16 + ((k * 47) % 58);
    rect(x + 14 * k, 241 - h, 13, h, k % 2 ? "#595352" : "#957859");
    for (let y = 237 - h; y < 230; y += 7)
      rect(x + 14 * k + 2, y + 4, 7, 3, cream);
  }
  rect(x, 241, 210, 17, "#41647b");
  for (let col = 0; col < 5; col++)
    for (let row = 0; row < 28; row++) {
      const u = 14 + 72 * col,
        y = 148 + 8 * row;
      if (y < 268 && u >= x && u < x + 210) continue;
      rect(
        u,
        y,
        65 - ((row * 7 + col * 9) % 19),
        row % 7 ? 3 : 5,
        row % 7 ? "#696257" : ink,
      );
    }
  c.restore();
}
c.save();
c.translate(0, 384);
rect(0, 0, 384, 384, "#266840");
rect(9, 10, 366, 364, "#f8c943");
rect(14, 19, 356, 346, "#245238");
text("ताजा उसाचा रस", 186, 110, cream, dev);
text("SUGARCANE JUICE", 308, 90, "#ffcb4f");
c.restore();
c.save();
c.translate(384, 384);
rect(0, 0, 384, 384, red);
rect(8, 8, 368, 368, cream);
rect(13, 13, 358, 358, red);
text("पत्र पेटी", 155, 104, cream, dev);
text("POST", 310, 147, cream);
c.restore();
c.translate(0, 768);
rect(0, 0, 768, 192, "#ffc72e");
rect(8, 8, 752, 176, "#b3161b");
rect(14, 14, 740, 164, "#ffc72e");
rect(18, 18, 732, 156, "#b3161b");
text("वडा पाव", 124, 108, "#ffd94a", dev, 306);
c.translate(384, 0);
text("VADA PAV", 104, 72, cream, undefined, 316);
text("GARAM · TEEKHA · SAFE*", 146, 25, "#ffc72e", undefined, 306);
writeFileSync(
  new URL("../../public/street-print.webp", import.meta.url),
  canvas.toBuffer("image/webp", 93),
);
