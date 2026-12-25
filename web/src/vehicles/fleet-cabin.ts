// Bodywork visible from the driver's seat. The driver rig uses a common
// height datum, while the window openings follow each exterior shell.
import * as T from "three";
import {
  batch,
  chrome,
  steel,
  rubber,
  seam,
  ivory,
  brass,
  sides,
} from "./cabin-parts.ts";
import { fitDashboard } from "./fleet-dashboard.ts";
import { panel, text } from "./cabin-dials.ts";
import { saloon } from "./bus-cabin.ts";
import type { CabinLayout } from "./cabin-layout.ts";

export type Pane = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  angle: number,
  centre: number,
  width: number,
) => void;

function seating(
  {
    box,
    rod,
  }: {
    box: (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      col: number,
      r: number,
      rx?: number,
    ) => void;
    rod: (a: number[], b: number[], r: number, col: number) => void;
  },
  p: CabinLayout,
) {
  const {
    width: w,
    seat,
    trim,
    dash,
    eye: [x],
    end,
    van,
    wall,
  } = p;
  if (p.model === "Padmini") {
    // Full-width vinyl benches with piping, vertical flutes and no headrests.
    for (const z of [0.276, end - 0.192]) {
      const span = 2 * w - 0.139;
      box(0, 0.577, z - 0.195, span, 0.155, 0.527, seat, 0.069);
      box(0, 0.822, z, span, 0.543, 0.146, seat, 0.064, -0.155);
      for (let i = -8; i <= 8; i++) {
        const x = (i * span) / 18;
        box(
          x,
          0.823,
          z - 0.072,
          span / 18 - 0.003,
          0.442,
          0.032,
          seat,
          0.015,
          -0.155,
        );
        box(x, 0.647, z - 0.226, span / 18 - 0.003, 0.028, 0.347, seat, 0.012);
      }
      box(0, 1.063, z + 0.001, span - 0.082, 0.011, 0.032, p.accent, 0.005);
    }
    box(0, 0.883, end - 0.045, 2 * w, 0.164, 0.412, dash, 0.036);
    return;
  }
  const width = Math.min(0.59, w * 0.81);
  for (const s of sides) {
    const cx = s * x;
    box(cx, 0.557, -0.082, width, 0.168, 0.539, seat, 0.069);
    box(cx, 0.854, 0.277, width, 0.605, 0.161, seat, 0.072, -0.15);
    for (const k of sides) {
      const dx = cx + k * (width / 2 - 0.066);
      box(dx, 0.6, -0.085, 0.122, 0.118, 0.491, seat, 0.056);
      box(dx, 0.85, 0.205, 0.132, 0.55, 0.14, seat, 0.061, -0.15);
      rod(
        [cx + k * 0.073, 1.08, 0.314],
        [cx + k * 0.073, 1.217, 0.332],
        0.009,
        chrome,
      );
      box(
        dx - k * 0.042,
        0.856,
        0.148,
        0.005,
        0.454,
        0.006,
        p.accent,
        0.002,
        -0.15,
      );
    }
    box(cx, 1.216, 0.342, 0.308, 0.174, 0.136, seat, 0.055, -0.14);
    // Cross pleats in the centre panel.
    for (let i = -3; i <= 3; i++) {
      box(
        cx,
        0.637,
        -0.087 + i * 0.056,
        width - 0.21,
        0.043,
        0.055,
        seat,
        0.018,
      );
      box(
        cx,
        0.865 + i * 0.064,
        0.17 + i * 0.01,
        width - 0.21,
        0.063,
        0.055,
        seat,
        0.022,
        -0.15,
      );
    }
  }
  // Behind the open partition of a van is the bay from its exterior model.
  if (p.bay) return;
  if (wall) {
    box(0, 0.96, end, 2 * w, p.ceiling - 0.3, 0.092, trim, 0.026);
    for (let i = -6; i <= 6; i++)
      box(i * w * 0.138, 0.97, end - 0.053, 0.047, 1.02, 0.049, dash, 0.017);
    box(0, 0.949, end - 0.064, 2 * w, 0.087, 0.046, seat, 0.019);
    return;
  }
  const rearRows = van
    ? [1.047, 1.937]
    : p.model === "Scorpio" || p.model === "Innova"
      ? [1.075, 1.911]
      : [Math.min(end - 0.305, 1.146)];
  for (const z of rearRows) {
    const split = p.model === "Thar";
    for (const cx of split ? [-x, x] : [0]) {
      const span = split ? width : 2 * w - 0.156;
      box(cx, 0.568, z - 0.169, span, 0.169, 0.53, seat, 0.077);
      box(cx, 0.826, z, span, 0.52, 0.169, seat, 0.071, -0.196);
    }
    for (const s of sides) {
      box(s * x, 1.119, z + 0.055, 0.273, 0.164, 0.136, seat, 0.056);
      for (let i = -3; i <= 3; i++)
        box(
          s * x + i * 0.06,
          0.818,
          z - 0.088,
          0.059,
          0.407,
          0.066,
          seat,
          0.025,
          -0.196,
        );
      if (p.back) {
        const mount = s * (w - p.taper);
        rod(
          [mount, 0.96, z + 0.042],
          [mount, p.ceiling, z + 0.042],
          0.034,
          dash,
        );
        box(mount, 1.268, z + 0.042, 0.063, 0.073, 0.063, steel, 0.012);
      }
      rod(
        [s * (w - 0.086), 1.268, z + 0.042],
        [s * x, 0.658, z - 0.192],
        0.024,
        rubber,
      );
    }
  }
  box(0, 0.883, end - 0.045, 2 * w, 0.164, 0.432, dash, 0.04);
}

function doors(b: ReturnType<typeof batch>, p: CabinLayout) {
  const { box, rod } = b;
  const {
    width: w,
    front,
    end,
    wall,
    trim,
    accent,
    seat,
    dash,
    ceiling,
    van,
  } = p;
  const starts = wall
    ? [front, end]
    : van
      ? [front, 0.352, 1.346, end]
      : p.model === "Thar"
        ? [front, 0.533, end]
        : [front, 0.207, end];
  const roofWidth = w - p.taper;
  for (const s of sides) {
    for (let i = 1; i < starts.length; i++) {
      const lo = starts[i - 1],
        hi = starts[i],
        z = (lo + hi) / 2,
        span = hi - lo;
      box(s * w, 0.678, z, 0.095, 0.571, span, dash, 0.027);
      box(s * (w - 0.048), 0.727, z, 0.037, 0.312, span - 0.043, trim, 0.018);
      box(s * (w - 0.065), 0.743, z, 0.03, 0.135, span * 0.73, seat, 0.014);
      if (p.model === "Thar" && i === 2) continue;
      box(s * (w - 0.092), 0.694, z, 0.09, 0.063, span * 0.48, dash, 0.021);
      box(s * (w - 0.109), 0.727, z - 0.099, 0.042, 0.006, 0.111, seam, 0.003);
      for (const k of sides)
        box(
          s * (w - 0.112),
          0.733,
          z - 0.099 + k * 0.023,
          0.032,
          0.009,
          0.016,
          steel,
          0.003,
        );
      box(
        s * (w - 0.077),
        0.84,
        z - span * 0.165,
        0.03,
        0.057,
        0.16,
        rubber,
        0.014,
      );
      box(
        s * (w - 0.096),
        0.844,
        z - span * 0.165,
        0.019,
        0.015,
        0.112,
        chrome,
        0.006,
      );
      box(s * (w - 0.064), 0.885, z, 0.014, 0.009, span - 0.032, accent, 0.004);
      box(s * (w - 0.024), 0.95, z, 0.112, 0.055, span, dash, 0.017);
      box(s * w, 0.983, z, 0.026, 0.016, span, rubber, 0.007);
      if (i < starts.length - 1) {
        rod([s * w, 0.958, hi], [s * roofWidth, ceiling, hi], 0.052, dash);
        rod(
          [s * (w - 0.044), 0.918, hi],
          [s * (roofWidth - 0.034), ceiling - 0.127, hi],
          0.022,
          rubber,
        );
        box(
          s * (roofWidth - 0.05),
          ceiling - 0.112,
          hi,
          0.034,
          0.052,
          0.08,
          steel,
          0.009,
        );
      }
    }
  }
}

function glass(b: ReturnType<typeof batch>, p: CabinLayout, paint: number) {
  const { box, rod } = b;
  const {
    width: w,
    front,
    header,
    ceiling,
    end,
    wall,
    truck,
    dash,
    taper,
    van,
  } = p;
  const rw = w - taper,
    back = p.back ?? (wall || van ? end : end - Math.min(0.39, end * 0.28));
  const top = ceiling - 0.032;
  box(0, 0.333, (end + front) / 2, w * 2, 0.15, end - front + 0.123, rubber);
  box(
    0,
    ceiling + 0.039,
    (header + back) / 2,
    rw * 2 + 0.09,
    0.105,
    back - header + 0.14,
    ivory,
    0.041,
  );
  box(0, ceiling, header, 2 * rw + 0.102, 0.103, 0.136, dash, 0.029);
  box(0, ceiling, back, 2 * rw + 0.105, 0.11, 0.11, dash, 0.024);
  for (const s of sides) {
    const a = [s * w, 0.926, front],
      c = [s * rw, ceiling, header];
    rod(a, c, 0.059, dash, 0.05, 16);
    for (const [offset, r, col] of [
      [-0.051, 0.012, rubber],
      [0.042, 0.023, paint],
      [0.064, 0.011, rubber],
    ]) {
      rod(
        [a[0] + s * offset, a[1], a[2]],
        [c[0] + s * offset, c[1], c[2]],
        r,
        col,
      );
    }
    box(
      s * rw,
      top + 0.015,
      (header + back) / 2,
      0.105,
      0.099,
      back - header + 0.12,
      dash,
      0.033,
    );
    box(
      s * rw,
      top - 0.03,
      (header + back) / 2,
      0.048,
      0.016,
      back - header,
      paint,
      0.008,
    );
    rod([s * w, 0.907, end], [s * rw, ceiling, back], 0.092, dash);
    box(
      s * rw * 0.514,
      top,
      header + 0.175,
      rw * 0.771,
      0.05,
      0.232,
      ivory,
      0.024,
    );
    box(
      s * rw * 0.514,
      top - 0.028,
      header + 0.175,
      rw * 0.63,
      0.011,
      0.125,
      0xab9e87,
      0.005,
    );
    if (van || p.wheel === "classic")
      rod(
        [s * w, 0.95, front + 0.47],
        [s * rw, ceiling, header + 0.16],
        0.013,
        steel,
      );
    // Wiper blade and linkage clear of the crash pad.
    if (p.model === "Nano" && s < 0) continue;
    const pivot = p.model === "Nano" ? 0 : s * w * 0.46;
    rod(
      [pivot + 0.13, 0.95, front - 0.023],
      [pivot + 0.13, 0.987, front - 0.023],
      0.017,
      steel,
    );
    rod(
      [pivot + 0.13, 0.987, front - 0.023],
      [pivot - 0.11, 1.009, front - 0.033],
      0.008,
      rubber,
    );
    rod(
      [pivot - 0.29, 1.016, front - 0.033],
      [pivot + 0.18, 0.995, front - 0.033],
      0.006,
      seam,
    );
  }
  if (truck) {
    rod([0, 0.914, front], [0, ceiling, header], 0.049, dash);
    for (const s of sides)
      rod(
        [s * 0.046, 0.92, front],
        [s * 0.046, ceiling, header],
        0.012,
        rubber,
      );
    // Painted pelmet with stitched scallops and brass drops. The fire brigade
    // and the BEST have the board without the finery.
    box(0, top - 0.047, header + 0.018, 2 * rw, 0.103, 0.052, p.trim, 0.011);
    box(0, top - 0.085, header + 0.041, 2 * rw, 0.008, 0.008, p.accent);
    if (p.model !== "FireEngine" && !p.saloon)
      for (let i = -9; i <= 9; i++) {
        const x = (i * rw) / 10;
        b.add(
          new T.SphereGeometry(1, 12, 8)
            .scale(rw * 0.051, 0.044, 0.012)
            .translate(x, top - 0.094, header + 0.025),
          i % 2 ? p.accent : p.seat,
        );
        rod(
          [x, top - 0.129, header + 0.025],
          [x, top - 0.153, header + 0.025],
          0.004,
          brass,
          0.01,
        );
      }
  }
  if (p.nose) {
    const length = front - p.nose;
    const radius = truck ? w * 0.615 : w + 0.027;
    const slope =
      p.wheel === "classic"
        ? -0.047
        : p.wheel === "utility"
          ? -0.061
          : p.model === "Nano"
            ? -0.69
            : -0.14;
    box(
      0,
      0.871 + (length * slope) / 2,
      front - length / 2,
      radius * 2,
      0.177,
      length + 0.066,
      paint,
      0.068,
      slope,
    );
    for (const s of sides) {
      rod(
        [s * radius * 0.766, 0.965, front],
        [s * radius * 0.766, 0.965 + length * slope, p.nose + 0.056],
        0.004,
        rubber,
      );
      if (truck || p.wheel === "classic")
        box(
          s * radius * 0.929,
          0.871,
          front - length / 2,
          0.161,
          0.222,
          length,
          paint,
          0.075,
          -0.042,
        );
    }
    if (p.model === "EvoIX") {
      // Keep the extractor visible over the dashboard at the same setback
      // from the windscreen as the exterior bonnet.
      for (let i = 0; i < 6; i++) {
        const setback = 0.414 + i * 0.054;
        box(
          0,
          0.973 + setback * slope,
          front - setback,
          0.586 + i * 0.028,
          0.022,
          0.055,
          rubber,
          0.005,
          slope,
        );
        box(
          0,
          0.987 + setback * slope,
          front - setback,
          0.586 + i * 0.028,
          0.008,
          0.012,
          0x44474a,
          0.003,
          slope,
        );
      }
    }
    if (p.model === "Scorpio") {
      box(0, 0.967, front - 0.552, 0.648, 0.077, 0.391, paint, 0.035, -0.062);
    }
    if (p.wheel === "classic") {
      rod([0, 0.973, front], [0, 0.939, p.nose + 0.113], 0.008, chrome);
      if (p.model === "Ambassador") {
        rod(
          [0, 0.938, p.nose + 0.16],
          [0, 1.012, p.nose + 0.16],
          0.007,
          chrome,
        );
        b.ring(0, 1.024, p.nose + 0.16, 0.029, 0.005, chrome);
      }
    }
  }
}

function mirrors(b: ReturnType<typeof batch>, pane: Pane, p: CabinLayout) {
  const { width: w, front, header, wall, truck, ceiling, dash } = p;
  const { box, rod } = b;
  // Box bodies block the rear window. Fit tall wing mirrors and a reversing
  // monitor on the dash instead of hanging a mirror in front of a bulkhead.
  const mx = wall ? -0.128 : 0.007,
    my = wall ? 1.03 : Math.min(1.402, ceiling - 0.115);
  const mz = wall ? -0.714 : Math.min(-0.419, header + 0.061);
  const mw = wall ? 0.181 : 0.235,
    mh = wall ? 0.081 : 0.063;
  if (wall) box(mx, 0.968, mz - 0.017, 0.078, 0.056, 0.043, rubber, 0.009);
  else rod([0, ceiling, header], [mx, my, mz - 0.02], 0.011, steel);
  box(mx, my, mz, mw + 0.02, mh + 0.02, 0.042, rubber, 0.017, 0, 0.27);
  pane(mx + 0.006, my, mz + 0.022, mw, mh, 0.27, 0.5, wall ? 0.49 : 0.55);
  const h = truck ? 0.32 : wall ? 0.24 : 0.103,
    width = wall ? 0.151 : 0.172;
  for (const s of sides) {
    const x = s * (w + (truck ? 0.187 : 0.166)),
      z = front + (truck ? 0.025 : 0.254),
      y = wall ? 1.202 : 1.079;
    const angle = -s * 0.4;
    for (const k of wall ? sides : [-1]) {
      const height = wall ? y + k * h * 0.69 : 0.963;
      const t = (height - 0.926) / (ceiling - 0.926);
      const mount = wall
        ? [s * (w - p.taper * t), height, front + (header - front) * t]
        : [s * w, height, z];
      rod(mount, [x, y + k * h * 0.42, z - 0.018], 0.015, dash);
    }
    box(x, y, z, width + 0.024, h + 0.027, 0.058, rubber, 0.026, 0, angle);
    pane(
      x + 0.031 * Math.sin(angle),
      y,
      z + 0.031 * Math.cos(angle),
      width,
      h,
      angle,
      0.5 - s * 0.32,
      Math.min(0.316, (0.235 * width) / h),
    );
  }
}

function steeringWheel(
  rim: T.Group,
  mat: T.MeshStandardMaterial,
  p: CabinLayout,
) {
  const b = batch(rim, mat);
  const { wheel, accent, badge } = p;
  const classic = wheel === "classic",
    truck = wheel === "truck",
    sport = wheel === "sport",
    bar = wheel === "bar";
  const edge = classic ? ivory : rubber;
  b.ring(0, 0, 0, 0.18, 0.016, edge);
  if (classic) b.ring(0, 0, 0.018, 0.119, 0.0045, chrome);
  if (sport || truck) {
    b.ring(0, 0, 0.011, 0.169, 0.0016, accent);
    for (let i = 0; i < 90; i++) {
      const a = (i * Math.PI) / 45;
      b.rod(
        [0.167 * Math.cos(a), 0.167 * Math.sin(a), 0.01],
        [0.17 * Math.cos(a + 0.034), 0.17 * Math.sin(a + 0.034), 0.013],
        0.0009,
        accent,
        undefined,
        5,
      );
    }
  }
  if (!bar && !classic) {
    b.box(0, -0.113, 0.002, 0.056, 0.142, 0.03, edge, 0.012, 0.14);
    b.box(
      0,
      -0.114,
      0.017,
      0.028,
      0.104,
      0.005,
      truck ? accent : steel,
      0.002,
      0.14,
    );
  }
  for (const s of sides) {
    const angle = classic ? -0.21 : bar ? 0 : -0.106;
    b.box(
      s * 0.11,
      angle * 0.108,
      0.005,
      0.14,
      classic ? 0.028 : bar ? 0.047 : 0.058,
      0.037,
      edge,
      0.013,
      0,
      s * 0.118,
      s * angle,
    );
    b.box(
      s * 0.111,
      angle * 0.108,
      0.023,
      0.096,
      classic ? 0.012 : bar ? 0.008 : 0.035,
      0.009,
      classic ? chrome : bar ? accent : steel,
      0.004,
      0,
      s * 0.118,
      s * angle,
    );
    if (sport || wheel === "utility") {
      b.box(s * 0.105, -0.011, 0.03, 0.051, 0.042, 0.013, rubber, 0.006);
      for (const y of [-0.021, -0.008, 0.005])
        b.box(s * 0.105, y, 0.037, 0.029, 0.002, 0.002, chrome);
    }
  }
  if (classic || truck || wheel === "round") {
    b.rod([0, 0, -0.014], [0, 0, 0.047], 0.072, edge, 0.061, 48);
    b.ring(0, 0, 0.046, 0.052, 0.004, classic ? chrome : accent);
  } else {
    b.box(0, -0.008, 0.02, 0.169, bar ? 0.083 : 0.135, 0.073, rubber, 0.034);
    b.box(0, -0.009, 0.051, 0.128, bar ? 0.049 : 0.088, 0.017, p.dash, 0.008);
  }
  if (truck) {
    // Cast steering boss with a bolted horn button.
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3,
        x = 0.043 * Math.cos(a),
        y = 0.043 * Math.sin(a);
      b.rod([x, y, 0.044], [x, y, 0.05], 0.004, chrome, undefined, 6);
    }
  }
  b.build();
  const { ctx: c } = panel(
    rim,
    0,
    0,
    classic || truck || wheel === "round" ? 0.051 : 0.061,
    0.081,
    0.03,
    256,
  );
  c.fillStyle = classic ? "#501e13" : "#171819";
  c.fillRect(-256, -96, 512, 192);
  text(
    c,
    badge,
    0,
    4,
    Math.min(112, 700 / badge.length),
    classic || truck ? "#ffd380" : "#e4dfd2",
  );
}

export function buildInterior(
  root: T.Group,
  rim: T.Group,
  mat: T.MeshStandardMaterial,
  shell: ReturnType<typeof batch>,
  pane: Pane,
  layout: CabinLayout,
  color: number,
) {
  const [, height, z] = layout.eye;
  const localZ = (station: number) => station - z + 0.03;
  const p = {
    ...layout,
    ceiling: layout.roof - height + 1.16,
    front: localZ(layout.front),
    header: localZ(layout.header),
    end: localZ(layout.wall ?? layout.rear),
    nose: layout.nose && localZ(layout.nose),
    back: layout.back && localZ(layout.back),
    taper:
      layout.wall || layout.model === "BESTBus"
        ? 0.025
        : layout.wheel === "utility"
          ? 0.05
          : 0.09,
    truck: layout.wheel === "truck",
    van: layout.model === "Omni" || layout.model === "MarutiOmni",
    saloon: layout.model === "BESTBus",
  };
  if (p.model === "Padmini" && color != null) p.trim = color;
  const paint = color ?? (p.van ? 0xdca436 : 0xddd7c8);
  if (p.saloon) saloon(shell, p, localZ);
  else {
    seating(shell, p);
    doors(shell, p);
  }
  glass(shell, p, paint);
  mirrors(shell, pane, p);
  steeringWheel(rim, mat, p);
  return fitDashboard(root, mat, shell, p);
}
