import {
  BufferGeometry,
  Euler,
  Float32BufferAttribute,
  MathUtils,
  Quaternion,
} from "three";
import { createBlink } from "./kabir.ts";
import type { Object3D } from "three";

const { smoothstep, clamp } = MathUtils;
const shapes = new WeakMap<BufferGeometry, BufferGeometry>();

// Both GLBs use the same millimetre-space facial loops. Bake relative
// shapes once, sharing them between the pedestrian and riding rigs while
// keeping their weights independent. Preserve the artist's split normals.
function faceShapes(source: BufferGeometry, mm: number, stubble: boolean) {
  if (shapes.has(source)) return shapes.get(source);
  // A separate morph list leaves the loaded GLB usable for other clones.
  // The index and all bind attributes can stay on their original buffers.
  const g = new BufferGeometry().setIndex(source.index);
  for (const [name, attr] of Object.entries(source.attributes))
    g.setAttribute(name, attr);
  g.morphTargetsRelative = source.morphTargetsRelative;
  for (const [name, attrs] of Object.entries(source.morphAttributes))
    g.morphAttributes[name as "position"] = attrs.slice();
  const { position, uv, normal } = g.attributes;
  const target = () => new Float32BufferAttribute(position.count * 3, 3);
  const gazeX = (!stubble && target()) as Float32BufferAttribute,
    gazeY = (!stubble && target()) as Float32BufferAttribute,
    brow = (!stubble && target()) as Float32BufferAttribute,
    breath = target();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / mm,
      y = position.getY(i) / mm,
      z = position.getZ(i) / mm;
    if (y < 1510 || y > 1715 || z < 22) continue;
    const u = uv.getX(i) * 2048 - 1404,
      v = 830 - uv.getY(i) * 1536;
    if (!stubble && Math.max(Math.abs(u), Math.abs(v)) < 72) {
      // Follow the tangent of the convex cap in anatomy.py. Keep the
      // outermost ring seated under the lids, even at full excursion.
      const r = Math.hypot(u, v) / 3.14;
      const gain = mm * (1 - smoothstep(r, 6, 18));
      gazeX.setXYZ(
        i,
        2.35 * gain,
        0,
        -2.35 * gain * ((0.058 * u) / 3.14 + 0.055 * Math.sign(x)),
      );
      gazeY.setXYZ(i, 0, 1.38 * gain, (-1.38 * gain * 0.058 * v) / 3.14);
      continue;
    }
    const d = Math.abs(x),
      front = smoothstep(z, 37, 79);
    const patch = (cx: number, cy: number, w: number, h: number) =>
      front * Math.exp(-(((d - cx) / w) ** 2 + ((y - cy) / h) ** 2));
    // Leave the lid margin and lashes alone. The inner brow pulls in and
    // down under effort while the outer arch moves much less.
    if (!stubble) {
      const arch = patch(22, 1664, 22, 14) * smoothstep(y, 1651, 1659);
      const cheek = patch(43, 1624, 18, 11);
      brow.setXYZ(
        i,
        -Math.sign(x) * 1.55 * arch * mm,
        (-3.85 * arch + 1.28 * cheek) * mm,
        1.25 * arch * mm,
      );
    }
    // The jaw pivots slightly down and back, with a smaller movement at
    // the lips and a little dilation at the base of the nose.
    const jaw =
      smoothstep(z, 22, 85) *
      (1 - smoothstep(y, 1567, 1587)) *
      smoothstep(y, 1510, 1540);
    const nostril = patch(12, 1599, 7, 5);
    const corner = patch(22, 1580, 9, 8);
    breath.setXYZ(
      i,
      Math.sign(x) * (0.85 * nostril + 0.98 * corner) * mm,
      (-3.75 * jaw - 0.79 * corner) * mm,
      (-1.22 * jaw + 0.5 * nostril) * mm,
    );
  }
  // Normal deltas use the same topology on both sides of the subtraction,
  // so boundaries at UV seams do not acquire an extra crease at full weight.
  const scratch = position.clone();
  const base = normal.clone();
  g.setAttribute("normal", base);
  g.computeVertexNormals();
  g.setAttribute("position", scratch);
  for (const [name, delta] of Object.entries({ gazeX, gazeY, brow, breath })) {
    if (!delta) continue;
    const n = target();
    for (let i = 0; i < scratch.array.length; i++)
      scratch.array[i] = position.array[i] + delta.array[i];
    g.setAttribute("normal", n);
    g.computeVertexNormals();
    for (let i = 0; i < n.array.length; i++) n.array[i] -= base.array[i];
    delta.name = name;
    g.morphAttributes.position!.push(delta);
    g.morphAttributes.normal!.push(n);
  }
  g.setAttribute("normal", normal);
  g.setAttribute("position", position);
  shapes.set(source, g);
  return g;
}

// Layer a glance over the retargeted clip. Restore before the next mixer
// tick because the mixer can skip writing an unchanged quaternion.
export function createHeadMotion(body: Object3D) {
  const expression = createExpression(body);
  const head = body.getObjectByName("Head")!;
  const pose = head.quaternion.clone();
  const glance = new Quaternion(),
    angles = new Euler(0, 0, 0, "YXZ");
  return {
    restore() {
      head.quaternion.copy(pose);
    },
    apply(seconds: number, effort: number, focus: number, turn: number) {
      pose.copy(head.quaternion);
      const { yaw, pitch } = expression(seconds, effort, focus, turn);
      angles.set(pitch, yaw, 0);
      head.quaternion.multiply(glance.setFromEuler(angles));
    },
  };
}

// Fixations in head space. The eyes acquire a new target first, the head
// follows after a short delay, and the eyes compensate for that rotation.
// Return to centre at the wrap to keep the position continuous.
const looks = [
  [0, 0, 0],
  [1.14, 0.65, -0.3],
  [1.56, 0.47, -0.23],
  [2.19, 0, 0.07],
  [4.87, -0.89, 0.29],
  [5.64, -0.78, 0.12],
  [6.26, 0, 0],
  [8.22, 0.23, -0.51],
  [8.83, 0, 0],
  [10.47, 0.91, 0.15],
  [11.8, 0.62, 0.06],
  [12.26, 0, -0.04],
  [13.94, -0.4, -0.12],
  [14.63, 0, 0],
];

export function createExpression(body: Object3D) {
  const skin =
    body.getObjectByName("Kabir_Skin") ?? body.getObjectByName("Mira_Skin");
  const mira = skin?.name === "Mira_Skin";
  const stubble = body.getObjectByName("Kabir_Hair");
  for (const mesh of [skin, stubble]) {
    if (!mesh || mesh.morphTargetDictionary.breath !== undefined) continue;
    const first = mesh.morphTargetInfluences.length;
    mesh.geometry = faceShapes(
      mesh.geometry,
      mira ? 0.00097 : 0.001,
      mesh === stubble,
    );
    for (const attr of mesh.geometry.morphAttributes.position.slice(first)) {
      mesh.morphTargetDictionary[attr.name] = mesh.morphTargetInfluences.length;
      mesh.morphTargetInfluences.push(0);
    }
  }
  const blink = createBlink(body);
  const head = { yaw: 0, pitch: 0 };
  return (seconds: number, effort = 0, focus = 0, turn = 0) => {
    const t = (seconds * (mira ? 0.937 : 1)) % 15.3;
    let i = looks.length - 1;
    while (i > 0 && looks[i][0] > t) i--;
    const [start, x, y] = looks[i],
      prev = looks[Math.max(0, i - 1)];
    const eye = smoothstep(t - start, 0, 0.073);
    const follow = smoothstep(t - start, 0.083, 0.389);
    const freedom = (1 - focus) * (1 - 0.92 * effort);
    const sign = mira ? -1 : 1;
    const hx = (prev[1] + follow * (x - prev[1])) * freedom * sign;
    const hy = (prev[2] + follow * (y - prev[2])) * freedom;
    const ex = (prev[1] + eye * (x - prev[1])) * freedom * sign;
    const ey = (prev[2] + eye * (y - prev[2])) * freedom;
    head.yaw = 0.154 * hx;
    head.pitch = -0.079 * hy;
    const breath = 0.5 - 0.5 * Math.cos(seconds * 1.75);
    const tight = effort * 0.18 + focus * 0.055 + 0.09 * Math.max(0, -ey);
    const open = 1 - blink(t, tight);
    if (skin) {
      const w = skin.morphTargetInfluences,
        k = skin.morphTargetDictionary;
      w[k.gazeX] = open * clamp(ex - 0.64 * hx + 0.78 * turn, -1, 1);
      w[k.gazeY] = open * clamp(ey - 0.61 * hy, -1, 1);
      w[k.brow] = clamp(
        0.78 * effort + focus * 0.21 - 0.35 * Math.abs(hx),
        -0.4,
        1,
      );
      w[k.breath] =
        0.1 * breath + effort * (0.54 + 0.34 * Math.sin(seconds * 4.9));
      if (stubble)
        stubble.morphTargetInfluences[stubble.morphTargetDictionary.breath] =
          w[k.breath];
    }
    return head;
  };
}
