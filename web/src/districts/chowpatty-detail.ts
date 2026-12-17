import * as T from "three";
import type { Stall } from "./chowpatty.ts";

// These are batched with the stall timbers. The crates fit inside the
// existing cart footprint, between its wheels and below its chassis.
export function stallCrates(
  stall: Stall,
  ground: number,
  box: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
  ) => void,
  /** Told when one crate is drawn. */
  crate = (draw: () => void) => draw(),
) {
  if (stall.seed > 0.5) return;
  const count = stall.seed < 0.18 ? 2 : 1;
  const paint = [0x387378, 0x92503a, 0x35576b, 0x567044];
  for (let i = 0; i < count; i++) {
    const x = -15.62;
    const z = stall.z + (stall.reverse ? -1 : 1) * (0.47 - 0.8 * i);
    const col = paint[(stall.menu + i) % paint.length];
    const board = (
      dx: number,
      y: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      tint = col,
    ) => box(x + dx, ground + y, z + dz, w, h, d, tint);
    crate(() => {
      board(0, 0.143, 0, 0.46, 0.28, 0.63, 0x34251b);
      for (const side of [-1, 1]) {
        for (const y of [0.065, 0.183, 0.309]) {
          board(0.258 * side, y, 0, 0.03, 0.084, 0.71);
          board(0, y, 0.34 * side, 0.5, 0.084, 0.028);
        }
        for (const end of [-1, 1])
          board(0.235 * side, 0.18, 0.315 * end, 0.045, 0.36, 0.045);
      }
      for (let j = -2; j <= 2; j++)
        board(-0.276, 0.18, j * 0.163, 0.018, 0.346, 0.026);
      board(-0.289, 0.183, 0.09, 0.006, 0.07, 0.127, 0xddcca1);
    });
  }
}

// A soft striped shopper and a gusseted snack packet. Build them in the
// same vertex format as the windrows so all the kerb detail draws together.
export function kerbShopping(
  rows: { x: number; z: number; yaw: number; lift: number }[][],
  sandY: (x: number, z: number) => number,
) {
  const vertices: number[] = [],
    colors: number[] = [],
    tint = new T.Color(),
    v = new T.Vector3();
  const V = T.Vector3;
  function place(x: number, z: number, angle: number) {
    const base = sandY(x, z) - 0.006;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    return (p: T.Vector3) => {
      vertices.push(x + p.x * c + p.z * s, base + p.y, z + p.z * c - p.x * s);
      colors.push(tint.r, tint.g, tint.b);
    };
  }
  function part(
    point: (p: T.Vector3) => void,
    geo: T.BufferGeometry,
    color: number,
  ) {
    tint.setHex(color);
    const { position } = geo.attributes;
    for (const i of geo.index!.array) point(v.fromBufferAttribute(position, i));
  }
  function panels(
    point: (p: T.Vector3) => void,
    a: T.Vector3[],
    b: T.Vector3[],
    color: number,
  ) {
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length;
      tint.setHex(color).multiplyScalar(0.89 + 0.11 * Math.cos(j * 2.8));
      point(a[j]);
      point(b[j]);
      point(b[k]);
      point(a[j]);
      point(b[k]);
      point(a[k]);
    }
  }
  for (const [i, [first, last]] of rows.entries()) {
    const x = first.x - 1.09,
      z = (first.z + last.z) / 2;
    const side = i % 2 ? -1 : 1;
    const tote = place(x, z - side * 0.145, 0.23 * side);
    const dye = [0x983f53, 0xcd5825, 0x305a84, 0xb22e38][i % 4];
    // The sides bulge around the contents and pull up under the handles.
    function ring(t: number) {
      return Array.from({ length: 20 }, (_, j) => {
        const a = (j * Math.PI) / 10,
          u = Math.cos(a),
          w = Math.sin(a);
        const fullness = 0.84 + 0.23 * Math.sin(Math.PI * t);
        return new V(
          0.099 * u * fullness * (1 + 0.11 * Math.sin(7 * a + t)),
          t * (0.312 - 0.025 * t * t * Math.cos(4 * a)),
          0.168 * w * fullness + 0.018 * t,
        );
      });
    }
    let a = ring(0);
    for (const [h, color] of [
      [0.11, 0x332e43],
      [0.21, dye],
      [0.26, 0xffdfaa],
      [0.48, dye],
      [0.52, 0x392e43],
      [0.62, 0xffdfaa],
      [0.83, dye],
      [0.93, 0xffdfaa],
      [1, dye],
    ]) {
      const b = ring(h);
      panels(tote, a, b, color);
      a = b;
    }
    for (const sign of [-1, 1]) {
      const d = sign * 0.069;
      const strap = new T.CatmullRomCurve3([
        new V(d, 0.298, -0.057),
        new V(d, 0.414, -0.035),
        new V(d * 0.86, 0.44, 0.029),
        new V(d, 0.409, 0.083),
        new V(d, 0.291, 0.099),
      ]);
      part(tote, new T.TubeGeometry(strap, 10, 0.009, 5), 0xead3a6);
    }
    // Ribbed water bottle with a label and a blue screw cap.
    function bottle(
      y: number,
      h: number,
      top: number,
      bottom: number,
      color: number,
    ) {
      part(
        tote,
        new T.CylinderGeometry(top, bottom, h, 10, 1, true).translate(
          0,
          y,
          0.068,
        ),
        color,
      );
    }
    bottle(0.295, 0.1, 0.043, 0.043, 0x82b6ba);
    bottle(0.336, 0.039, 0.044, 0.044, 0xe7f1ea);
    bottle(0.367, 0.024, 0.021, 0.043, 0xbde3e5);
    part(
      tote,
      new T.CylinderGeometry(0.023, 0.023, 0.029, 10).translate(
        0,
        0.393,
        0.068,
      ),
      0x2857bf,
    );
    const pack = place(x - 0.042, z + side * 0.156, side * 0.49);
    const ink = [0x098792, 0xb63426, 0xe89227, 0x0f757b][i % 4];
    const fold = (y: number, w: number, d: number) =>
      [
        [-d, -w],
        [-d, 0],
        [-d, w],
        [0, w * 0.79],
        [d, w],
        [d, 0],
        [d, -w],
        [0, -w * 0.79],
      ].map(([u, v]) => new V(v === 0 ? u * 1.14 : u, y, v));
    const foot = fold(0, 0.106, 0.062),
      middle = fold(0.205, 0.112, 0.055),
      rim = fold(0.275, 0.12, 0.008);
    panels(pack, foot, middle, ink);
    panels(pack, middle, rim, ink);
    part(
      pack,
      new T.BoxGeometry(0.018, 0.017, 0.244).translate(0, 0.278, 0),
      0xf9cd77,
    );
    part(
      pack,
      new T.BoxGeometry(0.012, 0.15, 0.124).translate(-0.069, 0.119, 0),
      0xffe5ab,
    );
    part(
      pack,
      new T.CylinderGeometry(0.048, 0.048, 0.008, 12)
        .rotateZ(Math.PI / 2)
        .translate(-0.077, 0.133, 0),
      0xd14c23,
    );
    part(
      pack,
      new T.BoxGeometry(0.009, 0.012, 0.089).translate(-0.078, 0.063, 0),
      0x754433,
    );
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Clumps collect where the wind catches the raised promenade edge. Bake
// all the blades, folded paper and leaf litter into one vertex-coloured mesh.
export function kerbScatter(
  kerb: number,
  sandY: (x: number, z: number) => number,
  z0: number,
  z1: number,
) {
  let seed = 1891;
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const vertices: number[] = [],
    colors: number[] = [];
  const color = new T.Color();
  function point(x: number, y: number, z: number, shade: number) {
    vertices.push(x, sandY(x, z) + y, z);
    colors.push(color.r * shade, color.g * shade, color.b * shade);
  }
  const paper = [0x952e19, 0xc4a754, 0x3e704d, 0xb2aaa0, 0xa68051];
  for (let z = z0 + 1; z < z1 - 1; z += 0.68 + rnd() * 2.4) {
    const x = kerb - 0.27 - rnd() * 0.15;
    const blades = 8 + Math.floor(rnd() * 19);
    const growth = 0.33 + 0.67 * rnd();
    for (let i = 0; i < blades; i++) {
      const u = x - rnd() * 0.06,
        v = z + rnd() * 0.3;
      const a = rnd() * Math.PI * 2;
      const w = 0.004 + rnd() * 0.008,
        h = (0.04 + rnd() * 0.15) * growth;
      color.setHex(i % 3 === 0 ? 0x78723b : 0x627033);
      point(u - w, -0.018, v - w, 0.21);
      point(u + w, -0.018, v + w, 0.26);
      point(u + h * Math.cos(a) * 0.55, h, v + h * Math.sin(a), 1.24);
    }
    for (let i = 0; i < 11; i++) {
      const u = x - rnd() ** 3 * 1.42,
        v = z + (rnd() - 0.42) * 1.68;
      const a = rnd() * Math.PI * 2,
        l = 0.023 + rnd() ** 2 * 0.061;
      const dx = Math.cos(a) * l,
        dz = Math.sin(a) * l;
      const wrap = i === 0;
      color.setHex(
        wrap
          ? paper[Math.floor(rnd() * paper.length)]
          : [0x9c6e34, 0x614026, 0x52402c, 0x7a7632][i % 4],
      );
      const fold = (s: number, t: number, y: number, shade: number) =>
        point(u + s * dx - t * dz, y, v + s * dz + t * dx, shade);
      for (const sign of [-1, 1]) {
        const edge = sign * (wrap ? 0.49 : 0.32);
        fold(-1, 0, 0.012, 0.6);
        fold(0, edge, 0.005, 0.53);
        fold(1, 0, 0.017, 1.12);
        if (wrap) {
          fold(-1, 0, 0.012, 0.9);
          fold(-1, edge, 0.024, 1.4);
          fold(0, edge, 0.005, 0.69);
          fold(1, 0, 0.017, 0.94);
          fold(1, edge, 0.006, 0.63);
          fold(0, edge, 0.005, 0.74);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Cotton dhurries. Each palette occupies a separate atlas row so cream
// thread can cross the dyed bands without taking the colour of the ground.
export const rugs = [
  ["#366078", "#192e44", "#b27343"],
  ["#a54b3e", "#4e2730", "#db9251"],
  ["#497163", "#1b393f", "#c39b55"],
  ["#c78c48", "#723a24", "#8c4940"],
  ["#7f4b60", "#322635", "#98724b"],
];

export function weaveRugs(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const row = h / rugs.length;
  const cream = "#dfc698";
  for (const [i, [base, ink, accent]] of rugs.entries()) {
    ctx.save();
    ctx.translate(0, i * row);
    const bar = (x: number, width: number, col: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, 0, width, row);
    };
    bar(0, w, base);
    for (let x = 0; x < w; x += 48) {
      bar(x, 6, accent);
      bar(x + 10, 2, cream);
      bar(x + 14, 2, ink);
    }
    for (let y = 0; y < row; y += 36) {
      ctx.fillStyle = i % 2 ? "#29171635" : "#ffeebe26";
      ctx.fillRect(0, y, w, i % 2 ? 18 : 5);
    }
    for (let end = 0; end < 2; end++) {
      ctx.save();
      if (end) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      bar(0, 9, ink);
      bar(10, 3, cream);
      bar(17, 28, ink);
      bar(46, 4, accent);
      bar(53, 2, cream);
      for (let y = 12; y < row; y += 24) {
        ctx.fillStyle = cream;
        ctx.beginPath();
        ctx.moveTo(20, y);
        ctx.lineTo(31, y - 9);
        ctx.lineTo(42, y);
        ctx.lineTo(31, y + 9);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.fillRect(28, y - 3, 6, 6);
      }
      ctx.restore();
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(5, 5, w - 10, row - 10);
    for (let x = 0; x < w; x += 3) bar(x, 1, "#24150922");
    ctx.fillStyle = "#fff6d51c";
    for (let y = 0; y < row; y += 2) ctx.fillRect(0, y, w, 1);
    ctx.restore();
  }
}
