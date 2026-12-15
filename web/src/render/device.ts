// Phones and tablets. iOS kills a page outright once its memory passes a
// limit (around 2 GB on recent iPhones, and less under pressure), so these
// devices default to low quality and smaller textures.

/** Pure: does this browser's primary input look like a phone or tablet? */
export function isHandheld(match = globalThis.matchMedia) {
  return !!match?.call(globalThis, "(hover: none) and (pointer: coarse)")
    .matches;
}

/** Longest texture side allowed on a handheld, in pixels. */
export const HANDHELD_TEXTURE = 512;
