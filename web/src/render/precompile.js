// Shader programs ahead of the first frame that needs them.
//
// Three.js links a program and waits for it the first time a material draws,
// one after another: seconds of frozen frames at startup and whenever the
// number of lights changes, as it does in every arena. Started together, the
// driver spreads the work over its threads and the page stays responsive.
import { Sphere, Vector3 } from "three";

const sphere = new Sphere(),
  eye = new Vector3();

/** Pure-ish: the drawables of `scene` that may show up around `camera`. */
export function drawablesAround(scene, camera, reach) {
  const list = [];
  eye.setFromMatrixPosition(camera.matrixWorld);
  for (const top of scene.children) {
    if (!top.visible) continue;
    // Hidden parts count: effects flash up in the middle of a fight.
    top.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      if (o.userData.split || o.userData.shadowOnly) return;
      if (o.frustumCulled && !o.isSprite) {
        const { geometry } = o;
        if (o.boundingSphere) sphere.copy(o.boundingSphere);
        else {
          if (!geometry.boundingSphere) geometry.computeBoundingSphere();
          sphere.copy(geometry.boundingSphere);
        }
        sphere.applyMatrix4(o.matrixWorld);
        if (sphere.distanceToPoint(eye) > reach) return;
      }
      list.push(o);
    });
  }
  return list;
}

/**
 * Compile what `scene` needs with its current lights, for drawing to `target`.
 * @returns {Promise<void>} settles once drawing no longer has to wait
 */
export async function precompile(renderer, scene, camera, target, reach) {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const list = drawablesAround(scene, camera, reach);
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target); // the target's format is part of the key
  // compile() walks one object for materials and another for lights.
  renderer.compile(
    { traverse: (visit) => list.forEach(visit), traverseVisible() {} },
    camera,
    scene,
  );
  renderer.setRenderTarget(before);
  const end = performance.now() + 20000; // a lost context never gets ready
  while (
    performance.now() < end &&
    !renderer.info.programs.every((program) => program.isReady())
  )
    await new Promise((resolve) => setTimeout(resolve, 8));
}
