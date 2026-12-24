// node web/scripts/mumbai/facades.mjs
// One row per sheet, in FACADE order. Wrap eight pixels of each tile into
// its own gutter so mip filtering at a seam picks up the adjoining wall.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const size = 512,
  gutter = 8,
  inner = size - 2 * gutter;
/**
 * The flats with curved balconies show a strip of the storey above over their
 * top slab. Cover it with the face of the slab below, or it cuts the slab in two
 * wherever the photograph repeats.
 */
function mendSlab(panel) {
  const high = 17,
    from = 176;
  const face = createCanvas(inner, high);
  face.getContext("2d").drawImage(panel.canvas, 0, -from);
  for (let y = 0; y < high; y++) {
    panel.globalAlpha = Math.min(1, (high - y) / 4);
    panel.drawImage(face, 0, y, inner, 1, 0, y, inner, 1);
  }
  panel.globalAlpha = 1;
}

async function pack(output, sheets) {
  const atlas = createCanvas(4 * size, 4 * size);
  const ctx = atlas.getContext("2d");
  const tile = createCanvas(inner, inner);
  const panel = tile.getContext("2d");
  panel.imageSmoothingQuality = "high";
  for (const [row, name] of sheets.entries()) {
    const image = await loadImage(
      new URL(`../source/textures/facades/${name}.webp`, import.meta.url),
    );
    const w = image.width / 2,
      h = image.height / 2;
    for (let col = 0; col < 4; col++) {
      const x = col * size,
        y = row * size;
      // Stay a couple of source pixels clear of the dividing line.
      panel.drawImage(
        image,
        (col % 2) * w + 2,
        Math.floor(col / 2) * h + 2,
        w - 4,
        h - 4,
        0,
        0,
        inner,
        inner,
      );
      if (name === "flats" && col === 0) mendSlab(panel);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, size, size);
      ctx.clip();
      for (const dx of [-inner, 0, inner])
        for (const dy of [-inner, 0, inner])
          ctx.drawImage(tile, x + gutter + dx, y + gutter + dy);
      ctx.restore();
    }
  }
  writeFileSync(
    new URL("../../public/" + output, import.meta.url),
    atlas.toBuffer("image/webp", 89),
  );
}
await pack("facades.webp", ["heritage", "flats", "towers", "workshops"]);
await pack("facades-2.webp", ["arcades", "societies", "skyline", "lanes"]);
