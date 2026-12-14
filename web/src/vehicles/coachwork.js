import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const tau = Math.PI * 2,
  V = T.Vector3;
const steel = 0xafa99f,
  chrome = 0xe2dfd6,
  enamel = 0x18191c,
  seal = 0x111114,
  amber = 0xe56e12;

// Parts use the same draw call, including the opaque enamel, steel and trim.
// Pack the two scalar PBR channels separately from the atlas coordinates.
function finish(g, color, metal, rough) {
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
function metalwork(reflection, map = null) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    map,
    envMap: reflection,
    envMapIntensity: 1.55,
    metalness: 1,
    roughness: 1,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute vec2 finish; varying vec2 vFinish;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFinish=finish;",
      );
    s.fragmentShader =
      "varying vec2 vFinish;\n" +
      s.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor=vFinish.y;",
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "float metalnessFactor=vFinish.x;",
        );
  };
  return m;
}

// A single shared detail atlas for small painted signs, handles and window backing.
function transfers() {
  const a = document.createElement("canvas");
  a.width = a.height = 1024;
  const c = a.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 1024, 1024);
  function label(row, str, bg, fg, scale = 1) {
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
  // Headrests, windscreen and rear shelf, seen through smoked back glass.
  c.save();
  c.translate(512, 0);
  const grad = c.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#12171b");
  grad.addColorStop(0.35, "#4e5856");
  grad.addColorStop(0.68, "#384043");
  grad.addColorStop(1, "#121014");
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = "#151619";
  c.fillRect(0, 0, 512, 45);
  c.fillRect(0, 177, 512, 80);
  c.fillRect(246, 41, 8, 17);
  c.fillRect(208, 51, 82, 15);
  for (const x of [120, 392]) {
    c.fillStyle = "#131315";
    c.fillRect(x - 61, 171, 122, 60);
    c.fillRect(x - 23, 143, 6, 34);
    c.fillRect(x + 19, 143, 6, 34);
    c.beginPath();
    c.roundRect(x - 49, 92, 98, 65, 16);
    c.fill();
  }
  for (let y = 23; y < 246; y += 23) {
    c.fillStyle = "#94432280";
    c.fillRect(0, y, 512, 1.8);
  }
  c.translate(0, 256);
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = "#211f1c";
  c.fillRect(0, 0, 512, 25);
  c.fillRect(0, 218, 512, 38);
  c.beginPath();
  c.roundRect(316, 96, 79, 102, 21);
  c.fill();
  c.beginPath();
  c.roundRect(306, 183, 97, 123, 22);
  c.fill();
  c.restore();
  const tex = new T.CanvasTexture(a);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
function bodyKit(reflection, atlas) {
  const pieces = [];
  function add(
    g,
    col,
    metal = col === steel || col === chrome ? 0.85 : 0.08,
    rough = metal > 0.6 ? 0.185 : 0.44,
    row = -1,
  ) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      if (row === -1) uv.setXY(i, 0.25, 0.065);
      else if (row === 9)
        uv.setXY(i, 0.513 + 0.473 * uv.getX(i), 0.501 + 0.247 * uv.getY(i));
      else if (row === 8)
        uv.setXY(i, 0.502 + 0.495 * uv.getX(i), 0.752 + 0.245 * uv.getY(i));
      else
        uv.setXY(
          i,
          0.002 + 0.496 * uv.getX(i),
          1 - (row + 0.992 - 0.984 * uv.getY(i)) / 8,
        );
    }
    pieces.push(finish(g.index ? g.toNonIndexed() : g, col, metal, rough));
  }
  function box(x, y, z, w, h, d, col, r = 0) {
    add(
      (r
        ? new RoundedBoxGeometry(w, h, d, 1, r)
        : new T.BoxGeometry(w, h, d)
      ).translate(x, y, z),
      col,
    );
  }
  function plate(x, y, z, w, h, row, angle = 0) {
    add(
      new T.PlaneGeometry(w, h).rotateY(angle).translate(x, y, z),
      0xffffff,
      0.06,
      0.39,
      row,
    );
  }
  function bar(a, b, r, col) {
    const v = new V(...b).sub(new V(...a)),
      p = new V(...a).addScaledVector(v, 0.5);
    const g = new T.CylinderGeometry(r, r, v.length(), 8, 1, true);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.normalize()),
    ).translate(...p);
    add(g, col);
  }
  function pipe(points, r, col) {
    for (let i = 1; i < points.length; i++)
      bar(points[i - 1], points[i], r, col);
  }
  function ring(x, y, z, r, t, col) {
    add(new T.TorusGeometry(r, t, 6, 32).translate(x, y, z), col);
  }
  function glass(pt, sideGlass = false) {
    const screen = new T.PlaneGeometry(1, 1, 22, 8);
    const uv = screen.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      screen.attributes.position.setXYZ(i, ...pt(uv.getX(i), uv.getY(i)));
    screen.computeVertexNormals();
    add(screen, 0xffffff, 0.33, 0.095, sideGlass ? 9 : 8);
    for (const edge of [0, 1]) {
      const points = Array.from({ length: 16 }, (_, i) => pt(i / 15, edge));
      pipe(points, 0.014, seal);
      if (!sideGlass)
        pipe(
          points.map(([x, y, z]) => [x, y + 0.005, z + 0.011]),
          0.0045,
          chrome,
        );
      const upright = Array.from({ length: 6 }, (_, i) => pt(edge, i / 5));
      pipe(upright, 0.016, seal);
      if (!sideGlass)
        pipe(
          upright.map(([x, y, z]) => [x, y, z + 0.015]),
          0.005,
          steel,
        );
    }
  }
  function rearGlass() {
    // Fitted to the curvature and taper of the Premier rear pillars.
    const pt = (u, v) => {
      const x = (u - 0.5) * (1.103 - 0.143 * v);
      const y =
        1.067 + 0.356 * v + 0.013 * (1 - 4 * (u - 0.5) ** 2) * (2 * v - 1);
      return [
        x,
        y,
        1.388 - (y - 1.067) * 0.716 - 0.195 * x * x - 1.14 * x ** 6,
      ];
    };
    glass(pt);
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
  return { mesh, box, bar, plate, pipe, ring, rearGlass, glass };
}

function premierKit(reflection, atlas) {
  const { box, plate, bar, pipe, ring, mesh, rearGlass, glass } = bodyKit(
    reflection,
    atlas,
  );
  rearGlass();
  for (const s of [-1, 1]) {
    // Chord follows the inward lean of both door windows.
    for (const front of [true, false]) {
      glass((u, v) => {
        const t = s === 1 ? 1 - u : u;
        const lo = front ? -0.693 + 0.162 * v : 0.068,
          hi = front ? -0.057 : 0.831 - 0.069 * v;
        const y = 1.047 + v * 0.355,
          z = lo + t * (hi - lo);
        return [
          s * (0.705 - 0.073 * v - 0.012 * z - 0.018 * v * (1 - v)),
          y,
          z,
        ];
      }, true);
    }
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
  return mesh();
}
function omniKit(reflection, atlas) {
  const { box, bar, mesh, plate, glass } = bodyKit(reflection, atlas);
  // The low-resolution van scan has its front grille and lamps baked into
  // the albedo. A fitted bull bar, lenses and blades restore the profile.
  box(0, 0.722, -1.88, 0.806, 0.435, 0.079, enamel, 0.036);
  for (let i = -3; i <= 3; i++)
    box(0, 0.778 + i * 0.037, -1.927, 0.707, 0.013, 0.014, steel);
  plate(0, 0.584, -1.932, 0.451, 0.101, 4, Math.PI);
  for (const s of [-1, 1]) {
    const w = s * 0.541;
    box(w, 0.753, -1.768, 0.233, 0.217, 0.167, enamel, 0.035);
    box(w, 0.77, -1.854, 0.189, 0.139, 0.029, 0xc7c5b6, 0.012);
    box(w, 0.675, -1.846, 0.186, 0.037, 0.024, amber, 0.008);
    for (let i = -3; i <= 3; i++)
      box(w + 0.023 * i, 0.772, -1.87, 0.005, 0.123, 0.008, steel);
    bar([s * 0.273, 0.417, -1.941], [s * 0.273, 1.113, -1.942], 0.025, steel);
    bar([s * 0.273, 1.113, -1.942], [s * 0.238, 1.19, -1.928], 0.024, steel);
  }
  bar([-0.243, 1.19, -1.928], [0.243, 1.19, -1.928], 0.023, steel);
  bar([-0.512, 0.48, -1.922], [0.512, 0.48, -1.922], 0.036, seal);
  glass((u, v) => {
    const x = (u - 0.5) * (1.18 - 0.137 * v);
    return [
      x,
      1.132 + 0.468 * v,
      1.864 - 0.103 * v - 0.064 * v * v - 0.305 * x * x,
    ];
  });
  box(0, 0.748, 1.862, 0.602, 0.204, 0.072, enamel, 0.034);
  plate(0, 0.754, 1.902, 0.51, 0.129, 4);
  box(0, 0.882, 1.88, 0.449, 0.031, 0.031, chrome, 0.011);
  box(0, 0.401, 1.89, 1.478, 0.112, 0.128, seal, 0.035);
  bar([-0.712, 0.424, 1.955], [0.712, 0.424, 1.955], 0.014, steel);
  for (const s of [-1, 1]) {
    box(s * 0.632, 0.731, 1.81, 0.153, 0.418, 0.172, enamel, 0.03);
    box(s * 0.632, 0.818, 1.896, 0.11, 0.106, 0.017, amber, 0.007);
    box(s * 0.632, 0.892, 1.891, 0.11, 0.037, 0.02, steel);
    box(s * 0.632, 0.749, 1.898, 0.12, 0.014, 0.01, chrome);
  }
  return mesh();
}
function autoKit(reflection, atlas) {
  const { box, plate, bar, ring, mesh } = bodyKit(reflection, atlas);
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
  return mesh();
}

// Pressed steel wheels and convex chrome hubcaps, one mesh per spinning axle end.
function hub(radius, side) {
  const parts = [];
  function section(points, c, metal, rough) {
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

export function fitCoachwork(models, reflection) {
  const atlas = transfers();
  const rimMat = metalwork(reflection);
  rimMat.side = T.DoubleSide;
  const tyres = new Map();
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
    const isPremier = !!scene.getObjectByName("Premier");
    let isAuto = false;
    scene.traverse((o) => {
      if (o.material?.name === "623e28") isAuto = true;
      if (isPremier && o.material?.name === "a71512") o.position.z += 0.032;
      if (!o.isMesh || !o.name.startsWith("Wheel")) return;
      const r = o.position.y,
        s = Math.sign(o.position.x) || 1,
        key = s * r.toFixed(3);
      if (!tyres.has(key)) tyres.set(key, hub(r, s));
      o.geometry = tyres.get(key);
      o.material = rimMat;
    });
    if (isPremier) scene.add(premierKit(reflection, atlas));
    if (isAuto) {
      scene.add(autoKit(reflection, atlas));
      scene.traverse((o) => {
        if (o.material?.name !== "43545a") return;
        // The auto has a solid glazing shell; draw only the outer face.
        o.material.transparent = true;
        o.material.opacity = 0.4;
        o.material.side = T.FrontSide;
        o.material.depthWrite = false;
        o.material.forceSinglePass = true;
      });
    }
    if (scene.getObjectByName("Omni")) scene.add(omniKit(reflection, atlas));
  }
}
