// Draws the fences, gates and equipment of airside.ts, a tile at a time and in
// the tile's frame. The netting is see-through, so it has a mesh of its own.
import * as T from "three";
import { airportLevel } from "./airport-layout.ts";
import {
  CABIN,
  FENCE,
  airsideAt,
  equipmentIn,
  gatewaysIn,
  panelsIn,
  type Item,
  type Kind,
} from "./airside.ts";
import { props, type Point } from "./district-props.ts";
import { GLASS, LAMP, type Workshop } from "./heritage.ts";
import { sock } from "./juhu-mesh.ts";
import type { Tile } from "../../types/open-world.ts";

const galvanised = 0x9aa19f,
  concrete = 0xb9b1a0,
  white = 0xeeece2,
  red = 0xb92b22,
  yellow = 0xe8ab2a,
  orange = 0xe0602a,
  blue = 0x24476a,
  dark = 0x25292b,
  rubber = 0x1c1c1d,
  glass = 0x2f4a56,
  alloy = 0xb4bbbb,
  warm = 0xffe2ae;
/** m: from the ground to the top of the wire. */
const TOP = FENCE.high + FENCE.wire;

// --- The netting ------------------------------------------------------------
const MESH = { wide: 1.2, dots: 160, link: 0.1, coil: 0.2, wire: 0.0045 };
/** Chain link, and above it a coil of razor wire, `MESH.wide` metres of it. */
function wire() {
  const { wide, dots, link, coil } = MESH,
    scale = dots / wide, // dots to the metre
    rows = Math.round(TOP * scale),
    data = new Uint8Array(dots * rows * 4);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < dots; i++) {
      const x = (i + 0.5) / scale,
        y = (j + 0.5) / scale;
      // m from the middle of the nearest wire.
      let off = Math.min(Math.abs(y - 0.03), Math.abs(y - FENCE.high));
      if (y < FENCE.high)
        for (const way of [x + y, x - y]) {
          const k = (((way / link) % 1) + 1) % 1;
          off = Math.min(off, Math.min(k, 1 - k) * link * Math.SQRT1_2);
        }
      else {
        const r = FENCE.wire / 2 - 0.012,
          up = y - FENCE.high - FENCE.wire / 2;
        for (let k = -2; k <= wide / coil + 2; k++)
          off = Math.min(off, Math.abs(Math.hypot(x - k * coil, up) - r));
      }
      const cover = Math.min(1, Math.max(0, (MESH.wire - off) * scale + 0.5)),
        k = (j * dots + i) * 4;
      data.fill(255, k, k + 3);
      data[k + 3] = 255 * cover;
    }
  const map = new T.DataTexture(data, dots, rows);
  map.wrapS = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
/** Far off, the wires blend into a grey haze rather than flicker. */
export const nettingMaterial = () =>
  new T.MeshStandardMaterial({
    color: galvanised,
    map: wire(),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    roughness: 0.5,
    metalness: 0.35,
  });

/** Null where a tile has no fence. */
export function netting(tile: Tile) {
  const position: number[] = [],
    normal: number[] = [],
    uv: number[] = [];
  for (const { a, b, from, to, wall, index } of panelsIn(tile)) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]),
      nx = -(b[1] - a[1]) / long,
      nz = (b[0] - a[0]) / long,
      low = wall ? FENCE.high : 0;
    const corner = (end: 0 | 1, up: number) => {
      const [x, z] = end ? b : a,
        // The wall steps down a slope, and the netting follows it.
        foot = wall ? Math.max(from, to) : end ? to : from;
      position.push(x - tile.ox, foot + up, z - tile.oz);
      normal.push(nx, 0, nz);
      uv.push(((index + end) * long) / MESH.wide, up / TOP);
    };
    corner(0, low);
    corner(1, low);
    corner(1, TOP);
    corner(0, low);
    corner(1, TOP);
    corner(0, TOP);
  }
  if (!position.length) return null;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  return g;
}

// --- Things that stand somewhere and face some way --------------------------
/** Draws in the frame of what faces +v, with u to its left. */
function frameOf(w: Workshop, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const at = (u: number, up: number, v: number): Point => [
    x + u * c + v * s,
    y + up,
    z - u * s + v * c,
  ];
  const put = (
    g: T.BufferGeometry,
    u: number,
    up: number,
    v: number,
    colour: number,
    finish = 0,
  ) => w.put(g.rotateY(yaw), ...at(u, up, v), colour, finish);
  return {
    fine: w.fine,
    at,
    put,
    /** `up` is where its middle is. */
    box(
      u: number,
      up: number,
      v: number,
      wide: number,
      high: number,
      deep: number,
      colour: number,
      finish = 0,
    ) {
      w.box(...at(u, up, v), wide, high, deep, colour, finish, yaw);
    },
    bar(a: Point, b: Point, wide: number, colour: number, finish = 0) {
      props(w).bar(at(...a), at(...b), wide, colour, finish);
    },
    wheels(across: number, along: number[], r: number, wide = 0.3) {
      for (const v of along)
        for (const side of [-1, 1]) {
          const u = side * (across - wide / 2);
          put(
            new T.CylinderGeometry(r, r, wide, w.fine ? 14 : 8).rotateZ(
              Math.PI / 2,
            ),
            u,
            r,
            v,
            rubber,
          );
          if (w.fine)
            put(
              new T.CylinderGeometry(
                r * 0.55,
                r * 0.55,
                wide + 0.03,
                10,
              ).rotateZ(Math.PI / 2),
              u,
              r,
              v,
              alloy,
            );
        }
    },
  };
}
type Frame = ReturnType<typeof frameOf>;

/** The front of a lorry, whose bumper is at `nose`. */
function lorryCab({ box }: Frame, nose: number, colour: number, wide = 2.35) {
  box(0, 1.35, nose - 0.95, wide, 1.5, 1.9, colour);
  box(0, 2.35, nose - 1, wide - 0.1, 0.55, 1.65, glass, GLASS);
  box(0, 2.7, nose - 1, wide, 0.16, 1.8, colour);
  box(0, 0.55, nose - 0.1, wide, 0.32, 0.3, dark);
  for (const side of [-1, 1]) {
    box(side * (wide / 2 - 0.32), 0.95, nose + 0.01, 0.36, 0.2, 0.05, warm);
    box(side * (wide / 2 + 0.14), 2.1, nose - 0.25, 0.1, 0.42, 0.2, dark);
  }
  box(0, 2.86, nose - 1, 0.3, 0.17, 0.2, 0xff8a1c, LAMP);
}
/** Slanting stripes would need a texture; blocks of the two colours do. */
function striped(
  { box }: Frame,
  up: number,
  v: number,
  wide: number,
  n: number,
) {
  for (let k = 0; k < n; k++)
    box(
      ((k + 0.5) / n - 0.5) * wide,
      up,
      v,
      wide / n,
      0.2,
      0.05,
      k % 2 ? dark : yellow,
    );
}

const drawings: Record<Exclude<Kind, "sock">, (f: Frame) => void> = {
  /** Low and heavy, to push a jet back by its nose gear. */
  tug(f) {
    const { box, bar, wheels } = f;
    box(0, 0.72, 0, 2.4, 0.62, 4.7, yellow);
    box(0, 1.08, 0.9, 2.1, 0.12, 2.6, dark);
    box(0, 1.32, -1.2, 1.9, 0.58, 1.5, yellow);
    box(0, 1.78, -1.2, 1.75, 0.5, 1.35, glass, GLASS);
    box(0, 2.07, -1.2, 1.95, 0.1, 1.6, white);
    box(0, 2.2, -1.2, 0.18, 0.17, 0.18, 0xff8a1c, LAMP);
    striped(f, 0.72, 2.37, 2.4, 8);
    striped(f, 0.72, -2.37, 2.4, 8);
    wheels(1.27, [-1.5, 1.5], 0.5, 0.36);
    bar([0, 0.5, 2.3], [0, 0.45, 5.3], 0.12, red);
    for (const side of [-1, 1])
      box(side * 0.34, 0.24, 4.4, 0.1, 0.36, 0.36, rubber);
  },
  /** Carries passengers from the lounge to the far stands. */
  bus(f) {
    const { box, wheels } = f;
    box(0, 0.75, 0, 2.8, 0.9, 11.8, blue);
    box(0, 1.24, 0, 2.82, 0.1, 11.82, orange);
    box(0, 1.9, 0, 2.72, 1.25, 11.7, glass, GLASS);
    box(0, 2.72, 0, 2.8, 0.42, 11.8, white);
    box(0, 3, -1, 1.7, 0.18, 5, alloy);
    for (const side of [-1, 1]) {
      for (const v of [-5.8, -3.4, -0.9, 1.6, 4.1, 5.8])
        box(side * 1.37, 1.9, v, 0.08, 1.3, 0.16, white);
      for (const v of [-2.15, 2.85])
        for (const half of [-0.62, 0.62])
          box(side * 1.39, 1.5, v + half, 0.06, 2.05, 0.09, dark);
      box(side * 0.95, 0.72, 5.92, 0.42, 0.2, 0.05, warm);
      box(side * 1.1, 0.85, -5.92, 0.24, 0.3, 0.05, red);
    }
    box(0, 2.68, 5.93, 1.7, 0.24, 0.05, 0xffb43c, LAMP);
    wheels(1.42, [-3.9, 4.6], 0.46);
  },
  /** A stairway on the back of a pickup, its head towards the aircraft. */
  steps(f) {
    const { box, bar, wheels, fine } = f;
    box(0, 0.68, 0, 2, 0.24, 6.8, dark);
    box(0, 1.05, 2.35, 2, 0.8, 1.7, white);
    box(0, 1.62, 2.3, 1.85, 0.42, 1.3, glass, GLASS);
    const n = 13;
    for (let k = 0; k < n; k++)
      box(
        0,
        0.75 + k * 0.2,
        -3.2 + k * 0.4,
        1.5,
        fine ? 0.07 : 0.2,
        0.42,
        alloy,
      );
    box(0, 3.15, 2.7, 1.7, 0.1, 1.7, alloy);
    for (const side of [-1, 1]) {
      const u = side * 0.82;
      bar([u, 0.65, -3.4], [u, 3.1, 1.9], 0.14, white);
      bar([u, 1.65, -3.4], [u, 4.1, 1.9], 0.055, orange);
      bar([u, 4.1, 1.9], [u, 4.1, 3.5], 0.055, orange);
      for (const v of [-3.4, -1.6, 0.2, 1.9, 3.5]) {
        const foot = Math.min(3.1, 0.65 + ((v + 3.4) / 5.3) * 2.45);
        bar([u, foot, v], [u, foot + 1, v], 0.045, orange);
      }
      bar([side * 0.7, 0.8, 1.3], [side * 0.7, 3.1, 1.3], 0.12, white);
    }
    wheels(1.05, [-2.2, 2.2], 0.4);
  },
  /** Ground power, on its trailer. */
  power({ box, bar, wheels }) {
    box(0, 0.95, 0, 1.5, 1.05, 2.5, yellow);
    box(0, 1.5, 0, 1.55, 0.08, 2.55, white);
    for (const side of [-1, 1])
      for (let k = 0; k < 4; k++)
        box(side * 0.76, 0.75 + k * 0.15, -0.4, 0.04, 0.07, 1.2, dark);
    box(0.4, 1.1, 1.26, 0.5, 0.4, 0.04, dark);
    box(0.4, 1.18, 1.29, 0.14, 0.08, 0.03, 0x68ff8a, LAMP);
    bar([0, 0.4, 1.2], [0, 0.35, 2.2], 0.09, dark);
    wheels(0.8, [-0.8, 0.8], 0.29, 0.2);
  },
  /** Jet fuel. */
  bowser(f) {
    const { box, put, wheels, fine } = f;
    lorryCab(f, 4.35, white);
    box(0, 0.78, -0.9, 1.1, 0.3, 7, dark);
    const n = fine ? 20 : 10;
    put(
      new T.CylinderGeometry(1.02, 1.02, 6, n)
        .rotateX(Math.PI / 2)
        .scale(1.16, 1, 1),
      0,
      1.95,
      -1.2,
      alloy,
    );
    for (const v of [-4.2, -2.2, -0.2, 1.8])
      put(
        new T.CylinderGeometry(1.05, 1.05, 0.12, n)
          .rotateX(Math.PI / 2)
          .scale(1.16, 1, 1),
        0,
        1.95,
        v,
        red,
      );
    box(0, 2.98, -1.2, 0.5, 0.08, 5.4, dark);
    for (const side of [-1, 1]) {
      box(side * 1.02, 0.85, -1.2, 0.35, 0.6, 2, white);
      box(side * 1.21, 0.9, -1.2, 0.03, 0.34, 0.9, yellow);
    }
    wheels(1.2, [-3.6, -2.5, 3.2], 0.5);
  },
  /** The crash tender: six wheels and a water cannon. */
  tender(f) {
    const { box, bar, put, wheels } = f;
    box(0, 0.95, 0, 2.7, 0.55, 9.7, dark);
    box(0, 1.95, -1.2, 2.8, 1.5, 7.2, red);
    box(0, 1.65, 3.6, 2.7, 0.9, 2.5, red);
    box(0, 2.42, 3.55, 2.55, 0.75, 2.3, glass, GLASS);
    box(0, 2.88, 3.45, 2.75, 0.18, 2.5, red);
    box(0, 1.35, 0, 2.84, 0.2, 9.74, 0xe8e24a);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++)
        box(side * 1.41, 2, 1.4 - k * 1.5, 0.04, 1.05, 1.3, alloy);
      bar([side * 1.1, 2.78, -4.6], [side * 1.1, 2.78, 2], 0.07, alloy);
      box(side * 0.85, 3.06, 3.6, 0.6, 0.18, 0.3, 0x3a78ff, LAMP);
      box(side * 0.95, 1.4, 4.87, 0.4, 0.24, 0.05, warm);
    }
    put(new T.CylinderGeometry(0.28, 0.34, 0.3, 10), 0, 2.88, 1.5, alloy);
    bar([0, 3.12, 1.4], [0, 3.4, 3], 0.16, red);
    wheels(1.42, [-3.4, -1.9, 3.1], 0.62, 0.42);
  },
  /** Its body rides up on a scissor lift to the galley door. */
  catering(f) {
    const { box, bar, wheels } = f;
    lorryCab(f, 3.6, white);
    box(0, 0.8, -0.7, 1.2, 0.24, 5.8, dark);
    for (const side of [-1, 1]) {
      const u = side * 0.75;
      bar([u, 0.9, -3], [u, 1.6, 0.8], 0.11, alloy);
      bar([u, 0.9, 0.8], [u, 1.6, -3], 0.11, alloy);
    }
    box(0, 2.65, -1.1, 2.3, 2, 4.9, white);
    box(0, 2.35, -1.1, 2.33, 0.34, 4.93, 0x1f7a63);
    box(0, 1.72, 1.85, 2.2, 0.09, 1.1, alloy);
    wheels(1.15, [-2.4, 2.4], 0.45);
  },
  /** An air freight container on its dolly. */
  container({ box, bar, wheels }) {
    box(0, 0.45, 0, 2.2, 0.16, 3.3, dark);
    box(0, 1.35, 0, 2.05, 1.55, 3.1, alloy);
    for (const v of [-1.5, -0.5, 0.5, 1.5])
      box(0, 1.35, v, 2.09, 1.59, 0.07, white);
    box(0, 1.5, 0, 2.1, 0.42, 1.9, blue);
    bar([0, 0.42, 1.6], [0, 0.34, 2.2], 0.08, yellow);
    wheels(1.05, [-1.1, 1.1], 0.27, 0.18);
  },
  /** Floodlights over the apron. */
  mast({ box, bar, put, fine }) {
    put(
      new T.CylinderGeometry(0.14, 0.32, 17, fine ? 12 : 6),
      0,
      8.5,
      0,
      alloy,
    );
    box(0, 0.35, 0, 1.2, 0.7, 1.2, concrete);
    for (const side of [-1, 1]) {
      bar([-2, 16.6, side * 0.4], [2, 16.6, side * 0.4], 0.1, dark);
      for (let k = 0; k < 4; k++) {
        const u = (k - 1.5) * 1.05;
        box(u, 16.95, side * 0.45, 0.75, 0.5, 0.3, dark);
        box(u, 16.92, side * 0.62, 0.62, 0.38, 0.05, warm, LAMP);
      }
    }
    box(0, 17.45, 0, 0.2, 0.2, 0.2, 0xff2a1c, LAMP);
  },
  /** The airport's own fire brigade. */
  station(f) {
    const { box, bar } = f;
    // Forecourt.
    box(0, 0.05, 9, 34, 0.1, 22, 0xaca799, 60);
    box(0, 3, 0, 31, 6, 13.6, 0xe9dfc6);
    box(0, 6.2, 0, 32, 0.5, 14.6, red);
    box(0, 0.4, 0, 31.2, 0.8, 13.8, 0x8d4a38);
    for (let k = 0; k < 3; k++) {
      const u = -12.2 + k * 6.2;
      box(u, 2.15, 6.85, 5.4, 4.3, 0.12, k === 2 ? dark : red);
      for (let j = 1; j < 6; j++) box(u, j * 0.72, 6.93, 5.4, 0.05, 0.04, dark);
      for (let j = -1; j <= 1; j++)
        box(u + j * 1.5, 3.1, 6.94, 1.1, 0.5, 0.05, glass, GLASS);
      box(u, 4.7, 7, 5.9, 0.35, 0.5, white);
      box(u, 5.1, 7.05, 0.8, 0.14, 0.3, warm, LAMP);
    }
    // Offices, and the tower where the hoses dry.
    for (let k = 0; k < 3; k++)
      for (const up of [1.9, 4.4])
        box(5.6 + k * 2.2, up, 6.86, 1.5, 1.2, 0.12, glass, GLASS);
    box(12.6, 5.6, -3.6, 4.2, 11.2, 4.2, 0xe9dfc6);
    box(12.6, 11.3, -3.6, 4.8, 0.4, 4.8, red);
    for (const up of [8, 9.6])
      box(12.6, up, -1.46, 1.7, 0.8, 0.1, glass, GLASS);
    box(-6, 7.35, 6.9, 5.6, 1.9, 0.2, red);
    letters(f, "FIRE", -6, 7.35, 7.02, 0.26, white);
    bar([-15.2, 6.4, 0], [-15.2, 10.6, 0], 0.09, alloy);
  },
  /** Surveillance radar on a lattice tower. */
  radar({ box, bar, put, fine }) {
    const foot = 2.2,
      head = 1.3,
      high = 12;
    const leg = (k: number, up: number): Point => {
      const r = foot + (head - foot) * (up / high);
      return [k & 1 ? r : -r, up, k & 2 ? r : -r];
    };
    for (let k = 0; k < 4; k++) bar(leg(k, 0), leg(k, high), 0.2, red);
    const bays = fine ? 5 : 2;
    for (let j = 0; j < bays; j++) {
      const low = (j * high) / bays,
        top = ((j + 1) * high) / bays,
        colour = j % 2 ? white : red;
      for (const [a, b] of [
        [0, 1],
        [1, 3],
        [3, 2],
        [2, 0],
      ]) {
        bar(leg(a, low), leg(b, top), 0.09, colour);
        bar(leg(b, low), leg(a, top), 0.09, colour);
        bar(leg(a, top), leg(b, top), 0.11, colour);
      }
    }
    box(0, 12.1, 0, 4.4, 0.2, 4.4, alloy);
    for (const side of [-1, 1]) {
      bar([side * 2.1, 13.1, -2.1], [side * 2.1, 13.1, 2.1], 0.06, yellow);
      bar([-2.1, 13.1, side * 2.1], [2.1, 13.1, side * 2.1], 0.06, yellow);
    }
    put(new T.CylinderGeometry(0.5, 0.7, 1.5, 12), 0, 12.9, 0, white);
    // The reflector, a slice of a cylinder.
    put(
      new T.CylinderGeometry(
        4,
        4,
        2.2,
        fine ? 16 : 6,
        1,
        true,
        -0.85,
        1.7,
      ).scale(1, 1, 0.6),
      0,
      14.8,
      -2.2,
      orange,
    );
    put(
      new T.CylinderGeometry(
        3.96,
        3.96,
        2.2,
        fine ? 16 : 6,
        1,
        true,
        -0.85,
        1.7,
      )
        .scale(1, 1, 0.6)
        .scale(-1, 1, 1),
      0,
      14.8,
      -2.2,
      orange,
    );
    bar([0, 13.6, 0], [0, 14.3, 2], 0.14, white);
    box(0, 16.4, 0, 0.2, 0.3, 0.2, 0xff2a1c, LAMP);
    // The transmitter, between the legs.
    box(0, 1.2, 0, 3.1, 2.4, 3.1, white);
    box(0, 2.48, 0, 3.4, 0.16, 3.4, blue);
    box(0, 1, 1.57, 0.9, 1.9, 0.06, blue);
  },
  /** Turns the blast of the engines upwards. */
  deflector({ box, bar }) {
    for (let k = 0; k < 6; k++)
      box(
        0,
        0.5 + k * 0.65,
        0.9 - 0.055 * k * k,
        44,
        0.5,
        0.1,
        k % 2 ? white : red,
      );
    for (let u = -21.5; u <= 21.6; u += 4.3) {
      bar([u, 0, 0.9], [u, 2, 0.45], 0.14, alloy);
      bar([u, 2, 0.45], [u, 4, -0.55], 0.14, alloy);
      bar([u, 0, -1.2], [u, 3.2, -0.2], 0.14, alloy);
    }
  },
  /** The aerials that line a landing aircraft up. */
  localizer({ box, bar }) {
    bar([-8.2, 0.9, 0], [8.2, 0.9, 0], 0.14, orange);
    for (let k = 0; k < 12; k++) {
      const u = (k - 5.5) * 1.45;
      box(u, 1.05, 0, 0.12, 2.1, 0.12, k % 2 ? white : orange);
      box(u, 2.1, 0, 0.9, 0.14, 0.5, orange);
    }
    box(0, 2.35, 0, 0.18, 0.22, 0.18, 0xff2a1c, LAMP);
  },
  /** Two white and two red means the glide path is right. */
  papi({ box }) {
    for (let k = 0; k < 4; k++) {
      const u = (k - 1.5) * 5.4;
      box(u, 0.35, 0, 1.1, 0.4, 0.8, orange);
      box(u, 0.38, -0.42, 0.8, 0.22, 0.04, k < 2 ? 0xff3322 : white, LAMP);
      for (const side of [-1, 1])
        box(u + side * 0.4, 0.08, 0, 0.08, 0.3, 0.08, dark);
    }
  },
  cones({ put, box }) {
    for (let k = 0; k < 5; k++) {
      const u = (k - 2) * 1.1,
        v = 0.35 * Math.sin(k * 2.1);
      box(u, 0.07, v, 0.42, 0.05, 0.42, dark);
      put(new T.CylinderGeometry(0.03, 0.17, 0.62, 8), u, 0.4, v, orange);
      put(new T.CylinderGeometry(0.085, 0.115, 0.13, 8), u, 0.46, v, white);
    }
  },
};

// Three dots wide and five high.
const GLYPHS: Record<string, string[]> = {
  A: ["010", "101", "111", "101", "101"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["111", "100", "101", "101", "111"],
  I: ["111", "010", "010", "010", "111"],
  R: ["110", "101", "110", "101", "101"],
  T: ["111", "010", "010", "010", "010"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "011", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
};
/** Read from the front, so they run towards +u for somebody facing -v. */
function letters(
  { box, fine }: Frame,
  text: string,
  u: number,
  up: number,
  v: number,
  dot: number,
  colour: number,
  finish = 0,
) {
  if (!fine) return;
  [...text].forEach((c, n) =>
    GLYPHS[c]?.forEach((line, j) => {
      for (let k = 0; k < 3; k++)
        if (line[k] === "1")
          box(
            u + (n * 4 + k - (text.length * 4 - 2) / 2) * dot,
            up + (2 - j) * dot,
            v,
            dot,
            dot,
            0.04,
            colour,
            finish,
          );
    }),
  );
}

/** A guard's cabin and a barrier, up, across the way in. */
function gatehouse(f: Frame, wide: number, name: string) {
  const { box, bar, put } = f,
    { off, back, wide: w, deep, high } = CABIN,
    u = wide / 2 + off;
  // From the pavement onwards.
  box(0, 0.045, 4, wide - 0.4, 0.06, 9, 0x5a5a5c, 61);
  box(0, 0.085, 2.2, wide - 1.6, 0.02, 0.45, white);
  box(u, 0.55, back, w, 1.1, deep, white);
  box(u, 0.12, back, w + 0.3, 0.24, deep + 0.3, concrete);
  box(u, 1.65, back, w - 0.14, 1.15, deep - 0.14, glass, GLASS);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      box(
        u + a * (w / 2 - 0.07),
        1.65,
        back + b * (deep / 2 - 0.07),
        0.14,
        1.15,
        0.14,
        white,
      );
  box(u, high - 0.55, back, w + 0.7, 0.24, deep + 0.7, blue);
  box(u, high - 0.72, back, 1.2, 0.08, 0.3, warm, LAMP);
  // The board faces the road, above the wire.
  const front = back - deep / 2 - 0.4;
  box(u, high + 0.8, front, 3.1, 0.95, 0.12, blue);
  for (const side of [-1, 1])
    box(u + side * 1.3, high + 0.1, front + 0.1, 0.1, 1.4, 0.1, galvanised);
  // Seen from the road its left is at +u.
  const turned: Frame = {
    ...f,
    box: (a, up, v, x, y, z, colour, finish) =>
      box(u - a, up, v, x, y, z, colour, finish),
  };
  letters(turned, name, 0, high + 0.8, front - 0.08, 0.12, white, LAMP);
  // The barrier, in two halves.
  for (const side of [-1, 1]) {
    const x = side * (wide / 2 - 0.1),
      v = 0.5;
    box(x, 0.55, v, 0.34, 1.1, 0.42, yellow);
    box(x, 1.18, v, 0.16, 0.16, 0.16, 0xff3322, LAMP);
    const lean = 0.16,
      n = 7,
      long = wide / 2 - 0.5;
    for (let k = 0; k < n; k++) {
      const point = (t: number): Point => [
        x - side * Math.sin(lean) * long * t,
        0.95 + Math.cos(lean) * long * t,
        v,
      ];
      bar(point(k / n), point((k + 1) / n), 0.1, k % 2 ? white : red);
    }
    // Gateposts, taller than the fence, and a bollard before each.
    box(x + side * 0.25, 1.65, 0, 0.3, 3.3, 0.3, galvanised);
    put(new T.CylinderGeometry(0.11, 0.11, 0.9, 10), x, 0.45, -1.6, yellow);
  }
  // The leaf that shuts at night, rolled back behind the fence.
  const l = -wide / 2 - wide / 2 - 0.4;
  for (const up of [0.25, 1.3, 2.35])
    bar([l - wide / 2, up, 0.45], [l + wide / 2, up, 0.45], 0.07, galvanised);
  for (let k = 0; k <= 12; k++) {
    const x = l - wide / 2 + (k * wide) / 12;
    bar([x, 0.25, 0.45], [x, 2.35, 0.45], 0.035, galvanised);
  }
}

// --- All of a tile ----------------------------------------------------------
export function airside(w: Workshop, tile: Tile) {
  if (!airsideAt(tile)) return false;
  const { ox, oz } = tile,
    { fine, box } = w,
    { bar } = props(w),
    panels = panelsIn(tile),
    items = equipmentIn(tile),
    ways = gatewaysIn(tile);
  if (!panels.length && !items.length && !ways.length) return false;
  // Some of them at a time, for there are hundreds.
  for (let from = 0; from < panels.length; from += 60)
    w.later(() => {
      for (const p of panels.slice(from, from + 60)) {
        const [x0, z0] = [p.a[0] - ox, p.a[1] - oz],
          [x1, z1] = [p.b[0] - ox, p.b[1] - oz],
          yaw = Math.atan2(-(z1 - z0), x1 - x0),
          long = Math.hypot(x1 - x0, z1 - z0),
          mx = (x0 + x1) / 2,
          mz = (z0 + z1) / 2,
          top = Math.max(p.from, p.to),
          foot = Math.min(p.from, p.to) - 0.5;
        const post = (x: number, y: number, z: number) => {
          const thick = p.wall ? 0.34 : 0.08,
            high = p.wall ? FENCE.high + 0.12 : TOP;
          box(
            x,
            (foot + y + high) / 2,
            z,
            thick,
            y + high - foot,
            thick,
            p.wall ? concrete : galvanised,
            0,
            yaw,
          );
          if (p.wall && fine)
            box(x, y + TOP - 0.2, z, 0.05, 0.6, 0.05, galvanised);
        };
        if (fine || p.index % 2 === 0) post(x0, p.wall ? top : p.from, z0);
        if (p.last) post(x1, p.wall ? top : p.to, z1);
        if (p.wall) {
          const high = top + FENCE.high - 0.1;
          box(
            mx,
            (foot + high) / 2,
            mz,
            long,
            high - foot,
            0.16,
            concrete,
            0,
            yaw,
          );
          box(mx, high, mz, long, 0.1, 0.26, 0x9d9585, 0, yaw);
        } else if (fine)
          for (const up of [0.06, FENCE.high])
            bar([x0, p.from + up, z0], [x1, p.to + up, z1], 0.045, galvanised);
        // Keep out: a red plate with a white bar, on both faces.
        if (fine && p.index % 11 === 5) {
          const up = (p.from + p.to) / 2 + 1.65;
          box(mx, up, mz, 0.85, 0.6, 0.3 * +p.wall + 0.03, white, 0, yaw);
          box(mx, up, mz, 0.77, 0.52, 0.3 * +p.wall + 0.045, red, 0, yaw);
          box(mx, up, mz, 0.5, 0.13, 0.3 * +p.wall + 0.06, white, 0, yaw);
        }
      }
    });
  for (const item of items) w.later(() => piece(w, item, ox, oz));
  for (const { x, z, yaw, wide, name } of ways)
    w.later(() =>
      gatehouse(frameOf(w, x - ox, airportLevel, z - oz, yaw), wide, name),
    );
  return true;
}
function piece(w: Workshop, item: Item, ox: number, oz: number) {
  const x = item.x - ox,
    z = item.z - oz;
  if (item.kind === "sock") sock(w, x, airportLevel, z);
  else drawings[item.kind](frameOf(w, x, airportLevel + 0.04, z, item.yaw));
}
