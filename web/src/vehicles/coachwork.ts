import * as T from "three";
import { finished } from "../render/texture-budget.ts";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchShader } from "../render/patch-shader.ts";
import { cutOpening } from "./openings.ts";
import { cabinOf, steeringWheel } from "./cabin-layout.ts";
import type { Project } from "./openings.ts";
import type { CabinLayout } from "./cabin-layout.ts";
import type { Model } from "../types/people.ts";

const tau = Math.PI * 2,
  V = T.Vector3;
const steel = 0xafa99f,
  chrome = 0xe2dfd6,
  enamel = 0x18191c,
  seal = 0x111114,
  amber = 0xe56e12,
  vinyl = 0x33302e,
  leather = 0x824729,
  canvas = 0x8f8670;

// Parts use the same draw call, including the opaque enamel, steel and trim.
// Pack the two scalar PBR channels separately from the atlas coordinates.
export function finish(
  g: T.BufferGeometry,
  color: number,
  metal: number,
  rough: number,
) {
  const count = g.attributes.position.count;
  const colors = new T.BufferAttribute(new Float32Array(3 * count), 3);
  const finish = new T.BufferAttribute(new Float32Array(2 * count), 2);
  const c = new T.Color(color);
  for (let i = 0; i < count; i++) {
    colors.setXYZ(i, c.r, c.g, c.b);
    finish.setXY(i, metal, rough);
  }
  g.setAttribute("color", colors);
  g.setAttribute("finish", finish);
  return g;
}
export function metalwork(
  reflection: T.Texture,
  map: T.CanvasTexture | null = null,
  evening?: T.IUniform<number>,
) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    map,
    envMap: reflection,
    envMapIntensity: 1.55,
    metalness: 1,
    roughness: 1,
  });
  if (evening) m.userData.headlamps = { value: 0 };
  m.onBeforeCompile = function (s) {
    s.uniforms.evening = evening ?? { value: 0 };
    s.uniforms.headlamps = this.userData.headlamps ?? { value: 0 };
    s.vertexShader =
      "attribute vec2 finish; varying vec2 vFinish; varying float vLens;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFinish=finish;
        // Fleet and Omni pack the headlamp lens finish in the trim batch.
        vLens=step(position.z,-1.)*float(distance(finish,vec2(.35,.16))<.005 || distance(finish,vec2(.42,.14))<.005);`,
      ]);
    s.fragmentShader =
      "varying vec2 vFinish; varying float vLens; uniform float evening,headlamps;\n" +
      patchShader(
        s.fragmentShader,
        [
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance+=vLens*evening*headlamps*vec3(5.,4.2,2.8);",
        ],
        [
          "#include <roughnessmap_fragment>",
          "float roughnessFactor=vFinish.y;",
        ],
        [
          "#include <metalnessmap_fragment>",
          "float metalnessFactor=vFinish.x;",
        ],
      );
  };
  return m;
}

// A single shared detail atlas for small painted signs and handles.
function transfers() {
  const a = document.createElement("canvas");
  a.width = a.height = 1024;
  const c = a.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 1024, 1024);
  function label(row: number, str: string, bg: string, fg: string, scale = 1) {
    c.save();
    c.translate(256, 128 * row + 64);
    c.fillStyle = bg;
    c.fillRect(-256, -64, 512, 128);
    c.strokeStyle = fg;
    c.lineWidth = 5;
    c.strokeRect(-248, -57, 496, 114);
    c.fillStyle = fg;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold " + 95 * scale + "px Arial";
    c.fillText(str, 0, 3, 463);
    c.restore();
  }
  label(0, "MH 01 BK 2746", "#f1b329", "#17191b");
  label(1, "P R E M I E R", "#141619", "#ded6c0", 0.78);
  label(2, "MUMBAI TAXI", "#9f2a1f", "#f2d4ab", 0.87);
  label(3, "MH 02 CT 5214", "#ecad19", "#121414");
  label(4, "MH 01 AZ 8793", "#efb02b", "#171816");
  label(5, "MUMBAI", "#17232b", "#eecd85");
  label(6, "BLOW HORN", "#1b2224", "#ebce84", 0.82);
  label(7, "E-METER", "#121a18", "#ff6344", 0.79);
  const tex = finished(new T.CanvasTexture(a));
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
type Surface = (u: number, v: number) => number[];
/** The edge of a pane, for cutting the shell behind it. */
function outline(pt: Surface) {
  const steps = Array.from({ length: 12 }, (_, i) => i / 12);
  return [
    ...steps.map((t) => pt(t, 0)),
    ...steps.map((t) => pt(1, t)),
    ...steps.map((t) => pt(1 - t, 1)),
    ...steps.map((t) => pt(0, 1 - t)),
  ];
}
function bodyKit(reflection: T.CubeTexture, atlas: T.CanvasTexture) {
  const pieces: T.BufferGeometry[] = [],
    panes: T.BufferGeometry[] = [];
  function add(
    g: T.BufferGeometry,
    col: number,
    metal = col === steel || col === chrome ? 0.85 : 0.08,
    rough = metal > 0.6 ? 0.185 : 0.44,
    row = -1,
  ) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      // The labels fill the left half. Plain trim samples the white half.
      if (row === -1) uv.setXY(i, 0.75, 0.5);
      else
        uv.setXY(
          i,
          0.002 + 0.496 * uv.getX(i),
          1 - (row + 0.992 - 0.984 * uv.getY(i)) / 8,
        );
    }
    pieces.push(finish(g.index ? g.toNonIndexed() : g, col, metal, rough));
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
    r = 0,
    tilt = 0,
  ) {
    add(
      (r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d))
        .rotateX(tilt)
        .translate(x, y, z),
      col,
    );
  }
  function plate(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    row: number,
    angle = 0,
  ) {
    add(
      new T.PlaneGeometry(w, h).rotateY(angle).translate(x, y, z),
      0xffffff,
      0.06,
      0.39,
      row,
    );
  }
  function bar(a: number[], b: number[], r: number, col: number) {
    const v = new V(...b).sub(new V(...a)),
      p = new V(...a).addScaledVector(v, 0.5);
    const g = new T.CylinderGeometry(r, r, v.length(), 8, 1, true);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.normalize()),
    ).translate(p.x, p.y, p.z);
    add(g, col);
  }
  function pipe(points: number[][], r: number, col: number) {
    for (let i = 1; i < points.length; i++)
      bar(points[i - 1], points[i], r, col);
  }
  function ring(
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    col: number,
  ) {
    add(new T.TorusGeometry(r, t, 6, 32).translate(x, y, z), col);
  }
  // Rubber round the edge of a window, with a bright bead on the screens.
  function gasket(pt: Surface, bead: boolean) {
    for (const edge of [0, 1]) {
      const points = Array.from({ length: 16 }, (_, i) => pt(i / 15, edge));
      pipe(points, 0.014, seal);
      if (bead)
        pipe(
          points.map(([x, y, z]) => [x, y + 0.005, z + Math.sign(z) * 0.011]),
          0.0045,
          chrome,
        );
      const upright = Array.from({ length: 6 }, (_, i) => pt(edge, i / 5));
      pipe(upright, 0.016, seal);
      if (bead)
        pipe(
          upright.map(([x, y, z]) => [x, y, z + Math.sign(z) * 0.015]),
          0.005,
          steel,
        );
    }
  }
  function glass(pt: Surface, bead = true) {
    const pane = new T.PlaneGeometry(1, 1, 22, 8);
    const uv = pane.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      pane.attributes.position.setXYZ(
        i,
        ...(pt(uv.getX(i), uv.getY(i)) as Vec3),
      );
    pane.computeVertexNormals();
    panes.push(pane);
    gasket(pt, bead);
  }
  // Front seats, a wheel and the dashboard for a right-hand driver, placed
  // about the same eye point as the driver's view and the player's rig.
  function controls(cabin: string, dashZ: number, dashY: number, w: number) {
    const layout = cabinOf(cabin)!;
    const [x, y, z] = layout.eye;
    for (const s of [-1, 1]) {
      box(s * x, y - 0.639, z + 0.038, 0.57, 0.152, 0.481, leather, 0.06);
      box(
        s * x,
        y - 0.367,
        z + 0.219,
        0.57,
        0.561,
        0.146,
        leather,
        0.06,
        0.154,
      );
      for (const k of [-0.068, 0.068])
        bar(
          [s * x + k, y - 0.136, z + 0.249],
          [s * x + k, y - 0.027, z + 0.268],
          0.008,
          steel,
        );
      box(
        s * x,
        y - 0.007,
        z + 0.273,
        0.271,
        0.157,
        0.124,
        leather,
        0.05,
        0.15,
      );
    }
    box(0, dashY, dashZ, 2 * w, 0.2, 0.27, vinyl, 0.04);
    box(x, dashY + 0.06, dashZ + 0.06, 0.34, 0.15, 0.2, enamel, 0.05);
    steering(layout, dashY - 0.06, dashZ);
  }
  function steering(
    layout: CabinLayout,
    dashY = layout.eye[1] - 0.41,
    dashZ = layout.eye[2] - 0.688,
  ) {
    const { centre, radius, tube, tilt } = steeringWheel(layout);
    const [x, y, z] = centre;
    add(
      new T.TorusGeometry(radius, tube, 8, 32).rotateX(tilt).translate(x, y, z),
      seal,
    );
    box(x, y, z, 2 * radius - 0.01, 0.04, 0.03, seal, 0.012, tilt);
    box(x, y, z, 0.12, 0.09, 0.06, vinyl, 0.025, tilt);
    bar([x, y, z], [x, dashY, dashZ], 0.036, vinyl);
  }
  function windows() {
    const out = new T.Mesh(mergeGeometries(panes), tintedGlass());
    out.name = "Windows";
    return out;
  }
  function mesh() {
    const out = new T.Mesh(
      mergeGeometries(pieces),
      metalwork(reflection, atlas),
    );
    out.name = "Coachwork";
    out.castShadow = out.receiveShadow = true;
    return out;
  }
  return {
    mesh,
    windows,
    add,
    box,
    bar,
    plate,
    pipe,
    ring,
    glass,
    gasket,
    controls,
    steering,
  };
}
// The fleet's window tint (scripts/fleet/body.mjs), reflections and all.
function tintedGlass() {
  const m = new T.MeshStandardMaterial({
    color: 0x415462,
    transparent: true,
    opacity: 0.57,
    metalness: 0.42,
    roughness: 0.09,
    depthWrite: false,
    side: T.DoubleSide,
  });
  m.name = "FleetGlass";
  return m;
}

// Both screens and the door windows of the scanned Premier, fitted to the
// curve and taper of its pillars.
const premierScreen: Surface = (u, v) => {
  const x = (u - 0.5) * (1.23 - 0.096 * v);
  const y = 1.085 + 0.35 * v + 0.013 * (1 - 4 * (u - 0.5) ** 2) * (2 * v - 1);
  return [x, y, -0.937 + (y - 1.085) * 0.821 + 0.147 * x * x + 0.7 * x ** 6];
};
const premierBacklight: Surface = (u, v) => {
  const x = (u - 0.5) * (1.103 - 0.143 * v);
  const y = 1.067 + 0.356 * v + 0.013 * (1 - 4 * (u - 0.5) ** 2) * (2 * v - 1);
  return [x, y, 1.388 - (y - 1.067) * 0.716 - 0.195 * x * x - 1.14 * x ** 6];
};
// Chord follows the inward lean of both door windows.
const premierDoor =
  (s: number, front: boolean): Surface =>
  (u, v) => {
    const t = s === 1 ? 1 - u : u;
    // oxlint-disable-next-line oxc/approx-constant -- a window edge in metres
    const lo = front ? -0.693 + 0.162 * v : 0.068,
      hi = front ? 0.018 : 0.831 - 0.069 * v;
    const y = 1.047 + v * 0.355,
      z = lo + t * (hi - lo);
    return [s * (0.705 - 0.073 * v - 0.012 * z - 0.018 * v * (1 - v)), y, z];
  };

function premierKit(
  shell: T.Mesh,
  reflection: T.CubeTexture,
  atlas: T.CanvasTexture,
) {
  const { box, plate, bar, pipe, ring, mesh, windows, glass, controls } =
    bodyKit(reflection, atlas);
  // The scan has its windows painted on.
  function open(pt: Surface, project: Project, bead?: boolean) {
    const rim = outline(pt).map(([x, y, z]) => project(x, y, z)!);
    shell.geometry = cutOpening(shell.geometry, rim, project);
    glass(pt, bead);
  }
  open(premierScreen, (x, y, z) => (z < -0.4 && z > -1.2 ? [x, y] : null));
  open(premierBacklight, (x, y, z) => (z > 0.75 ? [x, y] : null));
  // Floor, door trim, headlining, rear bench and parcel shelf.
  controls("Taxi", -0.78, 0.965, 0.645);
  box(0, 0.36, 0.13, 1.4, 0.06, 2.2, vinyl);
  box(0, 1.478, 0.17, 1.12, 0.022, 1.22, canvas, 0.01);
  box(0, 0.586, 0.83, 1.26, 0.17, 0.5, leather, 0.07);
  box(0, 0.84, 1.07, 1.26, 0.45, 0.15, leather, 0.06, 0.24);
  box(0, 1.028, 1.22, 1.22, 0.03, 0.28, vinyl, 0.01);
  bar([0, 1.455, -0.5], [0, 1.365, -0.545], 0.008, steel);
  box(0, 1.35, -0.55, 0.22, 0.06, 0.03, seal, 0.012);
  for (const s of [-1, 1]) {
    box(s * 0.66, 0.79, 0.11, 0.03, 0.46, 1.86, vinyl, 0.012);
    for (const front of [true, false])
      open(
        premierDoor(s, front),
        (x, y, z) => (s * x > 0.5 && s * x < 0.78 ? [z, y] : null),
        false,
      );
    // Wipers, parked low across the screen.
    const foot = premierScreen(0.5 + s * 0.11 - 0.07, 0),
      tip = premierScreen(0.5 + s * 0.11 + 0.21, 0.12);
    bar(
      [foot[0], foot[1] - 0.01, foot[2] - 0.03],
      [tip[0], tip[1], tip[2] - 0.026],
      0.005,
      seal,
    );
    const x = 0.611 * s;
    // Separate ribbed red lens, amber indicator and clear reversing light.
    box(x, 0.671, 2.086, 0.222, 0.203, 0.047, chrome, 0.018);
    box(x, 0.676, 2.106, 0.206, 0.182, 0.022, seal, 0.011);
    box(x, 0.624, 2.118, 0.192, 0.074, 0.008, 0x9f1112, 0.005);
    box(x, 0.72, 2.121, 0.194, 0.071, 0.017, amber, 0.006);
    box(x - 0.065 * s, 0.72, 2.132, 0.056, 0.071, 0.009, 0xdedacf);
    for (let j = -4; j <= 4; j++)
      bar(
        [x + j * 0.019, 0.59, 2.13],
        [x + j * 0.019, 0.659, 2.13],
        0.002,
        0xd53926,
      );
    bar([x - 0.1, 0.673, 2.122], [x + 0.1, 0.673, 2.122], 0.006, steel);
    box(s * 0.411, 0.454, 2.156, 0.073, 0.194, 0.084, steel, 0.03);
    box(s * 0.411, 0.454, 2.193, 0.048, 0.16, 0.029, seal, 0.012);
    // Follow the side panels and wrap the sill strip around the rear wing.
    const belt = [
      [-2, 0.766],
      [-1.4, 0.797],
      [-0.66, 0.807],
      [0, 0.804],
      [0.74, 0.787],
      [1.35, 0.765],
      [1.88, 0.739],
      [2.036, 0.712],
    ];
    pipe(
      belt.map(([z, w]) => [s * w, 0.809, z]),
      0.013,
      chrome,
    );
    pipe(
      belt.slice(2, -1).map(([z, w]) => [s * w, 0.783, z]),
      0.004,
      0xc6a151,
    );
    bar([s * 0.78, 0.356, -1], [s * 0.769, 0.356, 0.723], 0.014, steel);
    for (const z of [-0.11, 0.677])
      box(
        s * (z > 0 ? 0.779 : 0.791),
        0.901,
        z,
        0.049,
        0.023,
        0.142,
        chrome,
        0.01,
      );
    for (const z of [-0.79, 0.009, 0.838]) {
      const offset = 0.794 - 0.021 * z;
      pipe(
        [
          [s * (offset - 0.034), 0.39, z],
          [s * offset, 0.611, z],
          [s * (offset + 0.009), 0.78, z],
          [s * (offset - 0.025), 0.915, z],
        ],
        0.0045,
        seal,
      );
    }
    plate(0.81 * s, 0.65, -0.454, 0.32, 0.089, 2, (s * Math.PI) / 2);
    plate(0.754 * s, 0.651, 1.732, 0.263, 0.08, 0, (s * Math.PI) / 2);
    bar([s * 0.512, 1.659, -0.526], [s * 0.512, 1.659, 0.591], 0.013, chrome);
    for (let i = 0; i < 3; i++)
      bar(
        [s * 0.512, 1.659, -0.526 + i * 0.545],
        [s * 0.574, 1.511, -0.526 + i * 0.545],
        0.013,
        steel,
      );
    box(s * 0.207, 0.553, 2.157, 0.008, 0.009, 0.005, steel);
    bar([s * 0.362, 0.743, 2.099], [s * 0.362, 0.922, 2.092], 0.005, seal);
    bar([s * 0.362, 0.922, 2.092], [s * 0.403, 0.998, 1.945], 0.005, seal);
  }
  for (const z of [-0.526, -0.24, 0.033, 0.302, 0.565])
    bar([-0.507, 1.649, z], [0.507, 1.649, z], 0.012, steel);
  box(0, 0.551, 2.13, 0.511, 0.151, 0.028, seal, 0.012);
  plate(0, 0.55, 2.158, 0.484, 0.118, 0);
  box(0, 0.688, 2.098, 0.415, 0.081, 0.047, steel, 0.009);
  plate(0, 0.688, 2.124, 0.402, 0.068, 1);
  box(0, 0.846, 2.112, 0.331, 0.022, 0.037, chrome, 0.01);
  ring(0, 0.792, 2.113, 0.021, 0.006, chrome);
  bar([-0.506, 0.908, 2.092], [0.506, 0.908, 2.092], 0.007, steel);
  plate(0, 0.511, -2.195, 0.462, 0.117, 0, Math.PI);
  return [mesh(), windows()];
}

// The tempo's cab is a closed shell with rubber and glass laid over it. Cut
// through to the inside and leave the wipers, mirrors and the bar between the
// door glass and its quarterlight, which stand proud of it.
function tempoKit(
  scene: T.Object3D,
  reflection: T.CubeTexture,
  atlas: T.CanvasTexture,
) {
  const { box, bar, mesh, gasket, pipe, controls } = bodyKit(reflection, atlas);
  const body = scene.getObjectByName("Body")!;
  const RAKE = 0.356; // rad, of the windscreen (scripts/tempo.py)
  const screen: Surface = (u, v) => {
    const t = 0.664 * (v - 0.5);
    return [
      1.495 * (u - 0.5),
      1.655 + t * Math.cos(RAKE),
      -1.842 + t * Math.sin(RAKE),
    ];
  };
  const proud = (y: number, z: number) =>
    (y - 1.655) * Math.sin(RAKE) - (z + 1.842) * Math.cos(RAKE);
  const ahead: Project = (x, y, z) =>
    proud(y, z) < 0.01 && proud(y, z) > -0.2 ? [x, y] : null;
  body.geometry = cutOpening(
    body.geometry,
    outline(screen).map(([x, y]) => [x, y] as const),
    ahead,
  );
  gasket(screen, false);
  // Door glass, along Z and up, inside its rubber surround.
  const door = [
    [-0.757, 1.319],
    [-1.763, 1.319],
    [-1.812, 1.361],
    [-1.633, 1.906],
    [-1.566, 1.945],
    [-0.76, 1.945],
    [-0.715, 1.905],
    [-0.715, 1.363],
  ] as const;
  for (const s of [-1, 1]) {
    body.geometry = cutOpening(body.geometry, door, (x, y, z) =>
      s * x > 0.8 && s * x < 0.8845 ? [z, y] : null,
    );
    pipe(
      [...door, door[0]].map(([z, y]) => [s * 0.874, y, z]),
      0.013,
      seal,
    );
  }
  // Solid slabs: draw the outer face only.
  const glazing = tintedGlass();
  glazing.side = T.FrontSide;
  scene.getObjectByName("Windows")!.material = glazing;
  // Dashboard under the screen, bench floor and a mirror on the header.
  controls("Tempo", -1.79, 1.2, 0.8);
  box(0, 0.78, -1.25, 1.62, 0.06, 1.3, vinyl);
  bar([0, 2, -1.62], [0, 1.9, -1.66], 0.008, steel);
  box(0, 1.885, -1.665, 0.24, 0.07, 0.03, seal, 0.012);
  return mesh();
}
// The sedan's cabin came with everything but a steering wheel.
function sedanKit(reflection: T.CubeTexture, atlas: T.CanvasTexture) {
  const { mesh, steering } = bodyKit(reflection, atlas);
  steering(cabinOf("Taxi")!);
  return mesh();
}
function autoKit(reflection: T.CubeTexture, atlas: T.CanvasTexture) {
  const { add, box, plate, bar, pipe, ring, mesh } = bodyKit(reflection, atlas);
  // A wrapped front mudguard, with rolled edges clearing the steering fork.
  const gold = 0xe6a21a;
  const guard = new T.PlaneGeometry(1, 1, 10, 22);
  const { position, uv } = guard.attributes;
  for (let i = 0; i < position.count; i++) {
    const k = uv.getX(i) * 2 - 1,
      a = uv.getY(i) * 2.36 - 0.84;
    const r = 0.341 - 0.043 * k ** 4;
    position.setXYZ(
      i,
      0.143 * k,
      0.272 + r * Math.cos(a),
      -1.09 - r * Math.sin(a),
    );
  }
  guard.computeVertexNormals();
  add(guard, gold, 0.22, 0.26);
  // Fare meter facing the driver, fixed to the left windscreen upright.
  bar([-0.603, 1.118, -0.952], [-0.435, 1.206, -0.926], 0.019, steel);
  box(-0.435, 1.246, -0.921, 0.259, 0.158, 0.129, enamel, 0.026);
  box(-0.435, 1.256, -0.855, 0.226, 0.086, 0.012, steel, 0.005);
  plate(-0.435, 1.256, -0.847, 0.214, 0.075, 7);
  for (let i = -1; i <= 1; i++)
    box(
      -0.435 + i * 0.052,
      1.193,
      -0.85,
      0.032,
      0.014,
      0.009,
      i === 1 ? 0xaf3222 : seal,
      0.003,
    );
  // Padded divider behind the driver and a grab rail for the rear bench.
  bar([-0.669, 1.13, -0.146], [0.669, 1.13, -0.146], 0.021, steel);
  box(0, 0.954, -0.076, 0.524, 0.364, 0.104, leather, 0.044, 0.098);
  for (let i = -3; i <= 3; i++)
    box(i * 0.059, 0.958, -0.126, 0.047, 0.267, 0.016, 0x603d2b, 0.008, 0.098);
  for (const s of [-1, 1]) {
    const lip = Array.from({ length: 17 }, (_, i) => {
      const a = (i / 16) * 2.36 - 0.84;
      return [
        s * 0.143,
        0.272 + 0.298 * Math.cos(a),
        -1.09 - 0.298 * Math.sin(a),
      ];
    });
    pipe(lip, 0.011, steel);
    box(s * 0.85, 1.34, -0.987, 0.108, 0.175, 0.012, steel, 0.006);
    // Canvas rain curtains stowed under the roof with two webbing straps.
    bar([s * 0.699, 1.594, 0.158], [s * 0.699, 1.594, 0.801], 0.058, vinyl);
    for (const z of [0.246, 0.716]) {
      bar(
        [s * 0.699, 1.594, z - 0.022],
        [s * 0.699, 1.594, z + 0.022],
        0.065,
        canvas,
      );
      box(s * 0.759, 1.594, z, 0.014, 0.036, 0.043, steel, 0.004);
    }
    pipe(
      [
        [s * 0.67, 1.507, 0.145],
        [s * 0.67, 1.44, 0.242],
        [s * 0.67, 1.196, 0.242],
        [s * 0.67, 1.13, 0.145],
      ],
      0.014,
      chrome,
    );
    bar([s * 0.67, 1.412, 0.242], [s * 0.67, 1.222, 0.242], 0.021, leather);
    box(s * 0.726, 0.301, -0.42, 0.142, 0.015, 0.51, seal, 0.005);
    for (let i = 0; i < 8; i++)
      box(s * 0.726, 0.311, -0.637 + i * 0.062, 0.125, 0.009, 0.012, steel);
    // Rear wheel spats and flexible splash aprons.
    const arch = Array.from({ length: 17 }, (_, i) => {
      const a = (Math.PI * i) / 16;
      return [
        s * 0.774,
        0.268 + 0.317 * Math.sin(a),
        0.803 + 0.317 * Math.cos(a),
      ];
    });
    pipe(arch, 0.028, enamel);
    pipe(
      arch.map(([, y, z]) => [s * 0.798, y, z]),
      0.007,
      steel,
    );
    box(s * 0.674, 0.218, 1.117, 0.21, 0.268, 0.024, seal, 0.009, -0.104);
    box(s * 0.674, 0.133, 1.141, 0.173, 0.019, 0.008, gold);
    bar([s * 0.691, 0.353, 1.403], [s * 0.71, 0.353, 1.212], 0.034, steel);
  }

  for (const s of [-1, 1]) {
    bar([s * 0.601, 1.103, -1.177], [s * 0.577, 1.698, -1.054], 0.026, seal);
    ring(s * 0.44, 0.871, -1.306, 0.104, 0.014, chrome);
    for (let i = -3; i <= 3; i++)
      bar(
        [s * 0.44 + i * 0.022, 0.807, -1.313],
        [s * 0.44 + i * 0.022, 0.935, -1.313],
        0.003,
        steel,
      );
    box(s * 0.517, 0.671, -1.282, 0.152, 0.054, 0.036, amber, 0.013);
    bar([s * 0.69, 1.12, 0.744], [s * 0.65, 1.63, 0.904], 0.018, steel);
    bar([s * 0.734, 0.596, 0.985], [s * 0.734, 0.596, -0.839], 0.013, steel);
    bar([s * 0.753, 1.735, -0.88], [s * 0.753, 1.735, 1.15], 0.013, seal);
    for (let i = 0; i < 13; i++)
      box(s * 0.768, 1.698, i * 0.16 - 0.82, 0.013, 0.011, 0.011, steel);
    box(s * 0.72, 1.24, 1.016, 0.024, 0.058, 0.465, amber);
    bar([s * 0.704, 0.971, 0.725], [s * 0.704, 1.669, 0.835], 0.019, steel);
    plate(s * 0.738, 0.829, 0.986, 0.306, 0.085, 3, (s * Math.PI) / 2);
    box(s * 0.465, 0.316, 1.395, 0.092, 0.071, 0.104, seal, 0.018);
  }
  bar([-0.618, 1.12, -1.204], [0.618, 1.12, -1.204], 0.028, seal);
  bar([-0.601, 1.684, -1.076], [0.601, 1.684, -1.076], 0.026, seal);
  bar([-0.365, 1.126, -1.235], [0.235, 1.299, -1.19], 0.012, seal);
  bar([-0.123, 1.19, -1.214], [0.342, 1.329, -1.183], 0.011, steel);
  bar([-0.691, 0.353, 1.403], [0.691, 0.353, 1.403], 0.046, steel);
  bar([-0.607, 0.581, -1.297], [0.607, 0.581, -1.297], 0.027, steel);
  plate(0, 0.923, -1.302, 0.461, 0.115, 3, Math.PI);
  plate(0, 0.906, 1.43, 0.51, 0.118, 3);
  plate(0, 0.482, 1.401, 0.433, 0.091, 6);
  plate(0, 1.571, 1.417, 0.403, 0.082, 5);
  box(0, 0.733, -1.29, 0.46, 0.12, 0.044, enamel, 0.02);
  for (let i = -3; i <= 3; i++)
    box(0, 0.731 + 0.014 * i, -1.315, 0.385, 0.006, 0.009, steel);
  // Driver's cushion, on the lowered seat box.
  box(0, AUTO_SEAT + 0.03, -0.24, 0.6, 0.08, 0.46, leather, 0.035);
  const trim = mesh();
  return [trim, autoHandlebar(reflection, atlas, trim.material)];
}
// The driver sits with their head under the hood lining, not inside it.
const AUTO_SEAT = 0.8;
function lowerDriverSeat(body: T.BufferGeometry) {
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++)
    if (
      Math.abs(p.getX(i)) < 0.3 &&
      Math.abs(p.getZ(i) + 0.24) < 0.23 &&
      p.getY(i) > AUTO_SEAT
    )
      p.setY(i, p.getY(i) - 0.987 + AUTO_SEAT);
  p.needsUpdate = true;
}
// Scooter-style bars on a column behind the cowl. They turn about their origin.
function autoHandlebar(
  reflection: T.CubeTexture,
  atlas: T.CanvasTexture,
  material: T.Material,
) {
  const { add, box, bar, pipe, mesh } = bodyKit(reflection, atlas);
  bar([0, -0.5, 0], [0, 0, 0], 0.032, enamel);
  box(0, 0.01, -0.005, 0.25, 0.1, 0.11, enamel, 0.04);
  // Speedometer, facing the driver.
  const dial = (r: number, h: number, y: number, col: number) =>
    add(
      new T.CylinderGeometry(r, r, h, 28)
        .translate(0, y, 0)
        .rotateX(0.5)
        .translate(0, 0.045, 0.02),
      col,
    );
  dial(0.047, 0.03, 0, chrome);
  dial(0.041, 0.004, 0.0155, 0x101113);
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 4.4;
    add(
      new T.BoxGeometry(0.003, 0.002, 0.009)
        .translate(0, 0.018, -0.033)
        .rotateY(-a)
        .rotateX(0.5)
        .translate(0, 0.045, 0.02),
      0xdedacf,
    );
  }
  for (const s of [-1, 1]) {
    pipe(
      [
        [s * 0.1, 0.01, 0],
        [s * 0.19, 0.016, 0.018],
        [s * 0.23, 0.015, 0.045],
      ],
      0.016,
      steel,
    );
    bar([s * 0.22, 0.015, 0.041], [s * 0.35, 0.006, 0.068], 0.02, seal);
    box(s * 0.352, 0.006, 0.068, 0.012, 0.046, 0.046, seal, 0.005);
    // Switchgear, with the horn button on the left.
    box(s * 0.228, 0.018, 0.046, 0.034, 0.05, 0.06, enamel, 0.01);
    box(
      s * 0.232,
      0.034,
      0.07,
      0.02,
      0.012,
      0.018,
      s < 0 ? 0xa7281c : steel,
      0.003,
      0.8,
    );
    // Clutch and brake levers.
    pipe(
      [
        [s * 0.2, 0.012, 0.01],
        [s * 0.25, 0.004, -0.018],
        [s * 0.345, -0.004, 0.006],
      ],
      0.006,
      chrome,
    );
  }
  const out = mesh();
  out.name = "AutoSteering";
  out.material = material as typeof out.material;
  out.position.set(0, 1.16, -0.72);
  // Turned by animateVehicle about the normal of the dial.
  const pointer = bodyKit(reflection, atlas);
  pointer.box(0, 0.013, 0, 0.003, 0.036, 0.002, 0xd53926);
  const needle = pointer.mesh();
  needle.name = "AutoNeedle";
  needle.material = out.material;
  needle.position.set(0, 0.0185, 0).applyAxisAngle(new V(1, 0, 0), 0.5);
  needle.position.add(new V(0, 0.045, 0.02));
  needle.rotation.x = 0.5 - Math.PI / 2;
  out.add(needle);
  return out;
}

// Pressed steel wheels and convex chrome hubcaps, one mesh per spinning axle end.
function hub(radius: number, side: number) {
  const parts = [];
  function section(
    points: number[][],
    c: number,
    metal: number,
    rough: number,
  ) {
    const p = points.map(([r, z]) => new T.Vector2(r * radius, z * radius));
    const g = new T.LatheGeometry(p, 40).rotateZ((-side * Math.PI) / 2);
    parts.push(finish(g.toNonIndexed(), c, metal, rough));
  }
  section(
    [
      [0, -0.272],
      [0.68, -0.272],
      [0.84, -0.31],
      [0.958, -0.262],
      [0.996, -0.19],
      [1, 0.18],
      [0.966, 0.257],
      [0.869, 0.305],
      [0.789, 0.319],
      [0.666, 0.285],
      [0.621, 0.26],
    ],
    0x28282a,
    0.03,
    0.84,
  );
  section(
    [
      [0.89, 0.3],
      [0.885, 0.305],
      [0.875, 0.309],
      [0.87, 0.305],
    ],
    0x363535,
    0.03,
    0.8,
  );
  section(
    [
      [0.686, 0.277],
      [0.682, 0.32],
      [0.66, 0.343],
      [0.622, 0.323],
      [0.61, 0.267],
      [0.49, 0.267],
      [0.442, 0.3],
      [0.36, 0.323],
      [0.33, 0.34],
      [0, 0.34],
    ],
    steel,
    0.69,
    0.365,
  );
  section(
    [
      [0.418, 0.32],
      [0.415, 0.35],
      [0.398, 0.362],
      [0.337, 0.367],
      [0.319, 0.39],
      [0.279, 0.41],
      [0.214, 0.429],
      [0.103, 0.443],
      [0, 0.443],
    ],
    chrome,
    0.85,
    0.173,
  );
  for (let j = 0; j < 12; j++) {
    const a = (tau * j) / 12;
    const g = new T.CircleGeometry(0.062 * radius, 8)
      .rotateY((side * Math.PI) / 2)
      .translate(
        side * 0.276 * radius,
        Math.cos(a) * 0.547 * radius,
        Math.sin(a) * 0.547 * radius,
      );
    parts.push(finish(g.toNonIndexed(), seal, 0.075, 0.78));
  }
  return mergeGeometries(parts);
}

export function fitCoachwork(
  models: Model[],
  reflection: T.CubeTexture,
  evening = { value: 0 },
) {
  const atlas = transfers();
  const rimMat = metalwork(reflection);
  rimMat.side = T.DoubleSide;
  const tyres = new Map<number, T.BufferGeometry>();
  const fleetTrim = metalwork(reflection, null, evening);
  fleetTrim.side = T.DoubleSide;
  for (const { scene } of models) {
    // The roadster already has its own spoked wheels and fork. Its builder
    // packs the same metal/roughness pair as the car trim into TEXCOORD_0.
    if (scene.getObjectByName("WheelFront")) {
      const hardware = metalwork(reflection);
      scene.traverse((o) => {
        if (!o.isMesh || o.name === "Enamel" || o.name === "TailLamp") return;
        o.geometry.setAttribute("finish", o.geometry.getAttribute("uv"));
        o.material = hardware;
      });
      continue;
    }
    const isPremier = !!scene.getObjectByName("Premier"),
      isSedan =
        !!scene.getObjectByName("shell") && !!scene.getObjectByName("RoofRack"),
      isTempo =
        !!scene.getObjectByName("Body") && !!scene.getObjectByName("Windows");
    // The van's trim and carrier are already fitted in the GLB. They use
    // the same packed metal/roughness UVs as the roadster.
    const vanTrim =
      scene.getObjectByName("Omni") && metalwork(reflection, null, evening);
    let isAuto = false;
    scene.traverse((o) => {
      if (o.material?.name === "FleetTrim") {
        // Spun hubs and paired truck tyres are already part of this batch.
        o.geometry.setAttribute("finish", o.geometry.getAttribute("uv"));
        o.material = fleetTrim;
        return;
      }
      if (vanTrim && o.material?.name === "OmniHardware") {
        o.geometry.setAttribute("finish", o.geometry.getAttribute("uv"));
        o.material = vanTrim;
      }
      if (o.material?.name === "623e28") isAuto = true;
      if (isPremier && o.material?.name === "a71512") o.position.z += 0.032;
      if (!o.isMesh || !o.name.startsWith("Wheel")) return;
      const r = o.position.y,
        s = Math.sign(o.position.x) || 1,
        key = s * (r.toFixed(3) as unknown as number);
      if (!tyres.has(key)) tyres.set(key, hub(r, s));
      o.geometry = tyres.get(key);
      o.material = rimMat;
    });
    if (isPremier)
      scene.add(
        ...premierKit(
          scene.getObjectByName("Premier") as T.Mesh,
          reflection,
          atlas,
        ),
      );
    if (isTempo) scene.add(tempoKit(scene, reflection, atlas));
    if (isSedan) scene.add(sedanKit(reflection, atlas));
    if (isAuto) {
      scene.add(...autoKit(reflection, atlas));
      scene.traverse((o) => {
        if (o.material?.name === "24262a") lowerDriverSeat(o.geometry);
        if (o.material?.name !== "43545a") return;
        // The auto has a solid glazing shell; draw only the outer face.
        o.material.transparent = true;
        o.material.opacity = 0.4;
        o.material.side = T.FrontSide;
        o.material.depthWrite = false;
        o.material.forceSinglePass = true;
      });
    }
  }
}
