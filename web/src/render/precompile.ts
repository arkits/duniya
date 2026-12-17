// Shader programs ahead of the first frame that needs them.
//
// Three.js links a program and waits for it the first time a material draws,
// one after another: seconds of frozen frames at startup and whenever the
// number of lights changes, as it does in every arena. Started together, the
// driver spreads the work over its threads and the page stays responsive.
import { Sphere, Vector3 } from "three";
import { asBothSides } from "./shared-shaders.ts";
import type {
  WebGLRenderTarget,
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Object3D,
} from "three";
import type { InstancedMesh } from "three";

const sphere = new Sphere(),
  eye = new Vector3();

/**
 * Pure-ish: the drawables of `scene` that may show up around `camera`. Within
 * an infinite reach those count that are put away for now.
 */
export function drawablesAround(
  scene: Scene,
  camera: PerspectiveCamera,
  reach: number,
) {
  const list: Object3D[] = [];
  eye.setFromMatrixPosition(camera.matrixWorld);
  for (const top of scene.children) {
    if (!top.visible && !top.userData.standIn && reach < Infinity) continue;
    // Hidden parts count: effects flash up in the middle of a fight.
    top.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      if (o.userData.split || o.userData.shadowOnly) return;
      if (o.frustumCulled && !o.isSprite) {
        const { geometry } = o;
        if ((o as InstancedMesh).boundingSphere)
          sphere.copy((o as InstancedMesh).boundingSphere!);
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

/** Start compiling what `list` needs with the lights of `scene`. */
export function compileFor(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  target: WebGLRenderTarget,
  list: Object3D[],
) {
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target); // the target's format is part of the key
  // compile() walks one object for materials and another for lights.
  asBothSides(new Set(list.flatMap((o) => o.material ?? [])), () =>
    renderer.compile(
      {
        traverse: (visit: (o: Object3D) => void) => list.forEach(visit),
        traverseVisible() {},
      } as unknown as Object3D,
      camera,
      scene,
    ),
  );
  renderer.setRenderTarget(before);
}

/**
 * Compile what `scene` needs with its current lights, for drawing to `target`.
 * @returns settles once drawing no longer has to wait
 */
export async function precompile(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  target: WebGLRenderTarget,
  reach: number,
): Promise<void> {
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const list = drawablesAround(scene, camera, reach);
  compileFor(renderer, scene, camera, target, list);
  const end = performance.now() + 20000; // a lost context never gets ready
  while (
    performance.now() < end &&
    !renderer.info.programs!.every((program) =>
      (program as unknown as { isReady(): boolean }).isReady(),
    )
  )
    await new Promise((resolve) => setTimeout(resolve, 8));
}
