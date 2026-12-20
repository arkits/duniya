import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gripFrames } from "./fist-fight.ts";

// Points in the standing scan's frame, before the resident's scale. The
// upper hand steers while the lower hand pulls the fan across the ground.
const V = T.Vector3;
const strokes = [-0.68, -0.21, 0.26].map((x, i) => {
  const tip = new V(x, 0, i === 1 ? 0.73 : 0.59);
  const top = new V(0.17 - 0.12 * x, 1.36, 0.28);
  return { tip, top };
});
export function sweepingFrames(rest: T.BufferGeometry) {
  const scale = 1.8595 / 1.73;
  return gripFrames(
    rest,
    true,
    strokes.map(({ tip, top }) => [
      tip.clone().lerp(top, 0.72).multiplyScalar(scale),
      top.clone().multiplyScalar(scale),
    ]),
  );
}

// Bamboo, a bound bundle and a fan of individual palm ribs. Build with the
// bristle ends on y=0 so they stay flush through the whole stroke.
function broom() {
  const parts: T.BufferGeometry[] = [];
  function rod(
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    t: number,
    color: number,
    sides = 6,
  ) {
    const axis = b.clone().sub(a);
    const g = new T.CylinderGeometry(t, r, axis.length(), sides);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()),
    );
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const c = new T.Color(color),
      rgb = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i);
    parts.push(g.setAttribute("color", new T.BufferAttribute(rgb, 3)));
  }
  const stick = (lo: number, hi: number, r: number, color: number) =>
    rod(new V(0, lo, 0), new V(0, hi, 0), r, r, color, 9);
  stick(0.27, 1.61, 0.016, 0xb48249);
  for (let i = 0; i < 6; i++)
    stick(0.52 + i * 0.2, 0.528 + i * 0.2, 0.0175, 0x815a35);
  for (let i = 0; i < 63; i++) {
    const u = ((i % 21) - 10) / 10,
      v = Math.floor(i / 21) - 1;
    rod(
      new V(
        0.23 * u + 0.006 * Math.cos(i),
        0.015 * (1 + Math.sin(43 * i)),
        0.022 * v + 0.009 * Math.sin(i),
      ),
      new V(0.017 * u, 0.49 + 0.03 * Math.cos(i), 0.012 * v),
      0.005,
      0.008,
      [0xcba56e, 0xa47546, 0xe1be83, 0x8d6038, 0xb28d56][i % 5],
      4,
    );
  }
  rod(new V(-0.102, 0.28, 0), new V(0.102, 0.28, 0), 0.012, 0.012, 0x72492b);
  for (let i = 0; i < 6; i++)
    stick(
      0.363 + i * 0.016,
      0.379 + i * 0.016,
      0.074 - i * 0.006,
      i % 2 ? 0x297c74 : 0x4f9d90,
    );
  return mergeGeometries(parts);
}

export function streetBrooms(scene: T.Object3D, count: number) {
  const mesh = new T.InstancedMesh(
    broom(),
    new T.MeshStandardMaterial({ vertexColors: true }),
    count,
  );
  mesh.name = "Palm brooms";
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const tip = new V(),
    axis = new V(),
    matrix = new T.Matrix4();
  const weights = { morphTargetInfluences: [0, 0] };
  return {
    reset() {
      mesh.count = 0;
    },
    sweep(body: T.Matrix4, phase: number) {
      const t = Math.sin(phase + 0.17 * Math.sin(phase * 2));
      const end = strokes[t < 0 ? 0 : 2];
      const mid = strokes[1];
      tip.lerpVectors(mid.tip, end.tip, Math.abs(t));
      axis
        .lerpVectors(mid.top, end.top, Math.abs(t))
        .sub(tip)
        .divideScalar(mid.top.y);
      matrix
        .makeShear(0, 0, axis.x, axis.z, 0, 0)
        .setPosition(tip)
        .premultiply(body);
      mesh.setMatrixAt(mesh.count++, matrix);
      weights.morphTargetInfluences[0] = 1 - Math.abs(t);
      weights.morphTargetInfluences[1] = Math.max(0, t);
      return weights;
    },
    flush() {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
