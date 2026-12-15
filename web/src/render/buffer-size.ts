/**
 * Pixels of the buffer being drawn into. The world is drawn into a target
 * that can be smaller than the canvas, so anything sized in pixels has to ask
 * for this and not for the size of the drawing buffer.
 */
import type { WebGLRenderer, Vector2 } from "three";

export function bufferSize(renderer: WebGLRenderer, out: Vector2) {
  const target = renderer.getRenderTarget();
  return target
    ? out.set(target.width, target.height)
    : renderer.getDrawingBufferSize(out);
}
