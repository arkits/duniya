import { ExtrudeGeometry, Shape } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  body,
  wheels,
  pi,
  mix,
  sides,
  rubber,
  vinyl,
  steel,
  chrome,
  amber,
  lens,
  gold,
  cream,
} from "./body.mjs";

const vermilion = [0xbf341d, 0.1, 0.52],
  turquoise = [0x08747c, 0.19, 0.45],
  wood = [0x824225, 0.06, 0.72],
  rope = [0xb09a69, 0.04, 0.89];

function chassis({ box, rod, root }, front, flat, tanker) {
  const rear = 1.914;
  wheels(root, tanker ? "tanker" : "truck", 0.907, 0.455, [front, rear]);
  for (const s of sides) {
    box(vinyl, s * 0.48, 0.756, 0, 0.174, 0.21, 6.58);
    for (const z of [front, rear]) {
      box(rubber, s * 0.506, 0.569, z, 0.133, 0.073, 1.332);
      box(steel, s * 0.506, 0.616, z, 0.136, 0.038, 1.042);
      box(rubber, s * 0.885, 0.451, z + 0.558, 0.366, 0.53, 0.036);
      box(cream, s * 0.885, 0.224, z + 0.579, 0.349, 0.035, 0.008);
    }
    const tank = s === 1 ? steel : vinyl;
    box(tank, s * 0.748, 0.604, 0.212, 0.462, 0.452, 1.108, 0.078);
    for (const z of [-0.092, 0.536])
      box(
        s === 1 ? vinyl : steel,
        s * 0.748,
        0.604,
        z,
        0.473,
        0.468,
        0.067,
        0.022,
      );
    for (const y of [0.414, 0.682])
      box(
        steel,
        s * 0.955,
        y,
        flat ? -1.429 : -1.634,
        0.319,
        0.078,
        0.594,
        0.026,
      );
    for (const offset of [-0.558, 0.558]) {
      box(rubber, s * 0.955, 0.765, rear + offset, 0.405, 0.45, 0.046);
    }
    for (const offset of [-0.209, 0.209])
      box(
        vinyl,
        s * 0.917,
        0.695,
        (flat ? -1.429 : -1.634) + offset,
        0.068,
        0.596,
        0.061,
      );
    box(steel, s * 0.961, 0.992, rear, 0.431, 0.044, 1.179);
    box(vinyl, s * 0.74, 0.562, 3.153, 0.09, 0.684, 0.101);
  }
  for (const z of [front, rear])
    rod(vinyl, [-0.918, 0.455, z], [0.918, 0.455, z], 0.093, 12);
  box(vinyl, 0, 0.323, 3.19, 2.019, 0.153, 0.143);
  for (let j = -4; j <= 4; j++)
    box(j % 2 ? gold : vermilion, j * 0.222, 0.323, 3.265, 0.207, 0.106, 0.021);
  box(vinyl, 0, 0.785, 3.275, 2.21, 0.288, 0.13, 0.03);
  for (const s of sides) {
    box("brake", s * 0.812, 0.791, 3.355, 0.232, 0.146, 0.053, 0.026);
    box(amber, s * 0.989, 0.791, 3.355, 0.106, 0.146, 0.052, 0.019);
    box(lens, s * 0.634, 0.791, 3.355, 0.09, 0.14, 0.049, 0.016);
  }
}

function cargo({ box, rod, line, surface, sign }, flat) {
  const start = flat ? -1.084 : -0.842,
    end = 3.34,
    span = end - start,
    mid = (start + end) / 2;
  const rail = flat ? turquoise : vermilion;
  box(wood, 0, 1.096, mid, 2.184, 0.194, span);
  box(vinyl, 0, 1.23, mid, 2.037, 0.119, span - 0.12);
  const top = flat ? 2.63 : 2.31;
  for (const s of sides) {
    for (let j = 0; j < 7; j++)
      box(wood, s * 1.043, 1.281 + j * 0.146, mid, 0.077, 0.135, span);
    for (const y of [1.092, 1.245, 2.072, top])
      box(rail, s * 1.092, y, mid, 0.058, 0.109, span + 0.075);
    for (const y of [1.089, 2.079, top])
      box(gold, s * 1.125, y, mid, 0.014, 0.026, span + 0.063);
    for (let j = 0; j <= 5; j++) {
      const z = start + (j * span) / 5;
      box(rail, s * 1.107, (top + 1.05) / 2, z, 0.094, top - 0.945, 0.089);
      box(cream, s * 1.159, 1.673, z, 0.016, 0.71, 0.026);
      for (const y of [1.096, 1.263, 2.062, top])
        box(steel, s * 1.161, y, z, 0.021, 0.047, 0.047);
      if (j < 5)
        sign(
          j % 2 ? "ghats" : "panel" + Number(flat),
          s * 1.088,
          1.666,
          z + span / 10,
          span / 5 - 0.092,
          0.701,
          (s * pi) / 2,
        );
    }
    if (flat) box(rail, s * 1.082, 2.44, mid, 0.067, 0.097, span + 0.08);
  }
  for (const z of [start, end]) {
    for (let j = 0; j < 7; j++)
      box(wood, 0, 1.281 + j * 0.146, z, 2.17, 0.136, 0.083);
    for (const y of [1.092, 1.238, 2.048, top]) {
      box(rail, 0, y, z, 2.237, 0.107, 0.116);
      box(gold, 0, y, z + 0.059, 2.203, 0.028, 0.009);
    }
  }
  sign("horn" + Number(flat), 0, 1.68, end + 0.047, 2.062, 0.593);
  sign("distance", 0, 1.238, end + 0.064, 0.96, 0.179);
  for (const s of sides) {
    sign("stop", s * 0.796, 1.239, end + 0.064, 0.456, 0.118);
    box(steel, s * 0.808, 1.068, end + 0.073, 0.196, 0.116, 0.058);
    box(vinyl, s * 0.808, 1.062, end + 0.107, 0.226, 0.044, 0.036);
    // Rear locking pins and an outboard grab handle for the tailgate.
    rod(
      steel,
      [s * 1.06, 1.37, end + 0.097],
      [s * 1.06, 1.91, end + 0.097],
      0.019,
    );
    for (const y of [1.355, 1.899])
      box(steel, s * 1.059, y, end + 0.082, 0.08, 0.19, 0.053);
  }
  if (flat) {
    // Timber extensions with open rails, carrying a stack of tied jute bales.
    box(rail, 0, 2.388, end, 2.13, 0.121, 0.064);
    const jute = [0xb18a53, 0.02, 0.94];
    for (let j = 0; j < 4; j++) {
      const z = start + 0.57 + j * 1.074;
      const h = [2.703, 2.872, 2.742, 2.64][j];
      for (const s of sides)
        box(jute, s * 0.481, (1.34 + h) / 2, z, 0.94, h - 1.34, 1.06, 0.114);
      for (const offset of [-0.26, 0.26]) {
        const at = z + offset;
        line(
          rope,
          [
            [-1.135, 2.093, at],
            [-0.913, h + 0.01, at],
            [0.916, h + 0.01, at],
            [1.135, 2.093, at],
          ],
          0.018,
        );
      }
    }
    return;
  }
  // A pitched tarpaulin with a sag and scalloped skirt between each pair
  // of tie-downs. Every rope follows the surface across the ridge.
  function tarp(u, v) {
    const k = 2 * u - 1,
      edge = Math.abs(k);
    const fold = Math.sin(pi * 5 * v) ** 2;
    const y =
      3.243 -
      0.275 * edge -
      0.637 * edge ** 12 -
      0.076 * fold +
      0.012 * Math.sin(51 * u + v * 4);
    return [k * (1.039 + 0.032 * fold), y, mix(start, end, v)];
  }
  const cloth = [0x344f47, 0.03, 0.956];
  surface(cloth, 36, 50, tarp, true);
  for (const v of [0, 1])
    surface(
      cloth,
      36,
      1,
      (u, t) => {
        const [x, y, z] = tarp(u, v);
        return [x, mix(2.112, y, t), z];
      },
      !v,
    );
  for (let j = 0; j <= 5; j++) {
    const v = j / 5,
      points = Array.from({ length: 33 }, (_, k) => {
        const [x, y, z] = tarp(k / 32, v);
        return [x * 1.012, y + 0.016, z];
      });
    for (const s of sides) {
      const endPoint = [s * 1.159, 2.101, mix(start, end, v)];
      if (s < 0) points.unshift(endPoint);
      else points.push(endPoint);
    }
    line(rope, points, 0.016);
  }
}

// The tanker's pressed panels have clipped front corners. Keep the bevel
// inside the specified outer dimensions so adjoining trim sits flush.
function clippedPanel(kit, mat, halfWidth, y, front, back, height, cut, bevel) {
  const w = halfWidth - bevel;
  const shape = new Shape();
  shape.moveTo(-w, -back - bevel);
  shape.lineTo(w, -back - bevel);
  shape.lineTo(w, -front - bevel - cut);
  shape.lineTo(w - cut, -front - bevel);
  shape.lineTo(cut - w, -front - bevel);
  shape.lineTo(-w, -front - bevel - cut);
  shape.closePath();
  const panel = new ExtrudeGeometry(shape, {
    depth: height - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  kit.add(mat, panel.rotateX(-pi / 2).translate(0, y - height / 2 + bevel, 0));
}

/** The lorry's cab and chassis. `dress` is what is painted on it. */
export function cab(kit, flat, dress = {}) {
  const {
    trim,
    plate = flat ? "plate6" : "plate5",
    banner = "banner" + Number(flat),
    nameplate = "goods",
    door = "permit",
    garland = true,
  } = dress;
  const { box, sign, rod, ring, disc, surface, cabin } = kit;
  const nose = flat ? -3.224 : -2.311,
    back = flat ? -1.208 : -0.978,
    mid = (nose + back) / 2;
  const w = flat ? 1.047 : 0.973,
    base = flat ? 1.638 : 1.621,
    top = flat ? 2.586 : 2.53;
  const tanker = kit.root.name === "WaterTanker";
  const accent =
    trim ?? (tanker ? [0x963518, 0.19, 0.45] : flat ? turquoise : vermilion);
  // Rake the split windscreen back from the scuttle. Everything above it
  // moves with the header, including the roof rack and marker lights.
  const setback = tanker ? 0.335 : 0;
  const header = nose + setback;
  const slope = setback / (top - base - 0.086);
  const screenZ = (y) => nose + slope * (y - base);
  const pane = tanker ? 0.953 : w;
  const trimInset = tanker ? 0.126 : 0;
  const rack = top + (tanker ? 0.144 : 0.251);
  const rake = tanker ? Math.atan(slope) : 0.084;
  const axle = flat ? -2.205 : -2.448;
  chassis(kit, axle, flat, tanker);
  if (tanker) {
    clippedPanel(kit, "paint", w, 1.305, nose, back, 0.684, 0.132, 0.026);
  } else {
    box("paint", 0, 1.305, mid, w * 2, 0.684, back - nose, 0.067);
  }
  box("paint", 0, 2.091, back - 0.053, w * 2, 1.026, 0.108, 0.051);
  if (tanker) {
    clippedPanel(
      kit,
      "paint",
      w + 0.041,
      top,
      header - 0.077,
      back + 0.077,
      0.172,
      0.148,
      0.031,
    );
    clippedPanel(
      kit,
      accent,
      w + 0.061,
      top - 0.051,
      header - 0.087,
      back + 0.087,
      0.052,
      0.151,
      0.012,
    );
  } else {
    box("paint", 0, top, mid, 2 * w + 0.083, 0.172, back - nose + 0.154, 0.073);
    box(
      accent,
      0,
      top - 0.051,
      mid,
      2 * w + 0.123,
      0.052,
      back - nose + 0.173,
      0.021,
    );
  }
  // The bonneted cab is the shorter one: its seats go right to the back wall.
  const seat = back - (flat ? 0.459 : 0.27);
  cabin(0.473, base, nose + 0.148, seat, top, false);
  // Split windscreen, eyebrows and separate wipers.
  for (const s of sides) {
    const x = s * pane * 0.49;
    for (const k of sides) {
      box(
        rubber,
        x + k * pane * 0.445,
        2.058,
        tanker ? screenZ(2.058) : nose + 0.038,
        0.054,
        tanker ? 0.9 / Math.cos(rake) : 0.903,
        0.053,
        0,
        rake,
      );
    }
    box(rubber, x, base + 0.022, nose, pane * 0.934, 0.058, 0.053);
    surface(
      "glass",
      2,
      2,
      (u, v) => {
        const y = mix(base + 0.039, top - 0.124, v);
        const z = tanker ? screenZ(y) - 0.007 : nose - 0.007 + 0.071 * v;
        return [x + (u - 0.5) * pane * 0.86, y, z];
      },
      true,
    );
    rod(
      vinyl,
      [x - 0.32, base + 0.038, nose - 0.029],
      [x + 0.224, base + 0.242, screenZ(base + 0.242) - 0.023],
      0.016,
    );
    rod(
      steel,
      [x + 0.283, base, nose - 0.032],
      [x - 0.057, base + 0.14, screenZ(base + 0.14) - 0.026],
      0.012,
    );
    if (tanker) {
      // Wide diagonal A-posts join the inset glass to the door frames.
      const post = new RoundedBoxGeometry(0.1, 1.002, 0.225, 1, 0.018);
      post
        .rotateY((s * pi) / 4)
        .rotateX(rake)
        .translate(s * 0.966, 2.07, screenZ(2.07) + 0.082);
      kit.add("paint", post);
    } else {
      box(
        "paint",
        s * (w - 0.044),
        2.07,
        nose + 0.084,
        0.106,
        0.976,
        0.123,
        0.021,
      );
    }
    for (const z of [back - 0.087, back - 0.366]) {
      box("paint", s * (w - 0.044), 2.07, z, 0.106, 0.976, 0.123, 0.021);
    }
    surface(
      "glass",
      1,
      1,
      (u, v) => {
        const y = mix(base, top - 0.058, v);
        const start = screenZ(y) + (tanker ? 0.13 : 0.069);
        return [s * (w - 0.041), y, mix(start, back - 0.064, u)];
      },
      s > 0,
    );
    box(
      rubber,
      s * (w - 0.021),
      2.061,
      nose + 0.391 + setback * 0.52,
      0.042,
      0.901,
      0.042,
      0,
      tanker ? rake / 2 : 0,
    );
    box(
      cream,
      s * w,
      base - 0.061,
      mid + trimInset / 2,
      0.026,
      0.053,
      back - nose - 0.065 - trimInset,
    );
    for (const z of [nose + 0.198, back - 0.362])
      box(vinyl, s * w, 1.322, z, 0.012, 0.59, 0.016);
    box(steel, s * (w + 0.02), 1.485, back - 0.483, 0.041, 0.045, 0.169);
    box(
      accent,
      s * (w + 0.014),
      1.038,
      mid + trimInset / 2,
      0.049,
      0.084,
      back - nose - 0.046 - trimInset,
    );
    if (door === "permit")
      sign(door, s * (w + 0.012), 1.287, mid, 0.568, 0.281, (s * pi) / 2);
    else sign(door, s * (w + 0.012), 1.287, mid, 0.406, 0.281, (s * pi) / 2);
    const post = s * (w + 0.224);
    for (const y of [1.699, 2.367])
      rod(
        vinyl,
        [s * w, y, screenZ(y) + 0.129],
        [post, y, nose - 0.042],
        0.019,
      );
    rod(vinyl, [post, 1.699, nose - 0.042], [post, 2.367, nose - 0.042], 0.016);
    box(vinyl, post, 2.012, nose - 0.05, 0.193, 0.389, 0.083, 0.032);
    box(steel, post, 2.012, nose - 0.005, 0.162, 0.353, 0.018);
    for (let j = 0; j < 5; j++) {
      const z = mix(header + 0.165, back - 0.179, j / 4);
      box(amber, s * (w + 0.034), top + 0.017, z, 0.023, 0.052, 0.106);
    }
    // Painted wings flare around the front tyres.
    surface(accent, 26, 2, (u, v) => {
      const a = u * pi;
      return [
        s * mix(0.648, 1.125, v),
        0.455 + 0.553 * Math.sin(a),
        axle + 0.566 * Math.cos(a),
      ];
    });
    surface(accent, 26, 2, (u, v) => {
      const a = u * pi,
        r = 0.556 - v * 0.067;
      return [
        s * 1.126,
        0.455 + r * Math.sin(a),
        axle + (r + 0.013) * Math.cos(a),
      ];
    });
  }
  box(
    "paint",
    0,
    (base + top) / 2,
    tanker ? screenZ((base + top) / 2) : nose + 0.019,
    0.065,
    tanker ? (top - base) / Math.cos(rake) : top - base,
    0.096,
    0.019,
    rake,
  );
  if (tanker) {
    clippedPanel(
      kit,
      vinyl,
      1.072,
      top - 0.119,
      header - 0.178,
      header + 0.085,
      0.055,
      0.129,
      0.012,
    );
    box(accent, 0, top + 0.057, header - 0.03, 1.86, 0.228, 0.157, 0.027);
  } else {
    box(
      vinyl,
      0,
      top - 0.151,
      nose - 0.114,
      w * 2 + 0.112,
      0.069,
      0.426,
      0.028,
      0.101,
    );
    box(accent, 0, top + 0.114, nose - 0.03, 2 * w + 0.138, 0.36, 0.157, 0.034);
  }
  for (let i = -4; i <= 4; i++)
    disc(
      i === 0 ? lens : amber,
      i * 0.223,
      top + (tanker ? 0.181 : 0.307),
      header - 0.063,
      0.039,
      0.086,
    );
  for (const s of sides) {
    for (const z of [header + 0.248, back - 0.172])
      rod(steel, [s * 0.827, top, z], [s * 0.827, rack, z], 0.025);
    rod(
      steel,
      [s * 0.827, rack, header + 0.248],
      [s * 0.827, rack, back - 0.172],
      0.023,
    );
    if (tanker || !garland) continue;
    for (let j = 0; j < 9; j++) {
      const k = j / 8;
      disc(
        j % 2 ? gold : vermilion,
        s * (0.067 + k * 0.83),
        top - 0.177 - 0.094 * Math.sin(pi * k),
        nose - 0.341,
        0.043,
        0.047,
      );
    }
  }
  if (!flat) {
    // Bullnose bonnet, proud radiator and high round headlamps.
    box("paint", 0, 1.155, -2.738, 1.131, 0.696, 1.046, 0.124);
    box("paint", 0, 1.471, -2.747, 1.17, 0.107, 1.037, 0.053);
    for (const s of sides) {
      box(accent, s * 0.784, 0.951, -3.044, 0.587, 0.283, 0.362, 0.072);
      for (let j = 0; j < 8; j++)
        box(vinyl, s * 0.571, 1.262, -2.986 + j * 0.071, 0.018, 0.234, 0.029);
      box("paint", s * 0.838, 1.144, -3.033, 0.376, 0.321, 0.27, 0.092);
      ring(chrome, s * 0.838, 1.144, -3.178, 0.143, 0.025);
      disc(lens, s * 0.838, 1.144, -3.176, 0.126, 0.054);
      disc(amber, s * 0.84, 0.91, -3.221, 0.062, 0.048);
    }
  } else if (tanker) {
    clippedPanel(kit, "paint", 1.032, 0.837, nose, -2.746, 0.387, 0.124, 0.025);
    box(cream, 0, 1.41, nose - 0.005, 1.818, 0.078, 0.023);
    for (const s of sides) {
      box(steel, s * 0.768, 0.955, -3.241, 0.421, 0.269, 0.091, 0.034);
      for (const k of sides) {
        const x = s * 0.768 + k * 0.099;
        ring(vinyl, x, 0.955, -3.286, 0.084, 0.016);
        disc(lens, x, 0.955, -3.287, 0.077, 0.026);
      }
      const lamp = new RoundedBoxGeometry(0.162, 0.11, 0.041, 1, 0.014);
      kit.add(
        amber,
        lamp.rotateY((-s * pi) / 4).translate(s * 0.985, 1.23, -3.162),
      );
    }
  } else {
    box("paint", 0, 0.837, -2.982, 2.064, 0.387, 0.473, 0.061);
    box(cream, 0, 1.41, -3.225, 2.062, 0.095, 0.026);
    for (const s of sides) {
      box(steel, s * 0.805, 0.955, -3.241, 0.472, 0.269, 0.091, 0.043);
      for (const k of sides) {
        ring(vinyl, s * 0.805 + k * 0.109, 0.955, -3.286, 0.092, 0.017);
        disc(lens, s * 0.805 + k * 0.109, 0.955, -3.287, 0.083, 0.026);
      }
      box(amber, s * 0.898, 1.23, -3.237, 0.228, 0.123, 0.043, 0.019);
    }
  }
  const z = flat ? -3.242 : -3.261,
    gy = flat ? 1.043 : 1.129;
  box(steel, 0, gy, z, 1.063, 0.687, 0.109, 0.053);
  box(rubber, 0, gy, z - 0.052, 0.96, 0.608, 0.042, 0.021);
  for (let i = -5; i <= 5; i++)
    box(
      flat ? vinyl : chrome,
      0,
      gy + i * 0.049,
      z - 0.078,
      0.927,
      0.019,
      0.024,
    );
  ring(chrome, 0, gy, z - 0.103, 0.107, 0.019);
  disc(accent, 0, gy, z - 0.099, 0.089, 0.012);
  box(vinyl, 0, 0.675, -3.122, 1.867, 0.24, 0.337);
  if (tanker)
    clippedPanel(kit, vinyl, 1.121, 0.583, -3.411, -3.164, 0.277, 0.183, 0.024);
  else box(vinyl, 0, 0.583, -3.321, 2.243, 0.297, 0.181, 0.043);
  for (const s of sides) {
    for (let j = 0; j < (tanker ? 3 : 4); j++)
      box(
        j % 2 ? gold : cream,
        s * (0.547 + j * 0.146),
        0.583,
        -3.416,
        0.093,
        0.221,
        0.011,
      );
    ring(steel, s * 0.388, 0.499, -3.437, 0.077, 0.016);
  }
  // The Blender model carries its own painted boards and matching plates.
  if (tanker) return;
  sign(plate, 0, 0.795, 3.346, 0.528, 0.132);
  sign(plate, 0, 0.567, -3.417, 0.553, 0.138, pi);
  sign(banner, 0, top + 0.114, nose - 0.113, 2 * w + 0.061, 0.282, pi);
  sign(nameplate, 0, flat ? 1.516 : 1.487, z - 0.04, 0.61, 0.121, pi);
}

export function waterTanker(tank) {
  const kit = body("WaterTanker", 0xca501f, {
    model: "WaterTanker",
    truck: true,
    halfWidth: 1.123,
    wheelbase: 4.119,
    mass: 13720,
    doorZ: -2.188,
  });
  cab(kit, true);
  kit.root.add(tank);
  return kit.finish();
}

export function trucks() {
  return [false, true].map((flat) => {
    const kit = body(flat ? "Konkan" : "Punjab", flat ? 0xc94823 : 0x087a83, {
      model: flat ? "Konkan" : "Punjab",
      truck: true,
      halfWidth: 1.123,
      wheelbase: flat ? 4.119 : 4.362,
      mass: flat ? 5720 : 6380,
      doorZ: flat ? -2.188 : -1.705,
    });
    cab(kit, flat);
    cargo(kit, flat);
    return kit.finish();
  });
}
