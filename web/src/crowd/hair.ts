// Haircuts for the crowd: strips of strands combed over the scalp of each
// scan. The scans wear their hair painted on, which looks like a bathing cap
// from up close. Every strip is a dozen locks that thin out towards the tips,
// so that the outline is hair and not the edge of a shell.
import * as T from "three";
import { PIECES as P } from "./crowd-outfits.ts";
import { patchShader } from "../render/patch-shader.ts";

/** One haircut, in the frame of the face (see tailorGarments). */
export interface Haircut {
  /** Worn with any of these. */
  mask: number;
  position: number[];
  /** For gAttr.z and .w of each vertex: how far along, and which lock. */
  strand: number[];
  index: number[];
}

/** Values of gAttr.z: a strip, and the undercoat below the strips. */
const STRIP = 10,
  COAT = 12,
  SPAN = 0.9;
/** The middle of the head, in the frame of the face. */
export const CENTRE = new T.Vector3(-0.004, 0.045, -0.005);
const { smoothstep: smooth, lerp } = T.MathUtils;
const rad = Math.PI / 180;

/** Distance from the middle of the head to the scalp, by direction. */
function measureScalp(points: T.Vector3[]) {
  const COLS = 36,
    ROWS = 19; // every ten degrees
  const table = new Float32Array(COLS * ROWS),
    rays = points.map((p) => {
      const d = p.clone().sub(CENTRE),
        r = d.length();
      return { d: d.divideScalar(r), r };
    });
  const at = new T.Vector3();
  for (let row = 0; row < ROWS; row++)
    for (let col = 0; col < COLS; col++) {
      direction(at, col * 10, row * 10 - 90);
      let sum = 0,
        weight = 1e-9;
      for (const { d, r } of rays) {
        // About 9 degrees of blur, which also smooths the ears away.
        const w = Math.exp((at.dot(d) - 1) * 80);
        if (w < 1e-6) continue;
        sum += w * r;
        weight += w;
      }
      table[row * COLS + col] = sum / weight;
    }
  return (d: T.Vector3) => {
    const u = ((Math.atan2(d.x, d.z) / rad + 360) % 360) / 10,
      v = Math.min(
        ROWS - 1.001,
        Math.asin(T.MathUtils.clamp(d.y, -1, 1)) / rad / 10 + 9,
      );
    const c = Math.floor(u) % COLS,
      n = (c + 1) % COLS,
      r = Math.floor(v),
      s = u - Math.floor(u);
    return lerp(
      lerp(table[r * COLS + c], table[r * COLS + n], s),
      lerp(table[(r + 1) * COLS + c], table[(r + 1) * COLS + n], s),
      v - r,
    );
  };
}
const direction = (out: T.Vector3, azimuth: number, up: number) =>
  out.set(
    Math.sin(azimuth * rad) * Math.cos(up * rad),
    Math.sin(up * rad),
    Math.cos(azimuth * rad) * Math.cos(up * rad),
  );

// Height of the hairline over the eyes, from the brow round to the nape.
const HAIRLINE = {
  men: [
    [0, 0.06],
    [28, 0.063],
    [52, 0.043],
    [64, 0.002],
    [74, -0.012],
    [84, 0.014],
    [108, 0.012],
    [124, -0.03],
    [180, -0.062],
  ],
  women: [
    [0, 0.074],
    [12, 0.069],
    [34, 0.051],
    [55, 0.024],
    [72, -0.004],
    [84, 0.012],
    [106, 0.004],
    [124, -0.034],
    [180, -0.058],
  ],
};
function hairline(female: boolean, azimuth: number) {
  const list = HAIRLINE[female ? "women" : "men"],
    a = Math.abs(azimuth);
  let i = 1;
  while (i < list.length - 1 && list[i][0] < a) i++;
  const [[a0, y0], [a1, y1]] = [list[i - 1], list[i]];
  return lerp(y0, y1, smooth(a, a0, a1));
}

/** @param points the head of the scan at rest, in the frame of the face */
export function haircuts(points: T.Vector3[], female: boolean): Haircut[] {
  const scalp = measureScalp(points);
  let state = 90210;
  const rnd = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const either = (spread: number) => (rnd() * 2 - 1) * spread;
  const azimuthOf = (d: T.Vector3) => Math.atan2(d.x, d.z) / rad;

  /** Even steps over the part of the head that grows hair. */
  function roots(count: number) {
    const list: T.Vector3[] = [];
    // The hair covers a bit more than half of the ball.
    const all = Math.round(count * 1.62);
    for (let i = 0; i < all; i++) {
      const y = 1 - (2 * (i + 0.5)) / all,
        a = i * 137.508 * rad + either(0.12);
      const d = new T.Vector3(
        Math.sin(a) * Math.sqrt(1 - y * y),
        y,
        Math.cos(a) * Math.sqrt(1 - y * y),
      );
      const height = CENTRE.y + d.y * scalp(d);
      if (height > hairline(female, azimuthOf(d)) + 0.003) list.push(d);
    }
    return list;
  }

  /** Keeps a lock off the face. `at` becomes its direction from the middle. */
  function clearBrow(p: T.Vector3, at: T.Vector3) {
    const a = azimuthOf(at.copy(p).sub(CENTRE)),
      brow = hairline(female, a) - (female ? -0.013 : 0.01);
    if (Math.abs(a) < 72 && p.y < brow) {
      p.y = brow;
      at.copy(p).sub(CENTRE);
    }
    at.normalize();
  }

  // Close-fitting and dark, so that no skin shows between the strips. All
  // haircuts share the one.
  const COLUMNS = 22;
  function undercoat(): Haircut {
    const out: Haircut = {
      mask: P.part | P.curls | P.crop,
      position: [],
      strand: [],
      index: [],
    };
    const ROWS = 5,
      d = new T.Vector3();
    let lock = 0;
    /** From the crown down to the hairline. */
    const meridian = (azimuth: number) => {
      let low = 80;
      for (; low > -70; low -= 1) {
        direction(d, azimuth, low);
        if (CENTRE.y + d.y * scalp(d) < hairline(female, azimuth)) break;
      }
      return Array.from({ length: ROWS + 1 }, (_, i) => {
        direction(d, azimuth, lerp(86, low, i / ROWS));
        return CENTRE.clone().addScaledVector(d, scalp(d) + 0.0025);
      });
    };
    const edges = Array.from({ length: COLUMNS + 1 }, (_, c) => {
      const a = (c / COLUMNS) * 360 - 180;
      return meridian(a > 180 ? a - 360 : a);
    });
    for (let c = 0; c < COLUMNS; c++) {
      const first = out.position.length / 3;
      lock++;
      for (let i = 0; i <= ROWS; i++) {
        for (const e of [0, 1]) {
          out.position.push(...edges[c + e][i].toArray());
          // Hair combed sideways leaves no fringe of short ends.
          const t = (i / ROWS) * (female ? 0.94 : 1);
          out.strand.push(COAT + SPAN * t, 1 + lock + 0.02 + 0.96 * e);
        }
        if (i) {
          const b = first + i * 2;
          out.index.push(b - 2, b, b - 1, b - 1, b, b + 1);
        }
      }
    }
    return out;
  }

  function cut(mask: number, comb: (add: Comb) => void): Haircut {
    const out: Haircut = { mask, position: [], strand: [], index: [] };
    let lock = COLUMNS;
    const strip = (
      path: T.Vector3[],
      width: number,
      { coat = false, roll = 0, taper = 0.25 } = {},
    ) => {
      const first = out.position.length / 3,
        ahead = new T.Vector3(),
        side = new T.Vector3(),
        out_ = new T.Vector3();
      lock = (lock + 1) % 200;
      for (const [i, p] of path.entries()) {
        const t = i / (path.length - 1);
        ahead
          .copy(path[Math.min(i + 1, path.length - 1)])
          .sub(path[Math.max(i - 1, 0)]);
        out_.copy(p).sub(CENTRE).normalize();
        side.crossVectors(ahead, out_).normalize();
        side.addScaledVector(out_, roll).normalize();
        const half = (width / 2) * (1 - taper * t);
        for (const e of [-1, 1]) {
          out.position.push(
            p.x + side.x * half * e,
            p.y + side.y * half * e,
            p.z + side.z * half * e,
          );
          out.strand.push(
            (coat ? COAT : STRIP) + SPAN * t,
            1 + lock + 0.5 + 0.48 * e,
          );
        }
        if (i) {
          const b = first + i * 2;
          out.index.push(b - 2, b - 1, b, b - 1, b + 1, b);
        }
      }
    };
    /** Follow the comb from a root over the scalp. */
    const grow: Comb = (
      d,
      { flow, length, lift, width, steps = 4, ...more },
    ) => {
      const path: T.Vector3[] = [],
        at = d.clone(),
        p = new T.Vector3(),
        f = new T.Vector3();
      p.copy(CENTRE).addScaledVector(at, scalp(at) + 0.002);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        path.push(p.clone());
        if (i === steps) break;
        flow(f, p, t);
        f.addScaledVector(at, -f.dot(at)).normalize();
        p.addScaledVector(f, length / steps);
        clearBrow(p, at);
        // It lies flat again over the ears.
        const flat = 0.35 + 0.65 * smooth(p.y, 0.01, 0.075);
        p.copy(CENTRE).addScaledVector(
          at,
          scalp(at) + 0.002 + flat * lift((i + 1) / steps),
        );
      }
      strip(path, width, more);
    };
    grow.strip = strip;
    comb(grow);
    return out;
  }
  return [undercoat(), ...(female ? women() : men())];

  function men() {
    // Low on the sides and at the back everything is clipped short.
    const sides = (d: T.Vector3) => 1 - smooth(d.y, 0.2, 0.62);
    const down = (f: T.Vector3) => f.set(0, -1, -0.45);
    return [
      cut(P.part, (grow) => {
        for (const d of roots(92)) {
          const low = sides(d),
            line = d.x > 0.3 + 0.12 * d.z,
            front = smooth(d.z, 0.1, 0.8) * (1 - low),
            swirl = either(0.22);
          grow(d, {
            flow: (f, p) => {
              f.set(line ? 1 : -1, 0, -0.75 + swirl);
              if (low > 0) f.lerp(down(new T.Vector3()), low);
              // Below the temples it all hangs.
              f.y -= smooth(-p.y, -0.1, -0.03);
            },
            length: lerp(0.078, 0.034, low) * (0.85 + 0.3 * rnd()),
            lift: (t) =>
              lerp(0.008 + 0.012 * front, 0.0025, low) *
              Math.sin(Math.min(1, 0.25 + t * 0.95) * 2.4),
            width: lerp(0.03, 0.024, low),
            roll: either(0.16),
          });
        }
      }),
      cut(P.crop, (grow) => {
        for (const d of roots(92)) {
          const low = sides(d),
            front = smooth(d.z, 0, 0.8) * (1 - low),
            sway = either(0.45);
          grow(d, {
            flow: (f, p) => {
              f.set(sway + 0.2, 0, -1);
              if (low > 0) f.lerp(down(new T.Vector3()), low);
              f.y -= smooth(-p.y, -0.1, -0.03);
            },
            length: lerp(0.052, 0.03, low) * (0.75 + 0.5 * rnd()),
            lift: (t) => lerp(0.006 + 0.011 * front, 0.0022, low) * t ** 0.6,
            width: lerp(0.026, 0.023, low),
            roll: either(0.3),
          });
        }
      }),
      cut(P.curls, (grow) => {
        for (const d of roots(104)) {
          const low = 0.75 * sides(d),
            turn = rnd() * 6.3,
            bend = either(2.6);
          grow(d, {
            flow: (f, p, t) => {
              const a = turn + bend * t;
              f.set(Math.cos(a), -0.3 - 0.8 * low, Math.sin(a) - 0.1);
            },
            length: lerp(0.05, 0.03, low) * (0.8 + 0.4 * rnd()),
            lift: (t) =>
              (lerp(0.02, 0.008, low) + either(0.004)) *
              Math.sin(0.5 + 1.9 * t),
            width: 0.026,
            roll: either(0.7),
          });
        }
      }),
    ];
  }

  function women() {
    const knot = new T.Vector3(0, -0.034, -0.105);
    /** From the parting over the ears to the knot at the back. */
    const gathered = (grow: Comb, loose: number) => {
      for (const d of roots(76)) {
        const s = Math.sign(d.x || 1),
          stray = either(0.12 + loose * 0.3);
        const start = new T.Vector3()
          .copy(CENTRE)
          .addScaledVector(d, scalp(d))
          .distanceTo(knot);
        grow(d, {
          flow: (f, p, t) => {
            const near =
              smooth(p.z, -0.03, 0.09) *
              (1 - smooth(Math.abs(p.x), 0.02, 0.085));
            f.copy(knot).sub(p).normalize();
            f.x += s * (1.5 * near + stray * (1 - t));
          },
          length: Math.min(0.15, start * 1.05),
          lift: (t) =>
            (0.004 + loose * 0.011) * Math.sin(Math.min(1, t * 1.1) * Math.PI) +
            0.0015,
          width: 0.032,
          steps: 5,
          roll: either(0.08 + loose * 0.3),
          taper: 0.35,
        });
      }
      // The knot is wound round itself.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2,
          r = 0.017 + 0.012 * (i % 3) * 0.5,
          path: T.Vector3[] = [];
        for (let k = 0; k <= 4; k++) {
          const b = a + k * 0.42;
          const p = knot
            .clone()
            .add(new T.Vector3(r * Math.cos(b), r * Math.sin(b), -0.03));
          const e = p.sub(CENTRE).normalize();
          path.push(CENTRE.clone().addScaledVector(e, scalp(e) + 0.005));
        }
        grow.strip(path, 0.019, { taper: 0.1, roll: either(0.2) });
      }
    };
    return [
      cut(P.part, (grow) => gathered(grow, 0)),
      cut(P.curls, (grow) => {
        gathered(grow, 1);
        // Loose ends that have come out at the temples.
        for (const s of [-1, 1])
          for (let i = 0; i < 4; i++) {
            const d = direction(new T.Vector3(), s * (56 + i * 5), 8 - i * 3),
              path: T.Vector3[] = [],
              long = 0.05 + 0.03 * rnd();
            for (let k = 0; k <= 4; k++) {
              const p = CENTRE.clone().addScaledVector(
                d,
                scalp(d) + 0.004 + 0.002 * k,
              );
              p.y -= (long * k) / 4;
              p.x += s * 0.004 * Math.sin(k * 1.7 + i);
              path.push(p);
            }
            grow.strip(path, 0.007, { taper: 0.5 });
          }
      }),
      // Worn open, over the shoulders and down the back.
      cut(P.crop, (grow) => {
        for (const d of roots(84)) {
          const s = Math.sign(d.x || 1),
            long = 0.3 + 0.12 * rnd() + 0.05 * d.y,
            sway = either(0.12),
            steps = 9,
            path: T.Vector3[] = [],
            at = d.clone(),
            p = CENTRE.clone().addScaledVector(at, scalp(at) + 0.002),
            f = new T.Vector3(),
            fall = 0.002 + 0.01 * rnd();
          for (let i = 0; i <= steps; i++) {
            path.push(p.clone());
            if (p.y > -0.035) {
              // From the parting round the back of the ear.
              const ear = smooth(p.z, -0.05, 0.02),
                top = smooth(p.y, 0.04, 0.12) * smooth(p.z, -0.06, 0.02);
              f.set(s * (1.2 * top + sway), -0.6 - 0.7 * (1 - top), -1.4 * ear);
              f.addScaledVector(at, -f.dot(at)).normalize();
              p.addScaledVector(f, long / steps);
              clearBrow(p, at);
              p.copy(CENTRE).addScaledVector(at, scalp(at) + 0.003 + fall);
            } else {
              // Then straight down, clear of the neck and the shoulder blades.
              const back = -0.088 - 0.05 * smooth(-p.y, 0.05, 0.24) - fall;
              p.y -= long / steps;
              p.z = Math.min(lerp(p.z, back, 0.7), back + 0.03);
              p.x = T.MathUtils.clamp(p.x * 1.02 + sway * 0.03, -0.09, 0.09);
            }
          }
          grow.strip(path, 0.036, { roll: either(0.15), taper: 0.2 });
        }
      }),
    ];
  }
}

interface Growth {
  flow: (out: T.Vector3, at: T.Vector3, t: number) => void;
  length: number; // m
  lift: (t: number) => number; // m off the scalp
  width: number; // m
  steps?: number;
  roll?: number;
  taper?: number;
}
interface Comb {
  (root: T.Vector3, growth: Growth): void;
  strip: (
    path: T.Vector3[],
    width: number,
    more?: { coat?: boolean; roll?: number; taper?: number },
  ) => void;
}
const HAIR_PARS = `
vec3 hairAlong=vec3(0.);float hairLock=0.;
float hairHash(vec2 p){return fract(sin(dot(p,vec2(27.17,113.5)))*43758.5453);}
/** u, w: gAttr.z and .w. grey: 0 to 1. Leaves out what lies between locks. */
vec3 hairStrands(float u,float w,float grey,float wavy,float seed){
  bool coat=u>${COAT - 0.5};
  float along=(u-(coat?${COAT}.:${STRIP}.))/${SPAN};
  float id=floor(w),q=fract(w)*11.;
  q+=wavy*(coat?0.:.75)*sin(along*11.+id*2.4);
  float cell=floor(q),h=hairHash(vec2(cell,id)),wide=fwidth(q);
  // Locks end one after the other. The undercoat only frays at its edge.
  float end=coat?mix(.95,1.,h):mix(.66,1.,h);
  float body=1.-smoothstep(end-(coat?.05:.4),end,along);
  float gap=abs(fract(q)-.5)*2.;
  float full=coat?1.25:1.04;
  float cover=mix(1.-smoothstep(body*full-wide*1.2,body*full+.02,gap),smoothstep(0.,.5,body),smoothstep(.5,1.4,wide));
  if(!coat)cover*=smoothstep(-.01,.03,along-.2*hairHash(vec2(id,cell)));
  if(cover<.02+.96*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
  vec3 across=vec3(dFdx(w),dFdy(w),0.);
  hairAlong=normalize(dFdx(-vViewPosition)*across.y-dFdy(-vViewPosition)*across.x+vec3(0.,1.e-9,0.));
  hairLock=coat?.15:.4+.6*h;
  // Black turns white a hair at a time.
  // The columns of the undercoat are far wider than a lock, so they share one shade.
  float white=coat?clamp(grey*1.1-.1,0.,.85):smoothstep(-.12,.12,grey*1.15-.04-hairHash(vec2(cell+17.,id+seed*9.)));
  vec3 dark=mix(vec3(.0105,.0083,.0072),vec3(.026,.0155,.01),h*along*.8);
  vec3 c=mix(dark,vec3(.35,.33,.31),white*.92);
  float round_=1.-.45*gap*gap*(1.-smoothstep(.3,1.,wide));
  return c*(coat?.55:.62+.62*h)*mix(coat?.55:.4,1.,smoothstep(.05,.55,along))*round_;
}
`;

/**
 * Adds hairStrands(), and a highlight across the strands, not round the head.
 * @param hair tells in the vertex shader what is hair
 */
export function lightHair(
  shader: T.WebGLProgramParametersWithUniforms,
  hair = "gAttr.x==7.&&gAttr.z>9.5",
) {
  // Strips lie closer together than the shadow map can tell apart, and would
  // shade each other in patches. Look the sun up from just above the head.
  shader.vertexShader = patchShader(shader.vertexShader, [
    "#include <shadowmap_vertex>",
    `#include <shadowmap_vertex>
    #if defined(USE_SHADOWMAP)&&NUM_SUN_LIGHT_SHADOWS>0
      if(${hair})vSunShadowWorldPosition.xyz+=shadowWorldNormal*.035;
    #endif`,
  ]);
  shader.fragmentShader = patchShader(
    shader.fragmentShader,
    ["#include <common>", "#include <common>\n" + HAIR_PARS],
    [
      "#include <lights_physical_pars_fragment>",
      `#include <lights_physical_pars_fragment>
      void lightLocks(IncidentLight light,vec3 p,vec3 n,vec3 v,vec3 coat,
          PhysicalMaterial surface,inout ReflectedLight result){
        RE_Direct_Physical(light,p,n,v,coat,surface,result);
        if(hairLock>.01){
          vec3 middle=normalize(light.direction+v);
          float lean=dot(hairAlong,middle)+(hairLock-.7)*.22;
          float shine=pow(max(0.,1.-lean*lean),42.);
          result.directSpecular+=light.color*hairLock*saturate(dot(n,light.direction)+.25)*
            (vec3(.026)*shine*shine+vec3(.017,.012,.008)*shine);
        }
      }
      #undef RE_Direct
      #define RE_Direct lightLocks`,
    ],
    [
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
      if(hairLock>.01)roughnessFactor=.82;`,
    ],
  );
}

/**
 * Strips to leave out of simpler shapes, which the simplifier can't join up.
 * The undercoat has the shape of the head by itself.
 * @param every keep one lock in this many
 */
export const thinHair =
  (gAttr: T.BufferAttribute | T.InterleavedBufferAttribute, every = Infinity) =>
  (i: number) =>
    gAttr.getX(i) === 7 &&
    gAttr.getZ(i) >= STRIP &&
    gAttr.getZ(i) < COAT &&
    !!(Math.floor(gAttr.getW(i)) % every);

/**
 * Light the strips by the roundness of the head. By their own flat normals
 * each would catch the sun as a tile.
 * @param middle of the head in this pose
 */
export function roundHair(
  g: T.BufferGeometry,
  middle: T.Vector3,
  gAttr: T.BufferAttribute,
) {
  const { position, normal } = g.attributes,
    n = new T.Vector3(),
    out = new T.Vector3();
  for (let i = 0; i < gAttr.count; i++) {
    if (gAttr.getX(i) !== 7 || gAttr.getZ(i) < STRIP) continue;
    out.fromBufferAttribute(position, i).sub(middle).normalize();
    n.fromBufferAttribute(normal, i).lerp(out, 0.72).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
}
