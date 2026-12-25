// Chhatrapati Shivaji Maharaj Terminus. The west front, octagonal ribbed
// dome and turreted wings follow the UNESCO nomination (945rev, pp. 31–34).
// Compress the shed and tracks separately to keep the trains at street scale.
import * as T from "three";
import { localTrain } from "./bandra.ts";
import { cream, iron, props, tin } from "./district-props.ts";
import {
  GLASS,
  LAMP,
  PAVING,
  STONE,
  TILE_ROOF,
  type Workshop,
} from "./heritage.ts";
import { GAUGE } from "./rail-track.ts";
import { BALLAST } from "./railway.ts";
import {
  bays,
  bend,
  end,
  portals,
  islands,
  lanterns,
  lines,
  platformEnd,
  platformStart,
  platformTop,
  porch,
  posts,
  ramp,
  trackAt,
  trains,
} from "./csmt-layout.ts";

const basalt = 0x987154,
  lead = 0x7e8587,
  louvre = 0x4a4439,
  dress = 0xe0c299,
  red = 0x914834,
  roof = 0x514844,
  shade = 0x202e36,
  brass = 0xe1ab4b,
  steel = 0x607478;

// Paired lancet windows with pale stone surrounds and a recessed dark reveal.
function gallery(
  w: Workshop,
  x: number,
  z: number,
  turn: number,
  count: number,
  doors = false,
) {
  const { put, box, fine } = w;
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const profile = new T.Shape()
    .moveTo(-1, 0)
    .lineTo(1, 0)
    .lineTo(1, 1.78)
    .quadraticCurveTo(1, 2.52, 0, 3.12)
    .quadraticCurveTo(-1, 2.52, -1, 1.78)
    .closePath();
  const arch = (scale: number) =>
    new T.ShapeGeometry(profile, 4).scale(scale, scale, 1).rotateY(turn);
  const outer = arch(1.13),
    inner = arch(0.93);
  for (let i = 0; i < count; i++) {
    const u = (i - (count - 1) / 2) * 3;
    const a = x + c * u,
      b = z - s * u;
    for (let j = 0; j < 3; j++) {
      const y = 0.24 + j * 4.25;
      put(outer, a + 0.055 * s, y, b + 0.055 * c, dress, STONE);
      put(
        inner,
        a + 0.08 * s,
        y + 0.04,
        b + 0.08 * c,
        j ? shade : 0x34231d,
        GLASS,
      );
      if (doors && j === 0) {
        // Fanlight over paired teak doors, with brass kick plates and handles.
        for (const side of [-1, 1]) {
          const x = a + side * 0.46;
          box(x, 1.06, b + 0.14, 0.89, 2.1, 0.1, 0x633b29, 30);
          if (!fine) continue;
          for (const h of [0.62, 1.57])
            box(x, h, b + 0.2, 0.7, 0.78, 0.06, 0x442719, 30);
          box(x, 0.17, b + 0.21, 0.86, 0.24, 0.05, brass);
          box(a + side * 0.12, 1.1, b + 0.29, 0.05, 0.39, 0.11, brass);
          box(a + side * 0.43, 2.11, b + 0.17, 1.01, 0.14, 0.2, basalt);
        }
        continue;
      }
      if (!fine) continue;
      box(
        a + s * 0.14,
        y + 1.36,
        b + c * 0.14,
        0.12,
        2.68,
        0.13,
        j ? dress : basalt,
        0,
        turn,
      );
      box(
        a + s * 0.15,
        y + 1.92,
        b + c * 0.15,
        1.86,
        0.095,
        0.13,
        basalt,
        0,
        turn,
      );
      box(a + s * 0.16, y, b + c * 0.16, 2.34, 0.17, 0.34, dress, STONE, turn);
    }
    if (fine)
      box(
        a + 1.46 * c + 0.14 * s,
        6.24,
        b - 1.46 * s + 0.14 * c,
        0.27,
        12.7,
        0.39,
        basalt,
        STONE,
        turn,
      );
  }
}

function turret(w: Workshop, x: number, z: number) {
  const { ring, box, fine } = w;
  ring(x, -0.5, z, 1.43, 17.5, basalt, 1.43, STONE, 8);
  ring(x, 17, z, 1.64, 0.48, dress, 1.53, STONE, 8);
  ring(x, 17.48, z, 1.4, 4.9, roof, 0.08, TILE_ROOF, 8);
  ring(x, 22.36, z, 0.13, 1.1, brass, 0.025, 0, 8);
  for (const y of [4.1, 8.4, 12.7, 14.1])
    ring(x, y, z, 1.51, 0.22, dress, 1.51, STONE, 8);
  for (let j = 0; j < 8; j++) {
    const a = ((j + 0.5) * Math.PI) / 4;
    box(
      x + 1.34 * Math.sin(a),
      15.6,
      z + 1.34 * Math.cos(a),
      0.59,
      1.97,
      0.08,
      shade,
      GLASS,
      a,
    );
    if (fine)
      box(
        x + 1.35 * Math.sin(a),
        10.55,
        z + 1.35 * Math.cos(a),
        0.44,
        1.72,
        0.06,
        shade,
        GLASS,
        a,
      );
  }
}

function crown(w: Workshop) {
  const { box, ring, fine, put } = w,
    { bar } = props(w);
  const step = Math.PI / 4;
  ring(0, 14, 0, 6.9, 7, basalt, 6.9, STONE, 8);
  for (const y of [16, 20.6]) ring(0, y, 0, 7.12, 0.48, dress, 7.12, STONE, 8);
  const dome = [
    [21, 6.8],
    [23.2, 6.57],
    [25.3, 5.72],
    [27.1, 4.32],
    [28.5, 2.44],
    [29.2, 0.87],
  ];
  for (let j = 1; j < dome.length; j++) {
    const [y, r] = dome[j - 1],
      [top, t] = dome[j];
    ring(0, y, 0, r, top - y, 0x947863, t, STONE, 8);
  }
  for (let i = 0; i < 8; i++)
    w.later(() => {
      const a = step * i,
        c = Math.cos(a),
        s = Math.sin(a);
      for (let j = 1; j < dome.length; j++) {
        const [y, r] = dome[j - 1],
          [top, t] = dome[j];
        bar([s * r, y, c * r], [s * t, top, c * t], 0.24, dress);
      }
      ring(s * 6.88, 15, c * 6.88, 0.44, 6.42, dress, 0.34, STONE, 8);
      ring(s * 6.88, 21.42, c * 6.88, 0.45, 1.75, basalt, 0.02, 0, 8);
      const turn = a + step / 2;
      for (const dx of [-1.43, 0, 1.43]) {
        const x = Math.sin(turn) * 6.4 + Math.cos(turn) * dx,
          z = Math.cos(turn) * 6.4 - Math.sin(turn) * dx;
        box(x, 18.54, z, 1.05, 2.83, 0.12, shade, GLASS, turn);
        if (fine) box(x, 18.55, z, 0.1, 2.86, 0.21, dress, STONE, turn);
      }
    });
  // Progress, holding the torch above the lantern.
  ring(0, 29.2, 0, 1.03, 0.7, dress, 0.78, STONE, 8);
  ring(0, 29.9, 0, 0.59, 1.87, 0x657063, 0.24, 0, 8);
  put(new T.SphereGeometry(0.23, 8, 6), 0, 31.99, 0, 0x657063);
  bar([0.17, 31.5, 0], [0.64, 32.49, 0], 0.16, 0x657063);
  ring(0.64, 32.46, 0, 0.16, 0.46, brass, 0.03, LAMP, 6);
}

function entrance(w: Workshop) {
  const { box, put, fine } = w,
    { bar, board, lantern } = props(w);
  box(0, 6.91, 7.5, 13, 15.18, 3, basalt, STONE);
  const gable = new T.Shape()
    .moveTo(-6.5, 0)
    .lineTo(0, 6.4)
    .lineTo(6.5, 0)
    .closePath();
  put(
    new T.ExtrudeGeometry(gable, { depth: 3, bevelEnabled: false }),
    0,
    14.5,
    6,
    basalt,
    STONE,
  );
  for (const side of [-1, 1]) {
    bar([side * 6.84, 14.32, 9.23], [0, 21.13, 9.23], 0.39, dress);
    box(side * 6.32, 7.45, 9.12, 0.51, 15.26, 0.56, dress, STONE);
  }
  gallery(w, 0, 9, 0, 3, true);
  for (const side of [-1, 1]) {
    lantern(side * 5.6, 0, 10.2, 3.28, true);
    box(side * 2.88, 4.4, 9.31, 0.15, 0.17, 0.58, iron);
    box(side * 4.62, 1.96, 9.17, 0.43, 3.92, 0.48, dress, STONE);
    box(side * 4.62, 0.39, 9.24, 0.73, 0.78, 0.62, basalt, STONE);
  }
  box(0, 5.43, 9.22, 12.6, 0.21, 0.56, dress, STONE);
  board(20, 0, 4.34, 9.61, 6.44);
  const disk = (r: number, z: number, tone: number) =>
    put(
      new T.CylinderGeometry(r, r, 0.15, 32).rotateX(Math.PI / 2),
      0,
      15.58,
      z,
      tone,
    );
  disk(2.11, 9.15, dress);
  disk(1.89, 9.27, red);
  disk(1.61, 9.39, cream);
  if (fine)
    for (let i = 0; i < 12; i++)
      put(
        new T.BoxGeometry(0.095, 0.24, 0.06)
          .translate(0, 1.36, 0)
          .rotateZ((i * Math.PI) / 6),
        0,
        15.58,
        9.5,
        iron,
      );
  bar([0, 15.58, 9.56], [-0.67, 16.16, 9.56], 0.12, iron);
  bar([0, 15.58, 9.57], [1.04, 16.18, 9.57], 0.083, iron);
}

/** The ridge of the hall opens into louvres, under a flat of lead. */
function lantern(w: Workshop, { u, v, w: wide, d, top }: (typeof lanterns)[0]) {
  const { box, fine } = w,
    long = wide - 0.5,
    deep = d - 0.5;
  box(u, top - 0.11, v, wide, 0.22, d, lead);
  box(u, top - 1.02, v, long, 1.65, deep, louvre);
  if (!fine) return;
  for (const y of [0.42, 0.62, 0.82, 1.02])
    box(u, top - y, v, long + 0.16, 0.05, deep + 0.16, cream);
  for (let i = 0; i <= 8; i++)
    box(u + long * (i / 8 - 0.5), top - 0.92, v, 0.16, 1.45, deep + 0.2, cream);
}

function hall(w: Workshop) {
  const { box, later, put } = w;
  for (const l of lanterns) later(() => lantern(w, l));
  box(0, 6.1, -8, 60, 13.8, 28, basalt, STONE);
  for (const y of [4.02, 8.28, 12.56])
    box(0, y, -8, 60.5, 0.28, 28.59, dress, STONE);
  const gable = new T.Shape()
    .moveTo(-14, 0)
    .lineTo(0, 3.67)
    .lineTo(14, 0)
    .closePath();
  for (const side of [-1, 1]) {
    put(
      new T.ShapeGeometry(gable).rotateY((side * Math.PI) / 2),
      30 * side,
      13,
      -8,
      basalt,
      STONE,
    );
    put(
      new T.BoxGeometry(60.7, 0.24, 15.3).rotateX(side * 0.245),
      0,
      14.82,
      -8 + side * 7.35,
      roof,
      TILE_ROOF,
    );
    const x = side * 24;
    box(x, 6.55, 10, 12, 14.7, 8, basalt, STONE);
    for (const y of [4.05, 8.31, 12.6, 13.87])
      box(x, y, 10, 12.46, 0.26, 8.5, dress, STONE);
    put(
      new T.CylinderGeometry(0.42, Math.SQRT2, 4.8, 4)
        .rotateY(Math.PI / 4)
        .scale(6.1, 1, 4.14),
      x,
      16.33,
      10,
      roof,
      TILE_ROOF,
    );
    later(() => gallery(w, side * 18, 9.48, (-side * Math.PI) / 2, 2));
    later(() => gallery(w, side * 12, 6, 0, 4));
    later(() => gallery(w, x, 14, 0, 3));
    later(() => gallery(w, side * 30, -4, (side * Math.PI) / 2, 11));
    for (const u of [19, 29]) later(() => turret(w, side * u, 14));
    later(() => gallery(w, 15 * side, -22, Math.PI, 10));
  }
  later(() => entrance(w));
  later(() => crown(w));
}

// Sweep ballast and rail heads through the same frames so there are no
// splits at the joints on the approach curve.
function track(w: Workshop, i: number) {
  const { put, box, fine } = w;
  function frame(u: number) {
    const angle = Math.atan((trackAt(i, u - 1) - trackAt(i, u + 1)) / 2);
    return {
      u,
      v: trackAt(i, u),
      s: Math.sin(angle),
      c: Math.cos(angle),
      angle,
    };
  }
  const parts = Math.round((bend - end) / 5);
  const frames = Array.from({ length: parts + 1 }, (_, j) =>
    frame(end + (j * (bend - end)) / parts),
  );
  frames.push(frame(-33));
  function strip(
    left: number,
    right: number,
    top: number,
    bottom: number,
    tone: number,
    finish = 0,
  ) {
    const p: number[] = [];
    for (const { u, v, c, s } of frames)
      p.push(
        u + s * left,
        top,
        v + c * left,
        u + s * right,
        bottom,
        v + c * right,
      );
    const g = new T.PlaneGeometry(1, 1, 1, frames.length - 1);
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    put(g, 0, 0, 0, tone, finish);
  }
  strip(1.98, -1.98, 0.023, 0.023, 0x776e64, BALLAST);
  for (const side of [-1, 1]) {
    const rail = (side * GAUGE) / 2;
    strip(rail + 0.048, rail - 0.048, 0.17, 0.17, 0xb7b2a9);
    if (fine) {
      strip(rail + 0.048, rail + 0.048, 0.03, 0.17, 0x6b4935);
      strip(rail - 0.048, rail - 0.048, 0.17, 0.03, 0x6b4935);
    }
    box(-34, 0.49, trackAt(i, -34) + side * 0.84, 0.32, 1, 0.23, iron);
  }
  // Only here: at the other end the line runs on (rail-net.ts).
  box(-34, 1, trackAt(i, -34), 0.32, 0.34, 2.42, red);
  if (!fine) return;
  for (let from = end; from < -33; from += 28)
    w.later(() => {
      for (let u = from; u < Math.min(from + 28, -33) - 0.01; u += 0.8) {
        const f = frame(u);
        box(u, 0.064, f.v, 0.24, 0.088, 2.63, 0x584940, 0, f.angle);
      }
    });
}

function island(w: Workshop, v: number) {
  const { box, fine, put } = w,
    { bar, board } = props(w);
  const length = platformEnd - ramp - platformStart,
    mid = platformStart + length / 2;
  box(mid, platformTop / 2, v, length, platformTop, 8, 0xb5a596, PAVING);
  const profile = new T.Shape()
    .moveTo(0, 0)
    .lineTo(0, platformTop)
    .lineTo(ramp, 0)
    .closePath();
  put(
    new T.ExtrudeGeometry(profile, { depth: 8, bevelEnabled: false }),
    platformEnd - ramp,
    0,
    v - 4,
    0xb5a596,
    PAVING,
  );
  for (const side of [-1, 1]) {
    box(
      mid,
      platformTop + 0.01,
      v + side * 3.52,
      length,
      0.018,
      0.18,
      0xf7cc60,
    );
    put(
      new T.BoxGeometry(94, 0.18, 5.26).rotateX(side * 0.25),
      -82,
      6.69,
      v + side * 2.5,
      0x799398,
      tin,
    );
    box(-82, 6.04, v + side * 5, 94, 0.33, 0.18, steel);
  }
  for (const u of posts) {
    box(u, 3.76, v, 0.34, 5.7, 0.34, steel);
    box(u, 6.02, v, 0.19, 0.23, 9.95, steel);
    if (fine)
      for (const side of [-1, 1]) {
        bar([u, 4.4, v], [u, 6, v + side * 3.6], 0.13, steel);
        box(u, 5.84, v + side * 3, 0.17, 0.09, 1.19, cream, LAMP);
      }
  }
  for (const u of [-45, -93])
    for (const side of [-1, 1]) {
      box(u, 6.2, v + side * 1.31, 0.075, 1.91, 0.075, iron);
      board(
        v > 0 ? 21 : 22,
        u + side * 0.12,
        4.83,
        v,
        3.24,
        (side * Math.PI) / 2,
      );
    }
}

function forecourt(w: Workshop) {
  const { box, put, fine } = w,
    { bar, board } = props(w);
  put(
    new T.BoxGeometry(88, 0.16, 5.2).rotateX(0.09),
    -76,
    4.52,
    21,
    0x5b777e,
    tin,
  );
  box(0, -0.069, 16, 63, 0.18, 23.8, 0xb7a58e, PAVING);
  box(-76, -0.07, 21, 88, 0.18, 5.6, 0x988978, PAVING);
  box(-76, 4.28, 23.58, 88, 0.38, 0.19, 0x214567);
  for (const u of porch) {
    box(u, 2.19, 21, 0.32, 4.47, 0.32, steel);
    if (fine)
      for (const side of [-1, 1])
        bar([u, 2.95, 21], [u, 4.42, 21 + side * 2.21], 0.105, steel);
  }
  for (const u of [-48, -96]) board(23, u, 4.03, 23.74, 3.95);
  // Kerbside loading bays, leaving a lane through to the flyover.
  for (let i = 0; i <= bays.count; i++) {
    const u = bays.first + i * bays.pitch;
    box(u, 0.021, bays.v, 0.11, 0.018, 2.9, cream);
    if (i < bays.count)
      box(
        u + bays.pitch / 2,
        0.021,
        bays.v - 1.45,
        bays.pitch - 0.14,
        0.018,
        0.11,
        brass,
      );
  }
  for (const u of [-112, -88, -56, -14, 14]) {
    const v = Math.abs(u) === 14 ? 12 : 21;
    for (const side of [-1, 1])
      box(u + side * 1.38, 0.23, v, 0.24, 0.52, 0.57, basalt, STONE);
    box(u, 0.5, v, 3.5, 0.13, 0.65, 0xab7344);
    box(u, 0.78, v - 0.27, 3.5, 0.34, 0.1, 0xa2643b);
  }
}

function overhead(w: Workshop) {
  const { box, fine } = w,
    { bar } = props(w);
  for (const { u, west, east } of portals)
    w.later(() => {
      for (const v of [west, east]) {
        box(u, 3.66, v, 0.23, 7.46, 0.23, steel);
        box(u, 0.38, v, 0.55, 0.8, 0.55, 0x8d8171, STONE);
      }
      for (const y of [6.55, 7.25])
        box(u, y, (west + east) / 2, 0.21, 0.15, west - east + 0.45, steel);
      if (!fine) return;
      for (let v = east; v < west; v += 2)
        bar([u, 6.55, v], [u, 7.25, Math.min(v + 2, west)], 0.08, steel);
      for (const i of lines.keys())
        box(u, 6.06, trackAt(i, u), 0.092, 1.08, 0.092, iron);
    });
  if (fine)
    for (const i of lines.keys())
      w.later(() => {
        for (let u = end; u < bend; u += 5)
          bar(
            [u, 5.54, trackAt(i, u)],
            [u + 5, 5.54, trackAt(i, u + 5)],
            0.039,
            iron,
          );
      });
}

export function terminus(w: Workshop) {
  overhead(w);
  hall(w);
  w.later(() => forecourt(w));
  for (const { u, v, stripe } of trains)
    w.later(() => localTrain(w, u, v, 0.17, stripe));
  for (const v of islands) w.later(() => island(w, v));
  lines.forEach((_, i) => w.later(() => track(w, i)));
}
