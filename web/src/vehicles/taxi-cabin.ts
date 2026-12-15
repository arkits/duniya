// Premier / kaali-peeli.
import * as T from "three";
import {
  batch,
  group,
  chrome,
  brass,
  steel,
  rubber,
  vinyl,
  seam,
  leather,
  piping,
  ivory,
  ochre,
  sides,
} from "./cabin-parts.ts";
import { dashboard } from "./cabin-dials.ts";
import type { FareReading } from "./cabin-dials.ts";
import type { Vehicle } from "../types/vehicles.ts";

function upholstery(b: ReturnType<typeof batch>, paint = ochre) {
  const { box, rod } = b;
  box(0, 0.285, 0, 1.53, 0.14, 2.94, rubber);
  box(0, 1.504, 0.16, 1.35, 0.087, 1.51, ivory, 0.041);
  box(0, 1.47, -0.548, 1.34, 0.077, 0.131, vinyl, 0.035);
  box(0, 0.835, 1.283, 1.48, 0.314, 0.44, vinyl, 0.055);
  box(0, 0.66, 0.91, 1.4, 0.185, 0.52, leather, 0.08);
  box(0, 0.848, 1.084, 1.41, 0.398, 0.194, leather, 0.076, -0.24);
  for (let i = -11; i <= 11; i++)
    box(i * 0.054, 0.868, 0.975, 0.052, 0.296, 0.039, leather, 0.017, -0.24);
  // Headlining seams, rear window gasket and heated rear screen.
  for (const z of [-0.16, 0.284, 0.716])
    box(0, 1.459, z, 1.204, 0.005, 0.009, 0x998571);
  box(0, 1.428, 0.884, 1.238, 0.051, 0.051, vinyl, 0.019);
  for (let i = 0; i < 7; i++)
    rod(
      [-0.62, 1.018 + i * 0.048, 1.21 - i * 0.042],
      [0.62, 1.018 + i * 0.048, 1.21 - i * 0.042],
      0.0014,
      0x573424,
    );
  for (const s of sides) {
    // Roof rails, A- and B-pillars, quarter-light divider and window seals.
    box(s * 0.633, 1.445, 0.15, 0.109, 0.107, 1.54, vinyl, 0.031);
    box(s * 0.656, 1.408, 0.13, 0.041, 0.048, 1.48, paint, 0.016);
    const a = [s * 0.721, 0.916, -0.943],
      c = [s * 0.608, 1.454, -0.543];
    rod(a, c, 0.054, vinyl, 0.046, 16);
    for (const [offset, r, col] of [
      [-0.044, 0.017, rubber],
      [-0.055, 0.004, chrome],
      [0.043, 0.019, paint],
      [0.062, 0.009, rubber],
    ]) {
      rod(
        [a[0] + s * offset, a[1], a[2]],
        [c[0] + s * offset, c[1], c[2]],
        r,
        col,
      );
    }
    rod([s * 0.736, 0.927, -0.61], [s * 0.641, 1.4, -0.476], 0.011, steel);
    rod([s * 0.727, 0.927, -0.598], [s * 0.635, 1.4, -0.464], 0.006, rubber);
    box(
      s * 0.69,
      1.181,
      0.192,
      0.086,
      0.562,
      0.102,
      vinyl,
      0.023,
      0,
      0,
      s * 0.183,
    );
    rod([s * 0.704, 0.96, 1.24], [s * 0.63, 1.467, 0.821], 0.104, vinyl);
    box(
      s * 0.667,
      1.174,
      0.912,
      0.105,
      0.679,
      0.201,
      ivory,
      0.032,
      -0.65,
      0,
      s * 0.155,
    );
    box(s * 0.733, 0.686, 0.03, 0.096, 0.561, 2.43, vinyl, 0.036);
    for (const z of [-0.364, 0.68]) {
      box(s * 0.687, 0.715, z, 0.037, 0.342, 0.971, leather, 0.016);
      for (let i = -6; i <= 6; i++)
        box(
          s * 0.668,
          0.725,
          z + i * 0.068,
          0.026,
          0.275,
          0.065,
          leather,
          0.012,
        );
      box(s * 0.673, 0.882, z, 0.034, 0.016, 0.976, chrome, 0.006);
      box(s * 0.678, 0.906, z, 0.04, 0.029, 0.976, piping, 0.01);
      box(s * 0.697, 0.95, z, 0.091, 0.065, 1.036, vinyl, 0.024);
      box(s * 0.719, 0.98, z, 0.028, 0.013, 1.032, rubber, 0.005);
      box(s * 0.638, 0.696, z, 0.091, 0.068, 0.403, vinyl, 0.027);
      box(s * 0.637, 0.676, z, 0.092, 0.009, 0.366, chrome, 0.004);
      box(s * 0.653, 0.822, z - 0.13, 0.035, 0.061, 0.153, rubber, 0.018);
      box(s * 0.634, 0.822, z - 0.118, 0.015, 0.019, 0.115, chrome, 0.008);
      rod(
        [s * 0.675, 0.715, z - 0.337],
        [s * 0.63, 0.715, z - 0.337],
        0.026,
        chrome,
      );
      rod(
        [s * 0.63, 0.715, z - 0.337],
        [s * 0.63, 0.64, z - 0.26],
        0.013,
        steel,
      );
      rod(
        [s * 0.64, 0.64, z - 0.26],
        [s * 0.597, 0.64, z - 0.26],
        0.021,
        rubber,
      );
      rod(
        [s * 0.695, 0.958, z + 0.437],
        [s * 0.695, 1.007, z + 0.437],
        0.006,
        steel,
        0.01,
      );
    }
    // Squab, head restraint, stitched bolsters, latch and webbing.
    const x = s * 0.329;
    box(x, 0.554, -0.086, 0.564, 0.169, 0.569, leather, 0.073);
    for (let i = -3; i <= 3; i++)
      box(x + i * 0.061, 0.629, -0.084, 0.06, 0.041, 0.447, leather, 0.02);
    for (const k of sides)
      box(x + k * 0.207, 0.628, -0.096, 0.006, 0.006, 0.409, piping);
    box(x, 0.84, 0.289, 0.559, 0.604, 0.157, leather, 0.074, -0.172);
    for (const k of sides) {
      box(
        x + k * 0.214,
        0.839,
        0.219,
        0.119,
        0.559,
        0.155,
        leather,
        0.055,
        -0.172,
      );
      box(
        x + k * 0.161,
        0.844,
        0.154,
        0.008,
        0.474,
        0.009,
        piping,
        0.004,
        -0.172,
      );
      rod(
        [x + k * 0.083, 1.068, 0.317],
        [x + k * 0.083, 1.238, 0.34],
        0.01,
        chrome,
      );
    }
    for (let j = -2; j <= 2; j++)
      box(
        x + j * 0.061,
        0.85,
        0.188,
        0.06,
        0.477,
        0.097,
        leather,
        0.029,
        -0.172,
      );
    box(x, 1.215, 0.343, 0.321, 0.171, 0.14, leather, 0.068, -0.14);
    box(
      s * 0.639,
      0.975,
      0.179,
      0.017,
      0.728,
      0.054,
      rubber,
      0.007,
      0,
      0,
      s * 0.126,
    );
    box(s * 0.616, 1.26, 0.179, 0.042, 0.068, 0.102, steel, 0.014);
    box(s * 0.361, 1.448, -0.402, 0.435, 0.041, 0.235, ivory, 0.019);
    box(s * 0.361, 1.423, -0.415, 0.354, 0.012, 0.126, 0xb7a185, 0.005);
  }
}

function fascia(b: ReturnType<typeof batch>) {
  const { box, rod } = b;
  // Sculpted crash pad, demister slots and a chrome belt across the dash.
  box(0, 0.717, -0.837, 1.476, 0.436, 0.38, vinyl, 0.054);
  box(0, 0.921, -0.811, 1.484, 0.091, 0.394, vinyl, 0.044);
  box(0, 0.807, -0.644, 1.421, 0.144, 0.053, leather, 0.016);
  for (const y of [0.732, 0.884])
    box(0, y, -0.616, 1.413, 0.009, 0.012, chrome, 0.004);
  for (const s of sides) {
    box(s * 0.341, 0.966, -0.877, 0.45, 0.01, 0.052, rubber, 0.004);
    for (let i = -2; i <= 2; i++)
      box(s * 0.341, 0.972, -0.877 + i * 0.009, 0.421, 0.004, 0.004, steel);
    // Parked twin wipers with sprung links and blades.
    const pivot = s * 0.316 + 0.112;
    rod([pivot, 0.952, -1.01], [pivot, 0.981, -1.01], 0.018, steel);
    rod([pivot, 0.978, -1.01], [pivot - 0.241, 1.006, -0.983], 0.006, rubber);
    rod(
      [pivot - 0.354, 0.995, -0.984],
      [pivot - 0.14, 1.012, -0.981],
      0.005,
      rubber,
    );
    rod(
      [pivot - 0.429, 0.985, -0.986],
      [pivot - 0.043, 1.01, -0.986],
      0.006,
      vinyl,
    );
  }
  // Glovebox, keyed barrel, radio knobs, six station keys and centre vents.
  box(-0.401, 0.81, -0.615, 0.415, 0.129, 0.013, seam, 0.006);
  box(-0.401, 0.81, -0.611, 0.409, 0.122, 0.013, leather, 0.006);
  rod([-0.401, 0.842, -0.609], [-0.401, 0.842, -0.593], 0.015, chrome);
  box(-0.401, 0.842, -0.592, 0.012, 0.003, 0.003, rubber);
  box(0, 0.799, -0.627, 0.27, 0.115, 0.031, chrome, 0.011);
  box(0, 0.799, -0.614, 0.259, 0.106, 0.009, seam, 0.004);
  for (const s of sides) {
    rod(
      [s * 0.101, 0.811, -0.61],
      [s * 0.101, 0.811, -0.575],
      0.02,
      rubber,
      0.021,
      24,
    );
    rod(
      [s * 0.101, 0.811, -0.577],
      [s * 0.101, 0.811, -0.573],
      0.017,
      chrome,
      0.017,
      24,
    );
    box(s * 0.101, 0.82, -0.57, 0.002, 0.01, 0.004, rubber);
    box(s * 0.064, 0.918, -0.617, 0.121, 0.058, 0.026, steel, 0.012);
    box(s * 0.064, 0.918, -0.603, 0.116, 0.052, 0.01, seam, 0.005);
    for (let j = -2; j <= 2; j++)
      box(
        s * 0.064,
        0.918 + j * 0.009,
        -0.597,
        0.111,
        0.003,
        0.011,
        vinyl,
        0,
        -0.34,
      );
    box(s * 0.068, 0.918, -0.591, 0.021, 0.009, 0.011, chrome, 0.003);
  }
  for (let i = 0; i < 6; i++)
    box((i - 2.5) * 0.025, 0.769, -0.599, 0.022, 0.018, 0.025, ivory, 0.003);
}

function instruments(cluster: T.Group, mat: T.MeshStandardMaterial) {
  const c = batch(cluster, mat);
  c.box(0, 0, -0.045, 0.406, 0.182, 0.1, rubber, 0.045);
  c.box(0, 0.004, -0.006, 0.387, 0.164, 0.022, steel, 0.011);
  c.box(0, 0.004, 0.002, 0.381, 0.157, 0.014, seam, 0.007);
  for (const x of [-0.128, 0, 0.128]) {
    const r = x ? 0.044 : 0.069;
    c.ring(x, 0, 0.011, r, 0.004, chrome);
    c.ring(x, 0, 0.013, r - 0.004, 0.002, steel);
    c.rod([x, 0, 0.012], [x, 0, 0.02], x ? 0.006 : 0.009, brass, undefined, 20);
  }
  for (const s of sides) {
    c.box(
      s * 0.136,
      -0.059,
      0.012,
      0.023,
      0.009,
      0.005,
      s === 1 ? 0x8a2116 : 0x176742,
      0.002,
    );
    c.box(s * 0.135, 0.059, 0.012, 0.024, 0.009, 0.005, 0x205441, 0.002);
  }
  c.build();
}

export function meterCase(meter: T.Group, mat: T.MeshStandardMaterial) {
  meter.name = "Fare meter";
  const m = batch(meter, mat);
  m.box(0, -0.075, 0, 0.155, 0.037, 0.083, rubber, 0.016);
  m.box(0, 0, 0, 0.227, 0.116, 0.085, rubber, 0.019);
  m.box(0, 0, 0.041, 0.205, 0.085, 0.01, brass, 0.005);
  m.box(0, 0, 0.044, 0.2, 0.08, 0.006, seam, 0.003);
  for (const s of sides)
    m.rod([s * 0.108, 0, 0], [s * 0.125, 0, 0], 0.021, steel);
  m.build();
}

function steeringWheel(wheel: T.Group, mat: T.MeshStandardMaterial) {
  const b = batch(wheel, mat);
  b.ring(0, 0, 0, 0.18, 0.016, rubber);
  b.ring(0, 0, 0.011, 0.1685, 0.0013, leather);
  // Fine diagonal stitching follows the inner seam of the leather wrap.
  for (let i = 0; i < 136; i++) {
    const a = (i * Math.PI) / 68;
    b.rod(
      [0.167 * Math.cos(a), 0.167 * Math.sin(a), 0.0102],
      [0.17 * Math.cos(a + 0.024), 0.17 * Math.sin(a + 0.024), 0.013],
      0.00063,
      piping,
      undefined,
      5,
    );
  }
  for (const s of sides) {
    b.box(
      s * 0.109,
      -0.02,
      0.008,
      0.139,
      0.033,
      0.019,
      chrome,
      0.008,
      0,
      s * 0.11,
      -s * 0.175,
    );
    for (let i = 0; i < 3; i++) {
      const x = 0.082 + i * 0.027;
      b.rod(
        [s * x, -x * 0.18, 0.012],
        [s * x, -x * 0.18, 0.023 - (x - 0.082) * 0.12],
        0.009 - i * 0.0014,
        rubber,
        undefined,
        20,
      );
    }
  }
  b.box(0, -0.111, 0.008, 0.036, 0.14, 0.02, chrome, 0.009, 0.104);
  b.box(0, -0.106, 0.018, 0.017, 0.09, 0.006, rubber, 0.003, 0.104);
  b.rod([0, 0, -0.017], [0, 0, 0.038], 0.066, vinyl, 0.056, 48);
  b.ring(0, 0, 0.038, 0.052, 0.005, chrome);
  b.rod([0, 0, 0.037], [0, 0, 0.053], 0.05, rubber, 0.042, 48);
  b.ring(0, 0, 0.053, 0.033, 0.003, brass);
  b.build();
}

function windows(
  b: ReturnType<typeof batch>,
  root: T.Group,
  mat: T.MeshStandardMaterial,
  paint = 0x252629,
) {
  const { box, rod } = b;
  // Raked bonnet and rolled edges.
  box(0, 0.867, -1.508, 1.535, 0.148, 1.134, paint, 0.071, -0.055);
  for (const s of sides) {
    rod([s * 0.585, 0.97, -0.986], [s * 0.604, 0.91, -2.009], 0.006, steel);
    box(s * 0.714, 0.87, -1.48, 0.18, 0.19, 1.21, paint, 0.085, -0.052);
    rod([s * 0.72, 0.945, -0.747], [s * 0.88, 1.043, -0.76], 0.019, chrome);
    box(
      s * 0.893,
      1.076,
      -0.751,
      0.193,
      0.121,
      0.063,
      rubber,
      0.031,
      0,
      -s * 0.31,
    );
    box(
      s * 0.882,
      1.076,
      -0.717,
      0.171,
      0.099,
      0.011,
      chrome,
      0.005,
      0,
      -s * 0.31,
    );
  }
  rod([0, 1.465, -0.551], [0, 1.387, -0.479], 0.012, steel);
  box(0, 1.371, -0.471, 0.258, 0.085, 0.044, rubber, 0.021, 0, 0.27);
  box(0.007, 1.371, -0.448, 0.237, 0.064, 0.006, chrome, 0.003, 0, 0.27);
  box(0, 1.326, -0.47, 0.039, 0.014, 0.023, vinyl, 0.005);
  const charm = group(root, 0, 1.342, -0.457);
  const beads = batch(charm, mat);
  beads.rod([0, 0, 0], [0, -0.172, 0], 0.0016, 0xa43015);
  for (let i = 0; i < 11; i++)
    beads.add(
      new T.SphereGeometry(i === 10 ? 0.012 : 0.005, 10, 8).translate(
        0,
        -0.04 - i * 0.012,
        0,
      ),
      i % 4 === 2 ? brass : 0x78321a,
    );
  beads.rod([0, -0.169, 0], [0, -0.228, 0], 0.004, 0xb73313, 0.018, 16);
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    beads.rod(
      [0, -0.17, 0],
      [
        0.018 * Math.cos(a),
        -0.231 - 0.004 * Math.cos(a * 4),
        0.018 * Math.sin(a),
      ],
      0.001,
      ochre,
      0.002,
      5,
    );
  }
  beads.build();
  // A short band of tinted glass at the top of the windscreen.
  const strip = new T.Mesh(
    new T.PlaneGeometry(1.27, 0.094),
    new T.MeshBasicMaterial({
      color: 0x245458,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  strip.position.set(0, 1.407, -0.606);
  strip.rotation.x = 0.64;
  root.add(strip);
  return charm;
}

export function buildTaxi(
  root: T.Group,
  wheel: T.Group,
  mat: T.MeshStandardMaterial,
  shell: ReturnType<typeof batch>,
  pane: (
    args: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number,
    h: number,
  ) => void,
  paint: number,
) {
  pane(0.008, 1.371, -0.443, 0.233, 0.06, 0.27, 0.5, 0.55);
  for (const s of sides)
    pane(
      s * 0.879,
      1.076,
      -0.709,
      0.167,
      0.095,
      -s * 0.31,
      0.5 - s * 0.32,
      0.31,
    );
  upholstery(shell, paint);
  fascia(shell);
  const charm = windows(shell, root, mat, paint);
  const cluster = group(root, 0.323, 0.939, -0.608);
  cluster.rotation.x = -0.32;
  const meter = group(root, 0.018, 1.044, -0.77);
  meter.rotation.y = 0.26;
  instruments(cluster, mat);
  meterCase(meter, mat);
  steeringWheel(wheel, mat);
  const update = dashboard(cluster, root, wheel, meter);
  return (speed: number, fare: FareReading, active: Vehicle, dt: number) => {
    update(speed, fare);
    const steer = active.userData.physics?.steer ?? 0;
    charm.rotation.z = T.MathUtils.damp(
      charm.rotation.z,
      Math.max(-0.36, Math.min(0.36, steer * speed * 0.21)),
      5,
      dt,
    );
  };
}
