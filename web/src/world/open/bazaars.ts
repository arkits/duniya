import * as T from "three";
import { GLASS, LAMP, type Workshop } from "./heritage.ts";
import {
  type Point,
  props,
  iron,
  timber,
  tin,
  cream,
} from "./district-props.ts";
import {
  handcarts,
  windows,
  beachCarts,
  beachShops,
} from "./district-layout.ts";
import { stationSpan } from "./station-layout.ts";

export const PLASTER = 44;
export const DRAIN = 45;

// Some shutters have a canvas extension lashed to the tin roof. Cut a
// scalloped edge into the cloth and leave only the lower hem free to lift.
function valance(
  w: Workshop,
  side: number,
  z: number,
  lip: number,
  color: number,
) {
  const cloth = new T.PlaneGeometry(1, 1, 60, 3);
  const { position, uv } = cloth.attributes;
  for (let n = 0; n < position.count; n++) {
    const u = uv.getX(n),
      drop = 1 - uv.getY(n);
    const fold = Math.sin(30 * Math.PI * u);
    position.setXYZ(
      n,
      side * (lip - drop * (0.075 + 0.031 * fold)),
      -drop * (0.25 + 0.085 * fold * fold) - 0.06 * Math.sin(Math.PI * u),
      (u - 0.5) * 7.82,
    );
  }
  cloth.computeVertexNormals();
  w.put(cloth, 0, 2.86, z, color, 28);
}

export function dharavi(w: Workshop) {
  const { box, put, ring, ware, fine } = w,
    { board, bar, cart, cable } = props(w);
  box(0, -0.142, 0, 8.96, 0.221, 49, 0xb49a7e, 29);
  for (const side of [-1, 1]) {
    box(side * 2.41, -0.024, 0, 0.28, 0.018, 48, 0x897b68, DRAIN);
    if (fine)
      for (let i = 0; i < 53; i++) {
        const seed = i + (side < 0 ? 73 : 0);
        const v = ((seed * 13) % 47) - 23;
        put(
          new T.BoxGeometry(0.06 + (seed % 5) * 0.022, 0.008, 0.17).rotateY(
            seed,
          ),
          side * (1.72 + 0.68 * Math.sin(seed * 5)),
          -0.026,
          v + 0.42 * Math.sin(seed),
          [0xaba798, 0x927e63, 0x917b55, 0xd1bf98][i % 4],
        );
      }
  }
  const walls = [0xcba87f, 0xa26249, 0xad9685, 0xd3c6ab, 0x888482];
  const cloth = [0xc2784c, 0xf2c877, 0x4b8791, 0xad4d44, 0x5874a8, 0xe0cebd];
  for (const s of [-1, 1]) {
    const shop = (i: number, z: number) => {
      const k = i + (s > 0 ? 5 : 0),
        h = 6.8 + ((k * 7) % 4) * 1.28;
      box(
        8.4 * s,
        h / 2 - 0.28,
        z,
        8,
        h + 0.56,
        7.98,
        walls[(k + s + 1) % walls.length],
        PLASTER,
      );
      box(8.04 * s, h, z, 8.9, 0.18, 8, 0x736f64);
      const inside = () => box(4.34 * s, 1.47, z, 0.18, 3.04, 6.8, 0x292a28);
      box(
        4.19 * s,
        1.43,
        z + 1.68,
        0.14,
        2.86,
        3.12,
        k % 2 ? 0x557475 : 0x876f57,
        tin,
      );
      const lip = 2.46 + 0.21 * (k % 4);
      const roof = 4.52 - lip;
      put(
        new T.BoxGeometry(Math.hypot(roof, 0.46), 0.102, 7.88).rotateZ(
          s * Math.atan2(0.46, roof),
        ),
        (lip + roof / 2) * s,
        3.13,
        z,
        [0x847767, 0x577576, 0xa0866a, 0x80564b][k % 4],
        tin,
      );
      for (const end of [-1, 1]) {
        bar(
          [4.39 * s, 2.13, z + end * 3.64],
          [(lip + 0.08) * s, 2.9, z + end * 3.64],
          0.081,
          timber,
        );
        for (let y = 4.95; y < h - 0.8; y += 3.12) {
          const v = z + end * 1.84;
          box(4.34 * s, y, v, 0.22, 1.91, 1.73, timber);
          box(4.2 * s, y, v, 0.08, 1.65, 1.47, 0x28383b, GLASS);
          if (fine) {
            for (let r = -3; r <= 3; r++)
              box(4.11 * s, y, v + 0.21 * r, 0.045, 1.72, 0.028, iron);
            box(4.06 * s, y + 0.99, v, 0.95, 0.085, 2.2, 0x6c7477, tin);
          }
        }
      }
      if (!fine) {
        inside();
        return;
      }
      w.stall(() => {
        // Thrown back by a shot, the stock hits this wall.
        inside();
        // Recessed kirana shelves. Keep the stock inside the jambs so the
        // seller can use the gap between adjacent carts.
        for (const edge of [-3.31, -0.08])
          box(4.115 * s, 1.47, z + edge, 0.27, 2.94, 0.116, timber);
        box(
          4.08 * s,
          0.415,
          z - 1.69,
          0.342,
          0.83,
          3.15,
          k % 2 ? 0x396064 : 0x805137,
          30,
        );
        for (let row = 0; row < 3; row++) {
          const y = 0.86 + row * 0.48;
          box(4.066 * s, y, z - 1.69, 0.394, 0.064, 3.13, timber);
          for (let n = 0; n < 10; n++) {
            const v = z - 3.04 + n * 0.3;
            const seed =
                k * 11 + row * 7 + n * (3 + (k % 3)) + Math.floor(n / 2),
              hue = cloth[(seed + Math.floor(n / 3)) % 6];
            const h = 0.19 + 0.047 * (seed % 5);
            if (seed % 5 === 0) continue;
            if (seed % 3 === 0) {
              ware("metal", () => {
                ring(4.064 * s, y + 0.032, v, 0.104, h, hue, 0.11, 31, 7);
                ring(
                  4.064 * s,
                  y + 0.032 + h,
                  v,
                  0.113,
                  0.039,
                  cream,
                  0.113,
                  0,
                  7,
                );
              });
            } else
              ware("plastic", () =>
                box(
                  4.065 * s,
                  y + 0.032 + h * 0.5,
                  v,
                  0.214,
                  h,
                  0.232,
                  hue,
                  31,
                ),
              );
          }
        }
        // Unpacked stock at the foot of the counter. The alley side
        // remains open for the customers at the cart next door.
        if (k % 3 === 1) {
          for (let n = 0; n < 3; n++) {
            const v = z - 1.2 - 0.68 * n,
              u = s * (3.66 + 0.06 * n),
              h = 0.42 + 0.08 * ((n + k) % 3);
            ware("cloth", () => {
              ring(u, -0.04, v, 0.23, h, 0x99693f, 0.31, 30, 10);
              ring(u, h - 0.04, v, 0.31, 0.09, 0xcb9c62, 0.262, 0, 10);
              ring(u, h + 0.05, v, 0.28, 0.046, 0xdcb483, 0.29, 0, 10);
              ring(
                u,
                h + 0.095,
                v,
                0.256,
                0.086,
                [0xd38923, 0xd9bd86, 0x9d5234][n],
                0.08,
                0,
                10,
              );
            });
          }
        } else if (k % 3 === 2) {
          for (let n = 0; n < 2; n++) {
            const u = 3.655 * s,
              v = z - 1.52 - 0.74 * n;
            ware("clay", () => {
              ring(u, -0.035, v, 0.286, 0.33, 0xac603b, 0.342, 0, 10);
              ring(u, 0.295, v, 0.342, 0.24, 0xc17047, 0.173, 0, 10);
              ring(u, 0.535, v, 0.168, 0.065, 0x934022, 0.22, 0, 10);
              ring(u, 0.6, v, 0.174, 0.004, 0x352922, 0.174, 0, 10);
            });
          }
        } else {
          ware("wood", () => {
            box(s * 3.68, 0.19, z - 2.1, 0.65, 0.44, 0.83, 0x80552f, 30);
            for (let j = 0; j < 3; j++)
              box(
                s * 3.34,
                0.096 + j * 0.115,
                z - 2.1,
                0.039,
                0.074,
                0.85,
                timber,
              );
          });
          ware("metal", () => {
            ring(
              s * 3.66,
              -0.04,
              z - 1.23,
              0.248,
              0.66,
              0x346377,
              0.265,
              30,
              10,
            );
            for (const y of [0.12, 0.45, 0.62])
              ring(s * 3.66, y, z - 1.23, 0.275, 0.032, iron, 0.275, 0, 10);
          });
        }
        // A lip of corrugated metal and a timber batten under each awning.
        box(lip * s, 2.828, z, 0.076, 0.115, 7.86, 0x705443, 30);
        if (k % 3 !== 2)
          valance(
            w,
            s,
            z,
            lip - 0.045,
            [0xb07651, 0x446c6a, 0xc39e69, 0x954330][k % 4],
          );
        // A pendant under the awning, on the open side of the shutter.
        const lamp = z - 0.89;
        bar([s * 3.5, 3.1, lamp], [s * 3.5, 2.53, lamp], 0.023, iron);
        ring(s * 3.5, 2.45, lamp, 0.16, 0.12, iron, 0.044, 0, 10);
        ring(s * 3.5, 2.39, lamp, 0.052, 0.063, 0xffc368, 0.074, LAMP, 8);
        box(3.81 * s, 2.76, z - 1.69, 0.085, 0.073, 3.36, timber);
        board(
          5 + ((k + s + 1) % 5),
          4.18 * s,
          3.96,
          z,
          2.63,
          (-s * Math.PI) / 2,
        );
        box(4.05 * s, 5.58, z, 0.58, 0.61, 0.95, 0xd6cfc2);
        put(
          new T.CylinderGeometry(0.239, 0.239, 0.1, 10).rotateZ(Math.PI / 2),
          3.73 * s,
          5.58,
          z,
          0x464743,
        );
        for (let j = 0; j < 5; j++)
          for (let l = 0; l < 4; l++)
            ware(
              "plastic",
              () =>
                box(
                  3.83 * s,
                  2.6 - l * 0.227,
                  z - 2.91 + j * 0.198,
                  0.091,
                  0.202,
                  0.17,
                  cloth[(k + j * 3 + l) % 6],
                  31,
                ),
              j,
            );
      });
      cable([3.84 * s, 5.28, z - 4], [3.84 * s, 5.28, z + 4], 0.77);
      // Service drops run along the shop fronts, with spare cable
      // coiled round the poles and junction boxes above the shutters.
      const pole = 3.98 * s,
        end = z - 3.82;
      ring(pole, -0.04, end, 0.094, 6.24, 0x51493f, 0.071, 30, 8);
      box(3.85 * s, 2.15, end, 0.17, 0.46, 0.32, 0x626052, 30);
      for (const y of [1.78, 2.39, 3.85, 4.41, 5.45])
        ring(pole, y, end, 0.102, 0.06, iron, 0.102, 0, 7);
      if (i > 0)
        for (let j = 0; j < 3; j++)
          cable(
            [pole, 4.36 + 0.1 * j, end],
            [pole, 4.36, end - 8],
            0.35 + 0.23 * j + 0.16 * Math.sin(i),
            iron,
            0,
            0.016,
          );
      if (k % 2)
        for (let j = 0; j < 3; j++)
          put(
            new T.TorusGeometry(0.215 + j * 0.017, 0.016, 4, 14)
              .scale(1, 1.5, 1)
              .rotateY(1.25 * s),
            3.82 * s,
            4.05,
            end + 0.076,
            iron,
          );
    };
    for (const [i, z] of windows.entries()) w.later(() => shop(i, z));
  }
  for (const { x, z, i, beach } of handcarts)
    if (!beach) cart(x, -0.029, z, i, false);
  if (!fine) return;
  for (const [i, z] of [-19, -9, 1, 11, 19].entries()) {
    const line = 4.74 + 0.48 * (i % 3);
    cable([-4.33, line, z], [4.33, line, z + 1], 0.67);
    cable([-4.33, 6.64, z + 1], [4.33, 6.2, z - 2], 1.42);
    cable([-4.33, 6.64, z + 1], [4.33, 6.2, z - 2], 1.64, iron, 0, 0.013);
    if (i % 2) cable([-4.33, 5.7, z - 4], [4.33, 6.2, z + 2.7], 1.06);
    if (i === 1 || i === 3) {
      // A sheet stretched from one upper window to the next. The
      // corners are fixed, the belly and the two long hems move.
      const sheet = new T.PlaneGeometry(1, 1, 24, 8);
      const { position, uv } = sheet.attributes;
      for (let n = 0; n < position.count; n++) {
        const t = uv.getX(n),
          v = uv.getY(n);
        const slack = 4 * t * (1 - t);
        position.setXYZ(
          n,
          (t - 0.5) * 8.84,
          5.62 + (i - 2) * (t - 0.5) - slack * (1.13 + 0.16 * Math.sin(v * 9)),
          1.23 * t - 0.4 - v * (2.68 - 0.42 * slack),
        );
        uv.setY(n, 1 - slack);
      }
      sheet.computeVertexNormals();
      put(sheet, 0, 0, z, i === 1 ? 0x526477 : 0xc59b61, 27);
      continue;
    }
    for (let j = 0; j < 9; j++) {
      if ((j + 3 * i) % 5 === 2 || (i === 4 && j > 2)) continue;
      const t = (j + 1) / 10,
        h = 0.63 + (0.41 * ((i * 13 + j) % 5)) / 4;
      const x = (t - 0.5) * 8.66,
        y = line - 2.68 * t * (1 - t);
      const col = cloth[(i * 3 + j) % 6];
      // Pin the top edge along the sloping line. The sleeves and the
      // pleats are part of the same surface as the moving hem.
      const garment = new T.PlaneGeometry(1, 1, 8, 8);
      const { position, uv } = garment.attributes;
      for (let n = 0; n < position.count; n++) {
        const u = uv.getX(n),
          drop = 1 - uv.getY(n);
        const width = j % 3 === 1 ? (drop <= 0.25 ? 0.795 : 0.52) : 0.61;
        const dx = (u - 0.5) * width;
        const fold =
          0.052 * Math.sin(14 * u + j) * (0.3 + drop) +
          0.08 * drop * Math.cos(j);
        position.setXYZ(
          n,
          dx,
          -drop * h + (dx * (2 * t - 1) * 2.68) / 8.66,
          dx / 8.66 + fold,
        );
      }
      garment.computeVertexNormals();
      put(garment, x, y, z + t, col, 27);
    }
  }
}

// Beach toys under tarpaulins. Hang the swim rings from a bamboo rail,
// leaving a patch of the counter open between the balls.
function toyShops(w: Workshop) {
  const { put, box, ring, ware, fine } = w;
  const colors = [0xe75937, 0xeeb927, 0x30949a, 0xcb3f6f, 0x5f76aa];
  const shop = ({ x, z }: (typeof beachShops)[number], i: number) => {
    const tarp = [0x3b6684, 0x87704d, 0x366764][i % 3];
    box(x + 0.77, 1.29, z, 0.1, 2.72, 4.34, tarp, 30);
    box(x - 0.47, 0.5, z, 0.78, 1.07, 4.26, 0x92654a, 30);
    box(x - 0.47, 1.064, z, 0.9, 0.082, 4.38, timber);
    put(
      new T.BoxGeometry(2.8, 0.084, 4.67).rotateZ(0.14),
      x - 0.31,
      2.68,
      z,
      tarp,
      tin,
    );
    for (const side of [-1, 1])
      ring(x - 0.84, -0.05, z + side * 2.11, 0.046, 2.72, timber, 0.046, 0, 7);
    if (!fine) return;
    box(x - 0.84, 2.51, z, 0.064, 0.064, 4.46, timber);
    for (let j = 0; j < 5; j++) {
      const v = z + (j - 2) * 0.77,
        y = 2.07 - 0.095 * ((i + j) % 3);
      box(x - 0.84, (2.51 + y) / 2, v, 0.012, 2.51 - y, 0.012, timber);
      ware(
        "plastic",
        () =>
          put(
            new T.TorusGeometry(0.264, 0.087, 6, 16).rotateY(
              Math.PI / 2 + 0.36 * Math.sin(j + i),
            ),
            x - 0.84,
            y,
            v,
            colors[(i + j) % 5],
          ),
        j,
      );
      if ((i + j) % 3 === 2) continue;
      for (const side of [-1, 1])
        ware("plastic", () =>
          put(
            new T.SphereGeometry(0.163, 8, 5),
            x - 0.58,
            1.263,
            v + side * 0.164,
            colors[(i + 2 * j + side + 3) % 5],
          ),
        );
    }
  };
  beachShops.forEach((at, i) => w.stall(() => shop(at, i)));
}

export function juhu(w: Workshop) {
  const { put, box, fine } = w,
    { cart, cable, bar } = props(w);
  toyShops(w);
  for (const { x, y, z, i } of beachCarts) cart(x, y, z, i, true);
  // Four triangular panels meet at a bowed spine. Tails and tethers follow
  // the same cross-shore wind.
  for (const [i, [x, y, z, size]] of [
    [-5, 9, -19, 0.65],
    [-14, 13, -37, 0.49],
    [-13, 7, -16, 0.48],
    [1, 15, -32, 0.57],
  ].entries()) {
    const col = [0xf8ae15, 0xd93525, 0x188c9b, 0xa9326e];
    const corners = [
      [0, 1.06],
      [-0.96, 0.23],
      [0, -1.28],
      [0.96, 0.23],
      [0, 1.06],
    ];
    for (let j = 0; j < 4; j++) {
      const cut = new T.Shape([
        new T.Vector2(),
        new T.Vector2(...corners[j]),
        new T.Vector2(...corners[j + 1]),
      ]);
      put(
        new T.ShapeGeometry(cut)
          .scale(size, size, size)
          .rotateZ(-0.52)
          .rotateY(0.42),
        x,
        y,
        z,
        col[(i + j) % 4],
        26,
      );
    }
    if (fine) {
      const anchor = beachCarts[i];
      cable(
        [anchor.x, 2.94 + anchor.y, anchor.z],
        [x, y, z],
        0.64,
        timber,
        26,
        0.012,
      );
      const tail = (r: number): Point => [
        x - size * (0.58 + r * 0.44),
        y - size * (1.11 + 0.33 * r - 0.23 * Math.sin(r * 2)),
        z + size * 0.26,
      ];
      for (let r = 0; r < 7; r++) {
        bar(tail(r), tail(r + 1), size * 0.06, col[(i + r) % 4], 26);
        if (r % 2)
          box(
            ...tail(r),
            size * 0.14,
            size * 0.36,
            size * 0.064,
            col[(r + i) % 4],
            26,
          );
      }
    }
  }
}

export function borivali(w: Workshop) {
  const { box, put, fine } = w,
    { bar, board } = props(w);
  const blue = 0x46758c,
    steel = 0x56626a,
    stone = 0xb3a491;
  const { x: centre, length, height } = stationSpan;
  const west = centre - length / 2;
  box(centre, height - 0.42, 0, length, 0.84, 3.86, steel);
  box(west + 0.6, 2.89, 0, 1.2, 7.5, 2.6, stone);
  box(west + 0.9, 5.68, 0, 2.4, 0.77, 3.64, stone);
  if (fine) {
    for (let i = 0; i < 20; i++)
      box(west + ((i + 0.5) * length) / 20, 6.03, 0, 0.18, 0.24, 3.8, iron);
    box(centre, 9.97, 0, length + 1, 0.13, 0.24, steel);
  }
  const way = (s: number) => {
    const x = 17.4 * s;
    box(x, 2.89, 0, 1.3, 7.5, 2.6, stone);
    box(x, 5.68, 0, 3.66, 0.77, 3.64, stone);
    box(centre, 7.49, 1.83 * s, length, 0.09, 0.08, cream);
    box(centre, 8.03, 1.83 * s, length, 0.1, 0.13, steel);
    put(
      new T.BoxGeometry(length + 1, 0.15, 2.34).rotateX(0.2 * s),
      centre,
      9.73,
      s * 1.125,
      blue,
      tin,
    );
    for (let i = 0; i <= 20; i++) {
      const u = west + (i * length) / 20;
      box(u, 8.17, s * 1.77, 0.11, 2.95, 0.11, steel);
      if (fine && i < 20) {
        for (let k = 1; k < 10; k++)
          box(u + (k * length) / 200, 7.44, 1.83 * s, 0.048, 1.14, 0.05, steel);
        bar([u, 8.97, s * 1.77], [u + 0.58, 9.51, s * 1.77], 0.065, steel);
        bar(
          [u + length / 20, 8.97, s * 1.77],
          [u + length / 20 - 0.58, 9.51, s * 1.77],
          0.065,
          steel,
        );
      }
    }
    board(0, -28.2, 7.33, s * 2, 7.1, s < 0 ? Math.PI : 0);
    for (let i = 0; i < 36; i++) {
      const z = 2 + i * 0.38,
        h = 6.88 - i * 0.187;
      box(x, h - 0.14, z, 3.59, 0.28, 0.385, stone);
      if (fine) box(x, h, z + 0.153, 3.61, 0.033, 0.06, cream);
      for (const side of [-1, 1]) {
        const u = x + side * 1.76;
        if (i % 7 === 0) box(u, h + 1.15, z, 0.11, 2.81, 0.11, steel);
        if (fine) box(u, h + 0.38, z, 0.05, 1.41, 0.05, steel);
      }
    }
    const slope = Math.atan(0.187 / 0.38);
    for (const side of [-1, 1]) {
      const u = x + side * 1.76;
      bar([u, 7.98, 2], [u, 1.43, 15.3], 0.101, steel);
      put(
        new T.BoxGeometry(0.23, 0.51, 15.5).rotateX(slope),
        u,
        3.32,
        8.61,
        steel,
      );
    }
    put(
      new T.BoxGeometry(4.13, 0.157, 15.59).rotateX(slope),
      x,
      6.21,
      8.64,
      blue,
      tin,
    );
    box(x, 0.76, 15.78, 3.65, 1.22, 0.11, blue);
    board(s === 1 ? 1 : 0, x, 0.78, 15.89, 3.34);
  };
  for (const s of [-1, 1]) w.later(() => way(s));
  for (const side of [-1, 1])
    for (const i of [0, 1])
      board(i + 1, i * 9 - 6, 7.4, side * 2, 6.74, side < 0 ? Math.PI : 0);
}
