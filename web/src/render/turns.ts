// Data textures that are written anew every frame.
//
// On Apple's GPUs a browser writes straight into a texture, and first waits
// until no frame in the making reads it any more. With one texture for each
// pose that was the frame before: the processor and the GPU took turns instead
// of working side by side, and 60 FPS fell to 45 as soon as a single frame ran
// late. So each texture has twins, and the one written is the one longest
// unused.
import { DataTexture } from "three";
import type { PixelFormat } from "three";

const TWINS = 3; // frames that can be in the making at once

const rings = new WeakMap<DataTexture, DataTexture[]>();

function ringOf(first: DataTexture) {
  const { data, width, height } = first.image,
    { type } = first,
    format = first.format as PixelFormat; // never a compressed one
  const ring = [first];
  while (ring.length < TWINS)
    ring.push(new DataTexture(data, width, height, format, type));
  for (const twin of ring) {
    rings.set(twin, ring);
    // They go together, whichever of them its owner has at hand.
    twin.addEventListener("dispose", () => {
      for (const other of ring) if (rings.delete(other)) other.dispose();
    });
  }
  return ring;
}

/**
 * The twin of `texture` to draw from now on, uploaded with whatever is in the
 * array that all of them share.
 */
export function nextTurn(texture: DataTexture): DataTexture {
  const ring = rings.get(texture) ?? ringOf(texture),
    next = ring[(ring.indexOf(texture) + 1) % TWINS];
  next.needsUpdate = true;
  return next;
}
