/**
 * Pixels of the buffer being drawn into. The world is drawn into a target
 * that can be smaller than the canvas, so anything sized in pixels has to ask
 * for this and not for the size of the drawing buffer.
 */
export function bufferSize(renderer, out) {
  const target = renderer.getRenderTarget();
  return target
    ? out.set(target.width, target.height)
    : renderer.getDrawingBufferSize(out);
}
