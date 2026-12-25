import { carDashboard } from "./car-dashboard.ts";
import { carLayouts } from "./car-layouts.ts";
import { instruments } from "./instruments.ts";
import {
  batch,
  group,
  steel,
  chrome,
  rubber,
  seam,
  sides,
  brass,
  ivory,
} from "./cabin-parts.ts";
import { panel, text, gauge, sweep, fareMeter } from "./cabin-dials.ts";
import { meterCase } from "./taxi-cabin.ts";
import type { CabinLayout } from "./cabin-layout.ts";
import type { Vehicle } from "../types/vehicles.ts";
import type { Group, MeshStandardMaterial } from "three";
import type { FareReading } from "./cabin-dials.ts";

function vent(
  b: ReturnType<typeof batch>,
  x: number,
  y: number,
  r: number,
  round: boolean,
  trim: number,
) {
  if (round) {
    b.rod([x, y, -0.645], [x, y, -0.589], r, seam, r, 32);
    b.ring(x, y, -0.589, r, 0.004, trim);
  } else {
    b.box(x, y, -0.608, r * 2.5, r * 1.62, 0.034, trim, 0.008);
    b.box(x, y, -0.594, r * 2.41, r * 1.51, 0.009, seam, 0.004);
  }
  for (let j = -2; j <= 2; j++) {
    const w = round ? Math.sqrt(1 - (j * 0.295) ** 2) : 1.19;
    b.box(
      x,
      y + j * r * 0.282,
      -0.587,
      r * w * 1.9,
      0.004,
      0.014,
      0x414247,
      0,
      -0.24,
    );
  }
  b.box(x, y, -0.578, 0.026, 0.008, 0.011, steel, 0.003);
}

function controls(b: ReturnType<typeof batch>, p: CabinLayout) {
  const { width: w, front, dash, trim, accent, truck } = p;
  const depth = -0.61 - front;
  b.box(0, 0.696, front + depth / 2, w * 2, 0.468, depth + 0.037, dash, 0.044);
  b.box(
    0,
    0.92,
    front + depth / 2,
    2 * w + 0.021,
    0.093,
    depth + 0.012,
    dash,
    0.038,
  );
  b.box(0, 0.787, -0.609, 2 * w - 0.058, 0.193, 0.041, trim, 0.017);
  b.box(0, 0.88, -0.583, 2 * w - 0.086, 0.008, 0.012, accent, 0.004);
  for (const s of sides) {
    b.box(
      s * w * 0.48,
      0.968,
      front + 0.072,
      w * 0.563,
      0.011,
      0.063,
      seam,
      0.005,
    );
    for (let i = -2; i <= 2; i++)
      b.box(
        s * w * 0.48,
        0.974,
        front + 0.072 + i * 0.01,
        w * 0.542,
        0.004,
        0.004,
        rubber,
      );
    if (!truck)
      vent(
        b,
        s * (w - 0.109),
        0.846,
        0.049,
        p.wheel === "round" || p.wheel === "sport",
        steel,
      );
  }
  // Recessed glovebox, latch and pull.
  const mid = -w * 0.512;
  b.box(mid, 0.766, -0.588, w * 0.511, 0.128, 0.021, rubber, 0.009);
  b.box(mid, 0.764, -0.585, w * 0.498, 0.116, 0.023, trim, 0.009);
  b.box(mid, 0.812, -0.57, 0.091, 0.024, 0.011, seam, 0.005);
  b.box(mid, 0.819, -0.562, 0.077, 0.009, 0.011, chrome, 0.004);
  if (truck) {
    b.rod(
      [mid - 0.148, 0.856, -0.583],
      [mid - 0.148, 0.856, -0.521],
      0.014,
      steel,
    );
    b.rod(
      [mid + 0.148, 0.856, -0.583],
      [mid + 0.148, 0.856, -0.521],
      0.014,
      steel,
    );
    b.rod(
      [mid - 0.157, 0.856, -0.521],
      [mid + 0.157, 0.856, -0.521],
      0.017,
      chrome,
    );
    for (let i = -4; i <= 4; i++) {
      b.box(i * 0.041, 0.902, -0.576, 0.036, 0.059, 0.028, rubber, 0.005);
      b.box(
        i * 0.041,
        0.904,
        -0.556,
        0.026,
        0.048,
        0.018,
        i === 1 ? 0xa31b13 : 0x373531,
        0.005,
        0.26,
      );
      b.box(i * 0.041, 0.915, -0.544, 0.012, 0.004, 0.004, ivory);
    }
    for (const x of [-0.83, -0.51, -0.197, 0.197, 0.51, 0.83])
      b.rod([x, 0.865, -0.594], [x, 0.865, -0.576], 0.008, chrome, 0.008, 6);
  } else {
    for (const s of sides)
      vent(b, s * 0.078, 0.917, 0.046, p.wheel === "round", steel);
    b.box(0, 0.917, -0.583, 0.035, 0.033, 0.016, 0x982322, 0.006);
    for (const s of sides)
      b.box(
        s * 0.005,
        0.918,
        -0.574,
        0.003,
        0.019,
        0.003,
        ivory,
        0,
        0,
        0,
        s * 0.51,
      );
    b.box(0, 0.91, -0.574, 0.021, 0.003, 0.003, ivory);
  }
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.072;
    b.rod([x, 0.682, -0.607], [x, 0.682, -0.557], 0.029, steel, 0.029, 24);
    b.rod([x, 0.682, -0.556], [x, 0.682, -0.538], 0.025, rubber, 0.022, 24);
    b.box(x, 0.696, -0.537, 0.003, 0.012, 0.004, i === 1 ? 0xd44228 : ivory);
  }
}

function consolePanel(
  root: Group,
  b: ReturnType<typeof batch>,
  p: CabinLayout,
) {
  const modern =
    p.wheel === "sport" || p.model === "Bolero" || p.wheel === "round";
  b.box(0, 0.801, -0.593, 0.285, 0.146, 0.06, rubber, 0.018);
  b.box(0, 0.805, -0.566, 0.205, 0.101, 0.016, seam, 0.008);
  for (const s of sides) {
    b.rod(
      [s * 0.119, 0.812, -0.58],
      [s * 0.119, 0.812, -0.542],
      0.018,
      chrome,
      0.018,
      24,
    );
    b.rod(
      [s * 0.119, 0.812, -0.542],
      [s * 0.119, 0.812, -0.536],
      0.015,
      rubber,
      0.015,
      24,
    );
  }
  const { ctx: c } = panel(root, 0, 0.813, -0.556, 0.187, 0.068, 512);
  c.fillStyle = modern ? "#0b1724" : "#0b120f";
  c.fillRect(-256, -95, 512, 190);
  if (modern) {
    text(
      c,
      "FM  1                                     STEREO",
      0,
      -55,
      24,
      "#80bfca",
    );
    text(c, "93.5 MHz", 0, 4, 71, "#f4f6f8");
    for (let i = -17; i <= 17; i++) {
      c.fillStyle = i === -6 ? "#f03b28" : "#66b1d4";
      c.fillRect(i * 13, 52, 4, i % 4 === 0 || i === -6 ? 29 : 15);
    }
  } else {
    text(c, "MW   5  6   7    8     10     12     16", 0, -55, 25);
    text(c, "FM   88      92     96     100    108", 0, 51, 25);
    for (let i = -23; i <= 23; i++) {
      c.fillStyle = "#b5945c";
      c.fillRect(i * 10, -19, 3, i % 4 === 0 ? 36 : 18);
    }
    c.fillStyle = "#ff4423";
    c.fillRect(-57, -79, 4, 156);
    b.box(0, 0.741, -0.578, 0.184, 0.029, 0.043, rubber, 0.006);
    b.box(0, 0.741, -0.555, 0.154, 0.009, 0.006, seam);
  }
  for (let i = -2; i <= 2; i++)
    b.box(
      i * 0.035,
      0.763,
      -0.554,
      0.031,
      0.014,
      0.016,
      modern ? steel : ivory,
      0.003,
    );
  if (p.truck || p.model === "Tempo") {
    const { ctx: plate } = panel(
      root,
      -p.width * 0.51,
      0.76,
      -0.571,
      0.286,
      0.054,
      512,
    );
    plate.fillStyle = "#17252b";
    plate.fillRect(-256, -52, 512, 104);
    plate.strokeStyle = "#e2ac45";
    plate.lineWidth = 4;
    plate.strokeRect(-250, -43, 500, 86);
    const label =
      p.model === "Punjab"
        ? "PUNJAB ROADWAYS"
        : p.model === "Konkan"
          ? "KONKAN EXPRESS"
          : p.model === "WaterTanker"
            ? "JALDHARA WATER"
            : p.model === "FireEngine"
              ? "MUMBAI FIRE BRIGADE"
              : p.model === "BESTBus"
                ? "124 COLABA DEPOT"
                : "S A H Y A D R I";
    text(plate, label, 0, 2, 43);
  }
  if (p.model === "Ambulance") {
    // Radio handset on a clip beside the dispatch console.
    const { ctx } = panel(root, -0.422, 0.794, -0.572, 0.317, 0.068, 512);
    ctx.fillStyle = "#14312f";
    ctx.fillRect(-256, -56, 512, 112);
    text(ctx, "108   •   MUMBAI", 0, 2, 44, "#ceeee4");
    b.box(-0.214, 0.778, -0.527, 0.086, 0.135, 0.067, rubber, 0.023);
    for (let i = 0; i < 5; i++)
      b.box(
        -0.214,
        0.812 - i * 0.012,
        -0.493,
        0.061,
        0.005,
        0.006,
        steel,
        0.002,
      );
    let last = [-0.215, 0.718, -0.527];
    for (let i = 1; i <= 54; i++) {
      const t = i / 54;
      const next = [
        -0.215 + 0.126 * t,
        0.718 -
          0.127 * Math.sin(Math.PI * t) +
          0.009 * Math.cos(t * 18 * Math.PI),
        -0.527 + 0.01 * Math.sin(t * 18 * Math.PI),
      ];
      b.rod(last, next, 0.005, rubber);
      last = next;
    }
  }
  if (p.model === "Padmini") {
    const { ctx } = panel(root, -0.359, 0.772, -0.571, 0.268, 0.056, 512);
    ctx.fillStyle = "#213033";
    ctx.fillRect(-256, -56, 512, 112);
    ctx.strokeStyle = "#dbd2ba";
    ctx.lineWidth = 6;
    ctx.strokeRect(-250, -48, 500, 96);
    text(ctx, "P A D M I N I", 0, 2, 48);
  }
  if (p.model === "Ambassador") {
    // Bookmatched walnut veneer, cut away around the radio and instrument pod.
    const { ctx: wood } = panel(root, -0.39, 0.76, -0.572, 0.339, 0.084, 512);
    wood.fillStyle = "#67311c";
    wood.fillRect(-256, -65, 512, 130);
    for (let i = 0; i < 105; i++) {
      wood.beginPath();
      wood.strokeStyle = i % 3 ? "#c47b403d" : "#260c0a70";
      wood.lineWidth = 1 + (i % 3);
      for (let x = -256; x <= 256; x += 4)
        wood.lineTo(
          x,
          i * 1.4 -
            73 +
            4 * Math.sin(x * 0.019 + i * 0.1) +
            8 * Math.sin(x * 0.028 + i * 0.03),
        );
      wood.stroke();
    }
    text(wood, "Ambassador", 0, 4, 46);
  }
}

function digitalCluster(cluster: Group, b: ReturnType<typeof batch>) {
  const { ctx: c, map, face } = panel(cluster, 0, 0, 0.02, 0.284, 0.107, 640);
  face.name = "km/h";
  b.box(0, 0, 0.013, 0.302, 0.124, 0.011, steel, 0.005);
  let previous: string;
  return (kmh: number, gear: string, dial: number) => {
    const bars = Math.round(dial * 26),
      reading = kmh + " " + gear + " " + bars;
    if (previous === reading) return;
    previous = reading;
    c.fillStyle = "#0d1816";
    c.fillRect(-256, -100, 512, 200);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = i >= bars ? "#37413b" : i > 20 ? "#fb4623" : "#eea136";
      c.fillRect(-226 + i * 17, -81, 12, 18);
    }
    text(c, "RPM × 1000", -158, -36, 18);
    text(c, String(kmh), 4, 17, 108, "#ffc458");
    text(c, "km/h", 109, 39, 22);
    text(c, "GEAR", 171, -31, 20);
    text(c, gear, 171, 25, 65, "#85e8cc");
    text(c, "4 × 4", -152, 27, 34, "#e9a049");
    map.needsUpdate = true;
  };
}

// The 800 has a rectangular instrument binnacle with an arced speed scale
// and horizontal fuel and coolant strips either side of the odometer.
function marutiCluster(cluster: Group, mat: MeshStandardMaterial) {
  const { ctx: c } = panel(cluster, 0, 0, 0.017, 0.331, 0.129, 1024);
  c.fillStyle = "#131917";
  c.fillRect(-256, -105, 512, 210);
  c.fillStyle = "#383f39";
  c.fillRect(-226, -74, 452, 8);
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32 - 0.5) * 2.47;
    c.save();
    c.translate(0, 58);
    c.rotate(a);
    c.fillStyle = i >= 26 ? "#e87146" : "#fff2cb";
    c.fillRect(-1.45, -145, 2.9, i % 4 === 0 ? 16 : 7);
    c.restore();
    if (i % 4 === 0)
      text(c, String(i * 5), 109 * Math.sin(a), 58 - 109 * Math.cos(a), 17);
  }
  text(c, "km/h", 0, -18, 13);
  text(c, "0 7 4 1 5 3", 0, 11, 14);
  for (const s of sides) {
    const x = s * 173;
    text(c, s < 0 ? "FUEL" : "TEMP", x, -39, 12);
    text(c, s < 0 ? "E          F" : "C          H", x, -17, 14);
    for (let k = 0; k < 9; k++) {
      c.fillStyle = k < (s < 0 ? 6 : 4) ? "#f9bc6b" : "#545853";
      c.fillRect(x - 33 + 8 * k, -4, 5, 16);
    }
    text(c, s < 0 ? "OIL    CHG" : "BEAM   BRAKE", x, 48, 11, "#b56a46");
  }
  const needle = group(cluster, 0, -0.037, 0.02);
  needle.name = "km/h";
  const b = batch(needle, mat);
  b.box(0, 0.041, 0, 0.003, 0.092, 0.002, 0xff5d21);
  b.rod([0, 0, 0.001], [0, 0, 0.006], 0.008, steel, undefined, 18);
  b.build();
  return (speed: number) => {
    needle.rotation.z =
      (0.5 - Math.min(1, (Math.abs(speed) * 3.6) / 160)) * 2.47;
  };
}

function clusterFace(root: Group, mat: MeshStandardMaterial, p: CabinLayout) {
  const nano = p.wheel === "round",
    sport = p.wheel === "sport",
    twin =
      sport ||
      [
        "Thar",
        "Scorpio",
        "Esteem",
        "Octavia",
        "Corolla",
        "Indica",
        "Innova",
        "City",
        "Creta",
      ].includes(p.model),
    classic = p.wheel === "classic";
  const cluster = group(
    root,
    nano ? 0 : p.eye[0],
    nano ? 1.044 : p.truck ? 0.985 : 0.955,
    nano ? -0.614 : -0.582,
  );
  cluster.rotation.x = -0.28;
  if (nano) cluster.rotation.y = 0.21;
  const b = batch(cluster, mat);
  const width = p.truck ? 0.482 : sport ? 0.35 : 0.372;
  const radius = sport ? 0.058 : p.wheel === "bar" ? 0.011 : 0.032;
  if (nano) {
    b.rod([0, 0, -0.128], [0, 0, 0.008], 0.109, p.trim, 0.108, 48);
    b.rod([0, 0, 0.008], [0, 0, 0.015], 0.091, seam, 0.09, 48);
    b.ring(0, 0, 0.014, 0.09, 0.004, chrome);
    const speed = gauge(cluster, 0, "km/h", p.badge, 0.165, 0.018);
    b.build();
    return (v: number) => {
      speed.rotation.z = -sweep(Math.min(1, (Math.abs(v) * 3.6) / 160));
    };
  }
  b.box(0, 0.002, -0.05, width + 0.022, 0.18, 0.123, p.dash, radius);
  b.box(0, 0, 0.002, width, 0.159, 0.019, classic ? brass : steel, 0.009);
  b.box(0, 0, 0.006, width - 0.012, 0.149, 0.016, seam, 0.008);
  if (p.model === "Maruti800") {
    b.build();
    return marutiCluster(cluster, mat);
  }
  const digital = p.model === "Bolero" ? digitalCluster(cluster, b) : null;
  function instrument(x: number, label: string, size: number) {
    const r = size / 2;
    b.ring(x, 0, 0.016, r + 0.003, 0.005, sport ? p.accent : chrome);
    b.ring(x, 0, 0.018, r - 0.002, 0.002, steel);
    b.rod(
      [x, 0, 0.016],
      [x, 0, 0.027],
      0.007,
      classic ? brass : steel,
      undefined,
      20,
    );
    return gauge(cluster, x, label, p.badge, size, 0.016);
  }
  const speed = digital ? null : instrument(twin ? 0.081 : 0, "km/h", 0.131);
  const rpm = twin ? instrument(-0.081, "RPM", 0.131) : null;
  if (!twin && !digital) {
    for (const s of sides) {
      const x = s * (p.truck ? 0.147 : 0.121);
      instrument(x, s < 0 ? "FUEL" : "TEMP", p.truck ? 0.111 : 0.081);
      b.box(
        x,
        -0.058,
        0.021,
        0.025,
        0.007,
        0.005,
        s < 0 ? 0x6c2816 : 0x205c4a,
        0.002,
      );
    }
  }
  b.build();
  let gear: string;
  return (speedMS: number, active: Vehicle) => {
    const kmh = Math.round(Math.abs(speedMS) * 3.6);
    if (speed) speed.rotation.z = -sweep(Math.min(1, kmh / 160));
    if (rpm || digital) {
      const reading = instruments(active, speedMS, gear);
      gear = reading.gear;
      if (rpm) rpm.rotation.z = -sweep(reading.dial);
      digital?.(kmh, gear, reading.dial);
    }
  };
}

export function fitDashboard(
  root: Group,
  mat: MeshStandardMaterial,
  shell: ReturnType<typeof batch>,
  p: CabinLayout,
) {
  if (Object.hasOwn(carLayouts, p.model))
    carDashboard(root, shell, p as Parameters<typeof carDashboard>[2]);
  else {
    controls(shell, p);
    consolePanel(root, shell, p);
  }
  const update = clusterFace(root, mat, p);
  let meter: Group, read: (fare: FareReading) => void;
  if (p.model === "Omni") {
    meter = group(root, -0.016, 1.045, -0.754);
    meter.rotation.y = 0.29;
    meterCase(meter, mat);
    read = fareMeter(meter);
  }
  return (speed: number, fare: FareReading, active: Vehicle) => {
    update(speed, active);
    if (meter) {
      meter.visible = fare.stage !== "off";
      if (meter.visible) read(fare);
    }
  };
}
