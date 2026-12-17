import * as T from "three";
import { finished } from "../render/texture-budget.ts";

// One cast-iron skin for the entire road grid. The proud tread, lifting
// slots, bolts and concentric rims share the lid's mip chain so the small
// details disappear smoothly instead of aliasing into the road at speed.
export function ironCover() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 1327;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.5,
        y = (j + 0.5) / size - 0.5,
        r = Math.hypot(x, y);
      const h = Math.min(
        0.5 - Math.abs((((x + y + 2) * 10) % 1) - 0.5),
        0.5 - Math.abs((((x - y + 2) * 10) % 1) - 0.5),
      );
      let value = h < 0.11 ? 119 : 59;
      if (r > 0.392)
        value =
          r < 0.414
            ? 115
            : r < 0.428
              ? 30
              : r < 0.462
                ? 99
                : r < 0.47
                  ? 49
                  : 60;
      if (r > 0.42 && r < 0.46) {
        const angle = Math.atan2(y, x) * 3;
        if (Math.hypot(r - 0.444, Math.sin(angle) * 0.148) < 0.013) value = 27;
      }
      const slot = Math.hypot(
        Math.max(Math.abs(x) - 0.042, 0),
        Math.abs(y) - 0.311,
      );
      if (slot < 0.036) value = slot < 0.021 ? 21 : 93;
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      value *= 0.83 + (0.34 * seed) / 4294967296;
      pixels.set([value * 1.08, value, value * 0.89, 255], 4 * (j * size + i));
    }
  const map = new T.DataTexture(pixels, size, size);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.042,
    metalness: 0.52,
    roughness: 0.79,
  });
}

// Bake once at ~19 mm/texel. The red channel holds fissures, the green
// channel holds oil stains. Mipmaps keep the fine branches quiet at speed.
let wear: T.Texture | undefined;
export const roadWear = () => (wear ??= paintWear());
function paintWear() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d")!;
  let seed = 6931;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = "black";
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = "lighter";
  c.lineJoin = "round";
  function crack(
    x: number,
    y: number,
    heading: number,
    steps: number,
    width: number,
  ) {
    const points: Vec2[] = [[x, y]];
    for (let j = 0; j < steps; j++) {
      const a = heading + (random() - 0.5) * 1.87;
      const length = 1.5 + random() * 5;
      x += length * Math.cos(a);
      y += length * Math.sin(a);
      if (Math.min(x, y, size - x, size - y) < 6) break;
      points.push([x, y]);
      heading += (random() - 0.5) * 0.45;
      if (width > 1 && random() < 0.075)
        crack(
          x,
          y,
          heading + (random() < 0.5 ? -1 : 1) * 1.1,
          6 + random() * 16,
          0.75,
        );
    }
    c.beginPath();
    c.moveTo(...points[0]);
    for (let j = 1; j < points.length; j++) c.lineTo(...points[j]);
    c.strokeStyle = "#300000";
    c.lineWidth = width * 3.5;
    c.stroke();
    c.strokeStyle = "#c00000";
    c.lineWidth = width;
    c.stroke();
  }
  for (let i = 0; i < 26; i++)
    crack(
      40 + random() * 944,
      40 + random() * 944,
      random() * Math.PI * 2,
      20 + random() * 60,
      1 + random(),
    );
  for (let i = 0; i < 46; i++) {
    const x = 40 + random() * 944,
      y = 40 + random() * 944;
    const scale = 2 + random() * 12;
    for (let j = 0; j < 16; j++) {
      const r = scale * (0.1 + 0.85 * random() ** 3);
      c.beginPath();
      c.fillStyle = "#006600";
      c.ellipse(
        x + (random() - 0.5) * scale * 2,
        y + (random() - 0.5) * scale * 3,
        r,
        r * 0.73,
        random() * 3,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  const texture = finished(new T.CanvasTexture(canvas));
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
