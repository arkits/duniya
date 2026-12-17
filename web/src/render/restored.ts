import type { WebGLRenderer } from "three";

/**
 * Phones take the graphics context from a game left in the background. three
 * uploads every texture again when it comes back, but what was drawn into one
 * is gone: `redraw` draws it anew.
 */
export function onRestored(renderer: WebGLRenderer, redraw: () => void) {
  renderer.domElement?.addEventListener("webglcontextrestored", redraw);
}
