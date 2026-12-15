// Shrinks loaded images before they reach the GPU, for devices with little
// memory. Only decoded files are touched: signs and plates drawn on a canvas
// stay sharp, and their pixels may still be edited.

/** Pure: size that fits `max` on the longest side, or null if it already does. */
export function fitSize(width, height, max) {
  const scale = max / Math.max(width, height);
  if (!(scale < 1)) return null;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function eachTexture(root, visit) {
  root.traverse((o) => {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const value of Object.values(m)) if (value?.isTexture) visit(value);
      for (const u of Object.values(m.uniforms ?? {}))
        if (u?.value?.isTexture) visit(u.value);
    }
  });
}

const isFile = (image) =>
  (typeof HTMLImageElement !== "undefined" &&
    image instanceof HTMLImageElement) ||
  (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap);

const kept = new WeakSet();

/**
 * Never shrink the images under `root`. The hair shader in player/wardrobe.js
 * finds its strands by exact pixel position in the player's atlas.
 */
export function keepFullSize(root) {
  eachTexture(root, (t) => isFile(t.source.data) && kept.add(t.source.data));
}

/**
 * Shrink every image texture under `root` to at most `max` pixels a side.
 * Textures already on the GPU are released and uploaded again.
 * @returns {Promise<number>} how many images were shrunk
 */
export async function fitTextures(root, max) {
  const images = new Map(); // image -> textures using it
  eachTexture(root, (t) => {
    const image = t.source.data;
    if (!isFile(image) || kept.has(image)) return;
    if (!images.has(image)) images.set(image, new Set());
    images.get(image).add(t);
  });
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
