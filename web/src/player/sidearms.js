import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Fictional arcade props. Local origin is the palm, forward is -Z.
// Pack the whole static shell into one draw per finish, including the trim.
export function sidearmModel(kind, atlas) {
  const compact = kind === "pistol";
  const root = new T.Group();
  root.name = compact ? "Tara" : "Vaayu";
  const batches = new Map();
  const lamp = new T.MeshBasicMaterial({
    color: compact ? 0xffb52e : 0x64ffed,
  });
  const metal = new T.MeshStandardMaterial({
    map: atlas,
    bumpMap: atlas,
    bumpScale: 0.001,
    metalness: 0.48,
    roughness: 0.46,
    vertexColors: true,
  });
  const rubber = new T.MeshStandardMaterial({
    map: atlas,
    bumpMap: atlas,
    bumpScale: 0.002,
    roughness: 0.86,
    vertexColors: true,
  });
  const graphite = 0,
    alloy = 1,
    grip = 2,
    enamel = 3,
    light = 4;
  function part(geometry, finish, x, y, z, rx = 0, tint = 1) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.rotateX(rx).translate(x, y, z);
    const material = finish === light ? lamp : finish === grip ? rubber : metal;
    const { uv, position: p, normal: n } = g.attributes;
    const colors = new T.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      // Project the grain across the bevels, with a gutter around each swatch.
      const scale = finish === grip ? 0.96 : 0.78;
      const u = Math.abs(n.getZ(i)) > 0.68 ? p.getX(i) : -p.getZ(i);
      const v = Math.abs(n.getY(i)) > 0.68 ? p.getX(i) : p.getY(i);
      uv.setXY(
        i,
        (finish % 2) * 0.5 + 0.14 + u * scale,
        (finish < 2 ? 0.75 : 0.25) + v * scale,
      );
      colors.setXYZ(i, tint, tint, tint);
    }
    g.setAttribute("color", colors);
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(g);
  }
  function shell(f, x, y, z, w, h, d, r = 0.003, angle = 0, tint = 1) {
    part(new RoundedBoxGeometry(w, h, d, 1, r), f, x, y, z, angle, tint);
  }
  function disc(f, x, y, z, r, len, side = false, tint = 1) {
    const g = new T.CylinderGeometry(r, r, len, 20);
    if (side) g.rotateZ(Math.PI / 2);
    else g.rotateX(Math.PI / 2);
    part(g, f, x, y, z, 0, tint);
  }
  // Stippled wrap, contrasting heel and inset frame.
  shell(graphite, 0, -0.003, 0, 0.045, 0.138, 0.061, 0.009, -0.23);
  shell(grip, 0, -0.012, 0.004, 0.049, 0.105, 0.055, 0.008, -0.23);
  shell(alloy, 0, -0.071, 0.016, 0.052, 0.014, 0.065, 0.004, -0.11);
  shell(graphite, 0, 0.004, -0.05, 0.019, 0.009, 0.056, 0.004);
  shell(graphite, 0, 0.023, -0.077, 0.019, 0.045, 0.009, 0.004, 0.23);
  const front = compact ? -0.187 : -0.328;
  if (compact) {
    shell(graphite, 0, 0.052, -0.06, 0.054, 0.046, 0.223, 0.009);
    shell(alloy, 0, 0.08, -0.06, 0.051, 0.045, 0.228, 0.008, 0, 1.26);
    shell(graphite, 0, 0.092, -0.052, 0.033, 0.024, 0.203, 0.006);
    shell(enamel, 0, 0.083, -0.145, 0.054, 0.037, 0.054, 0.006);
    shell(graphite, 0, 0.053, -0.114, 0.042, 0.051, 0.061, 0.005);
    for (let i = 0; i < 5; i++)
      shell(alloy, 0, 0.03, -0.096 - i * 0.01, 0.047, 0.008, 0.005);
    shell(graphite, 0, 0.105, 0.034, 0.055, 0.014, 0.021);
    shell(enamel, 0, 0.108, -0.149, 0.009, 0.012, 0.017);
    shell(graphite, 0, 0.078, 0.055, 0.04, 0.031, 0.005, 0.002);
    for (const s of [-1, 1]) {
      disc(alloy, s * 0.014, 0.079, 0.058, 0.0035, 0.003, false, 1.7);
      disc(grip, s * 0.014, 0.079, 0.06, 0.0016, 0.001);
    }
    for (let i = 0; i < 3; i++)
      shell(alloy, 0, 0.074 + i * 0.005, 0.058, 0.014, 0.0018, 0.002);
    for (let i = 0; i < 4; i++)
      shell(grip, 0, 0.104, -0.045 - i * 0.014, 0.02, 0.003, 0.006);
    shell(enamel, 0, 0.104, -0.015, 0.009, 0.002, 0.023);
  } else {
    // Split armour, under-slung power cell and a raised loop with lit corners.
    shell(graphite, 0, 0.064, -0.078, 0.072, 0.094, 0.349, 0.014);
    shell(alloy, 0, 0.087, -0.081, 0.076, 0.052, 0.255, 0.009);
    shell(graphite, 0, 0.09, -0.041, 0.079, 0.056, 0.138, 0.009);
    shell(grip, 0, 0.038, -0.216, 0.075, 0.061, 0.119, 0.014);
    shell(enamel, 0, 0.08, -0.228, 0.081, 0.065, 0.088, 0.009);
    shell(graphite, 0, 0.076, -0.27, 0.069, 0.062, 0.04, 0.008);
    shell(graphite, 0, -0.045, -0.114, 0.045, 0.156, 0.058, 0.005, 0.14);
    shell(alloy, 0, -0.124, -0.125, 0.051, 0.019, 0.063, 0.004, 0.14);
    for (let i = 0; i < 13; i++)
      shell(alloy, 0, 0.115, 0.045 - i * 0.016, 0.048, 0.009, 0.009, 0.002);
    shell(graphite, 0, 0.12, -0.017, 0.07, 0.015, 0.066, 0.005);
    shell(graphite, 0, 0.16, -0.017, 0.064, 0.009, 0.032, 0.004);
    for (const s of [-1, 1]) {
      shell(graphite, 0.029 * s, 0.14, -0.017, 0.008, 0.044, 0.033, 0.003);
      shell(light, 0.025 * s, 0.131, -0.001, 0.006, 0.01, 0.003);
      for (let i = 0; i < 5; i++)
        shell(
          graphite,
          0.041 * s,
          0.085,
          -0.2 - i * 0.013,
          0.002,
          0.027,
          0.006,
          0.001,
          0.34,
        );
      for (let i = 0; i < 3; i++)
        shell(
          grip,
          0.023 * s,
          -0.057,
          -0.098 - i * 0.014,
          0.003,
          0.105,
          0.007,
          0.001,
          0.14,
        );
    }
    for (let i = 0; i < 3; i++)
      disc(alloy, 0, 0.079, -0.292 - i * 0.011, 0.03, 0.006);
    shell(enamel, 0, 0.075, 0.093, 0.064, 0.06, 0.018, 0.006);
    shell(graphite, 0, 0.076, 0.102, 0.052, 0.044, 0.006, 0.003);
    shell(grip, 0, 0.073, 0.105, 0.035, 0.024, 0.004);
    for (let i = 0; i < 4; i++)
      shell(light, -0.011 + i * 0.007, 0.077, 0.108, 0.004, 0.003, 0.002);
    for (const s of [-1, 1]) {
      disc(alloy, s * 0.022, 0.075, 0.105, 0.003, 0.003, false, 1.9);
      shell(enamel, 0.031 * s, 0.148, -0.017, 0.006, 0.005, 0.031);
      shell(alloy, 0.036 * s, 0.075, -0.15, 0.007, 0.018, 0.067, 0.002);
    }
  }
  for (const s of [-1, 1]) {
    const x = (compact ? 0.026 : 0.04) * s;
    shell(
      light,
      s * 0.016,
      compact ? 0.106 : 0.098,
      compact ? 0.045 : 0.103,
      0.007,
      0.006,
      0.005,
      0.002,
    );
    for (let i = 0; i < 6; i++)
      shell(
        grip,
        x,
        0.081,
        0.034 - i * 0.008,
        0.003,
        0.026,
        0.003,
        0.001,
        -0.28,
      );
    disc(alloy, x, 0.06, -0.03, 0.007, 0.004, true, 1.6);
    disc(graphite, x * 1.06, 0.06, -0.03, 0.003, 0.005, true);
    shell(enamel, x, 0.076, -0.059, 0.004, 0.009, 0.031, 0.001);
    shell(light, x, 0.076, -0.091, 0.004, 0.006, 0.018, 0.001);
    for (let i = 0; i < 3; i++)
      shell(
        grip,
        x,
        0.079,
        -0.112 - i * 0.008,
        0.003,
        0.018,
        0.004,
        0.001,
        0.42,
      );
  }
  disc(graphite, 0, 0.079, front + 0.012, 0.021, 0.026);
  disc(alloy, 0, 0.079, front, 0.018, 0.006, false, 1.8);
  disc(graphite, 0, 0.079, front - 0.004, 0.013, 0.004, false, 0.15);
  disc(light, 0, 0.079, front - 0.006, 0.007, 0.001);
  for (const [material, parts] of batches) {
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }
  const tip = new T.Object3D();
  tip.name = "Emitter";
  tip.position.set(0, 0.079, front - 0.01);
  root.add(tip);
  return { root, tip };
}
