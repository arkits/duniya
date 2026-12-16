import * as T from "three";
import { createCanvas } from "@napi-rs/canvas";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { modelCars } from "../fleet/shell.ts";
import {
  body,
  wheels,
  wheel,
  vinyl,
  steel,
  chrome,
  rubber,
  sides,
  lens,
  amber,
} from "../fleet/body.mjs";
import { save } from "./export.mjs";

function plates(root, army, front, back) {
  const canvas = createCanvas(512, 128),
    ctx = canvas.getContext("2d");
  ctx.fillStyle = army ? "#171c16" : "#ebeae1";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = ctx.strokeStyle = army ? "#f3f1d8" : "#1d2229";
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.font = "bold 76px DejaVu Sans";
  ctx.textAlign = "center";
  ctx.fillText(
    army ? "24B 78106" : "MH 02 RK 3176",
    army ? 295 : 256,
    92,
    army ? 390 : 463,
  );
  if (army) {
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(55, 102);
    ctx.lineTo(55, 28);
    ctx.moveTo(27, 61);
    ctx.lineTo(55, 28);
    ctx.lineTo(83, 61);
    ctx.stroke();
  }
  const map = new T.DataTexture(
    ctx.getImageData(0, 0, 512, 128).data,
    512,
    128,
  );
  map.colorSpace = T.SRGBColorSpace;
  const plate = new T.Mesh(
    mergeGeometries(
      [front, back].map(([y, z], i) =>
        new T.PlaneGeometry(0.46, 0.113)
          .rotateY(i ? 0 : Math.PI)
          .translate(0, y, z),
      ),
    ),
    new T.MeshStandardMaterial({ name: "Registration", map }),
  );
  const uv = plate.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  plate.name = "Plates";
  root.add(plate);
}
function finish(root, name) {
  root.name = name;
  // Named as on the rest of the fleet: vehicle-visuals.ts turns every Wheel*.
  for (const o of root.children)
    if (o.name.startsWith("Wheel")) o.name = o.name.split("_")[0];
  const box = new T.Box3().setFromObject(root, true);
  const data = root.userData;
  const dz = (box.max.z + box.min.z) / 2;
  for (const child of root.children) {
    child.position.z -= dz;
    child.position.y -= box.min.y;
  }
  data.doorZ -= dz;
  for (const p of data.lamps) {
    p[2] -= dz;
    p[1] -= box.min.y;
  }
  if (data.doorCuts) data.doorCuts = data.doorCuts.map((z) => z - dz);
  Object.assign(data, {
    model: name,
    half: (box.max.z - box.min.z) / 2 - data.halfWidth,
    height: box.max.y - box.min.y,
  });
}
async function suv() {
  const root = modelCars().find((o) => o.name === "Scorpio");
  root.remove(root.getObjectByName("Scorpio_print"));
  const alloy = root.children[0].geometry.attributes.color;
  for (let i = 0; i < alloy.count; i++)
    if (alloy.getX(i) > 0.029) alloy.setXYZ(i, 0.026, 0.03, 0.035);
  for (const mesh of root.children) {
    mesh.name = mesh.name.replace("Scorpio", "CIDSUV");
    const m = (mesh.material = mesh.material.clone());
    if (m.name === "FleetPaint") {
      m.name = "Obsidian";
      m.color.set(0x181b21);
      m.roughness = 0.19;
      m.metalness = 0.38;
    }
    if (m.name === "FleetGlass") {
      m.name = "Smoke";
      m.color.set(0x182430);
      m.opacity = 0.73;
    }
  }
  // Remove both fleet emblems without disturbing the grille or hatch seams.
  const g = root.getObjectByName("CIDSUV_trim").geometry;
  const pos = g.attributes.position;
  const indices = [];
  for (let i = 0; i < g.index.count; i += 3) {
    const tri = [0, 1, 2].map((j) => g.index.getX(i + j));
    if (
      !tri.every(
        (v) =>
          Math.abs(pos.getX(v)) < 0.052 &&
          Math.abs(pos.getY(v) - (pos.getZ(v) < 0 ? 0.951 : 0.974)) < 0.052 &&
          Math.abs(pos.getZ(v)) > 2.18,
      )
    )
      indices.push(...tri);
  }
  g.setIndex(indices);
  const kit = body("Lightbar", 0, { halfWidth: 0.895 });
  kit.box(rubber, 0, 2.018, -0.425, 1.045, 0.046, 0.227, 0.018);
  kit.box(vinyl, 0, 2.077, -0.425, 1.018, 0.019, 0.213, 0.009);
  kit.box(steel, 0, 2.055, -0.425, 0.183, 0.041, 0.209, 0.008);
  root.userData.lamps = [];
  for (const s of sides) {
    kit.box(rubber, s * 0.396, 1.972, -0.425, 0.106, 0.094, 0.152, 0.016);
    const name = s < 0 ? "BeaconRed" : "BeaconBlue";
    const color = s < 0 ? 0xf11117 : 0x155aff;
    const coords = [
      [s * 0.302, 2.055, -0.425],
      [s * 0.24, 0.952, -2.255],
    ];
    root.userData.lamps.push(...coords);
    const mesh = new T.Mesh(
      mergeGeometries(
        coords.map((p, i) =>
          new RoundedBoxGeometry(
            i ? 0.152 : 0.422,
            i ? 0.052 : 0.047,
            i ? 0.023 : 0.212,
            1,
            0.009,
          ).translate(...p),
        ),
      ),
      new T.MeshStandardMaterial({
        name,
        color,
        emissive: color,
        emissiveIntensity: 0.48,
        roughness: 0.19,
      }),
    );
    mesh.name = name;
    root.add(mesh);
  }
  root.add(...kit.finish().children);
  plates(root, false, [0.669, -2.282], [0.768, 2.216]);
  finish(root, "CIDSUV");
  await save("cid-suv", root);
}
if (process.argv[2] !== "army") await suv();

async function truck() {
  const kit = body("ArmyALSV", 0x606445, {
    halfWidth: 1.093,
    mass: 4200,
    wheelbase: 3.18,
    doorZ: -0.46,
    lamps: [],
  });
  const { root, box, rod, line, add, disc, cabin } = kit;
  const paint = "paint",
    edge = [0x494e37, 0.08, 0.76],
    light = [0x797c59, 0.09, 0.63],
    bolt = [0x929079, 0.37, 0.47];
  const axles = [-1.59, 1.59];
  function panel(mat, ...pts) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Float32Array(pts.length * 2), 2),
    );
    g.setIndex(pts.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
    g.computeVertexNormals();
    add(mat, g);
  }
  function lid(mat, y, r, h, z) {
    add(mat, new T.CylinderGeometry(r, r, h, 36).translate(0, y, z));
  }
  // Chassis, angled bonnet, scuttle and tail.
  box(rubber, 0, 0.545, 0.035, 1.49, 0.327, 4.92, 0.082);
  box(edge, 0, 0.827, 0.425, 1.466, 0.46, 3.92, 0.063);
  box(paint, 0, 0.958, 0.041, 1.934, 0.834, 2.058, 0.066);
  box(paint, 0, 1.231, 0.606, 1.887, 0.34, 3.583, 0.053);
  box(paint, 0, 1.177, -1.778, 1.626, 0.383, 1.514, 0.072, -0.093);
  box(paint, 0, 1.407, -1.778, 1.19, 0.092, 1.424, 0.042, -0.093);
  for (let j = 0; j < 7; j++)
    box(
      edge,
      0,
      1.477 - j * 0.012,
      -1.306 - j * 0.118,
      0.718,
      0.025,
      0.059,
      0.009,
      -0.095,
    );
  box(vinyl, 0, 1.09, -2.526, 1.33, 0.479, 0.105, 0.035);
  for (let j = -10; j <= 10; j++)
    box(edge, 0.059 * j, 1.086, -2.588, 0.024, 0.429, 0.033, 0.006);
  box(edge, 0, 0.699, -2.502, 2.034, 0.24, 0.263, 0.047);
  box(rubber, 0, 0.71, -2.641, 0.606, 0.134, 0.035, 0.015);
  box(edge, 0, 0.691, 2.41, 2.037, 0.203, 0.227, 0.03);
  box(paint, 0, 1.427, 2.279, 1.9, 1.274, 0.266, 0.043);
  box(paint, 0, 2.088, 0.818, 1.766, 0.144, 3.09, 0.054);
  cabin(0.466, 1.437, -0.822, -0.014, 2.036, true, 0.946);
  box(edge, 0, 1.755, -0.938, 0.074, 0.808, 0.105, 0.019, -0.489);
  for (const s of sides) {
    const x = (v) => s * v;
    const sidePanel = (mat, pts) =>
      panel(mat, ...pts.map(([a, y, z]) => [x(a), y, z]));
    // Recessed split screen with raised perimeter and wiper arms.
    const glass = [
      [x(0.04), 1.441, -1.124],
      [x(0.925), 1.441, -1.124],
      [x(0.835), 2.04, -0.79],
      [x(0.04), 2.04, -0.79],
    ];
    panel("glass", ...glass);
    line(edge, [...glass, glass[0]], 0.047);
    rod(vinyl, [x(0.19), 1.458, -1.166], [x(0.609), 1.618, -1.068], 0.014);
    rod(rubber, [x(0.42), 1.603, -1.084], [x(0.85), 1.644, -1.058], 0.018);
    box(edge, x(0.835), 1.103, -2.423, 0.391, 0.384, 0.299, 0.055);
    for (const a of [0.744, 0.911]) {
      disc(rubber, x(a), 1.128, -2.579, 0.086, 0.062);
      disc(chrome, x(a), 1.128, -2.616, 0.074, 0.024);
      disc(lens, x(a), 1.128, -2.632, 0.059, 0.017);
    }
    box(amber, x(0.922), 0.976, -2.577, 0.138, 0.041, 0.031, 0.012);
    for (const y of [1.047, 1.127, 1.207])
      rod(edge, [x(0.649), y, -2.65], [x(1.029), y, -2.65], 0.009);
    line(
      edge,
      [
        [x(0.614), 0.795, -2.615],
        [x(0.567), 1.376, -2.632],
        [x(0.001), 1.376, -2.632],
      ],
      0.033,
    );
    box(edge, x(0.721), 0.577, -2.537, 0.097, 0.176, 0.146, 0.023);
    box(vinyl, x(0.829), 1.284, -1.772, 0.044, 0.214, 0.634, 0.013);
    for (let j = 0; j < 9; j++)
      box(
        edge,
        x(0.856),
        1.284,
        -2.042 + j * 0.067,
        0.026,
        0.203,
        0.032,
        0,
        -0.2,
      );
    box(edge, x(0.976), 0.51, 0.044, 0.268, 0.074, 1.941, 0.018);
    for (let i = 0; i < 19; i++)
      box(vinyl, x(1.037), 0.549, -0.826 + i * 0.095, 0.124, 0.01, 0.043);
    for (const z of axles) {
      const contour = [
        [-0.64, 0.569],
        [-0.594, 0.889],
        [-0.389, 1.117],
        [0.389, 1.117],
        [0.594, 0.889],
        [0.64, 0.569],
      ];
      for (let i = 1; i < contour.length; i++) {
        const [a, y] = contour[i - 1],
          [b, h] = contour[i];
        sidePanel(paint, [
          [0.694, y, z + a],
          [1.077, y, z + a],
          [1.077, h, z + b],
          [0.694, h, z + b],
        ]);
        sidePanel(edge, [
          [1.077, y, z + a],
          [1.077, h, z + b],
          [1.077, h - 0.075, z + b],
          [1.077, y - 0.075, z + a],
        ]);
      }
      line(
        light,
        contour.map(([d, y]) => [x(1.076), y, z + d]),
        0.016,
      );
      box(rubber, x(0.89), 0.452, z + 0.627, 0.335, 0.431, 0.033);
    }
    // Door skins, window reveals, hinge straps and fasteners.
    for (const [a, b, top] of [
      [-1.085, 0.023, -0.747],
      [0.037, 1.049, 0.077],
    ]) {
      const shape = [
        [0.969, 1.372, a],
        [0.969, 1.372, b],
        [0.862, 2.057, b],
        [0.862, 2.057, top],
      ];
      const window = [
        [0.967, 1.503, a + 0.156],
        [0.967, 1.503, b - 0.119],
        [0.896, 1.941, b - 0.119],
        [0.896, 1.941, top + 0.088],
      ];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        sidePanel(paint, [shape[i], shape[j], window[j], window[i]]);
      }
      sidePanel("glass", window);
      line(
        rubber,
        [...window, window[0]].map(([u, y, z]) => [x(u), y, z]),
        0.028,
      );
      line(
        edge,
        [...shape, shape[0]].map(([u, y, z]) => [x(u), y, z]),
        0.016,
      );
      const len = b - a,
        mid = (a + b) / 2;
      box(rubber, x(0.969), 0.991, mid, 0.037, 0.808, len - 0.009, 0.013);
      box(paint, x(0.992), 0.991, mid, 0.045, 0.792, len - 0.028, 0.015);
      box(edge, x(1.019), 1.254, b - 0.158, 0.031, 0.093, 0.222, 0.012);
      box(vinyl, x(1.048), 1.26, b - 0.158, 0.042, 0.034, 0.188, 0.012);
      box(edge, x(1.021), 0.774, mid, 0.018, 0.138, len - 0.148, 0.008);
      for (const y of [0.753, 1.211]) {
        box(edge, x(1.037), y, a + 0.063, 0.048, 0.083, 0.152, 0.009);
        box(light, x(1.063), y, a + 0.02, 0.044, 0.123, 0.041, 0.009);
        for (const z of [a + 0.112, b - 0.061])
          rod(bolt, [x(1.006), y, z], [x(1.08), y, z], 0.013);
      }
    }
    sidePanel(paint, [
      [0.967, 1.359, 1.047],
      [0.949, 1.359, 2.33],
      [0.854, 2.068, 2.33],
      [0.862, 2.068, 1.047],
    ]);
    box(edge, x(0.967), 1.225, 1.758, 0.053, 0.2, 1.339, 0.018);
    for (let i = 0; i < 7; i++)
      box(
        edge,
        x(0.946),
        1.663,
        1.358 + i * 0.104,
        0.083,
        0.293,
        0.058,
        0.011,
        -0.28,
      );
    line(
      edge,
      [
        [x(0.875), 1.884, -0.72],
        [x(1.18), 1.806, -0.849],
        [x(1.18), 1.492, -0.849],
        [x(0.984), 1.429, -0.851],
      ],
      0.018,
    );
    box(edge, x(1.177), 1.665, -0.852, 0.195, 0.283, 0.079, 0.03);
    box(steel, x(1.177), 1.665, -0.808, 0.163, 0.247, 0.01);
    box(edge, x(0.856), 1.094, 2.433, 0.197, 0.558, 0.092, 0.021);
    for (const [m, y] of [
      ["brake", 1.25],
      [amber, 1.091],
      [lens, 0.93],
    ])
      disc(m, x(0.856), y, 2.487, 0.07, 0.031);
    for (let i = 0; i < 8; i++)
      box(
        edge,
        x(0.826),
        2.171,
        -0.511 + i * 0.383,
        0.073,
        0.061,
        0.115,
        0.013,
      );
    rod(edge, [x(0.826), 2.203, -0.523], [x(0.826), 2.203, 2.225], 0.021);
  }
  lid(edge, 2.183, 0.532, 0.083, 0.338);
  lid(paint, 2.249, 0.477, 0.068, 0.338);
  lid(light, 2.287, 0.421, 0.016, 0.338);
  for (const x of [-0.23, 0.23])
    box(edge, x, 2.296, 0.752, 0.175, 0.079, 0.115, 0.018);
  line(
    edge,
    [
      [-0.104, 2.285, 0.018],
      [-0.104, 2.366, 0.018],
      [0.104, 2.366, 0.018],
      [0.104, 2.285, 0.018],
    ],
    0.016,
  );
  box(edge, 0, 1.432, 2.429, 1.369, 1.197, 0.048, 0.021);
  box(paint, 0, 1.432, 2.464, 1.317, 1.141, 0.047, 0.022);
  box(vinyl, -0.192, 1.467, 2.529, 0.471, 0.355, 0.152, 0.023);
  const fieldWheel = wheel("trail", false).clone();
  const colors = fieldWheel.attributes.color;
  for (let i = 0; i < colors.count; i++)
    if (colors.getX(i) > 0.04) colors.setXYZ(i, 0.079, 0.084, 0.053);
  add(
    "trim",
    fieldWheel
      .clone()
      .scale(0.435, 0.435, 0.435)
      .rotateY(-Math.PI / 2)
      .translate(-0.192, 1.467, 2.643),
  );
  box(light, 0.485, 1.325, 2.593, 0.336, 0.534, 0.179, 0.036);
  box(edge, 0.58, 1.61, 2.59, 0.097, 0.069, 0.089, 0.014);
  line(
    light,
    [
      [0.371, 1.579, 2.59],
      [0.371, 1.646, 2.59],
      [0.491, 1.646, 2.59],
      [0.491, 1.579, 2.59],
    ],
    0.018,
  );
  for (const s of sides) {
    rod(
      edge,
      [0.485 + s * 0.133, 1.119, 2.684],
      [0.485 - s * 0.133, 1.526, 2.684],
      0.017,
    );
    box(vinyl, 0.485, 1.326 + s * 0.175, 2.61, 0.352, 0.034, 0.184, 0.008);
  }
  wheels(root, "trail", 0.895, 0.448, axles);
  for (const mesh of root.children) mesh.geometry = fieldWheel;
  kit.finish();
  root.getObjectByName("ArmyALSV_paint").material.roughness = 0.83;
  root.getObjectByName("ArmyALSV_paint").material.name = "FieldOlive";
  plates(root, true, [0.71, -2.662], [0.71, 2.53]);
  finish(root, "ArmyALSV");
  await save("army-truck", root);
}
if (process.argv[2] !== "cid") await truck();
