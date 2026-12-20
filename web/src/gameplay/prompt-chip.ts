import { Box3, MathUtils, Vector3 } from "three";
import type { PerspectiveCamera } from "three";
import type { Vehicle } from "../types/vehicles.ts";

// Pin the interaction chip just above the vehicle's roof (or handlebars) in
// screen space, so it reads as attached to that vehicle in the world.
const promptBox = new Box3(),
  promptMesh = new Box3(),
  promptAt = new Vector3();
export function pinPrompt(
  el: HTMLElement,
  car: Vehicle,
  camera: PerspectiveCamera,
) {
  if (car.userData.promptHeight === undefined) {
    // Visible solid meshes only: skips hidden roof racks and shadow decals.
    promptBox.makeEmpty();
    car.updateMatrixWorld(true);
    car.traverseVisible((o) => {
      if (!o.isMesh || o.material.transparent) return;
      o.geometry.computeBoundingBox();
      promptBox.union(
        promptMesh.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld),
      );
    });
    car.userData.promptHeight = promptBox.max.y - car.position.y;
  }
  pinAt(el, car.position, car.userData.promptHeight, camera);
}
export function pinAt(
  el: HTMLElement,
  position: Vector3,
  height: number,
  camera: PerspectiveCamera,
) {
  camera.updateMatrixWorld();
  promptAt
    .copy(position)
    .setY(position.y + height + 0.15)
    .project(camera);
  // Roof above the top of the frame (vehicle right beside the camera): fall
  // back to its body centre so the chip stays over the visible part.
  // NDC z leaves [0, 1] (reversed depth) or [-1, 1] behind the camera.
  const behindCamera = (p: Vector3) =>
    camera.reversedDepth ? p.z < 0 : p.z > 1;
  if (promptAt.y > 0.92 && !behindCamera(promptAt))
    promptAt
      .copy(position)
      .setY(position.y + height * 0.5)
      .project(camera);
  const behind = behindCamera(promptAt);
  el.classList.toggle("off", behind);
  if (behind) return;
  const w = el.offsetWidth,
    h = el.offsetHeight,
    x = MathUtils.clamp(
      ((promptAt.x + 1) / 2) * innerWidth,
      w / 2 + 12,
      innerWidth - w / 2 - 12,
    ),
    y = MathUtils.clamp(
      ((1 - promptAt.y) / 2) * innerHeight,
      h + 18,
      innerHeight - 60,
    );
  el.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h - 8)}px)`;
}
