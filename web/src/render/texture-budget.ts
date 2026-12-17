// Shrinks loaded images before they reach the GPU, for devices with little
// memory. Only decoded files are touched: signs and plates drawn on a canvas
// stay sharp, and their pixels may still be edited.
//
// Canvases that are finished give their pixels back once the GPU has them,
// some 130 MB. A compressed image takes their place, for a lost WebGL context
// or a change of filtering, when three uploads everything again.

import type { Object3D, Texture, WebGLRenderer } from "three";

/** Pure: size that fits `max` on the longest side, or null if it already does. */
export function fitSize(width: number, height: number, max: number) {
  const scale = max / Math.max(width, height);
  if (!(scale < 1)) return null;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function eachTexture(root: Object3D, visit: (texture: Texture) => void) {
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const value of Object.values<any>(m))
        if (value?.isTexture) visit(value);
      for (const u of Object.values<any>(m.uniforms ?? {}))
        if (u?.value?.isTexture) visit(u.value);
    }
  });
}

const unseen = new Set<Texture>();
/** Let fitTextures() find a texture that no material has as a property. */
export function inShader<T extends Texture>(texture: T): T {
  unseen.add(texture);
  return texture;
}

const isFile = (image: unknown): image is HTMLImageElement | ImageBitmap =>
  (typeof HTMLImageElement !== "undefined" &&
    image instanceof HTMLImageElement) ||
  (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap);

const kept = new WeakSet<HTMLImageElement | ImageBitmap>();

/**
 * Never shrink the images under `root`. The hair shader in player/wardrobe.ts
 * finds its strands by exact pixel position in the player's atlas.
 */
export function keepFullSize(root: Object3D) {
  eachTexture(root, (t) => isFile(t.source.data) && kept.add(t.source.data));
}

/**
 * Shrink every image texture under `root` to at most `max` pixels a side.
 * Textures already on the GPU are released and uploaded again.
 * @returns how many images were shrunk
 */
export async function fitTextures(
  root: Object3D,
  max: number,
): Promise<number> {
  const images = new Map(); // image -> textures using it
  const collect = (t: Texture) => {
    const image = t.source.data;
    if (!isFile(image) || kept.has(image)) return;
    if (!images.has(image)) images.set(image, new Set());
    images.get(image).add(t);
  };
  eachTexture(root, collect);
  unseen.forEach(collect);
  let shrunk = 0;
  // One at a time: decoding them all together is the spike we are avoiding.
  for (const [image, textures] of images) {
    const size = fitSize(image.width, image.height, max);
    if (!size) continue;
    const isBitmap = image instanceof ImageBitmap;
    // WebGL ignores flipY for bitmaps, so the flip is baked in here. An image
    // used both ways up cannot be baked once; leave those alone.
    const flips = new Set([...textures].map((t) => t.flipY));
    if (!isBitmap && flips.size > 1) continue;
    const flip = !isBitmap && flips.has(true);
    // oxlint-disable-next-line no-await-in-loop
    const small = await createImageBitmap(image, {
      resizeWidth: size.width,
      resizeHeight: size.height,
      resizeQuality: "high",
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
      imageOrientation: flip ? "flipY" : "from-image",
    });
    for (const t of textures) {
      t.dispose();
      t.source.data = small;
      t.needsUpdate = true;
    }
    if (isBitmap) image.close();
    shrunk++;
  }
  return shrunk;
}

const drawn = new Map<Texture["source"], Set<Texture>>(); // finished canvases
/** Say that nothing more will be drawn on the canvas of `texture`. */
export function finished<T extends Texture>(texture: T): T {
  const { source } = texture;
  if (!drawn.has(source)) drawn.set(source, new Set());
  drawn.get(source)!.add(texture);
  return texture;
}

let packer: Worker | undefined;
/** Compress a canvas in the background. Null where that cannot be done. */
async function pack(canvas: HTMLCanvasElement) {
  const bitmap = await createImageBitmap(canvas);
  packer ??= new Worker(new URL("./pack-worker.ts", import.meta.url), {
    type: "module",
  });
  const blob = await new Promise<Blob | null>((done) => {
    packer!.onmessage = ({ data }) => done(data);
    packer!.onerror = () => done(null);
    packer!.postMessage(bitmap, [bitmap]);
  });
  if (!blob) return null;
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  await image.decode();
  URL.revokeObjectURL(image.src);
  return image;
}

/**
 * Free the pixels of one finished canvas that is on the GPU by now.
 * @returns false when there was none
 */
export async function releaseCanvas(
  { properties }: WebGLRenderer,
  compress: typeof pack = pack,
): Promise<boolean> {
  for (const [source, textures] of drawn) {
    const uploaded = [...textures].some(
      (t) =>
        (properties.get(t) as { __version?: number }).__version === t.version,
    );
    if (!uploaded) continue;
    drawn.delete(source);
    const canvas = source.data as HTMLCanvasElement;
    const image = await compress(canvas).catch(() => null);
    if (!image) return true;
    // The same pixels, so there is nothing to upload.
    source.data = image;
    canvas.width = canvas.height = 0;
    return true;
  }
  return false;
}
