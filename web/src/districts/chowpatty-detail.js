import * as T from "three";

// These are batched with the stall timbers. The crates fit inside the
// existing cart footprint, between its wheels and below its chassis.
export function stallCrates(stall, ground, box) {
  if (stall.seed > 0.5) return;
  const count = stall.seed < 0.18 ? 2 : 1;
  const paint = [0x387378, 0x92503a, 0x35576b, 0x567044];
  for (let i = 0; i < count; i++) {
    const x = -15.62;
    const z = stall.z + (stall.reverse ? -1 : 1) * (0.47 - 0.8 * i);
    const col = paint[(stall.menu + i) % paint.length];
    const board = (dx, y, dz, w, h, d, tint = col) =>
      box(x + dx, ground + y, z + dz, w, h, d, tint);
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
  }
}

// Clumps collect where the wind catches the raised promenade edge. Bake
// all the blades, folded paper and leaf litter into one vertex-coloured mesh.
export function kerbScatter(kerb, sandY, z0, z1) {
  let seed = 1891;
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const vertices = [],
    colors = [];
  const color = new T.Color();
  function point(x, y, z, shade) {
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
      const fold = (s, t, y, shade) =>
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

export function weaveRugs(ctx, w, h) {
  const row = h / rugs.length;
  const cream = "#dfc698";
  for (const [i, [base, ink, accent]] of rugs.entries()) {
    ctx.save();
    ctx.translate(0, i * row);
    const bar = (x, width, col) => {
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
