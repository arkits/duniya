// Sun shadow map fitted to what the camera sees. The game places the sun at
// player + offset every frame; just before rendering we slide the shadow
// frustum forward along the view so more of the visible street is covered,
// snap it to whole shadow texels (no crawling edges when the camera moves)
// and widen the PCF kernel for a soft penumbra. Maps to a UE directional
// light's Dynamic Shadow Distance + Shadow Sharpness on a single cascade.
import * as T from "three";

const SETTINGS = {
  low: { size: 2048, half: 42, radius: 1.5 },
  high: { size: 3072, half: 54, radius: 2.2 },
};

/** Pure helper: snap a light-space coordinate to the shadow texel grid. */
export function snapToTexel(x, texel) {
  return Math.round(x / texel) * texel;
}

export function createSunShadows(sun, camera, { quality = "high" } = {}) {
  const q = SETTINGS[quality] ?? SETTINGS.high;
  const shadow = sun.shadow;
  if (shadow.mapSize.x !== q.size) {
    shadow.mapSize.set(q.size, q.size);
    shadow.map?.dispose();
    shadow.map = null;
  }
  shadow.radius = q.radius;
  // Normal offset scales with texel size; the small constant bias stops acne
  // on surfaces facing the sun without detaching contact shadows.
  const texel = (2 * q.half) / q.size;
  shadow.normalBias = texel * 1.4;
  shadow.bias = -0.00012;
  Object.assign(shadow.camera, {
    left: -q.half,
    right: q.half,
    top: q.half,
    bottom: -q.half,
    near: 1,
    far: 320,
  });
  shadow.camera.updateProjectionMatrix();

  const dir = new T.Vector3(),
    fwd = new T.Vector3(),
    center = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3();
  const DISTANCE = 140;

  /** Call after the game has placed sun / sun.target for this frame. */
  function update() {
    dir.copy(sun.position).sub(sun.target.position);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-6) fwd.normalize();
    // Centre the box ahead of the player so it covers the view trapezoid.
    center.copy(sun.target.position).addScaledVector(fwd, q.half * 0.55);
    // Light basis for texel snapping.
    right
      .crossVectors(
        Math.abs(dir.y) > 0.99 ? T.Object3D.DEFAULT_UP : up.set(0, 1, 0),
        dir,
      )
      .normalize();
    up.crossVectors(dir, right).normalize();
    const a = snapToTexel(center.dot(right), texel),
      b = snapToTexel(center.dot(up), texel),
      c = center.dot(dir);
    center
      .set(0, 0, 0)
      .addScaledVector(right, a)
      .addScaledVector(up, b)
      .addScaledVector(dir, c);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(dir, DISTANCE);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  return { update, texel };
}
