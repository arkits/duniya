import * as T from "three";
import type { Tile } from "../../types/open-world.ts";
import { onApproach } from "./approaches.ts";
import { groundAt } from "./tile.ts";

// The queue is part of the forecourt scenery. Keep the aisle to the
// entrance open and break the line where people board beside the stalls.
const bays = [
  [6.92, 38.15, -0.54],
  [4.09, 32.8, -0.83],
  [6.97, 30.21, -0.18],
  [7.84, 26.45, -0.25],
  [8.43, 22.78, -0.41],
  [-4.32, 37.35, 2.52],
  [-8.08, 26.2, 2.64],
  [-10.34, 22.6, 2.9],
];

function parkingFrame(tile: Tile, [u, v, turn]: number[]) {
  const { x, z, yaw } = onApproach("bandraStation", u, v);
  const angle = yaw + Math.PI + turn,
    c = Math.cos(angle),
    s = Math.sin(angle);
  // Fit the three tyres to the slope, including the camber across the bay.
  const height = (i: number, j: number) =>
    groundAt(tile, x + i * c + j * s, z - i * s + j * c);
  const left = height(-0.669, 0.803),
    right = height(0.669, 0.803),
    front = height(0, -1.09);
  const slope = ((left + right) * 0.5 - front) / 1.893;
  const across = new T.Vector3(c, (right - left) / 1.338, -s).normalize();
  const along = new T.Vector3(s, slope, c);
  const up = new T.Vector3().crossVectors(along, across).normalize();
  along.crossVectors(across, up);
  return new T.Matrix4()
    .makeBasis(across, up, along)
    .setPosition(x - tile.ox, front + 1.09 * slope + 0.005, z - tile.oz);
}

// Reuse the finished vehicle's glass, trim and wheels across all bays.
// Only the lower body needs its own paint.
export function createBandraAutos(source: T.Object3D) {
  source.updateMatrixWorld(true);
  const parts: { mesh: T.Mesh; paint: T.Material | T.Material[] }[] = [];
  source.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    let paint = node.material;
    if (paint instanceof T.MeshStandardMaterial && paint.name === "24262a") {
      paint = paint.clone();
      paint.color.setHex(0x197852);
    }
    parts.push({ mesh: node, paint });
  });
  // Contact darkening follows the chassis on the same three-point plane,
  // including at distances where the directional shadow map ends.
  const plane = new T.PlaneGeometry(2.7, 4.3, 12, 20)
    .rotateX(-Math.PI / 2)
    .translate(0, 0.022, 0.07);
  const pos = plane.attributes.position;
  const rgba = new T.BufferAttribute(new Float32Array(pos.count * 4), 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const d = Math.hypot(x / 1.31, z / 2.09);
    const tyre = Math.min(
      Math.hypot(Math.abs(x) - 0.669, z - 0.803),
      Math.hypot(x, z + 1.09),
    );
    const alpha =
      0.57 * (1 - T.MathUtils.smoothstep(d, 0.29, 1)) +
      0.39 * (1 - T.MathUtils.smoothstep(tyre, 0.08, 0.4));
    rgba.setW(i, alpha);
  }
  plane.setAttribute("color", rgba);
  const contact = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
  });
  return (tile: Tile) => {
    const frames = bays.map((bay) => parkingFrame(tile, bay));
    const queue = parts.map(({ mesh: part, paint }) => {
      const mesh = new T.InstancedMesh(part.geometry, paint, frames.length);
      mesh.name = "Bandra auto rank";
      mesh.receiveShadow = mesh.castShadow = true;
      const m = new T.Matrix4();
      frames.forEach((frame, i) =>
        mesh.setMatrixAt(i, m.multiplyMatrices(frame, part.matrixWorld)),
      );
      return mesh;
    });
    const shadows = new T.InstancedMesh(plane, contact, frames.length);
    frames.forEach((frame, i) => shadows.setMatrixAt(i, frame));
    shadows.name = "Auto contact shadows";
    queue.push(shadows);
    return queue;
  };
}
