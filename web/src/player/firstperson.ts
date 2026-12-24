// First-person view layered over the chase camera.
//
// The chase camera runs every frame as usual; this then blends its pose
// toward an eye point at the player's (or rider's) head, so toggling glides
// the camera in along the boom and back out again. The look direction is the
// reverse of the chase boom, so yaw/pitch drive both views the same way.
// While the eye is inside the head, that head (and a rider's helmet) is
// collapsed so its back faces never fill the screen.

import * as T from "three";
import { cabinFor } from "../vehicles/cabin-layout.ts";
import { isGlass } from "../vehicles/glass.ts";
import { rushOf } from "../vehicles/handling.ts";
import type { Vehicle } from "../types/vehicles.ts";

interface EyeFrame {
  dt: number;
  yaw: number;
  pitch: number;
  active: Vehicle | null;
  root: T.Object3D;
  enabled?: boolean;
  /** m/s of the active vehicle. */
  speed?: number;
  /** Eye view only while the iron sights are up. */
  sight?: boolean;
  [detail: string]: any;
}

const DURATION = 0.5; // seconds for a full move in or out
const SIGHT_DURATION = 0.16; // snapping up to the iron sights from third person
const FP_FOV = 72; // vertical; the chase camera's ~50 feels zoomed in first person
const RUSH_FOV = 13; // wider at full speed in a vehicle
const ZOOM_FOV = 18; // fully zoomed in with the mouse wheel
// Under an auto's hood, over the handlebar and through the windscreen. The
// seated head is too close to the lining to look out from.
const AUTO_EYE = new T.Vector3(0, 1.48, -0.3);
// Bonnets that fall away too steeply to see from the usual height: lower and
// nearer the windscreen, in car space.
const LOW_HOOD: Record<string, Vec3> = {
  Swift: [0, 1.18, -1.12],
  WagonR: [0, 1.22, -1.14],
};
const ray = new T.Raycaster(),
  down = new T.Vector3();

/**
 * Hood camera for a car without a rider rig. Probe the centreline from
 * the nose and sit above the bonnet where it meets the windscreen. A
 * flat-fronted van has no bonnet, so the eye rides above its front roof edge.
 * Vehicles face local -z. Measured once per car, in car space.
 */
function hoodEye(car: Vehicle) {
  if (car.userData.hoodEye) return car.userData.hoodEye;
  const low = LOW_HOOD[car.userData.model ?? ""];
  if (low) return (car.userData.hoodEye = new T.Vector3(...low));
  car.updateWorldMatrix(true, true);
  // Glass counts: without it the probe falls through the windscreen to the
  // cabin floor. Other transparent meshes are decals and shadows.
  const solid: T.Object3D[] = [];
  car.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.groundShadow) return;
    if (!o.material.transparent || isGlass(o, o.material)) solid.push(o);
  });
  const toLocal = car.matrixWorld.clone().invert(),
    box = new T.Box3(),
    part = new T.Box3();
  for (const o of solid) {
    o.geometry.computeBoundingBox();
    box.union(
      part
        .copy(o.geometry.boundingBox)
        .applyMatrix4(new T.Matrix4().multiplyMatrices(toLocal, o.matrixWorld)),
    );
  }
  down
    .set(0, -1, 0)
    .applyQuaternion(car.getWorldQuaternion(new T.Quaternion()));
  const heightAt = (z: number) => {
    ray.set(car.localToWorld(new T.Vector3(0, box.max.y + 1, z)), down);
    const hit = ray.intersectObjects(solid, false)[0];
    return hit ? car.worldToLocal(hit.point.clone()).y : null;
  };
  // Centre-line roof profile from the nose back to mid-car. The bumper and
  // bonnet rise from the nose; the windscreen base is the next place the
  // profile climbs steeply (over 10.5 cm across two samples).
  const front = box.min.z,
    profile: { z: number; h: number }[] = [];
  for (let z = front + 0.05; z < 0; z += 0.08) {
    const h = heightAt(z);
    if (h != null) profile.push({ z, h });
  }
  const roof = Math.max(...profile.map((s) => s.h), 0.5);
  const screen = profile.find(
    (s, i) => i >= 2 && s.z > front + 0.3 && s.h - profile[i - 2].h > 0.105,
  );
  let eye;
  if (screen) {
    const at = Math.max(front + 0.35, screen.z - 0.3);
    eye = new T.Vector3(0, (heightAt(at) ?? screen.h) + 0.36, at);
  } else eye = new T.Vector3(0, roof + 0.3, front + 0.3);
  return (car.userData.hoodEye = eye);
}

const ease = (t: number) => t * t * (3 - 2 * t);

export function createFirstPerson(camera: T.PerspectiveCamera) {
  let on = false,
    hood = false,
    blend = 0,
    zoom = 0, // 0 = FP_FOV, 1 = ZOOM_FOV; eased toward desiredZoom
    desiredZoom = 0;
  const inCabin = (active: Vehicle | null) => on && !hood && !!cabinFor(active);
  const headTurn = new T.Euler(0, 0, 0, "YXZ");
  let rush = 0;
  const wide = () => FP_FOV + RUSH_FOV * rush;
  const fpFov = () => wide() + (ZOOM_FOV - wide()) * zoom;
  const hidden: (
      | [T.Object3D, "scale", number]
      | [T.Object3D, "visible", boolean]
    )[] = [],
    chasePos = new T.Vector3(),
    chaseQ = new T.Quaternion(),
    fpQ = new T.Quaternion(),
    eye = new T.Vector3(),
    forward = new T.Vector3(),
    flat = new T.Vector3(),
    look = new T.Vector3();

  function restore() {
    for (const [o, prop, value] of hidden.splice(0))
      if (prop === "scale") o.scale.setScalar(value);
      else o.visible = value;
  }
  function collapse(bone: T.Object3D | null | undefined) {
    if (!bone) return;
    hidden.push([bone, "scale", 1]);
    bone.scale.setScalar(1e-3);
  }
  function hide(o: T.Object3D) {
    hidden.push([o, "visible", o.visible]);
    o.visible = false;
  }

  /** Eye in world space: head bone of the rider/player, else a car seat. */
  function eyePoint(active: Vehicle | null, root: T.Object3D) {
    // From a car's hood the driver stays in their seat behind the lens.
    const rider = cabinFor(active) ? null : active?.getObjectByName("Rider");
    const head = active
      ? rider?.getObjectByName("Head")
      : root.getObjectByName("Head");
    flat.set(forward.x, 0, forward.z).normalize();
    if (head && rider && active!.userData.auto) {
      const cab = rider.parent!;
      cab.updateWorldMatrix(true, false);
      return { point: cab.localToWorld(eye.copy(AUTO_EYE)), head, rider };
    }
    if (head) {
      head.updateWorldMatrix(true, false);
      return {
        point: head
          .getWorldPosition(eye)
          .addScaledVector(flat, 0.11)
          .setY(eye.y + 0.09),
        head,
        rider,
      };
    }
    active!.updateWorldMatrix(true, false);
    return {
      point: active!.localToWorld(eye.copy(hoodEye(active!))),
      head: null,
      rider,
    };
  }

  /** Call right after the chase camera has posed `camera` for this frame. */
  // `sight` holds the eye view only while the iron sights are up (RMB), and
  // moves much faster than the V toggle so aiming feels immediate.
  function update({
    dt,
    yaw,
    pitch,
    active,
    root,
    enabled = true,
    sight,
    speed = 0,
  }: EyeFrame) {
    rush = T.MathUtils.damp(rush, active ? rushOf(active, speed) : 0, 3, dt);
    restore();
    if (!active) hood = false;
    const cabin = enabled && inCabin(active);
    const target = (on || sight) && enabled ? 1 : 0;
    blend = T.MathUtils.clamp(
      blend +
        Math.sign(target - blend) * (dt / (on ? DURATION : SIGHT_DURATION)),
      0,
      1,
    );
    // Cut to the seat. Gliding there would pass through the roof and seat back.
    if (cabin) blend = 1;
    else if (active?.userData.auto) blend = target;
    const t = ease(blend);
    if (!on || !enabled) desiredZoom = 0;
    zoom = T.MathUtils.damp(zoom, desiredZoom, 10, dt);
    if (Math.abs(zoom - desiredZoom) < 1e-4) zoom = desiredZoom;
    camera.zoom =
      1 +
      (Math.tan(T.MathUtils.degToRad(camera.fov / 2)) /
        Math.tan(T.MathUtils.degToRad(fpFov() / 2)) -
        1) *
        t;
    camera.updateProjectionMatrix();
    if (t === 0) return 0;

    if (cabin) {
      const body = active!.userData.rollBody ?? active;
      camera.position.fromArray(cabinFor(active)!.eye);
      body!.localToWorld(camera.position);
      body!.getWorldQuaternion(camera.quaternion);
      headTurn.set(-pitch, yaw - active!.rotation.y, 0);
      camera.quaternion.multiply(fpQ.setFromEuler(headTurn));
      return t;
    }

    // Look along the reverse of the chase boom.
    forward.set(
      -Math.sin(yaw) * Math.cos(pitch),
      -Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    const { point, head, rider } = eyePoint(active, root);
    chasePos.copy(camera.position);
    chaseQ.copy(camera.quaternion);
    camera.position.copy(point);
    camera.lookAt(look.copy(point).add(forward));
    fpQ.copy(camera.quaternion);
    camera.position.lerpVectors(chasePos, point, t);
    // Arc over the cabin so the glide into a car never passes through it.
    if (active && !rider) camera.position.y += 4 * t * (1 - t) * 0.9;
    camera.quaternion.slerpQuaternions(chaseQ, fpQ, t);

    // Only once the lens is about to enter the head, so the glide in never
    // shows a headless body.
    if (camera.position.distanceToSquared(point) < 0.35 ** 2) {
      collapse(head);
      // The riding helmet and anything else beside the body sits on the head.
      if (rider) for (const o of rider.children.slice(1)) hide(o);
    }
    return t;
  }

  return {
    update,
    inCabin,
    nextView(active: Vehicle | null) {
      if (inCabin(active)) return "Hood view";
      if (on) return "Third person";
      return cabinFor(active) ? "Driver’s seat" : "First person";
    },
    toggle(active: Vehicle | null) {
      hood = inCabin(active);
      on = !on || hood;
      if (!on || hood) desiredZoom = 0;
      return on;
    },
    /** Mouse-wheel zoom while in first person; amount > 0 zooms in. */
    zoomBy(amount: number) {
      if (on) desiredZoom = T.MathUtils.clamp(desiredZoom + amount, 0, 1);
    },
    /** Mouse-look scale: slower aim while zoomed in, so the view stays steady. */
    get lookScale() {
      return 1 + (fpFov() / FP_FOV - 1) * ease(blend);
    },
    get on() {
      return on;
    },
    get blend() {
      return blend;
    },
  };
}
