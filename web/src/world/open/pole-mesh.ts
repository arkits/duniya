// Models of the electricity poles of wires.ts, painted vertex by vertex so
// one material draws them all. In each pole's frame +Z faces the carriageway
// and the wires run along X.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { POLE } from "./wires.ts";

const CONCRETE = 0x8e8b83,
  IRON = 0x2f2e2b,
  PORCELAIN = 0xd2ccbf,
  ENAMEL = 0xe4dfd3,
  DANGER = 0xa52a22,
  BOX = 0x55625a;

function painted(geometry: T.BufferGeometry, hex: number) {
  const c = new T.Color(hex),
    n = geometry.attributes.position.count,
    colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  return geometry;
}
const box = (
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  hex: number,
) => painted(new T.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** A square bar from one point to another. */
function strut(from: number[], to: number[], w: number, hex: number) {
  const a = new T.Vector3(...from),
    b = new T.Vector3(...to),
    dir = b.clone().sub(a);
  const g = new T.BoxGeometry(w, dir.length(), w);
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      dir.normalize(),
    ),
  );
  const mid = a.add(b).multiplyScalar(0.5);
  return painted(g.translate(mid.x, mid.y, mid.z), hex);
}
/** A tapered square shaft, deeper across the road than along it. */
function shaft(h: number, base: number, top: number) {
  return painted(
    new T.CylinderGeometry(top * Math.SQRT2, base * Math.SQRT2, h, 4, 1)
      .rotateY(Math.PI / 4)
      .scale(0.68, 1, 1)
      .translate(0, h / 2, 0),
    CONCRETE,
  );
}
function merged(parts: T.BufferGeometry[]) {
  const g = mergeGeometries(parts)!;
  g.deleteAttribute("uv");
  return g;
}

/** Line pole, line pole with a junction box, service pole. */
export function poleModels() {
  const { height, arm, wire, pins, clamp, serviceHeight, serviceClamp } = POLE;
  const face = (y: number, base: number, top: number, h: number) =>
    base + ((top - base) * y) / h;
  const line = [
    shaft(height, 0.13, 0.07),
    // Steel channel crossarm, braced to the shaft.
    box(0.075, 0.09, 1.85, 0, arm, 0.15, IRON),
    strut([0, arm - 0.75, 0.06], [0, arm - 0.03, -0.5], 0.035, IRON),
    strut([0, arm - 0.75, 0.06], [0, arm - 0.03, 0.8], 0.035, IRON),
    ...pins.map((v) =>
      painted(
        // Seated a centimetre into the arm.
        new T.CylinderGeometry(0.03, 0.05, wire - arm - 0.035, 7).translate(
          0,
          (wire + arm + 0.035) / 2,
          v,
        ),
        PORCELAIN,
      ),
    ),
    // The clamp the cables hang from, and the band holding it on.
    box(0.05, 0.05, 0.6, 0, clamp, 0.22, IRON),
    box(0.17, 0.07, 0.22, 0, clamp, 0, IRON),
    box(0.15, 0.05, 0.2, 0, arm - 0.75, 0, IRON),
    // Enamelled danger plate facing the road.
    box(0.17, 0.2, 0.01, 0, 2.9, face(2.9, 0.13, 0.07, height) + 0.006, ENAMEL),
    box(
      0.13,
      0.05,
      0.012,
      0,
      2.86,
      face(2.9, 0.13, 0.07, height) + 0.008,
      DANGER,
    ),
  ];
  const boxed = [
    ...line.map((g) => g.clone()),
    // A junction box on the footpath side and the conduit up to the cables.
    box(0.42, 0.56, 0.2, 0, 2.3, -0.2, BOX),
    box(0.46, 0.04, 0.24, 0, 2.595, -0.2, IRON),
    box(0.05, clamp - 2.55, 0.05, 0.12, (clamp + 2.55) / 2, -0.12, IRON),
  ];
  const service = [
    shaft(serviceHeight, 0.11, 0.06),
    box(0.05, 0.05, 0.5, 0, serviceClamp, 0.18, IRON),
    box(0.15, 0.07, 0.19, 0, serviceClamp, 0, IRON),
  ];
  return [line, boxed, service].map(merged);
}
