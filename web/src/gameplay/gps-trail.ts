// The route painted on the road ahead: a soft band of light with arrows that
// run along it, bending round each corner to take.
//
//   const trail = createTrail(scene, groundAt)
//   trail.update(dt, course, s)   `s` metres along it; null hides it
import * as T from "three";
import { laneAt, pointAt, type Course } from "./gps-course.ts";

const STEP = 1.5; // m between two cross-sections
const REACH = 100; // m ahead of the player
const COUNT = Math.ceil(REACH / STEP) + 1;
const HALF = 0.95; // m, half its width
const TILE = 4.6; // m from one arrow to the next
const FLOW = 3.2; // m/s the arrows run at
const LIFT = 0.035; // m over the road
const ROUND = [-7, -4.5, -2, 0, 2, 4.5, 7]; // m either side, for round corners

const smooth = (v: number, a: number, b: number) =>
  T.MathUtils.smoothstep(v, a, b);

function picture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const g = canvas.getContext("2d")!;
  // The band, with brighter edges that fall off softly.
  const band = g.createLinearGradient(0, 0, 128, 0);
  for (const [at, alpha] of [
    [0, 0],
    [0.05, 0.85],
    [0.13, 0.42],
    [0.5, 0.26],
    [0.87, 0.42],
    [0.95, 0.85],
    [1, 0],
  ])
    band.addColorStop(at, `rgba(150, 84, 255, ${alpha})`);
  g.fillStyle = band;
  g.fillRect(0, 0, 128, 256);
  // One arrow, pointing up the canvas and so along the road.
  g.lineJoin = g.lineCap = "round";
  for (const [width, ink] of [
    [44, "rgba(150, 84, 255, 0.4)"],
    [28, "#b98dff"],
    [15, "#ffffff"],
  ] as const) {
    g.lineWidth = width;
    g.strokeStyle = ink;
    g.beginPath();
    g.moveTo(34, 168);
    g.lineTo(64, 92);
    g.lineTo(94, 168);
    g.stroke();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function createTrail(
  scene: T.Object3D,
  ground: (x: number, z: number, feet?: number) => number,
) {
  const position = new T.BufferAttribute(new Float32Array(COUNT * 6), 3),
    color = new T.BufferAttribute(new Float32Array(COUNT * 8).fill(1), 4),
    uv = new T.BufferAttribute(new Float32Array(COUNT * 4), 2),
    index: number[] = [];
  for (let i = 0; i + 1 < COUNT; i++)
    index.push(
      ...[0, 1, 2, 2, 1, 3].map((k) => 2 * i + k), // two triangles a step
    );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", position.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("color", color.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute("uv", uv.setUsage(T.DynamicDrawUsage));
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const map = picture();
  const mesh = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
      side: T.DoubleSide,
      forceSinglePass: true,
      fog: false,
    }),
  );
  mesh.name = "GPS trail";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.userData.always = true;
  scene.add(mesh);

  // Cross-sections stay put on the road, so each is worked out only once.
  let drawn: Course | null = null,
    time = 0;
  const centres = new Map<number, { x: number; z: number; y?: number }>(),
    sections = new Map<number, number[]>();

  /** The middle of the band: in the left lane, rounded at the corners. */
  function centre(course: Course, k: number) {
    const known = centres.get(k);
    if (known) return known;
    let x = 0,
      z = 0;
    for (const d of ROUND) {
      const p = laneAt(course, k * STEP + d);
      x += p.x;
      z += p.z;
    }
    const { y } = pointAt(course, k * STEP),
      spot = { x: x / ROUND.length, z: z / ROUND.length, y };
    centres.set(k, spot);
    return spot;
  }
  function section(course: Course, k: number) {
    const known = sections.get(k);
    if (known) return known;
    const p = centre(course, k),
      a = centre(course, k - 1),
      b = centre(course, k + 1),
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1,
      dx = ((b.x - a.x) / l) * HALF,
      dz = ((b.z - a.z) / l) * HALF,
      corner = (side: number) => {
        const x = p.x - side * dz,
          z = p.z + side * dx;
        return [x, ground(x, z, p.y) + LIFT, z];
      },
      edges = [...corner(-1), ...corner(1)];
    sections.set(k, edges);
    return edges;
  }

  return {
    mesh,
    update(dt: number, course: Course | null, s = 0) {
      if (course !== drawn) {
        drawn = course;
        centres.clear();
        sections.clear();
      }
      mesh.visible = !!course;
      if (!course) return;
      time += dt;
      if (map) map.offset.y = -((time * FLOW) / TILE) % 1;
      const first = Math.max(0, Math.ceil(s / STEP)),
        last = Math.min(first + COUNT - 1, Math.floor(course.length / STEP));
      for (let k = first; k <= last; k++) {
        const i = 2 * (k - first),
          edges = section(course, k),
          ahead = k * STEP - s,
          // In from the bonnet, out again far off and at the marker.
          strength =
            smooth(ahead, 3, 12) *
            (1 - smooth(ahead, REACH * 0.5, REACH - STEP)) *
            smooth(course.length - k * STEP, 2, 9);
        position.array.set(edges, 3 * i);
        for (const side of [0, 1]) {
          color.setW(i + side, strength);
          uv.setXY(i + side, side, (k * STEP) / TILE);
        }
      }
      for (const a of [position, color, uv]) a.needsUpdate = true;
      geometry.setDrawRange(0, 6 * Math.max(0, last - first));
      // Those behind the player are done with.
      for (const list of [centres, sections])
        for (const k of list.keys()) if (k < first - 20) list.delete(k);
    },
  };
}
