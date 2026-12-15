import * as T from "three";

// The atlas has a black matte. Key it before mip generation so tips, chains
// and the cutouts between crown spires stay clean at combat distance.
function cutouts(image: HTMLImageElement) {
  const c = canvas(image.width);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4)
    data[i + 3] = (Math.max(data[i], data[i + 1], data[i + 2]) - 5) * 32;
  ctx.putImageData(pixels, 0, 0);
  return c;
}

export async function loadTextures() {
  const loader = new T.TextureLoader();
  const maps: Record<string, T.Texture<HTMLImageElement>> = {};
  await Promise.all(
    ["face", "regalia", "metal", "stone", "relief", "fire"].map(
      async (name) => {
        const map = await loader.loadAsync("/arenas/temple/" + name + ".webp");
        if (name === "regalia")
          (map as T.Texture<unknown>).image = cutouts(map.image);
        if (name === "metal" || name === "stone")
          map.wrapS = map.wrapT = T.RepeatWrapping;
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        maps[name] = map;
      },
    ),
  );
  return maps;
}

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}

// All luminous particles share the same linear radial falloff.
let glow: T.DataTexture;
export function glowTexture() {
  if (glow) return glow;
  const size = 64;
  const pixels = new Uint8Array(size * size * 4).fill(255);
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) + 0.5) / size - 0.5,
      y = (Math.floor(i / size) + 0.5) / size - 0.5;
    const r = Math.max(0, 1 - 2 * Math.hypot(x, y));
    pixels[i * 4 + 3] = Math.round(255 * r ** 1.55);
  }
  glow = new T.DataTexture(pixels, size, size);
  glow.magFilter = glow.minFilter = T.LinearFilter;
  glow.needsUpdate = true;
  return glow;
}
