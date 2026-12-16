import * as T from "three";
import { metalwork } from "./coachwork.ts";
import {
  batch,
  group,
  grain,
  controls,
  rubber,
  ivory,
  ochre,
  steel,
  sides,
} from "./cabin-parts.ts";
import { cabinFor } from "./cabin-layout.ts";
import { buildTaxi } from "./taxi-cabin.ts";
import { buildInterior } from "./fleet-cabin.ts";
import type { CabinLayout } from "./cabin-layout.ts";
import type { Vehicle } from "../types/vehicles.ts";
import type { FareReading } from "./cabin-dials.ts";

const V = T.Vector3;

// The fingers and thumb stay rigidly wrapped around the rim. Blend into a
// second bone across the carpus, pointing the forearm back at a seated elbow.
function arm(
  wheel: T.Group,
  side: number,
  grip: T.Object3D,
  mat: T.MeshStandardMaterial,
  skin: T.MeshStandardMaterial,
) {
  const hand = group(wheel);
  hand.scale.x = side;
  hand.rotation.z = side * 0.32;
  const g = grip.getObjectByName("Grip")!.geometry;
  if (!g.attributes.skinWeight) {
    const p = g.attributes.position;
    const weights = [],
      indices = [];
    for (let i = 0; i < p.count; i++) {
      const w = T.MathUtils.smoothstep(p.getZ(i), 0.05, 0.14);
      weights.push(1 - w, w, 0, 0);
      indices.push(0, 1, 0, 0);
    }
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
  }
  const mesh = new T.SkinnedMesh(g, skin);
  const palm = new T.Bone(),
    wrist = new T.Bone();
  wrist.position.set(0.221, -0.032, 0.091);
  mesh.add(palm);
  palm.add(wrist);
  mesh.bind(new T.Skeleton([palm, wrist]));
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const nail = new T.Mesh(grip.getObjectByName("Thumbnail")!.geometry, skin);
  nail.receiveShadow = true;
  hand.add(mesh, nail);
  const b = batch(wrist, mat);
  // Rolled cuff, watch and cotton thread.
  b.rod([0, 0, 0.156], [0, 0, 0.32], 0.049, 0x252931, 0.055, 24);
  for (let i = 0; i < 3; i++)
    b.ring(0, 0, 0.158 + i * 0.016, 0.045, 0.009, 0x34373b);
  if (side < 0) {
    b.add(
      new T.CylinderGeometry(0.038, 0.036, 0.029, 32)
        .rotateX(Math.PI / 2)
        .scale(0.79, 1, 1)
        .rotateZ(0.22)
        .translate(0, 0, 0.042),
      0x3e2317,
    );
    b.rod([0.027, 0, 0.042], [0.043, 0, 0.042], 0.023, steel, undefined, 32);
    b.rod([0.043, 0, 0.042], [0.044, 0, 0.042], 0.02, rubber, undefined, 32);
    b.rod([0.045, 0, 0.042], [0.045, 0.013, 0.048], 0.001, ivory);
    b.rod([0.045, 0, 0.042], [0.045, -0.008, 0.049], 0.001, ivory);
  } else
    for (let i = 0; i < 4; i++)
      b.add(
        new T.TorusGeometry(0.035, 0.0024, 8, 40)
          .scale(0.765, 1, 1)
          .rotateZ(0.19)
          .translate(0, 0, 0.026 + i * 0.003),
        i === 1 ? ochre : 0xb22517,
      );
  b.build();
  const upper = group(wrist, 0, 0, 0.291);
  const sleeve = batch(upper, mat);
  sleeve.add(new T.SphereGeometry(0.058, 16, 12), 0x252931);
  sleeve.rod([0, 0, 0], [0, 0, 1], 0.057, 0x252931, 0.084, 24);
  sleeve.build();
  const target = new V(),
    axis = new V(0, 0, 1),
    horizontal = new V(1, 0, 0),
    inverse = new T.Quaternion();
  function toWrist(x: number, y: number, z: number) {
    target
      .set(side * x, y, z)
      .applyAxisAngle(horizontal, -wheel.parent!.rotation.x)
      .applyAxisAngle(axis, -wheel.rotation.z - hand.rotation.z);
    target.x *= side;
    return target.sub(wrist.position);
  }
  return () => {
    // Work backwards from the fixed elbow through the column and wheel.
    wrist.quaternion.setFromUnitVectors(
      axis,
      toWrist(0.246, -0.19, 0.48).normalize(),
    );
    const shoulder = toWrist(0.186, 0.135, 0.551)
      .applyQuaternion(inverse.copy(wrist.quaternion).invert())
      .sub(upper.position);
    upper.scale.z = shoulder.length();
    upper.quaternion.setFromUnitVectors(axis, shoulder.normalize());
  };
}

// A single wide, horizontally reversed view supplies all three mirror crops.
// Reuse the sun maps, skip the road reflector and keep the cabin out of its
// own render target. Limit the extra city draw to ten updates per second.
function rearView(scene: T.Scene) {
  const target = new T.WebGLRenderTarget(640, 160, { type: T.HalfFloatType });
  const camera = new T.PerspectiveCamera(31, 4, 0.1, 122);
  const material = new T.MeshBasicMaterial({
    map: target.texture,
    color: 0xc0cbd0,
  });
  function pane(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    angle: number,
    centre: number,
    width: number,
  ) {
    const g = new T.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        centre + (0.5 - uv.getX(i)) * width,
        0.47 + ((uv.getY(i) - 0.5) * width * 4 * h) / w,
      );
    const mesh = new T.Mesh(g, material);
    mesh.rotation.y = angle;
    mesh.position.set(x, y, z);
    parent.add(mesh);
  }
  let last = -Infinity,
    frames = 0;
  function render(
    renderer: T.WebGLRenderer,
    puddles: T.Object3D,
    now: number,
    root: T.Group,
    layout: CabinLayout,
  ) {
    // Also leave two frames free on slower GPUs.
    frames++;
    const elapsed = now - last;
    if (elapsed < 100 || (frames < 3 && elapsed < 400)) return;
    frames = 0;
    last = now;
    camera.position
      .set(0, layout.eye[1], layout.rear)
      .applyMatrix4(root.matrix);
    camera.quaternion.setFromRotationMatrix(root.matrix);
    camera.rotateY(Math.PI);
    camera.rotateX(-0.061);
    const prev = renderer.getRenderTarget(),
      shadows = renderer.shadowMap.autoUpdate,
      wet = puddles.visible;
    try {
      puddles.visible = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(prev);
      renderer.shadowMap.autoUpdate = shadows;
      puddles.visible = wet;
    }
  }
  return {
    pane,
    material,
    render,
    reset() {
      last = -Infinity;
    },
  };
}

// Only the current trim and instrument faces are resident. The hand rig,
// materials and rear camera survive switches between vehicles.
export function createCabin(
  scene: T.Scene,
  reflection: T.Texture,
  grip: T.Object3D,
) {
  const root = group(scene);
  root.name = "Driver cabin";
  root.visible = false;
  root.matrixAutoUpdate = false;
  const view = rearView(scene);
  const mat = metalwork(reflection);
  grain(mat);
  mat.envMapIntensity = 0.84;
  const interior = group(root);
  const column = group(root);
  const wheel = group(column);
  wheel.name = "Steering wheel";
  const rim = group(wheel);
  const skin = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.59,
    envMap: reflection,
    envMapIntensity: 0.48,
  });
  grain(skin);
  const arms = sides.map((s) => arm(wheel, s, grip, mat, skin));

  function clear(parent: T.Object3D) {
    parent.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material !== mat && o.material !== view.material) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    parent.clear();
  }
  let layout: CabinLayout,
    read: (
      speed: number,
      fare: FareReading,
      active: Vehicle,
      dt: number,
    ) => void,
    paint: number;
  function fit(next: CabinLayout, color: number) {
    clear(interior);
    clear(rim);
    layout = next;
    paint = color;
    const [x, y, z] = layout.eye;
    interior.position.set(0, y - 1.225, z - 0.03);
    const truck = layout.wheel === "truck";
    column.position.set(
      x,
      y - (truck ? 0.345 : 0.312),
      z - (truck ? 0.51 : 0.458),
    );
    column.rotation.x = truck
      ? -0.61
      : layout.wall || layout.model === "Omni" || layout.model === "MarutiOmni"
        ? -0.52
        : -0.39;
    wheel.scale.setScalar(truck ? 1.12 : 1);
    const shell = batch(interior, mat);
    controls(shell, x, truck);
    const pane = view.pane.bind(null, interior);
    read =
      layout.model !== "Taxi"
        ? buildInterior(interior, rim, mat, shell, pane, layout, color)
        : buildTaxi(interior, rim, mat, shell, pane, color);
    shell.build();
  }
  let previous: Vehicle | undefined;
  let patientBay: T.Object3D | undefined;
  function update(
    active: Vehicle,
    dt: number,
    speed: number,
    fare: FareReading,
    driver: string,
  ) {
    if (active !== previous) {
      const next = cabinFor(active);
      // The main vehicle is hidden in first person. Reuse its bay without
      // disposing the vehicle's shared geometry when the driver changes cars.
      patientBay?.removeFromParent();
      patientBay =
        next?.model === "Ambulance"
          ? active.getObjectByName("PatientBay")?.clone()
          : undefined;
      if (patientBay) root.add(patientBay);
      const { model, bodyColor } = active.userData;
      const color = model
        ? active.getObjectByName(model + "_paint")?.material.color.getHex()
        : bodyColor;
      if (next !== layout || paint !== color) fit(next!, color);
      view.reset();
      previous = active;
    }
    const body = active.userData.rollBody ?? active;
    body.updateWorldMatrix(true, false);
    root.matrix.copy(body.matrixWorld);
    root.matrixWorldNeedsUpdate = true;
    const steer = active.userData.physics?.steer ?? 0;
    wheel.rotation.z = steer * 1.82;
    skin.color.set(driver === "Mira" ? 0xfff4ee : 0xeecfbd);
    for (const pose of arms) pose();
    read(speed, fare, active, dt);
  }
  function mirrors(
    renderer: T.WebGLRenderer,
    puddles: T.Object3D,
    now: number,
  ) {
    view.render(renderer, puddles, now, root, layout);
  }
  return { root, update, mirrors };
}
