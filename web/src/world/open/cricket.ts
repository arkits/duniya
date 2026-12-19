// One vertex-coloured landmark per ground. The city map and collision use
// the same gate angles and outfield radii as the stands here.
import * as T from "three";
import type { Cricket } from "../../types/open-world.ts";
import { back, bays, front, outfield, step, wicket } from "./cricket-layout.ts";
import { GLASS, LAMP, PAVING, type Workshop } from "./heritage.ts";

const chalk = 0xfff9da,
  steel = 0x485862,
  concrete = 0xb8b5a6;
const TURF = 68,
  GRASS = 69,
  SEATS = 70;

// Keep the creases and fielding circle on the turf itself, including at
// grazing angles. The two semicircles are centred on the wickets.
export const cricketColour = `
    if(finish==${SEATS}.){
      // Gaps between the moulded seat backs, fading to solid colour at distance.
      float row=atan(vLocal.x,vLocal.z)*135.;
      float seam=abs(fract(row)-.5);
      float chair=oHash(vec2(floor(row),floor(vLocal.y*2.4)));
      paint*=(.87+.28*chair)*(1.-.62*smoothstep(.41,.48,seam)*(1.-smoothstep(.24,.9,fwidth(row))));
    }else if(finish==${TURF}. || finish==${GRASS}.){
      vec2 q=abs(vLocal.xz);
      float end=${wicket};
      float pixel=.005+.5*(fwidth(vLocal.x)+fwidth(vLocal.z));
      float wear=oNoise(vLocal.xz*.28)*.6+.4*patina;
      float blades=oHash(floor(vLocal.xz*36.))-.5;
      float stripes=smoothstep(-.07,.07,sin(vLocal.x*.72));
      paint*=.81+.38*wear+.38*blades*(1.-smoothstep(.01,.06,pixel));
      if(finish==${TURF}.){
        paint*=.91+.19*stripes;
        float circle=length(vec2(q.x,max(q.y-end,0.)));
        float dots=abs(fract(atan(q.x,q.y)*28.)-.5);
        paint=mix(paint,vec3(.99,.97,.83),step(dots,.27)*(1.-smoothstep(.12,.14+pixel,abs(circle-27.43)))*min(1.,.12/pixel));
      }else{
        paint=mix(paint,vec3(.48,.31,.135),.65*smoothstep(.6,.84,wear));
      }
      float strip=max(q.x-1.53,q.y-11.85);
      float dust=1.-smoothstep(-.09,.06+pixel,strip+.15*(wear-.5));
      float scuff=1.-smoothstep(.4,1.65,length(vec2(q.x,q.y-end+1.3)));
      paint=mix(paint,vec3(.74,.495,.229)*(.74+.56*wear-.21*scuff),dust);
      float bowling=max(abs(q.y-end),q.x-1.32);
      float popping=max(abs(q.y-end+1.22),q.x-1.83);
      float crease=max(abs(q.x-1.32),abs(q.y-end)-1.22);
      float line=min(min(bowling,popping),crease);
      paint=mix(paint,vec3(1.,.98,.86),(1.-smoothstep(.033-pixel,.033+pixel,line))*min(1.,.068/pixel));
    }
`;

function field(w: Workshop, kind: Cricket) {
  const small = kind === "maidan",
    r = outfield(kind);
  const y = w.fine ? 0.038 : small ? 0.22 : 0.08;
  if (!small)
    w.put(
      new T.RingGeometry(r, 91, 96).rotateX(-Math.PI / 2),
      0,
      y,
      0,
      concrete,
      PAVING,
    );
  w.ring(
    0,
    -0.26,
    0,
    r,
    y + 0.26,
    small ? 0x91a94c : 0x66ac52,
    r,
    small ? GRASS : TURF,
    96,
  );
  w.put(
    new T.RingGeometry(r - 1.28, r - 0.97, 128).rotateX(-Math.PI / 2),
    0,
    y + 0.016,
    0,
    chalk,
  );
  if (!w.fine) return;
  w.put(
    new T.TorusGeometry(r - 1.12, 0.065, 5, 128).rotateX(Math.PI / 2),
    0,
    y + 0.06,
    0,
    chalk,
  );
  for (const side of [-1, 1]) {
    const z = side * wicket;
    for (const x of [-0.1, 0, 0.1]) {
      w.ring(x, y, z, 0.019, 0.71, 0xf4bc65, 0.019, 0, 8);
      w.ring(x, y + 0.48, z, 0.022, 0.13, 0xcc4332, 0.022, 0, 8);
    }
    for (const x of [-0.05, 0.05])
      w.box(x, y + 0.72, z, 0.098, 0.021, 0.021, chalk);
  }
}

function shelter({ box, fine }: Workshop) {
  box(0, 2.77, -37, 8, 0.16, 2.6, 0x377b82);
  box(0, 2.65, -35.74, 8.04, 0.17, 0.1, chalk);
  for (const side of [-1, 1]) {
    box(side * 3.6, 1.3, -37.35, 0.15, 2.8, 0.15, steel);
    box(side * 2.9, 0.2, -37, 0.3, 0.5, 0.59, concrete);
  }
  box(0, 0.47, -37, 7, 0.12, 0.62, 0xb96730);
  if (fine)
    for (let i = -9; i <= 9; i++)
      box(i * 0.41, 2.86, -37, 0.05, 0.04, 2.55, 0x569499);
}

type Vertex = [number, number, number];
const at = (a: number, r: number, y: number): Vertex => [
  Math.sin(a) * r,
  y,
  Math.cos(a) * r,
];

function stand(w: Workshop, i: number, pavilion: boolean) {
  const a = i * step,
    lo = a - step / 2,
    hi = a + step / 2;
  const seats = pavilion ? [0x178e92, 0xe57937] : [0x2979be, 0x49b1da];
  const trim = pavilion ? 0xaa4430 : 0x175090;
  const glass = 0x274356;
  const sheets = new Map<number, number[]>();
  function quad(colour: number, a: Vertex, b: Vertex, c: Vertex, d: Vertex) {
    const vertices = sheets.get(colour) ?? [];
    vertices.push(...a, ...b, ...d, ...a, ...d, ...c);
    sheets.set(colour, vertices);
  }
  function band(
    r: number,
    y: number,
    r2: number,
    y2: number,
    colour: number,
    l = lo,
    h = hi,
  ) {
    quad(colour, at(l, r, y), at(h, r, y), at(l, r2, y2), at(h, r2, y2));
  }
  // Outer facade, hospitality windows and the two tiers.
  band(back, -0.5, back, 7, concrete);
  band(back, 7, back, 10, glass);
  band(back, 10, back, 15, trim);
  band(back, 15, back, 17, chalk);
  band(back, 17, 86, 17, concrete);
  band(86, 17, 86, 15, trim);
  band(76, 10, 76, 7, glass);
  band(front, 2, front, -0.3, i % 3 ? trim : 0xe69b25);
  for (const upper of [false, true]) {
    const base = upper ? 76 : front,
      floor = upper ? 10 : 2,
      colour = seats[(Math.floor(i / 3) + Number(upper)) % 2];
    if (!w.fine) {
      band(base, floor, base + 10, floor + 5, colour);
      continue;
    }
    for (let row = 0; row < 12; row++) {
      const r = base + (row * 10) / 12,
        y = floor + (row * 5) / 12;
      band(r, y, r, y + 5 / 12, colour, lo + 0.014, hi);
      band(r, y + 5 / 12, r + 0.42, y + 5 / 12, colour, lo + 0.014, hi);
      band(
        r + 0.42,
        y + 5 / 12,
        r + 10 / 12,
        y + 5 / 12,
        0x374853,
        lo + 0.014,
        hi,
      );
      band(r, y, r + 10 / 12, y + 5 / 12, concrete, lo, lo + 0.014);
    }
  }
  // Close the sides of each tunnel mouth.
  if (i % 12 === 1 || i % 12 === 11) {
    const edge = i % 12 === 1 ? lo : hi;
    for (const [r, y, r2, y2] of [
      [front, 2, 76, 7],
      [76, 10, 86, 15],
      [86, 17, back, 17],
    ]) {
      quad(
        concrete,
        at(edge, r, -0.3),
        at(edge, r2, -0.3),
        at(edge, r, y),
        at(edge, r2, y2),
      );
    }
  }
  const block = (
    r: number,
    y: number,
    width: number,
    height: number,
    d: number,
    c: number,
  ) => w.box(...at(a, r, y), width, height, d, c, 0, a);
  block(87.9, 8, 0.86, 17, 0.96, chalk);
  if (w.fine) {
    block(87.94, 3.05, 5, 6, 0.32, glass);
    block(87.99, 6.3, 6, 0.3, 2.5, trim);
    block(75.8, 7.44, 9.84, 0.65, 0.35, chalk);
    block(65.96, 2.04, 8.67, 0.16, 0.5, chalk);
  }
  // A short scalloped canopy at BKC, a continuous cantilever at Mahalakshmi.
  if (!pavilion || (i % 24 >= 3 && i % 24 <= 9)) {
    const lip = pavilion ? 71 : 65;
    const height = (k: number) =>
      pavilion
        ? 21 + 2 * Math.sin((k * Math.PI) / 3)
        : 22 + 0.6 * Math.cos(k * Math.PI);
    const left = height(i),
      right = height(i + 1);
    block(87, 18.65, 0.52, 4.46, 0.62, steel);
    quad(
      chalk,
      at(lo, 90, 21),
      at(hi, 90, 21),
      at(lo, lip, left),
      at(hi, lip, right),
    );
    quad(
      trim,
      at(lo, lip, left),
      at(hi, lip, right),
      at(lo, lip, left - 0.74),
      at(hi, lip, right - 0.74),
    );
    band(90, 20.36, 90, 21, trim);
    if (w.fine) {
      // Folded seam along the upper skin and a tapered spar underneath.
      quad(
        concrete,
        at(lo, 90, 21.02),
        at(lo, 90, 21.21),
        at(lo, lip, left + 0.02),
        at(lo, lip, left + 0.21),
      );
      quad(
        steel,
        at(lo, 90, 21),
        at(lo, 90, 19.6),
        at(lo, lip, left),
        at(lo, lip, left - 0.35),
      );
      block(87, 20.1, 11.42, 0.42, 0.5, steel);
    }
  }
  for (const [colour, vertices] of sheets) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute(
      "uv",
      new T.BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2),
    );
    g.computeVertexNormals();
    w.put(
      g,
      0,
      0,
      0,
      colour,
      colour === glass ? GLASS : seats.includes(colour) ? SEATS : 0,
    );
  }
}

function tower(w: Workshop, a: number) {
  const block = (
    u: number,
    y: number,
    r: number,
    width: number,
    height: number,
    depth: number,
    c: number,
    f = 0,
  ) =>
    w.box(
      Math.sin(a) * r + Math.cos(a) * u,
      y,
      Math.cos(a) * r - Math.sin(a) * u,
      width,
      height,
      depth,
      c,
      f,
      a,
    );
  w.ring(...at(a, 86, 15.85), 0.8, 25.15, steel, 0.38, 0, 10);
  block(0, 41, 86, 10.8, 5.3, 0.69, steel);
  if (w.fine) {
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 9; i++)
        block(
          (i - 4) * 1.15,
          41 + (j - 1.5) * 1.2,
          85.6,
          0.92,
          0.92,
          0.26,
          0xfff4ce,
          LAMP,
        );
  } else block(0, 41, 85.62, 10, 4.6, 0.1, 0xfff4ce, LAMP);
}

// An amber score display on the sight screen above the far gate.
function scoreboard({ box }: Workshop, pavilion: boolean) {
  for (const side of [-1, 1]) box(side * 3.6, 9, -68, 0.48, 5, 0.55, steel);
  box(0, 13, -68, 16, 6.8, 0.8, steel);
  box(0, 13, -67.55, 15.4, 6.25, 0.14, 0x0b1b22);
  const amber = 0xffb52c;
  // Seven segments, clockwise from the top with the middle bar last.
  const score = pavilion
    ? ["bc", "abfgcde", "acdfg", "g", "acdefg"]
    : ["bc", "acdfg", "acdefg", "g", "bcfg"];
  const bars = [
    [0, 2],
    [1, 1],
    [1, -1],
    [0, -2],
    [-1, -1],
    [-1, 1],
    [0, 0],
  ];
  score.forEach((digit, i) => {
    for (const letter of digit) {
      const [x, y] = bars[letter.charCodeAt(0) - 97];
      box(
        (i - 2) * 2.95 + x,
        13 + y,
        -67.44,
        x ? 0.22 : 1.84,
        x ? 1.79 : 0.22,
        0.12,
        amber,
        LAMP,
      );
    }
  });
}

export function buildCricket(w: Workshop, kind: Cricket) {
  field(w, kind);
  if (kind === "maidan") return shelter(w);
  scoreboard(w, kind === "pavilion");
  for (const i of bays) w.later(() => stand(w, i, kind === "pavilion"));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    w.box(...at(a, 77, 6.04), 10, 2.08, 22, steel, 0, a);
    w.box(...at(a, 66, 6), 9.2, 0.72, 0.18, 0xf2a432, 0, a);
    tower(w, a + Math.PI / 4);
  }
}
