// The landmark workshop bakes these components into one mesh at each LOD.
import * as T from "three";
import type { WareOf } from "../../physics/shelves.ts";
import {
  galleryPosts,
  hallRows,
  porchPosts,
  stationPosts,
} from "./precincts.ts";

export const STONE = 1,
  GLASS = 2,
  GOLD = 3,
  CLIFF = 6,
  PAVING = 7,
  TILE_ROOF = 8,
  /** Glows in the colour it is painted. */
  LAMP = 36;
export type Workshop = {
  fine: boolean;
  put: (
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    colour: number,
    finish?: number,
  ) => void;
  box: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    finish?: number,
    angle?: number,
  ) => void;
  ring: (
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    colour: number,
    top?: number,
    finish?: number,
    n?: number,
  ) => void;
  /**
   * Draw this in a step of its own, once the builder has returned: all of a
   * site at once would hold up a frame for long.
   */
  later: (draw: () => void) => void;
  /** Light falls on the ground from here at night. */
  shine: (x: number, y: number, z: number) => void;
  /** A stall, whose wares can be shot off it. Drawn later. */
  stall: (draw: () => void) => void;
  /** Within one: what is drawn inside is one thing for sale. */
  ware: WareOf;
};

export function bandraStation({ box, ring, put, fine }: Workshop) {
  const plaster = 0xb77b5e,
    wood = 0x57332b,
    red = 0xad684a,
    cream = 0xffefcb,
    iron = 0x3b4144,
    shade = 0x20303a;
  function beam(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    length: number,
    angle: number,
    tone: number,
  ) {
    put(new T.BoxGeometry(w, h, length).rotateZ(angle), x, y, z, tone);
  }
  function roundel(x: number, y: number, z: number, r: number, c: number) {
    put(
      new T.CylinderGeometry(r, r, 0.09, 24).rotateX(Math.PI / 2),
      x,
      y,
      z,
      c,
    );
  }
  function gable(
    x: number,
    y: number,
    z: number,
    width: number,
    rise: number,
    depth: number,
  ) {
    const half = width / 2,
      slope = Math.atan2(rise, half),
      span = Math.hypot(half, rise);
    const profile = new T.Shape()
      .moveTo(-half, 0)
      .lineTo(0, rise)
      .lineTo(half, 0)
      .closePath();
    put(
      new T.ExtrudeGeometry(profile, { bevelEnabled: false, depth }),
      x,
      y,
      z - depth,
      plaster,
      STONE,
    );
    for (const s of [-1, 1]) {
      put(
        new T.BoxGeometry(span + 0.5, 0.24, depth + 0.8).rotateZ(-s * slope),
        x + (s * half) / 2,
        y + rise / 2 + 0.1,
        z - depth / 2,
        red,
        TILE_ROOF,
      );
      beam(
        x + (s * half) / 2,
        y + rise / 2,
        z + 0.46,
        span + 0.68,
        0.26,
        0.2,
        -s * slope,
        wood,
      );
      if (fine)
        for (let j = 1; j < 4; j++) {
          const h = rise * (1 - j / 4);
          box(x + (s * half * j) / 4, y + h / 2, z + 0.07, 0.14, h, 0.16, wood);
        }
    }
    box(x, y, z + 0.13, width, 0.28, 0.35, wood);
    box(x, y + rise / 2, z + 0.13, 0.2, rise, 0.23, wood);
    roundel(x, y + rise * 0.41, z + 0.32, 0.88, wood);
    roundel(x, y + rise * 0.41, z + 0.4, 0.66, cream);
    roundel(x, y + rise * 0.41, z + 0.48, 0.53, shade);
    if (fine)
      for (let j = 0; j < 4; j++)
        beam(
          x,
          y + rise * 0.41,
          z + 0.54,
          1.1,
          0.048,
          0.052,
          (j * Math.PI) / 4,
          cream,
        );
    ring(x, y + rise, z + 0.28, 0.09, 1.05, wood, 0.025, 0, 8);
  }
  box(0, -0.39, 0, 46, 0.81, 21, 0xbaafa0, PAVING);
  box(0, 4.25, -1.5, 44, 8.5, 11, plaster, STONE);
  box(0, 0.39, -1.5, 44.16, 0.78, 11.21, 0x815548, STONE);
  for (const y of [4.15, 8.36]) box(0, y, -1.5, 44.6, 0.34, 11.6, wood);
  // Continuous tiled roof over the galleries, crossed by projecting gables.
  for (const side of [-1, 1]) {
    put(
      new T.BoxGeometry(45, 0.27, 7.55).rotateX(side * 0.54),
      0,
      10,
      -1.5 + side * 3.12,
      red,
      TILE_ROOF,
    );
    box(0, 8.05, -1.5 + side * 6.27, 45, 0.32, 0.24, cream);

    gable(side * 17, 8.31, 6.98, 9, 3.86, 14.12);
  }
  put(
    new T.BoxGeometry(44.6, 0.2, 4.12).rotateX(0.29),
    0,
    7.41,
    5.54,
    red,
    TILE_ROOF,
  );
  if (fine) {
    for (let i = -43; i <= 43; i++) {
      box(i * 0.51, 6.74, 7.504, 0.33, 0.157, 0.241, wood);
      box(i * 0.51, 6.61, 7.49, 0.103, 0.166, 0.129, cream);
    }
    for (const side of [-1, 1])
      for (let i = 0; i < 16; i++)
        box(
          side * 21.83,
          0.26 + i * 0.514,
          4,
          0.41 + (i % 2) * 0.27,
          0.483,
          0.196,
          cream,
        );
  }
  box(0, 11.96, -1.5, 45.2, 0.21, 0.31, red);
  box(0, 4.12, 5.53, 43.2, 0.26, 3.22, wood);
  for (const y of [5.3, 6.84]) box(0, y, 6.91, 43, 0.17, 0.25, wood);
  for (const x of stationPosts) {
    box(x, 3.43, 6.9, 0.28, 6.86, 0.28, wood);
    for (const y of [0.48, 3.81, 6.54]) box(x, y, 6.9, 0.47, 0.62, 0.49, cream);
    if (fine)
      for (const s of [-1, 1]) {
        beam(x + 0.48 * s, 3.51, 6.9, 1.38, 0.13, 0.15, s * 0.82, wood);
        if (Math.abs(x) < 21 && x * s > 0)
          for (let k = 1; k <= 9; k++)
            box(x + s * k * 0.4, 4.73, 6.93, 0.09, 1.07, 0.09, wood);
      }
  }
  // Striped fanlights, tall shutters, and a shaded booking hall.
  for (const face of [-1, 1])
    for (let i = -5; i <= 5; i++)
      for (const y of [2.1, 6.13]) {
        const z = face > 0 ? 4 : -7,
          x = i * 3.83;
        box(x, y, z, 2.56, 3.19, 0.24, wood);
        box(x, y, z + face * 0.14, 2.27, 2.91, 0.12, shade, GLASS);
        if (fine) {
          for (const u of [-0.56, 0, 0.56])
            box(x + u, y, z + face * 0.23, 0.065, 2.93, 0.09, cream);
          box(x, y + 0.8, z + face * 0.23, 2.36, 0.115, 0.1, cream);
          box(x, y - 1.59, z + face * 0.13, 2.76, 0.13, 0.44, cream);
        }
      }
  // Open-sided entrance porch.
  for (const x of [-4.3, 4.3]) {
    box(x, 2.38, 9.3, 0.53, 4.76, 0.53, wood);
    for (const y of [0.42, 4.12])
      box(x, y, 9.3, 0.76, 0.8, 0.76, plaster, STONE);
    beam(x * 0.82, 3.8, 9.3, 2.17, 0.2, 0.35, Math.sign(x) * -0.75, wood);
  }
  gable(0, 4.52, 9.58, 10.25, 3.65, 5.72);
  box(0, 4.19, 9.65, 9.9, 0.48, 0.52, cream);

  // Timber frame behind the four clock faces.
  box(0, 12.23, 0, 5.3, 6.32, 5.3, wood);
  for (const y of [12.8, 15.69]) box(0, y, 0, 6.18, 0.35, 6.18, wood);
  put(
    new T.ConeGeometry(4.71, 5.5, 4).rotateY(Math.PI / 4),
    0,
    18.54,
    0,
    red,
    TILE_ROOF,
  );
  ring(0, 21.14, 0, 0.12, 1.85, iron, 0.035, 0, 8);
  ring(0, 21.53, 0, 0.27, 0.44, 0xe4ae4f, 0.15, 0, 10);
  // A suspended station clock, slatted benches and waiting passengers' trunks.
  if (fine) {
    for (const side of [-1, 1]) {
      box(side * 0.38, 3.92, 9.21, 0.055, 0.98, 0.055, iron);
      const x = 13 * side;
      for (const leg of [-1, 1]) {
        box(x + leg * 1.02, 0.31, 8.35, 0.11, 0.58, 0.59, iron);
        box(x + leg * 1.02, 0.77, 8.09, 0.11, 0.81, 0.11, iron);
      }
      for (let i = 0; i < 4; i++) {
        box(x, 0.56, 8.1 + i * 0.16, 2.85, 0.085, 0.129, wood);
        box(x, 0.76 + i * 0.14, 8.15, 2.85, 0.112, 0.075, wood);
      }
      for (let j = 0; j < 3; j++) {
        const x = side * (7.32 + (j === 1 ? 1.22 : 0)),
          y = 0.32 + (j === 2 ? 0.57 : 0);
        box(x, y, 8.31, 1.06, 0.53, 0.65, [0x4b685f, 0xa45830, 0x843337][j]);
        for (const strap of [-0.33, 0.33])
          box(x + strap, y, 8.31, 0.061, 0.56, 0.67, 0xd1ab72);
        box(x, y + 0.29, 8.31, 0.26, 0.07, 0.08, iron);
      }
    }
    roundel(0, 3.37, 9.32, 0.68, iron);
    roundel(0, 3.37, 9.39, 0.59, cream);
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      beam(
        0.49 * Math.cos(a),
        3.37 + 0.49 * Math.sin(a),
        9.46,
        0.1,
        0.038,
        0.04,
        a,
        iron,
      );
    }
    beam(-0.11, 3.46, 9.49, 0.35, 0.07, 0.04, -0.66, iron);
    beam(0.195, 3.49, 9.5, 0.49, 0.045, 0.04, 0.56, iron);
  }
  // Suburban roundel with raised block letters.
  box(0, 10.19, 4.14, 6.48, 4.24, 3.68, plaster, STONE);
  for (const side of [-1, 1]) {
    box(side * 2.96, 10.18, 6, 0.39, 4.15, 0.39, cream, STONE);
    if (fine)
      for (let j = 0; j < 8; j++)
        box(
          side * 2.81,
          8.39 + j * 0.497,
          6.05,
          j % 2 ? 0.69 : 0.92,
          0.43,
          0.22,
          0xddc6a1,
          STONE,
        );
  }
  box(0, 12.26, 4.15, 6.84, 0.27, 4.17, cream);
  box(0, 12.49, 4.15, 7.09, 0.21, 4.49, wood);
  roundel(0, 10.15, 6, 1.74, cream);
  put(new T.TorusGeometry(1.42, 0.24, 6, 32), 0, 10.15, 6.09, 0xbb2b20);
  box(0, 10.15, 6.29, 5.3, 1.17, 0.19, 0x173d72);
  if (fine) {
    const glyphs = [
      "06005061625303 5364655606",
      "063066 1454",
      "06006660",
      "06004061644606",
      "06005061625303 3366",
      "063066 1454",
    ];
    for (const [i, path] of glyphs.entries()) {
      for (const line of path.split(" "))
        for (let j = 0; j < line.length - 2; j += 2) {
          const u = Number(line[j]),
            v = Number(line[j + 1]),
            dx = Number(line[j + 2]) - u,
            dy = Number(line[j + 3]) - v;
          beam(
            (i - 2.5) * 0.79 + (u + dx * 0.5 - 3) * 0.095,
            10.15 + (3 - v - dy * 0.5) * 0.116,
            6.4,
            Math.hypot(dx * 0.095, dy * 0.116) + 0.082,
            0.132,
            0.065,
            Math.atan2(-dy * 0.116, dx * 0.095),
            cream,
          );
        }
    }
  }
}

// A compressed chaitya hall. Build the two shoulders, portal and vault
// separately to leave a continuous walk under the rock and around the stupa.
export function kanheri({ box, ring, put, fine, later }: Workshop) {
  const rock = 0x62564b,
    face = 0x8b7965,
    edge = 0xada089,
    deep = 0x403938;
  const noise = (k: number) =>
    0.5 + 0.5 * Math.sin(87.1 * k + 1.3 * Math.sin(k * 8));
  box(0, -0.14, 1, 14, 0.34, 25, 0x967f66, PAVING);
  box(0, 4, -11.5, 38, 24, 6, deep, CLIFF);
  box(0, 12, -0.1, 15, 5.8, 18.8, rock, CLIFF);
  for (const side of [-1, 1]) {
    box(side * 12.8, 3.35, 0.9, 12.4, 21.3, 19.2, rock, CLIFF);
    // Shallow side galleries with votive stupas under the overhang.
    later(() => {
      const x = 12.8 * side;
      box(x, 1.85, 11, 10.6, 4.15, 1.35, deep, CLIFF);
      box(x, 4.06, 12.65, 10.6, 1.22, 4.7, rock, CLIFF);
      box(x, 3.74, 14.86, 10.33, 0.31, 0.51, face);
      box(17.91 * side, 1.19, 13.32, 1.47, 7.4, 4.02, rock, CLIFF);
      for (const u of galleryPosts) {
        const post = u * side;
        ring(post, -0.48, 14.32, 0.36, 3.89, face, 0.28, 0, 8);
        for (const y of [0.08, 3.02])
          box(post, y, 14.32, 0.75, 0.32, 0.76, face);
        box(post, 3.36, 14.32, 1.09, 0.28, 0.87, edge);
      }
      ring(x, -0.4, 12.28, 0.9, 0.74, face, 0.9, 0, 12);
      ring(x, 0.34, 12.28, 0.72, 0.8, face, 0.72, 0, 16);
      ring(x, 0.98, 12.28, 0.8, 0.13, edge, 0.8, 0, 16);
      put(new T.SphereGeometry(0.72, 16, 10), x, 1.14, 12.28, edge);
      box(x, 1.96, 12.28, 0.55, 0.3, 0.55, face);
      ring(x, 2.11, 12.28, 0.48, 0.46, edge, 0.15, 0, 8);
    });
    // Layered ledges and angular boulders break up the outer cut.
    const ledge = (i: number) => {
      const a = noise(i + side * 4),
        b = noise(i * 3 + side);
      const x = side * (i < 5 ? 9.7 + i * 2 : 17.8),
        z = i < 5 ? 8.7 : -11 + (i - 5) * 3.1;
      const w = 2 + 1.3 * a,
        h = 12 + 5 * b;
      ring(x, -8, z, w, 8 + h, i % 2 ? rock : 0x776450, w * 0.81, CLIFF, 7);
      put(
        new T.DodecahedronGeometry(1, 0).scale(w, 1.6 + a * 2, w),
        x,
        h - 0.82,
        z,
        rock,
        CLIFF,
      );
      if (fine && i % 2)
        put(
          new T.IcosahedronGeometry(1, 1).scale(w * 0.95, 0.98, w * 0.78),
          x,
          h + 1 + a,
          z,
          0x526b38,
        );
    };
    const boulder = (i: number) => {
      const j = i + side * 5,
        y = 1.12 + i * 1.7;
      put(
        new T.DodecahedronGeometry(1, 0)
          .scale(3.5 + noise(j) * 2, 0.87 + noise(j * 4), 1.8)
          .rotateZ(0.2 * noise(j + 11) - 0.1),
        side * (12 + 2.5 * noise(j + 8)),
        y,
        12.56,
        rock,
        CLIFF,
      );
      if (fine && i % 3 !== 0) {
        for (let k = 0; k < 4; k++)
          put(
            new T.IcosahedronGeometry(1, 0).scale(
              0.52 + 0.33 * noise(k),
              0.42,
              0.5,
            ),
            side * (11.51 + k * 1.14),
            y + 0.59,
            13.77,
            k % 2 ? 0x5b762c : 0x415125,
          );
      }
    };
    for (let i = 0; i < 12; i++) later(() => ledge(i));
    for (let i = 3; i < 8; i++) later(() => boulder(i));
    // Tilted outcrops recede into the slope above and behind the cut.
    for (let i = 0; i < 6; i++)
      later(() => {
        const n = noise(7 * i + side),
          x = side * (3.5 * i + 1.6),
          h = 16 + 4 * n - i * 0.64;
        put(
          new T.DodecahedronGeometry(1).scale(6, 5.8, 10).rotateZ(0.17 * side),
          x,
          h - 3,
          -3.5,
          rock,
          CLIFF,
        );
        for (let j = 0; j < 3; j++) {
          const u = x + 2.35 * (j - 1),
            y = h + 1.41 + 0.87 * noise(i * 11 + j);
          put(
            new T.IcosahedronGeometry(1, 1).scale(2.8, 1.53, 3.58),
            u,
            y,
            1 + n * 3,
            j === 1 ? 0x485e2b : 0x647936,
          );
        }
      });
    // Inside the hall, side aisles run past both rows of octagonal pillars.
    for (const z of hallRows) {
      const x = side * 4.8;
      ring(x, 0, z, 0.48, 6.7, 0x7d6954, 0.43, 0, 8);
      for (const y of [0.07, 0.34, 5.6, 6.07])
        ring(x, y, z, 0.61, 0.28, face, 0.58, 0, 8);
      box(x, 6.5, z, 1.48, 0.63, 1.34, face);
    }
    box(side * 4.8, 6.96, 0.1, 1.46, 0.47, 17.86, face);
    box(side * 4.6, 4.61, 9.5, 4.02, 9.25, 1.8, face, CLIFF);
    box(side * 2.69, 2.42, 10.51, 0.37, 4.86, 0.48, edge);
  }
  // Round-headed window and entrance cut through a heavy stone lintel.
  box(0, 4.98, 9.5, 6.3, 0.61, 2.18, face);
  const arch = (r: number, thickness: number, z: number, c: number) => {
    const g = new T.TorusGeometry(r, thickness, 6, fine ? 28 : 14, Math.PI);
    put(g, 0, 5.2, z, c);
  };
  arch(2.62, 0.22, 10.43, edge);
  arch(3.02, 0.16, 10.4, face);
  const spandrel = new T.Shape()
    .moveTo(-2.62, 5.2)
    .absarc(0, 5.2, 2.62, Math.PI, 0, true)
    .lineTo(2.62, 9.8)
    .lineTo(-2.62, 9.8)
    .closePath();
  put(
    new T.ExtrudeGeometry(spandrel, { depth: 1.8, bevelEnabled: false }),
    0,
    0,
    8.6,
    face,
    CLIFF,
  );
  if (fine)
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.52,
        h = Math.sqrt(2.5 ** 2 - x * x);
      box(x, 5.21 + h * 0.5, 10.24, 0.085, h, 0.16, deep);
    }
  // Vault and its carved ribs. The opening faces along +Z.
  put(
    new T.CylinderGeometry(
      3.74,
      3.74,
      17.3,
      24,
      1,
      true,
      -Math.PI / 2,
      Math.PI,
    ).rotateX(-Math.PI / 2),
    0,
    5.66,
    0,
    deep,
  );
  if (fine)
    for (let i = -6; i <= 6; i++) {
      put(
        new T.TorusGeometry(3.63, 0.135, 5, 18, Math.PI),
        0,
        5.66,
        i * 1.33,
        face,
      );
    }
  for (const x of porchPosts) {
    ring(x, 0, 12.5, 0.62, 7.65, face, 0.5, 0, 8);
    for (const y of [0.05, 6.71, 7.18])
      ring(x, y, 12.5, 0.78, 0.33, edge, 0.71, 0, 8);
    box(x, 7.84, 12.5, 1.86, 0.62, 1.54, face);
  }
  box(0, 8.55, 12.1, 15.6, 0.8, 3.26, face);
  box(0, 9.06, 12.17, 16.65, 0.24, 3.55, edge);
  box(0, 11.47, 10.2, 18.35, 4.61, 5.85, rock, CLIFF);
  for (let i = -4; i <= 4; i++) {
    const x = i * 3.55;
    put(
      new T.DodecahedronGeometry(1, 0)
        .scale(5, 3 + noise(i) * 2, 5.72 + noise(i) * 1.31)
        .rotateY(i * 0.65),
      x,
      14.17 + 1.3 * noise(i + 11),
      7.63,
      0x756759,
      CLIFF,
    );
  }
  if (fine) {
    for (let i = -6; i <= 6; i++)
      box(i * 1.15, 8.53, 13.76, 0.56, 0.49, 0.1, deep);
    // A frieze of smaller chaitya arches carved into the brow.
    for (let i = -3; i <= 3; i++)
      later(() => {
        const x = i * 2.32,
          y = 10.78;
        box(x, y - 0.49, 13.16, 1.48, 1.01, 0.13, deep);
        put(new T.CircleGeometry(0.74, 16, 0, Math.PI), x, y, 13.23, deep);
        put(
          new T.TorusGeometry(0.82, 0.115, 5, 16, Math.PI),
          x,
          y,
          13.32,
          face,
        );
        for (const side of [-1, 1])
          box(x + side * 0.82, y - 0.49, 13.32, 0.21, 1.04, 0.19, face);
        box(x, y - 1, 13.32, 2.14, 0.18, 0.46, face);
        for (let j = -2; j <= 2; j++) {
          const h = 1 + Math.sqrt(0.74 ** 2 - (j * 0.24) ** 2);
          box(x + j * 0.24, y - 1 + h * 0.5, 13.27, 0.072, h, 0.07, rock);
        }
      });
  }
  // Drum, hemispherical dome and square crown.
  ring(0, 0.03, 0, 2.25, 0.31, edge);
  ring(0, 0.34, 0, 2, 1.7, face);
  for (const y of [0.52, 1.82, 2.07]) ring(0, y, 0, 2.1, 0.15, edge);
  put(
    new T.SphereGeometry(
      1.96,
      fine ? 28 : 14,
      10,
      0,
      2 * Math.PI,
      0,
      Math.PI / 2,
    ),
    0,
    2.2,
    0,
    0xb19a7d,
  );
  box(0, 4.27, 0, 1.37, 0.47, 1.37, face);
  for (let j = 0; j < 3; j++)
    box(0, 4.55 + j * 0.2, 0, 1.52 + j * 0.29, 0.17, 1.52 + j * 0.29, edge);
}
