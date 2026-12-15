import type { Group } from "three";
import {
  type batch,
  chrome,
  steel,
  rubber,
  seam,
  ivory,
  sides,
} from "./cabin-parts.js";
import { panel, text } from "./cabin-dials.js";
import type { carLayouts } from "./car-layouts.ts";

type Parts = ReturnType<typeof batch>;
type Layout = (typeof carLayouts)[keyof typeof carLayouts] & {
  model: keyof typeof carLayouts;
};

// The passenger-side moulding, vent openings and centre console share one
// batch with the doors and seats. Only the radio needs a separate texture.
function outlet(
  b: Parts,
  x: number,
  y: number,
  w: number,
  h: number,
  rim: number,
  round = false,
) {
  if (round) {
    b.rod([x, y, -0.611], [x, y, -0.556], w / 2, seam, w / 2, 32);
    b.ring(x, y, -0.555, w / 2, 0.005, rim);
    b.ring(x, y, -0.554, w / 2 - 0.007, 0.002, steel);
  } else {
    b.box(x, y, -0.589, w + 0.012, h + 0.012, 0.065, rim, 0.016);
    b.box(x, y, -0.563, w, h, 0.021, seam, 0.01);
  }
  for (let i = -2; i <= 2; i++) {
    const width = round ? Math.sqrt(1 - (i * 0.29) ** 2) : 1;
    b.box(
      x,
      y + i * h * 0.152,
      -0.551,
      w * width * 0.89,
      0.005,
      0.013,
      0x43464a,
      0,
      -0.23,
    );
  }
  b.box(x, y, -0.543, 0.028, 0.009, 0.012, steel, 0.003);
}

function radio(
  root: Group,
  b: Parts,
  y: number,
  screen: boolean,
  period: boolean,
) {
  const height = screen ? 0.113 : 0.055;
  b.box(0, y, -0.569, 0.271, height + 0.049, 0.053, rubber, 0.012);
  const { ctx: c, face } = panel(root, 0, y + 0.008, -0.54, 0.191, height, 512);
  if (!c) return;
  face.name = screen ? "Media screen" : "Radio";
  c.fillStyle = period ? "#17201b" : "#09121f";
  c.fillRect(-256, -160, 512, 320);
  if (screen) {
    c.fillStyle = "#203448";
    c.fillRect(-256, -152, 512, 54);
    text(c, "FM 1", -190, -122, 27);
    text(c, "10:26", 184, -122, 26);
    text(c, "93.5 MHz", 0, -25, 65, "#e8f9ff");
    for (let i = -19; i <= 19; i++) {
      c.fillStyle = i === -5 ? "#ff582d" : "#8ad6ef";
      c.fillRect(i * 12, 34, 3, i === -5 ? 36 : i % 4 ? 12 : 24);
    }
    text(c, "RADIO       USB       PHONE", 0, 115, 24, "#a2cce6");
  } else {
    text(
      c,
      period ? "FM  93.5     ST" : "FM1    93.5 MHz",
      0,
      -6,
      51,
      period ? "#9bdd85" : "#ffb369",
    );
    for (let i = -15; i <= 15; i++) {
      c.fillStyle = i === -4 ? "#fe5d2c" : "#908b72";
      c.fillRect(i * 15, 38, 4, i % 3 === 0 ? 22 : 12);
    }
  }
  for (const s of sides) {
    const x = s * 0.115;
    b.rod([x, y, -0.554], [x, y, -0.531], 0.016, steel, 0.016, 24);
    b.rod([x, y, -0.531], [x, y, -0.522], 0.013, rubber, 0.013, 24);
    b.box(x, y + 0.01, -0.521, 0.002, 0.006, 0.003, ivory);
  }
  for (let i = -2; i <= 2; i++)
    b.box(
      i * 0.036,
      y - height / 2 - 0.009,
      -0.54,
      0.032,
      0.013,
      0.009,
      0x393c3f,
      0.003,
    );
}

function climate(b: Parts, y: number) {
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.081;
    b.rod([x, y, -0.607], [x, y, -0.545], 0.034, rubber, 0.034, 32);
    b.ring(x, y, -0.544, 0.032, 0.003, steel);
    b.rod([x, y, -0.547], [x, y, -0.528], 0.025, 0x232527, 0.022, 24);
    b.box(x, y + 0.013, -0.526, 0.003, 0.013, 0.004, ivory);
    for (let j = -4; j <= 4; j++) {
      const a = j * 0.375;
      b.box(
        x + 0.029 * Math.sin(a),
        y + 0.029 * Math.cos(a),
        -0.542,
        0.002,
        0.004,
        0.002,
        i === 1 ? (j < 0 ? 0x29aaff : 0xff4324) : ivory,
        0,
        0,
        0,
        -a,
      );
    }
  }
}

export function carDashboard(root: Group, b: Parts, p: Layout) {
  const { model, width: w, front, dash, trim, accent } = p;
  const nano = model === "Nano",
    wagon = model === "WagonR",
    esteem = model === "Esteem",
    swift = model === "Swift",
    thar = model === "Thar",
    scorpio = model === "Scorpio";
  const skin = nano ? trim : dash,
    end = -0.617;
  const mid = (front + end) / 2,
    depth = end - front;
  b.box(0, 0.709, mid, 2 * w, 0.418, depth + 0.032, skin, 0.057);
  b.box(0, 0.903, mid, 2 * w + 0.021, 0.119, depth + 0.028, skin, 0.049);
  for (const s of sides) {
    b.box(s * w * 0.45, 0.963, front + 0.073, 0.367, 0.008, 0.061, seam, 0.004);
    for (let j = -2; j <= 2; j++)
      b.box(
        s * w * 0.45,
        0.968,
        front + 0.073 + j * 0.01,
        0.351,
        0.003,
        0.004,
        dash,
      );
    if (nano) {
      // Open storage trays flank the central instrument pod.
      b.box(
        s * 0.355,
        0.964,
        mid,
        0.327,
        0.007,
        depth * 0.614,
        0x86765f,
        0.003,
      );
      b.box(s * 0.355, 0.972, end - 0.049, 0.34, 0.034, 0.052, trim, 0.016);
    } else {
      b.box(s * w * 0.489, 0.803, -0.609, w - 0.052, 0.219, 0.062, trim, 0.029);
      b.box(
        s * w * 0.485,
        swift ? 0.88 : 0.712,
        -0.575,
        w - 0.092,
        swift ? 0.026 : 0.009,
        0.02,
        swift || wagon ? steel : accent,
        0.004,
      );
    }
    const round = nano || wagon || thar || swift;
    b.box(
      s * (w - 0.104),
      nano ? 0.775 : 0.843,
      -0.599,
      0.143,
      0.142,
      0.095,
      skin,
      0.024,
    );
    outlet(
      b,
      s * (w - 0.104),
      nano ? 0.775 : 0.843,
      round ? 0.096 : 0.119,
      round ? 0.096 : 0.074,
      round ? steel : dash,
      round,
    );
  }
  if (!nano) {
    const x = -w * 0.493;
    b.box(x, 0.738, -0.592, w * 0.529, 0.148, 0.047, seam, 0.016);
    b.box(x, 0.738, -0.587, w * 0.515, 0.139, 0.046, trim, 0.015);
    b.box(x, 0.785, -0.563, 0.098, 0.025, 0.011, rubber, 0.005);
    b.box(x, 0.79, -0.556, 0.078, 0.009, 0.009, steel, 0.004);
    if (thar) {
      for (const s of sides)
        b.box(x + s * 0.169, 0.85, -0.555, 0.049, 0.059, 0.082, steel, 0.01);
      b.rod(
        [x - 0.173, 0.85, -0.519],
        [x + 0.173, 0.85, -0.519],
        0.024,
        rubber,
        0.024,
        20,
      );
      // Transfer case lever beside the manual shifter.
      b.rod([-0.098, 0.521, -0.21], [-0.106, 0.657, -0.234], 0.014, steel);
      b.box(-0.106, 0.657, -0.234, 0.06, 0.064, 0.059, rubber, 0.028);
    }
  }
  const fascia = nano ? 0xd4cabc : scorpio ? trim : wagon ? 0x888c90 : rubber;
  b.box(
    0,
    0.761,
    -0.597,
    wagon ? 0.37 : 0.312,
    nano ? 0.375 : 0.429,
    0.087,
    fascia,
    0.039,
  );
  for (const s of sides) {
    if (wagon) outlet(b, s * 0.169, 0.866, 0.049, 0.123, dash);
    else if (nano || swift || thar) {
      const y = nano ? 0.87 : thar ? 0.782 : 0.967;
      b.rod(
        [s * 0.068, y, -0.721],
        [s * 0.068, y, -0.565],
        0.066,
        fascia,
        0.066,
        32,
      );
      outlet(b, s * 0.068, y, 0.106, 0.106, chrome, true);
    } else outlet(b, s * 0.078, scorpio ? 0.947 : 0.902, 0.119, 0.072, dash);
  }
  if (nano) {
    b.box(0, 0.676, -0.551, 0.224, 0.029, 0.016, rubber, 0.006);
    b.box(-0.049, 0.676, -0.54, 0.049, 0.021, 0.018, steel, 0.004);
  } else {
    radio(
      root,
      b,
      thar ? 0.938 : wagon ? 0.874 : swift ? 0.811 : 0.797,
      swift || thar || scorpio,
      esteem,
    );
  }
  climate(b, nano ? 0.756 : thar ? 0.666 : wagon ? 0.731 : 0.669);
  const hazard = wagon
    ? 0.787
    : thar
      ? 0.785
      : nano
        ? 0.859
        : swift
          ? 0.943
          : 0.904;
  b.box(0, hazard, -0.542, 0.03, 0.027, 0.013, 0x95231c, 0.005);
  for (const s of sides)
    b.rod(
      [0, hazard + 0.008, -0.534],
      [s * 0.009, hazard - 0.006, -0.534],
      0.001,
      ivory,
    );
  b.box(0, hazard - 0.006, -0.534, 0.018, 0.002, 0.002, ivory);
}
