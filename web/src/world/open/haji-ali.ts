import * as T from "three";
import { seaWalls } from "./causeway.ts";
import { GOLD, LAMP, PAVING, STONE, type Workshop } from "./heritage.ts";
import { CAUSEWAY, MINARET } from "./landmarks.ts";

const marble = 0xf7f4ed,
  shadow = 0xbcb7a9,
  jade = 0x1b665a,
  brass = 0xe7a944,
  teak = 0x7a4026;
const SCREEN = 5,
  COURT = 71;

// Cut stone lattice over green glass. Project along each wall, and wrap
// the balcony and dome drum screens around their own axes.
export const marbleColour = `
    if(finish==${SCREEN}.){
      vec2 q=p;
      if(abs(vFace.y)<.9 && (vLocal.x>10. || vLocal.y>7.7)){
        float turns=atan(vFace.x,vFace.z)/6.2831853;
        q.x=turns*(vLocal.x>10.?31.:86.)/2.55;
      }
      q*=2.55;
      float aa=max(.008,.5*max(fwidth(q.x),fwidth(q.y)));
      vec2 cell=abs(fract(q)-.5);
      float square=max(cell.x,cell.y);
      float diamond=(cell.x+cell.y)*.7071;
      float rib=min(abs(square-.34),abs(diamond-.34));
      float stone=1.-smoothstep(.031-aa,.031+aa,rib);
      stone=mix(stone,.29,smoothstep(.08,.38,aa));
      paint=mix(paint,vec3(.86,.79,.61),stone);
    }else if(finish==${COURT}.){
      vec2 q=vLocal.xz*1.25;
      float aa=max(.002,.5*max(fwidth(q.x),fwidth(q.y)));
      vec2 tile=abs(fract(q+.5)-.5);
      float joint=min(tile.x,tile.y);
      float line=1.-smoothstep(.009-aa,.009+aa,joint);
      float inset=1.-smoothstep(.135-aa,.135+aa,tile.x+tile.y);
      float vein=oNoise(q*.75+patina);
      paint*=.88+.1*oHash(floor(q))+.12*vein;
      paint*=1.-(.34*line+.71*inset)*(1.-smoothstep(.055,.28,aa));
      // Paired borders follow the path from the break in the sea wall.
      float u=abs(vLocal.x);
      float trim=min(abs(u-1.6),abs(u-2.4));
      float edge=1.-smoothstep(.04-aa,.04+aa,trim);
      vec2 motif=abs(vec2(u-2.,(fract(q.y)-.5)*.8));
      float star=min(max(motif.x,motif.y),.7071*(motif.x+motif.y));
      float inlay=1.-smoothstep(.2-aa,.2+aa,star);
      float path=smoothstep(6.,6.5,vLocal.z)*(1.-smoothstep(.12,.45,aa));
      paint=mix(paint,vec3(.046,.112,.105),path*max(edge,inlay));
    }
`;

// Brass cage around eight panes of amber glass.
function lantern({ ring, box }: Workshop, x: number, y: number, z: number) {
  ring(x, y, z, 0.16, 0.44, 0xffba64, 0.16, LAMP, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    box(
      x + 0.16 * Math.sin(a),
      y + 0.22,
      z + 0.16 * Math.cos(a),
      0.025,
      0.44,
      0.025,
      brass,
      GOLD,
      a,
    );
  }
  for (const h of [0, 0.42])
    ring(x, y + h, z, 0.19, 0.04, brass, 0.19, GOLD, 8);
}

function court(w: Workshop) {
  const { box, put, ring, fine } = w;
  const { start, end, width, rise } = CAUSEWAY;
  // End the seawall below the paving. Two tops at y=0 let the darker
  // foundation win the depth test across whole triangles of the court.
  box(0, -2.13, 0, 40, 3.74, 36, 0x8d8270, STONE);
  box(0, -0.13, 0, 40.1, 0.26, 36, marble, COURT);
  const angle = Math.atan2(rise, end - start);
  const slope = (
    x: number,
    y: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    finish = 0,
  ) =>
    put(
      new T.BoxGeometry(w, h, d).rotateX(-angle),
      x,
      y + rise / 2,
      (start + end) / 2,
      colour,
      finish,
    );
  const len = Math.hypot(end - start, rise);
  slope(0, -2.15, width, 4, len + 0.14, 0x8b8175);
  slope(0, -0.105, width, 0.21, len, 0xb7a388, PAVING);
  seaWalls(w);
  for (const side of [-1, 1]) {
    box(side * 19.81, 0.31, 0, 0.42, 0.62, 36, marble, STONE);
    box(side * 11.45, 0.31, 17.79, 17.1, 0.62, 0.42, marble, STONE);
    box(side * 19.81, 0.66, 0, 0.48, 0.1, 36, shadow);
    box(side * 11.45, 0.66, 17.79, 17.1, 0.1, 0.48, shadow);
    if (!fine) continue;
    for (let i = 0; i <= 4; i++) {
      const x = side * (3.08 + 4.18 * i);
      box(x, 0.48, 17.79, 0.53, 0.96, 0.54, marble);
      box(x, 0.95, 17.79, 0.61, 0.13, 0.62, shadow);
      if (i === 0 || i === 4) {
        ring(x, 1.01, 17.79, 0.21, 0.14, brass, 0.14, GOLD, 8);
        lantern(w, x, 1.15, 17.79);
        ring(x, 1.61, 17.79, 0.25, 0.21, jade, 0.04, 0, 8);
        ring(x, 1.82, 17.79, 0.05, 0.12, brass, 0, GOLD, 8);
      }
    }
  }
  box(0, 0.31, -17.79, 39.2, 0.62, 0.42, marble, STONE);
  box(0, 0.66, -17.79, 39.2, 0.1, 0.48, shadow);
}

// A cusped opening cut through the wall, then a narrow raised moulding
// following the same curve. Reuse the two profiles across each elevation.
function arch(door: boolean, fine: boolean) {
  const spring = door ? 3.9 : 2.68;
  const width = door ? 1.29 : 1.17;
  const rise = door ? 2.13 : 1.77;
  function outline(extra: number) {
    const half = [new T.Vector2(1, 0)];
    const lobes = fine ? 5 : 1;
    for (let i = 0; i < lobes; i++) {
      for (let j = 1; j <= 4; j++) {
        const t = (i + j / 4) / lobes;
        const r = 1 + (fine ? 0.045 * Math.sin((Math.PI * j) / 4) : 0);
        half.push(
          new T.Vector2(
            r * Math.cos((t * Math.PI) / 2),
            r * Math.sin((t * Math.PI) / 2) * (0.8 + 0.2 * t),
          ),
        );
      }
    }
    const curve = [
      ...half,
      ...half
        .slice(0, -1)
        .reverse()
        .map(({ x, y }) => new T.Vector2(-x, y)),
    ];
    const a = width + extra;
    return [
      new T.Vector2(a, 0),
      ...curve.map(
        ({ x, y }) => new T.Vector2(a * x, spring + (rise + extra) * y),
      ),
      new T.Vector2(-a, 0),
    ];
  }
  const points = outline(0);
  const top = door ? 7.35 : 5.7;
  const wall = new T.Shape([
    ...points,
    new T.Vector2(-1.61, 0),
    new T.Vector2(-1.61, top),
    new T.Vector2(1.61, top),
    new T.Vector2(1.61, 0),
  ]);
  const trim = new T.Shape([...points, ...outline(0.17).reverse()]);
  return {
    wall: new T.ExtrudeGeometry(wall, {
      depth: door ? 0.84 : 0.58,
      bevelEnabled: false,
    }),
    trim: new T.ExtrudeGeometry(trim, { depth: 0.115, bevelEnabled: false }),
  };
}

function elevation(w: Workshop, turn: number, count: number) {
  const { box, put, fine } = w;
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const front = turn === 0;
  const depth = count === 5 ? 6.99 : 8.49;
  const block = (
    u: number,
    y: number,
    d: number,
    width: number,
    h: number,
    l: number,
    paint: number,
    finish = 0,
  ) =>
    box(
      u * c + (depth + d) * s,
      y,
      -1 - u * s + (depth + d) * c,
      width,
      h,
      l,
      paint,
      finish,
      turn,
    );
  const bay = arch(false, fine);
  bay.wall.rotateY(turn);
  bay.trim.rotateY(turn);
  for (let i = 0; i < count; i++) {
    const u = (i - (count - 1) / 2) * 3.22;
    const door = front && u === 0;
    const y = door ? 0.02 : 0.98;
    const { wall, trim } = door ? arch(true, fine) : bay;
    const d = door ? 0.84 : 0.58;
    put(wall, u * c + depth * s, y, -1 - u * s + depth * c, marble, STONE);
    if (fine)
      put(
        trim,
        u * c + (depth + d - 0.01) * s,
        y,
        -1 - u * s + (depth + d - 0.01) * c,
        door ? brass : shadow,
      );
    const height = door ? 6.14 : 4.65;
    block(u, y + height / 2, 0.04, 2.92, height, 0.05, jade, SCREEN);
    if (!door) {
      block(u, 0.49, 0.29, 3.22, 0.98, 0.58, marble, STONE);
      block(u, 0.93, 0.48, 3.14, 0.16, 0.55, marble);
      block(u, 0.22, 0.42, 3.22, 0.38, 0.54, shadow);
    }
    if (!fine) continue;
    if (!door) {
      for (const h of [1.13, 3.6])
        block(u, h, 0.12, 2.42, 0.095, 0.1, brass, GOLD);
      block(u, 2.37, 0.13, 0.1, 2.46, 0.12, marble);
      block(u, 2.39, 0.12, 2.42, 0.08, 0.1, marble);
    }
    for (const sign of [-1, 1]) {
      const a = u + sign * 1.477;
      block(a, 3.42, d, 0.17, 6.28, 0.25, marble);
      for (const h of [0.5, 3.67, 6.27])
        block(a, h, d, 0.24, 0.18, 0.29, shadow);
    }
  }
  const span = count * 3.22;
  block(0, 6.57, 0.47, span, 0.29, 0.63, shadow);
  block(0, 6.78, 0.45, span, 0.18, 0.91, marble);
  block(0, 7.13, 0.38, span, 0.54, 0.42, jade, SCREEN);
  block(0, 7.48, 0.42, span, 0.17, 0.64, marble);
  for (let j = 0; j <= count * 2; j++)
    block((j - count) * 1.61, 7.19, 0.57, 0.19, 0.8, 0.22, marble);
  if (fine)
    for (let j = 0; j < count * 5; j++)
      block(
        (j + 0.5 - count * 2.5) * 0.644,
        6.31,
        0.63,
        0.29,
        0.21,
        0.35,
        marble,
      );
}

// Closed double doors sit behind the deep entrance arch, with a screened
// fanlight above. Keep the threshold inside the solid landmark footprint.
function entrance(w: Workshop) {
  const { box, put, ring, fine } = w;
  box(0, 0.08, 6.4, 2.89, 0.16, 0.76, shadow);
  box(0, 1.92, 6.12, 2.62, 3.64, 0.12, 0x3e281e);
  box(0, 3.83, 6.2, 2.66, 0.21, 0.26, teak);
  box(0, 3.96, 6.21, 2.64, 0.056, 0.28, brass, GOLD);
  box(0, 7.26, 6.78, 3.56, 0.86, 0.33, marble);
  box(0, 7.3, 6.96, 3.13, 0.48, 0.06, jade, SCREEN);
  box(0, 7.77, 6.68, 3.78, 0.22, 0.93, shadow);
  box(0, 7.94, 6.69, 3.94, 0.14, 1.02, marble);
  if (!fine) return;
  for (const side of [-1, 1]) {
    const x = 0.63 * side;
    box(x, 1.95, 6.19, 1.21, 3.49, 0.1, teak);
    for (const y of [0.83, 1.94, 3.05]) {
      box(x, y, 6.25, 0.98, 0.94, 0.057, 0x4e2c20);
      box(x, y, 6.29, 0.81, 0.78, 0.051, 0x985638);
      put(
        new T.BoxGeometry(0.46, 0.46, 0.05).rotateZ(Math.PI / 4),
        x,
        y,
        6.33,
        teak,
      );
      put(new T.CircleGeometry(0.081, 8), x, y, 6.36, brass, GOLD);
    }
    for (const y of [0.34, 1.39, 2.5, 3.57])
      box(x, y, 6.26, 1.18, 0.063, 0.059, brass, GOLD);
    box(0.08 * side, 1.95, 6.26, 0.048, 3.48, 0.04, brass, GOLD);
    box(side * 0.26, 1.73, 6.34, 0.068, 0.068, 0.13, brass, GOLD);
    put(
      new T.TorusGeometry(0.091, 0.023, 5, 12),
      side * 0.26,
      1.64,
      6.37,
      brass,
      GOLD,
    );
    const edge = 1.68 * side;
    box(edge, 3.77, 6.78, 0.26, 7.54, 0.34, marble);
    for (const y of [0.29, 4, 6.5, 7.58])
      box(edge, y, 6.8, 0.4, 0.22, 0.44, shadow);
    ring(edge, 8, 6.68, 0.2, 0.43, marble, 0.15, 0, 8);
    ring(edge, 8.43, 6.68, 0.16, 0.48, brass, 0, GOLD, 8);
  }
  // Suspended brass lantern in front of the transom.
  ring(0, 5.16, 6.47, 0.023, 0.89, brass, 0.023, GOLD, 6);
  ring(0, 5, 6.47, 0.27, 0.19, brass, 0.04, GOLD, 8);
  lantern(w, 0, 4.56, 6.47);
  ring(0, 4.38, 6.47, 0.028, 0.18, brass, 0.21, GOLD, 8);
}

function dome(w: Workshop, x: number, y: number, z: number, r: number) {
  const { put, ring, fine } = w;
  const main = r > 2;
  const segments = main ? (fine ? 96 : 32) : fine ? 20 : 12;
  const profile = [
    [0.83, 0],
    [0.84, 0.11],
    [0.915, 0.23],
    [0.978, 0.41],
    [1, 0.58],
    [0.984, 0.75],
    [0.93, 0.92],
    [0.836, 1.07],
    [0.698, 1.2],
    [0.515, 1.3],
    [0.32, 1.38],
    [0.17, 1.46],
    [0.09, 1.53],
    [0, 1.58],
  ];
  const shell = new T.LatheGeometry(
    profile.map(([u, v]) => new T.Vector2(u * r, v * r)),
    segments,
  );
  if (main && fine) {
    // Shallow flutes die out at the rim. Keep the seam normals continuous.
    const { position, normal } = shell.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = position.getY(i) / (1.58 * r);
      const scale =
        1 +
        0.013 *
          Math.cos((Math.floor(i / profile.length) * Math.PI) / 2) *
          Math.sin(t * Math.PI);
      position.setXYZ(
        i,
        position.getX(i) * scale,
        position.getY(i),
        position.getZ(i) * scale,
      );
    }
    shell.computeVertexNormals();
    for (let i = 0; i < profile.length; i++) {
      const k = segments * profile.length + i;
      const n = new T.Vector3()
        .fromBufferAttribute(normal, i)
        .add(new T.Vector3().fromBufferAttribute(normal, k))
        .normalize();
      for (const j of [i, k]) normal.setXYZ(j, n.x, n.y, n.z);
    }
  }
  put(shell, x, y, z, marble);
  const sides = main ? 48 : 16;
  ring(x, y, z, 0.93 * r, 0.095 * r, shadow, 0.9 * r, 0, sides);
  ring(x, y + 0.09 * r, z, 0.93 * r, 0.044 * r, marble, 0.93 * r, 0, sides);
  ring(x, y + 1.413 * r, z, 0.27 * r, 0.105 * r, brass, 0.087 * r, GOLD, sides);
  ring(x, y + 1.51 * r, z, 0.052 * r, 0.56 * r, brass, 0.006 * r, GOLD, 12);
  if (fine) {
    for (const h of [1.63, 1.81]) {
      const bead = (2.08 - h) * r * 0.22;
      put(new T.SphereGeometry(bead, 12, 6), x, y + h * r, z, brass, GOLD);
    }
  }
}

function turret(w: Workshop, x: number, z: number) {
  const { ring } = w;
  ring(x, 0, z, 0.95, 7.41, marble, 0.78, 0, 8);
  for (const h of [0.23, 1, 6.44, 7.36])
    ring(x, h, z, 0.99, 0.23, shadow, 0.99, 0, 8);
  ring(x, 7.59, z, 1.05, 0.18, marble, 1.05, 0, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ring(
      x + 0.74 * Math.sin(a),
      7.77,
      z + 0.74 * Math.cos(a),
      0.095,
      1.1,
      marble,
      0.087,
      0,
      6,
    );
  }
  ring(x, 8.84, z, 1.05, 0.18, marble, 1.05, 0, 8);
  ring(x, 9.02, z, 0.92, 0.12, jade, 0.92, 0, 16);
  dome(w, x, 9.12, z, 0.98);
}

function minaret(w: Workshop) {
  const { ring, box, fine } = w;
  const { x, z, speaker } = MINARET;
  ring(x, 0, z, 1.96, 21, marble, 1.13, STONE, 16);
  ring(x, 0, z, 2.06, 0.37, shadow, 2.06, 0, 16);
  ring(x, 0.37, z, 2.07, 0.27, marble, 1.93, 0, 16);
  for (const y of [6, 12, 18, 21]) {
    const r = 2.56 - y * 0.032;
    ring(x, y - 0.65, z, r * 0.69, 0.65, shadow, r, 0, 24);
    ring(x, y, z, r, 0.23, marble, r, 0, 24);
    ring(x, y + 0.23, z, r - 0.08, 0.53, jade, r - 0.08, SCREEN, 24);
    ring(x, y + 0.76, z, r, 0.11, marble, r, 0, 24);
    if (fine)
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        box(
          x + (r - 0.08) * Math.sin(a),
          y + 0.52,
          z + (r - 0.08) * Math.cos(a),
          0.12,
          0.61,
          0.13,
          marble,
          0,
          a,
        );
      }
  }
  if (fine) {
    // Four horn speakers on the second balcony, tilted down towards the walk.
    const bell = new T.CylinderGeometry(0.26, 0.08, 0.54, 12, 1, true);
    const throat = new T.CircleGeometry(0.21, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2,
        s = Math.sin(a),
        c = Math.cos(a);
      box(x + 2 * s, speaker - 0.23, z + 2 * c, 0.065, 0.54, 0.065, 0x495052);
      w.put(
        bell
          .clone()
          .rotateX(Math.PI / 2 + 0.22)
          .rotateY(a),
        x + 2 * s,
        speaker,
        z + 2 * c,
        0xb9b6a8,
      );
      w.put(
        throat.clone().rotateX(0.22).rotateY(a),
        x + 2.14 * s,
        speaker - 0.031,
        z + 2.14 * c,
        0x373c3e,
      );
    }
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ring(
      x + Math.sin(a) * 1.19,
      21,
      z + Math.cos(a) * 1.19,
      0.125,
      2.98,
      marble,
      0.125,
      0,
      6,
    );
  }
  ring(x, 23.9, z, 1.64, 0.24, marble, 1.64, 0, 16);
  dome(w, x, 24.1, z, 1.53);
}

export function hajiAli(w: Workshop) {
  court(w);
  w.box(0, 3.43, -1, 17, 6.86, 14, marble);
  for (let i = 0; i < 4; i++)
    w.later(() => elevation(w, (i * Math.PI) / 2, i % 2 ? 4 : 5));
  w.later(() => entrance(w));
  w.later(() => {
    w.ring(0, 6.86, -1, 5.32, 1.96, marble);
    w.ring(0, 7.72, -1, 5.36, 0.78, jade, 5.36, SCREEN);
    w.ring(0, 8.5, -1, 5.46, 0.25, marble);
    dome(w, 0, 8.74, -1, 5.32);
  });
  for (const side of [-1, 1])
    for (const z of [-8, 6]) w.later(() => turret(w, side * 8.48, z));
  w.later(() => minaret(w));
}
