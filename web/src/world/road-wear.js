import * as T from "three";

// Bake once at ~19 mm/texel. The red channel holds fissures, the green
// channel holds oil stains. Mipmaps keep the fine branches quiet at speed.
export function roadWear() {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const c = canvas.getContext("2d");
  let seed = 6931;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = "black";
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = "lighter";
  c.lineJoin = "round";
  function crack(x, y, heading, steps, width) {
    const points = [[x, y]];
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
  const texture = new T.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
