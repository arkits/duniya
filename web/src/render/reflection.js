import { Plane } from "three";

const plane = new Plane();

// Three's Reflector replaces the near plane assuming OpenGL depth [-w,w].
// With EXT_clip_control and reversed Z, the water must map to w instead,
// with the opposite frustum corner at 0. Run before reflection culling.
export function clipHorizontalReflection(reflector, height, cam, main) {
  if (
    !main.reversedDepth ||
    cam === main ||
    cam !== reflector.getReflectionCamera(main)
  )
    return;
  plane.setComponents(0, 1, 0, -height).applyMatrix4(cam.matrixWorldInverse);
  const { x, y, z } = plane.normal,
    w = plane.constant;
  const p = cam.projectionMatrix.elements,
    source = main.projectionMatrix.elements;
  const scale =
    1 /
    ((x * (Math.sign(x) + p[8])) / p[0] +
      (y * (Math.sign(y) + p[9])) / p[5] -
      z +
      (w * source[10]) / source[14]);
  p[2] = -x * scale;
  p[6] = -y * scale;
  p[10] = -1 - z * scale;
  p[14] = -w * scale;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
