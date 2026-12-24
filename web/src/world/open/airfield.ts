// The same survey drives the painted map and the ground seen from a taxi.
import {
  aircraft,
  airportBays,
  airportLevel,
  apron,
  gates,
  helipad,
  runways,
  taxiways,
} from "./airport-layout.ts";
import { TILE } from "./geo.ts";
import { LAMP, type Workshop } from "./heritage.ts";
import type { Stand } from "../../types/vehicles.ts";
import type { Tile } from "../../types/open-world.ts";

export function paintAirport(c: CanvasRenderingContext2D) {
  c.save();
  c.fillStyle = "#444f54";
  for (const [x, z, w, d] of apron) c.fillRect(x, z, w, d);
  c.strokeStyle = "#667071";
  c.lineWidth = 16;
  c.lineJoin = "round";
  for (const way of taxiways) {
    c.beginPath();
    for (const [x, z] of way) c.lineTo(x, z);
    c.stroke();
  }
  for (const { x, z, endX, endZ, width } of runways) {
    c.beginPath();
    c.moveTo(x, z);
    c.lineTo(endX, endZ);
    c.lineWidth = width;
    c.strokeStyle = "#788285";
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = "#bec5c2";
    c.setLineDash([14, 12]);
    c.stroke();
    c.setLineDash([]);
  }
  c.restore();
}

// Distinguish the aircraft from the grey buildings even at city-map scale.
export function paintStands(
  c: CanvasRenderingContext2D,
  planes: readonly Stand[],
) {
  for (const { x, z, yaw, id } of planes) {
    const { span, length, radius } = aircraft[id];
    c.save();
    c.translate(x, z);
    if (id === "helicopter") {
      c.strokeStyle = "#ffce70";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(0, 0, 10, 0, Math.PI * 2);
      for (const s of [-3, 3]) {
        c.moveTo(s, -5);
        c.lineTo(s, 5);
      }
      c.moveTo(-3, 0);
      c.lineTo(3, 0);
      c.stroke();
      c.restore();
      continue;
    }
    c.rotate(-yaw);
    c.lineJoin = c.lineCap = "round";
    c.strokeStyle = "#aebbbb";
    c.lineWidth = radius * 2;
    c.beginPath();
    c.moveTo(0, -length * 0.46);
    c.lineTo(0, length * 0.46);
    c.stroke();
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(
        side * span * 0.48,
        -length * (id === "turboprop" ? 0.05 : 0.165),
      );
      c.stroke();
      c.lineWidth = radius;
      c.beginPath();
      c.moveTo(0, -length * 0.39);
      c.lineTo(side * span * 0.19, -length * 0.47);
      c.stroke();
      c.lineWidth = radius * 2;
    }
    c.restore();
  }
}

const white = 0xfff8dc,
  yellow = 0xffbd25;
const numerals: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "010"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "7": ["111", "001", "010", "010", "010"],
  "9": ["111", "101", "111", "001", "111"],
};
// Split long strips between the tiles that stream them. All distances are
// along the centreline so the lights and dashes keep their pitch at seams.
export function airfield(w: Workshop, tile: Tile) {
  const { ox, oz, tx, tz } = tile;
  if (!(tx >= 1 && tx <= 3 && tz >= -12 && tz <= -11)) return false;
  const owns = (x: number, z: number) =>
    x >= ox && x < ox + TILE && z >= oz && z < oz + TILE;
  let any = false;
  function slab(
    x: number,
    z: number,
    b: number,
    d: number,
    y: number,
    colour: number,
    yaw = 0,
    finish = 0,
  ) {
    if (!owns(x, z)) return;
    any = true;
    w.box(
      x - ox,
      airportLevel + y - 0.01,
      z - oz,
      b,
      0.02,
      d,
      colour,
      finish,
      yaw,
    );
  }
  for (const [x, z, b, d] of apron)
    for (let i = 0; i < b; i += 64)
      for (let j = 0; j < d; j += 64) {
        const a = Math.min(64, b - i),
          h = Math.min(64, d - j);
        slab(x + i + a / 2, z + j + h / 2, a, h, 0.045, 0xaca799, 0, 60);
      }
  const { x: hx, z: hz } = helipad;
  for (const side of [-1, 1]) slab(hx + side * 1.6, hz, 0.85, 6, 0.071, white);
  slab(hx, hz, 2.4, 0.85, 0.071, white);
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI) / 32,
      s = Math.sin(a),
      c = Math.cos(a);
    slab(hx + 8 * s, hz + 8 * c, 0.82, 0.46, 0.069, yellow, a);
    if (i % 4 === 0)
      slab(hx + 9 * s, hz + 9 * c, 0.32, 0.25, 0.115, 0x53ffbb, a, LAMP);
  }
  for (const { x, z } of airportBays) {
    for (const side of [-1, 1]) {
      slab(x + side * 1.52, z, 0.12, 6.6, 0.063, white);
      slab(x + side * 1.52, z + 3.3, 1, 0.16, 0.063, yellow);
    }
  }
  function line(x: number, z: number, u: number, v: number) {
    const angle = Math.atan2(u - x, v - z),
      sin = Math.sin(angle),
      cos = Math.cos(angle),
      length = Math.hypot(u - x, v - z);
    return {
      length,
      mark: (
        at: number,
        offset: number,
        width: number,
        d: number,
        y: number,
        col: number,
        finish = 0,
      ) =>
        slab(
          x + sin * at + cos * offset,
          z + cos * at - sin * offset,
          width,
          d,
          y,
          col,
          angle,
          finish,
        ),
    };
  }
  for (const way of taxiways)
    for (let j = 1; j < way.length; j++) {
      const [a, b] = way[j - 1],
        [x, z] = way[j],
        { length, mark } = line(a, b, x, z);
      for (let i = 0; i < length; i += 26) {
        const d = Math.min(length - i, 26),
          s = i + d / 2;
        mark(s, 0, 16, d + 5, 0.029, 0x716d67, 60);
        mark(s, 0, 0.3, d, 0.059, yellow);
        for (const side of [-1, 1])
          mark(s, 7.6 * side, 0.29, 0.29, 0.13, 0x448dff, LAMP);
      }
    }
  for (const { x, z, yaw, id } of gates) {
    const reach = id === "widebody" ? 34 : 23;
    const stop = aircraft[id].length * 0.34;
    const { mark } = line(x, z, x + Math.sin(yaw), z + Math.cos(yaw));
    // A centreline ending at the nosewheel stop and white safety dashes
    // across the back of each stand.
    mark((stop - reach) / 2, 0, 0.31, reach + stop, 0.061, yellow);
    mark(stop, 0, 4.5, 0.28, 0.066, yellow);
    for (let off = -reach + 1; off < reach; off += 3)
      mark(-reach, off, 1.53, 0.18, 0.067, white);
    for (const side of [-1, 1]) {
      const motor = aircraft[id].span * 0.16;
      for (let i = 0; i < 6; i++)
        mark(
          0.16 * aircraft[id].length + i * 0.61,
          side * motor,
          3.05,
          0.25,
          0.068,
          0xd34d37,
        );
    }
    for (const side of [-1, 1]) {
      const a = side * reach;
      slab(
        x + a * Math.cos(yaw),
        z - a * Math.sin(yaw),
        0.2,
        reach * 2,
        0.062,
        0xda452a,
        yaw,
      );
    }
  }
  for (const [i, { x, z, endX, endZ, width, numbers }] of runways.entries()) {
    const { length, mark } = line(x, z, endX, endZ),
      y = 0.083 - i * 0.02;
    for (let s = 0; s < length; s += 30) {
      const d = Math.min(length - s, 30);
      mark(s + d / 2, 0, width, d, y, 0x505156, 61);
      for (const side of [-1, 1]) {
        mark(s + d / 2, side * (width / 2 - 1), 0.44, d, y + 0.012, white);
        mark(s, side * (width / 2 - 0.45), 0.31, 0.44, 0.16, white, LAMP);
      }
      if (s >= 65 && s < length - 65) mark(s, 0, 0.66, 15, y + 0.012, white);
    }
    for (const side of [-1, 1]) {
      const inset = (s: number) => (side === 1 ? s : length - s);
      for (let k = -5; k <= 5; k++) {
        if (k) mark(inset(15), k * side * 2.65, 1.5, 19, y + 0.013, white);
        mark(inset(2), k * side * 2.8, 0.54, 0.55, 0.13, 0x49ea82, LAMP);
      }
      const number = numbers[side === 1 ? 0 : 1];
      for (let n = 0; n < 2; n++)
        numerals[number[n]].forEach((row, j) => {
          for (let k = 0; k < 3; k++)
            if (row[k] === "1")
              mark(
                inset(47 - 2.8 * j),
                side * (3 - k - 4 * n) * 1.65,
                1.66,
                2.81,
                y + 0.012,
                white,
              );
        });
      for (const sign of [-1, 1]) {
        mark(inset(112), sign * 8, 3.7, 26, y + 0.012, white);
        for (let s = 0; s < 3; s++)
          for (let k = 0; k < 3 - s; k++)
            mark(
              inset(72 + s * 69),
              sign * (6 + k * 1.7),
              1,
              14,
              y + 0.012,
              white,
            );
      }
    }
  }
  return any;
}
