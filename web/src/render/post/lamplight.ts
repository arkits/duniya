// Street lamps light the picture after it is drawn, from its depth: whatever is
// seen under a lamp catches the light, from the tar to the shoes standing on
// it. At half resolution; the composite scales it up along the depth and
// brightens each surface by its own colour.
import * as T from "three";
import { drawn, lightMaterial } from "../lamp-glow.ts";
import { depthDefines, target } from "./pass.ts";

export function createLamplight(renderer: T.WebGLRenderer) {
  const light = target({ format: T.RedFormat, minFilter: T.NearestFilter });
  const depth = { value: null as T.DepthTexture | null },
    projInv = { value: new T.Matrix4() },
    fogDensity = { value: 0 },
    ground = { value: new T.Vector4() };
  const material = lightMaterial(
    { depth, projInv, fogDensity, ground },
    depthDefines(renderer),
  );
  const volumes = new T.Scene(),
    spare: T.InstancedMesh[] = [],
    black = new T.Color(0),
    was = new T.Color();
  volumes.matrixWorldAutoUpdate = false;

  function volume(i: number) {
    if (spare[i]) return spare[i];
    const mesh = new T.InstancedMesh(drawn[i].geometry, material, 0);
    mesh.frustumCulled = false; // the scene has seen to it
    mesh.onBeforeRender = () => {
      ground.value.copy(mesh.geometry.userData.ground);
      material.uniformsNeedUpdate = true;
    };
    return (spare[i] = mesh);
  }

  /** @returns whether any lamp is in view */
  function render(
    depthTexture: T.DepthTexture | null,
    camera: T.PerspectiveCamera,
    fog: number,
  ) {
    if (!drawn.length) return false;
    volumes.children = drawn.map((batch, i) => {
      const mesh = volume(i);
      mesh.geometry = batch.geometry;
      mesh.instanceMatrix = batch.matrices;
      mesh.count = batch.count;
      mesh.matrixWorld.copy(batch.world);
      return mesh;
    });
    depth.value = depthTexture;
    projInv.value.copy(camera.projectionMatrixInverse);
    fogDensity.value = fog;
    renderer.getClearColor(was);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(light);
    renderer.setClearColor(black, 0);
    renderer.clear();
    renderer.render(volumes, camera);
    renderer.setClearColor(was, alpha);
    return true;
  }
  return {
    texture: light.texture,
    setSize: (w: number, h: number) =>
      light.setSize(Math.ceil(w / 2), Math.ceil(h / 2)),
    render,
  };
}
