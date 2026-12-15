// Four cutouts on one sheet. Each tufty silhouette has a dense base for
// distant mip levels and a few very fine stems that read up close.
import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const size = 384,
  sheet = createCanvas(2 * size, 2 * size),
  c = sheet.getContext("2d");
let seed = 431;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(rand() * list.length)];
function oval(x, y, rx, ry, angle, ink) {
  c.fillStyle = ink;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  c.fill();
}
function stem(x, y, u, v, w, ink) {
  c.lineWidth = w;
  c.strokeStyle = ink;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x * 0.63 + u * 0.37, v + (y - v) * 0.35, u, v);
  c.stroke();
}
function blade(x, y, dx, h, w, tip) {
  const peak = y - h,
    mid = x + dx * 0.21;
  const shade = c.createLinearGradient(0, y, 0, peak);
  shade.addColorStop(0, "#312f19");
  shade.addColorStop(0.4, "#56621e");
  shade.addColorStop(1, tip);
  c.fillStyle = shade;
  c.beginPath();
  c.moveTo(x - w * 0.5, y);
  c.quadraticCurveTo(mid - w * 0.72, peak, x + dx, peak + Math.abs(dx) * 0.31);
  c.quadraticCurveTo(mid + w * 0.72, peak + 7, x + w * 0.5, y);
  c.fill();
}
function bloom(x, y, r, colour) {
  const turn = rand() * 3;
  for (let k = 0; k < 5; k++) {
    const a = turn + k * Math.PI * 0.4;
    oval(
      x + Math.cos(a) * r * 0.56,
      y + Math.sin(a) * r * 0.43,
      r * 0.57,
      r * 0.43,
      a,
      colour,
    );
  }
  oval(x, y, r * 0.36, r * 0.26, 0, "#ffcb46");
}
for (let type = 0; type < 4; type++) {
  c.save();
  c.translate((type % 2) * size, Math.floor(type / 2) * size);
  c.beginPath();
  c.rect(5, 5, 374, 374);
  c.clip();
  const meadow = type === 0,
    wild = type === 1,
    reed = type === 2,
    beach = type === 3;
  const tips = reed
    ? ["#748039", "#bac45b", "#4e692e"]
    : meadow
      ? ["#b7ab52", "#d1b766", "#9eab47", "#739132"]
      : ["#7f9939", "#aebd53", "#577d32"];
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < (beach ? 21 : 65); i++) {
      const dx = rand() - 0.5,
        x = 192 + dx * (beach ? 252 : 180);
      const height =
        (115 + rand() * 195) * (1 - 0.84 * Math.abs(dx)) * (1 - j * 0.17);
      blade(
        x,
        373 - rand() * 12,
        dx * 115 + (rand() - 0.5) * (reed ? 66 : 122),
        height,
        reed ? 12 : 7,
        pick(tips),
      );
    }
    if (meadow || reed)
      for (let i = 0; i < 4; i++) {
        const x = 112 + rand() * 160,
          u = x + rand() * 86 - 43,
          v = 68 + rand() * 124;
        stem(x, 367, u, v, reed ? 3.8 : 2.3, "#949336");
        if (reed) {
          oval(u, v, 5, 32, (u - x) / 290, "#844826");
          oval(u - 1, v - 14, 2, 16, (u - x) / 290, "#bc824d");
        } else {
          for (let k = 0; k < 12; k++)
            oval(
              u + (k % 2 ? 3 : -3) + (u - x) * k * 0.013,
              v - k * 3,
              1.8,
              7,
              (k % 2 ? 0.38 : -0.38) + (u - x) / 280,
              k % 2 ? "#d6b573" : "#f2dfa4",
            );
        }
      }
    if (wild || beach)
      for (let i = 0; i < (beach ? 22 : 11); i++) {
        const x = 85 + 214 * rand(),
          u = x + rand() * 98 - 49,
          v = 62 + rand() * 230 + Math.abs(u - 190) * 0.38;
        stem(x, 369, u, v, 3, "#627f28");
        for (let k = 1; k <= 3; k++) {
          const side = k % 2 ? 1 : -1;
          oval(
            u + (x - u) * k * 0.24 + side * 9,
            v + (364 - v) * k * 0.24,
            beach ? 24 : 15,
            beach ? 16 : 6,
            side * -0.65,
            pick(tips),
          );
        }
        if (!beach || rand() < 0.24)
          bloom(
            u,
            v,
            beach ? 18 : 8 + rand() * 6,
            beach ? "#ee8ebe" : pick(["#af95ff", "#8260c3", "#f4efe4"]),
          );
      }
  }
  c.restore();
}
writeFileSync(
  new URL("../../public/groundcover.webp", import.meta.url),
  sheet.toBuffer("image/webp", 93),
);

// Tileable forest floor. A few leaf shapes sit on a finer mat of straw.
// Draw over the edges onto the opposite side to keep the pattern seamless.
const span = 512,
  floor = createCanvas(span, span),
  ctx = floor.getContext("2d");
ctx.fillStyle = "#686034";
ctx.fillRect(0, 0, span, span);
function scatter(count, extent, draw) {
  for (let i = 0; i < count; i++) {
    const x = rand() * span,
      y = rand() * span,
      angle = rand() * Math.PI * 2;
    const start = seed;
    for (const u of [x, x < span / 2 ? x + span : x - span]) {
      for (const v of [y, y < span / 2 ? y + span : y - span]) {
        if (
          u < -extent ||
          u > span + extent ||
          v < -extent ||
          v > span + extent
        )
          continue;
        seed = start;
        ctx.save();
        ctx.translate(u, v);
        ctx.rotate(angle);
        draw();
        ctx.restore();
      }
    }
  }
}
scatter(550, 36, () => {
  ctx.fillStyle = pick(["#39372163", "#302f2652", "#a783455a", "#829b455c"]);
  ctx.beginPath();
  ctx.ellipse(0, 0, 11 + 22 * rand(), 5 + 12 * rand(), 0, 0, Math.PI * 2);
  ctx.fill();
});
scatter(21000, 20, () => {
  ctx.strokeStyle = pick([
    "#313520bd",
    "#20251bb4",
    "#161c16aa",
    "#bba563b0",
    "#b8b45bb0",
    "#919741be",
  ]);
  ctx.lineWidth = 0.6 + rand() * 1.8;
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.quadraticCurveTo(3, rand() * 4, 4 + rand() * 10, 2);
  ctx.stroke();
});
scatter(140, 17, () => {
  const len = 5 + rand() * 10;
  ctx.fillStyle = "#21190cb0";
  ctx.beginPath();
  ctx.ellipse(1, 1, len * 0.79, len * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.quadraticCurveTo(-len * 0.14, -len * 0.79, len, 0);
  ctx.quadraticCurveTo(0, len * 0.51, -len, 0);
  ctx.fillStyle = pick(["#856036", "#b48846", "#745430", "#ab9d49", "#c38c4a"]);
  ctx.fill();
  ctx.strokeStyle = "#4937238c";
  ctx.lineWidth = 0.94;
  ctx.beginPath();
  ctx.moveTo(-len, 0);
  ctx.lineTo(len * 0.69, -0.82);
  ctx.stroke();
});
writeFileSync(
  new URL("../../public/forest-floor.webp", import.meta.url),
  floor.toBuffer("image/webp", 91),
);
