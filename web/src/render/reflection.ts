import { Plane, Matrix4, Vector4 } from "three";
import type { Reflector } from "three/addons/objects/Reflector.js";
import type { Camera } from "three";
import type { PerspectiveCamera } from "three";

const plane = new Plane();

// Three's Reflector replaces the near plane assuming OpenGL depth [-w,w].
// With EXT_clip_control and reversed Z, the water must map to w instead,
// with the opposite frustum corner at 0. Run before reflection culling.
export function clipHorizontalReflection(
  reflector: Reflector,
  height: number,
  cam: PerspectiveCamera,
  main: Camera,
) {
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

// Project the current virtual eye into the previous reflection. Its offset
// from a road texel, scaled by the difference in reciprocal depths, gives
// the parallax of the surface seen behind that texel.
export function reflectionParallax() {
  const origin = new Vector4();
  const inverseDepth = new Vector4();
  const inverse = new Matrix4();
  return {
    origin,
    inverseDepth,
    store(view: Camera) {
      // Reflector changes the near plane after computing the texture matrix.
      // Use the full oblique inverse, including its x/y terms.
      const p = inverse.copy(view.projectionMatrix).invert().elements;
      const z = view.reversedDepth ? 1 : 2;
      inverseDepth.set(
        2 * p[3],
        2 * p[7],
        z * p[11],
        p[15] - p[3] - p[7] - (z - 1) * p[11],
      );
      origin.set(0, 0, 0, 0);
    },
    update(view: Camera, camera: Camera, height: number) {
      const { x, y, z } = camera.position;
      origin
        .set(x, 2 * height - y, z, 1)
        .applyMatrix4(view.matrixWorldInverse)
        .applyMatrix4(view.projectionMatrix);
      origin.x = (origin.x + origin.w) * 0.5;
      origin.y = (origin.y + origin.w) * 0.5;
    },
  };
}

// A planar reflection may reuse its last render while the view it was taken
// from still predicts the current one to within a texel or so. The lookup is
// projective from the stored texture matrix, so a pure rotation stays exact
// away from the frame edges; translation shifts nearby reflected objects by
// parallax. Both are measured in reflection texels, and age caps how stale
// moving traffic may become. A view offset (the aiming shoulder shift)
// slides the frustum like a turn, exposing the clamped rim by its full shift.
// Where frames are slow the limit stretches to skip two of three: a fixed one
// had the machines that can least afford it draw the street twice most often.
const CUT = 25; // texels: no longer the same view
export function reflectionCache({
  height,
  maxAge = 66,
  budget = 1.5,
  translationBudget = budget,
  depth = 6,
}: {
  height?: number;
  maxAge?: number;
  budget?: number;
  translationBudget?: number;
  depth?: number;
} = {}) {
  const position = [0, 0, 0],
    orientation = [0, 0, 0, 1];
  let time = -Infinity,
    frames = 0, // since the last one
    asked = -Infinity,
    fov = 0,
    aspect = 0,
    offsetX = 0,
    offsetY = 0;
  const offset = (cam: PerspectiveCamera) =>
    cam.view?.enabled ? cam.view : null;
  return {
    error(cam: PerspectiveCamera) {
      const focal = height! / (2 * Math.tan((cam.fov * Math.PI) / 360));
      const { x, y, z } = cam.position,
        q = cam.quaternion;
      const moved = Math.hypot(
        x - position[0],
        y - position[1],
        z - position[2],
      );
      const dot = Math.min(
        1,
        Math.abs(
          q.x * orientation[0] +
            q.y * orientation[1] +
            q.z * orientation[2] +
            q.w * orientation[3],
        ),
      );
      // Edges drift by the turn angle; budget a few texels of clamped rim.
      const turn = (2 * Math.acos(dot) * focal) / 3;
      const zoom = (Math.abs(cam.fov - fov) * Math.PI * focal) / 180;
      const view = offset(cam);
      // Compare offsets in reflection texels, including across window resizes.
      // Disabling a view offset returns the projection to the centre.
      const slide =
        height! *
        Math.hypot(
          (view ? view.offsetX / view.height : 0) - offsetX,
          (view ? view.offsetY / view.height : 0) - offsetY,
        );
      return (
        (moved * focal * budget) / (depth * translationBudget) +
        turn +
        zoom +
        slide
      );
    },
    invalidate() {
      time = -Infinity;
    },
    /** Whether the last one shows another view altogether, if there is one. */
    lost(cam: PerspectiveCamera) {
      return (
        time === -Infinity || cam.aspect !== aspect || this.error(cam) > CUT
      );
    },
    /**
     * Ask once a frame.
     * @param busy whether this frame already has more to draw than others
     * @param strained whether they all have more than fits
     */
    stale(cam: PerspectiveCamera, now: number, busy = false, strained = false) {
      const frame = now - asked;
      asked = now;
      frames++;
      if (this.lost(cam)) return true;
      // Never twice running, so that there is time for everything else.
      if (frames < (strained ? 4 : 2) + (busy ? 1 : 0)) return false;
      const patience = Math.max(maxAge, Math.min(2.5 * frame, 2 * maxAge));
      return now - time >= patience || this.error(cam) > budget;
    },
    store(cam: PerspectiveCamera, now: number) {
      time = now;
      frames = 0;
      position[0] = cam.position.x;
      position[1] = cam.position.y;
      position[2] = cam.position.z;
      const q = cam.quaternion;
      orientation[0] = q.x;
      orientation[1] = q.y;
      orientation[2] = q.z;
      orientation[3] = q.w;
      fov = cam.fov;
      aspect = cam.aspect;
      const view = offset(cam);
      offsetX = view ? view.offsetX / view.height : 0;
      offsetY = view ? view.offsetY / view.height : 0;
    },
  };
}
