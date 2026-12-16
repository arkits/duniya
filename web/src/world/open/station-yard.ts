// Stalls under blue tarpaulins, hoardings and the tangle of cables around
// Borivali station. station-layout.ts has the positions.
import * as T from "three";
import { PAVING, type Workshop } from "./heritage.ts";
import { props, cream, iron, timber, tin } from "./district-props.ts";
import {
  blocks,
  marketStalls,
  yard,
  yardLevel,
  STALL,
  type Stall,
} from "./station-layout.ts";

const CLOTH = 27; // stirs in the wind
const tarps = [0x1f5fb0, 0x2a73c4, 0x1c569c, 0x3a82c2, 0x2262a8];
const produce = [
  [0xe8731c, 0xc7361f, 0xf0b42a], // oranges, apples, mangoes
  [0x5f8f2c, 0xc8402a, 0x6d3a68], // okra, tomatoes, aubergines
  [0xf2c230, 0x8fae35, 0xd8582c],
  [0x4b7f2b, 0xe9e0c6, 0xd0442b],
];

function stall({ put, box, ring, fine }: Workshop, s: Stall) {
  const { u, v, side, i } = s,
    y = yardLevel(v);
  const { w, d } = STALL;
  const front = u + (side * d) / 2,
    back = u - (side * d) / 2 - side * 1.15;
  const noise = (k: number) => {
    const n = Math.sin(i * 71.3 + k * 12.99) * 43758.5453;
    return n - Math.floor(n);
  };
  // Sloping tarpaulin, sagging between its poles with a ragged front edge.
  const sheet = new T.PlaneGeometry(1, 1, fine ? 8 : 2, fine ? 6 : 2);
  const { position, uv } = sheet.attributes;
  const span = w + 0.75,
    reach = d + 2.5;
  for (let k = 0; k < position.count; k++) {
    const a = position.getX(k),
      b = position.getY(k) + 0.5;
    const sag =
      0.28 * (1 - 4 * a * a) * Math.sin(b * Math.PI) +
      0.09 * Math.cos(a * 4 * Math.PI) * b;
    const edge = b > 0.99 ? 0.2 + 0.07 * Math.sin(a * 23 + i) : 0;
    position.setXYZ(
      k,
      back - side * 0.25 + side * b * reach,
      2.72 - 0.42 * b - sag - edge,
      a * span,
    );
    // Only the loose front edge lifts in the breeze.
    uv.setY(k, 1 - 0.5 * b * b);
  }
  sheet.computeVertexNormals();
  put(sheet, 0, y, v, tarps[i % tarps.length], CLOTH);
  // The weave looks lighter from below; a second skin gives it an underside.
  const under = sheet.clone();
  const order = under.index;
  if (order)
    for (let k = 0; k < order.count; k += 3) {
      const a = order.getX(k);
      order.setX(k, order.getX(k + 1));
      order.setX(k + 1, a);
    }
  under.deleteAttribute("color");
  under.computeVertexNormals();
  put(under, 0, y - 0.012, v, 0x3f86cf, CLOTH);
  for (const end of [-1, 1]) {
    ring(back, y, v + end * (w / 2 + 0.2), 0.035, 2.74, 0x9a7d4c, 0.03, 0, 6);
    ring(
      front + side * 0.95,
      y,
      v + end * (w / 2 + 0.2),
      0.035,
      2.34,
      0x9a7d4c,
      0.03,
      0,
      6,
    );
  }
  // A trestle table with sacking down the front.
  box(u, y + 0.74, v, d, 0.06, w, timber);
  box(
    front - side * 0.04,
    y + 0.4,
    v,
    0.04,
    0.68,
    w - 0.1,
    [0x8d7a58, 0x9c3b30, 0x3e6b57, 0xb48b3a][i % 4],
    CLOTH,
  );
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      box(
        u + a * (d / 2 - 0.1),
        y + 0.36,
        v + b * (w / 2 - 0.12),
        0.07,
        0.72,
        0.07,
        timber,
      );
  if (!fine) {
    box(u, y + 0.9, v, d - 0.2, 0.24, w - 0.3, produce[i % 4][0]);
    return;
  }
  const kind = i % 5;
  if (kind === 3) {
    // Shirts and saris on a rail, folded stock below.
    for (let k = 0; k < 13; k++) {
      const h = 0.72 + 0.34 * noise(k),
        c = [
          0xb8322f, 0x2d6c88, 0xe6b03a, 0x6e3a78, 0x2f7d58, 0xe9ddc9, 0xd0622c,
        ][Math.floor(noise(k + 30) * 7)];
      put(
        new T.BoxGeometry(0.42, h, 0.05).rotateY(0.2 * (noise(k + 9) - 0.5)),
        front + side * 0.3,
        y + 2.16 - h / 2,
        v - w / 2 + 0.2 + (k * (w - 0.4)) / 12,
        c,
        CLOTH,
      );
    }
    box(front + side * 0.3, y + 2.2, v, 0.035, 0.035, w, iron);
    for (let k = 0; k < 18; k++)
      box(
        u - d / 2 + 0.3 + (k % 3) * 0.46,
        y + 0.82 + 0.08 * noise(k),
        v - w / 2 + 0.36 + Math.floor(k / 3) * 0.56,
        0.38,
        0.12 + 0.16 * noise(k),
        0.44,
        [0xb8322f, 0x2d6c88, 0xe6b03a, 0x6e3a78, 0xe9ddc9][k % 5],
      );
  } else if (kind === 4) {
    // Packets on strings and jars of farsan along the counter.
    for (let k = 0; k < 15; k++)
      for (let l = 0; l < 4; l++)
        box(
          front + side * 0.24,
          y + 2.04 - l * 0.21,
          v - w / 2 + 0.25 + (k * (w - 0.5)) / 14,
          0.05,
          0.19,
          0.15,
          [0xd9392b, 0xf1b51c, 0x2f7f55, 0x2b5f9c, 0xe36f1e][(k + l * 2) % 5],
        );
    for (let k = 0; k < 14; k++) {
      const a = u + (k % 2 ? 0.3 : -0.22),
        b = v - w / 2 + 0.3 + (k * (w - 0.6)) / 13;
      ring(
        a,
        y + 0.77,
        b,
        0.105,
        0.25,
        [0xd99c3a, 0xc2612b, 0xead29a][k % 3],
        0.105,
        0,
        9,
      );
      ring(a, y + 1.02, b, 0.11, 0.055, 0xb23227, 0.11, 0, 9);
    }
  } else {
    // Tilted crates of fruit and vegetables, heaped in the middle.
    const colours = produce[i % 4];
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 2; r++) {
        const a = u + side * (r * 0.66 - 0.34),
          b = v - w / 2 + 0.5 + c * 0.83,
          h = y + 0.83 + (1 - r) * 0.12;
        box(a, h, b, 0.6, 0.12, 0.76, 0xa87f4a);
        const colour = colours[(c + r + i) % 3],
          tone = new T.Color(colour);
        for (let k = 0; k < 17; k++) {
          const heap = k > 11,
            q = heap ? k - 12 : k;
          tone.setHex(colour).multiplyScalar(0.84 + 0.3 * noise(k + c * 20));
          put(
            new T.IcosahedronGeometry(0.083, 1),
            a + (heap ? ((q % 2) - 0.5) * 0.16 : ((q % 3) - 1) * 0.17),
            h + (heap ? 0.2 : 0.09),
            b +
              (heap
                ? (Math.floor(q / 2) - 0.8) * 0.17
                : (Math.floor(q / 3) - 1.5) * 0.175),
            tone.getHex(),
          );
        }
      }
    // Scales hung from the pole, a bulb, and spare crates behind.
    const b = v + w / 2 - 0.35;
    ring(front - side * 0.1, y + 1.62, b, 0.004, 0.68, iron, 0.004, 0, 4);
    ring(front - side * 0.1, y + 1.5, b, 0.09, 0.12, 0xc9ccc6, 0.09, 0, 12);
    ring(front - side * 0.1, y + 1.22, b, 0.05, 0.05, 0xb7bab4, 0.17, 0, 14);
  }
  for (let k = 0; k < 4; k++)
    box(
      back - side * (0.22 + 0.1 * noise(k)),
      y + 0.16 + 0.31 * Math.floor(k / 2),
      v + (k % 2 ? 0.5 : -0.35) * (1 + 0.4 * noise(k + 5)),
      0.44,
      0.3,
      0.62,
      [0xb38a53, 0x2d6aa0, 0xa0764a, 0xbf3b30][(k + i) % 4],
    );
}

function hoarding(
  w: Workshop,
  v: number,
  top: number,
  id: number,
  size: number,
) {
  const { box } = w,
    { bar, board } = props(w);
  const u = -42.4,
    y = yardLevel(v) + top;
  const h = size * 0.3;
  for (const k of [-1, 0, 1]) {
    box(u, y + 0.8 + h / 2, v + k * size * 0.42, 0.14, h + 1.7, 0.14, iron);
    bar(
      [u - 2.2, y, v + k * size * 0.42],
      [u, y + h + 0.7, v + k * size * 0.42],
      0.09,
      iron,
    );
  }
  board(id, u + 0.14, y + 1.5 + h / 2, v, size, Math.PI / 2);
}

export function stationYard(w: Workshop) {
  const { put, box, ring, fine } = w,
    { bar, board, cable } = props(w);
  const { left, right, back, front } = yard;
  const depth = front - back,
    mid = (front + back) / 2;
  const floor = new T.BoxGeometry(right - left, 0.3, depth);
  const p = floor.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(i, p.getY(i) + yardLevel(mid + p.getZ(i)));
  floor.computeVertexNormals();
  put(floor, (left + right) / 2, -0.135, mid, 0xb5a189, PAVING);
  for (const s of marketStalls) stall(w, s);

  // Awnings and bilingual boards over the shops behind the stalls.
  const stripes = [0xb63a2d, 0x2f6b8c, 0xd99a2b, 0x3f7a4d];
  for (const [i, b] of blocks.entries()) {
    const y = yardLevel(b.v),
      face = b.u + b.d / 2;
    for (let k = 0; k < 3; k++) {
      const v = b.v + (k - 1) * 4.9;
      const awning = new T.BoxGeometry(1.7, 0.07, 4.3).rotateZ(-0.3);
      put(awning, face + 0.92, y + 3.1, v, stripes[(i + k) % 4], tin);
      for (let j = 0; j < (fine ? 8 : 0); j++)
        box(
          face + 1.71,
          y + 2.72,
          v - 1.88 + j * 0.537,
          0.035,
          0.24,
          0.27,
          cream,
          CLOTH,
        );
      if ((i + k) % 3 !== 2)
        board(
          [5, 7, 8, 9, 6][(i * 3 + k) % 5],
          face + 0.2,
          y + 4.2,
          v,
          3.9,
          Math.PI / 2,
        );
    }
    if (!fine) continue;
    // Window units and their drips, scattered over the upper floors.
    for (let k = 0; k < 7; k++) {
      const v = b.v - 6 + ((k * 5.3 + i * 2.1) % 12),
        h = y + 6 + ((k * 2) % Math.max(1, Math.floor((b.h - 7) / 3.1))) * 3.1;
      if (h > y + b.h - 1) continue;
      box(face + 0.3, h, v, 0.56, 0.58, 0.88, 0xcfc8b8);
      box(face + 0.59, h, v, 0.03, 0.44, 0.5, 0x4a4c49);
    }
  }
  hoarding(w, -15, 21, 2, 11);
  hoarding(w, 1, 12, 8, 10);
  hoarding(w, 33, 17, 5, 10);

  // Poles with transformer cans and far too many cables.
  const poles = [40, 16, -12, -38];
  for (const v of poles) {
    const y = yardLevel(v);
    ring(-31.6, y - 0.5, v, 0.15, 9.4, 0x77746c, 0.1, 0, 8);
    box(-31.6, y + 8.2, v, 0.12, 0.12, 2.1, 0x5f5c54);
    box(-31.6, y + 7.2, v, 0.12, 0.12, 1.5, 0x5f5c54);
    if (fine) {
      ring(-31.3, y + 5.2, v + 0.12, 0.27, 0.8, 0x8c9390, 0.27, 0, 10);
      for (let k = 0; k < 5; k++)
        put(
          new T.TorusGeometry(0.3 + 0.05 * k, 0.014, 4, 14).rotateY(0.3 * k),
          -31.6,
          y + 6.5 - 0.05 * k,
          v + 0.1,
          iron,
        );
    }
  }
  if (!fine) return;
  for (let i = 0; i + 1 < poles.length; i++)
    for (const [k, off] of [-0.95, -0.45, 0.1, 0.5, 0.95].entries())
      cable(
        [
          -31.6,
          yardLevel(poles[i]) + (k % 2 ? 7.2 : 8.2),
          poles[i] + off * 0.1,
        ],
        [
          -31.6 + off * 0.2,
          yardLevel(poles[i + 1]) + (k % 2 ? 7.2 : 8.2),
          poles[i + 1],
        ],
        0.5 + 0.22 * k,
      );
  for (const [i, v] of poles.entries()) {
    for (let k = 0; k < 4; k++)
      cable(
        [-31.6, yardLevel(v) + 7.4 - 0.2 * k, v],
        [-41.2, yardLevel(v) + 5.2 + k * 0.9, v - 7 + k * 4.4],
        0.35 + 0.1 * k,
      );
    cable([-31.6, 8, v], [-15.3, 9, i === 0 ? 34 : v + 3], 0.95);
  }
  // Bunting between the bridge stair and the market.
  for (const z of [17.5, 27]) {
    cable([-19.5, 5.6, z], [-31.6, 6.1, z - 1.5], 0.7);
    for (let k = 1; k < 22; k++) {
      const t = k / 22;
      put(
        new T.ConeGeometry(0.13, 0.3, 3).rotateX(Math.PI).scale(1, 1, 0.12),
        -19.5 - 12.1 * t,
        5.42 + 0.5 * t - 2.8 * t * (1 - t),
        z - 1.5 * t,
        [0xe9701d, 0xf2e9d6, 0x2f8a4b][k % 3],
        CLOTH,
      );
    }
  }
  // Queue barrier in front of the autos.
  for (let v = -33; v <= -7; v += 2.6) {
    ring(-20.3, yardLevel(v), v, 0.035, 0.98, 0xd4ab2a, 0.035, 0, 7);
    if (v < -9)
      for (const h of [0.55, 0.95])
        bar(
          [-20.3, yardLevel(v) + h, v],
          [-20.3, yardLevel(v + 2.6) + h, v + 2.6],
          0.045,
          0xd4ab2a,
        );
  }
}
