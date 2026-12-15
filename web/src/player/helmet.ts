import * as T from "three";

// Sections from the padded neck opening to the crown, in millimetres.
// Height, half width, front, rear and forward drop. The chin guard leans
// out beyond the shield while the back cuts up above the jacket collar.
const sections = [
  [-130, 77, 102, -76, 23],
  [-127, 100, 143, -99, 24],
  [-121, 112, 159, -108, 24],
  [-113, 116, 169, -114, 23],
  [-94, 122, 183, -126, 19],
  [-68, 128, 183, -135, 12],
  [-45, 131, 174, -142, 6],
  [-10, 134, 157, -148, 0],
  [31, 133, 151, -150, 0],
  [62, 126, 145, -145, 0],
  [86, 116, 135, -136, 0],
  [109, 100, 115, -119, 0],
  [128, 78, 91, -96, 0],
  [142, 53, 62, -69, 0],
  [150, 28, 31, -39, 0],
  [153, 0, -5, -5, 0],
];
const { sin, cos, PI } = Math;
const graphite = 0x343c48,
  rubber = 0x101216,
  alloy = 0x929ca2;
const ivory = 0xffebc4,
  amber = 0xf58a23;

// Sample between the same sections for the trim, intakes and face shield.
function surface(a: number, row: number, lift = 0) {
  const i = Math.min(Math.floor(row), sections.length - 2);
  const [y, w, front, rear, drop] = sections[i].map((v, k) =>
    T.MathUtils.lerp(v, sections[i + 1][k], row - i),
  );
  return [
    (w + lift) * sin(a),
    y - drop * cos(a),
    (front + rear) / 2 + ((front - rear) / 2 + lift) * cos(a),
  ];
}

// Pack all the painted parts and hardware together. Only the shield needs
// a separate draw for its optical finish, including in the traffic batch.
type Tint = number | ((u: number, v: number) => number);
function panels() {
  const xyz: number[] = [],
    rgb: number[] = [],
    indices: number[] = [];
  const color = new T.Color();
  // Join coincident endpoints on closed rings and share a single vertex
  // at a pole. Leave edges between separate panels sharp.
  function grid(
    cols: number,
    rows: number,
    tint: Tint,
    sample: (u: number, v: number) => number[],
  ) {
    const vertices = new Map();
    const previous = [];
    for (let j = 0; j <= rows; j++) {
      let diagonal;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows;
        const p = sample(u, v);
        const key = p.map((x) => Math.round(x * 100)).join(",");
        let k = vertices.get(key);
        if (k === undefined) {
          k = xyz.length / 3;
          vertices.set(key, k);
          xyz.push(...p);
          color.set(typeof tint === "function" ? tint(u, v) : tint);
          rgb.push(color.r, color.g, color.b);
        }
        const below = previous[i],
          left = previous[i - 1];
        if (i && j) {
          if (diagonal !== below) indices.push(diagonal, below, k);
          if (left !== k) indices.push(diagonal, k, left);
        }
        diagonal = below;
        previous[i] = k;
      }
    }
  }
  // Turn the perimeter of a raised panel back into the shell so it has
  // thickness in profile and cannot show daylight along the edges.
  function raised(
    cols: number,
    rows: number,
    tint: Tint,
    sample: (u: number, v: number) => number[],
  ) {
    grid(cols, rows, tint, sample);
    const edge = (steps: number, point: (u: number) => number[]) =>
      grid(steps, 1, rubber, (t, v) => {
        const [x, y, z] = point(t);
        return v ? [x, y, z] : [x * 0.84, y, z * 0.84];
      });
    edge(cols, (u) => sample(u, 0));
    edge(cols, (u) => sample(1 - u, 1));
    edge(rows, (v) => sample(1, v));
    edge(rows, (v) => sample(0, 1 - v));
  }
  function finish() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.scale(0.001, 0.001, 0.001);
    g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return { grid, raised, finish };
}

function buildHelmet() {
  const shell = panels(),
    glass = panels();
  const wrap = (u: number) => (2 * u - 1) * PI;
  shell.grid(40, 1, rubber, (u, v) => {
    const [x, y, z] = surface(wrap(u), 0);
    return [x * (0.72 + 0.28 * v), y + 15 * (1 - v), z * (0.72 + 0.28 * v)];
  });
  shell.grid(40, 3, rubber, (u, v) => surface(wrap(u), 3 * v));
  shell.grid(40, 12, graphite, (u, v) => surface(wrap(u), 3 + 12 * v));
  // Rubber base bead and the two enamel coachlines sweeping up the flanks.
  shell.grid(40, 2, 0x20242b, (u, v) =>
    surface(wrap(u), 2.6 + 0.53 * v, -1 + 5 * sin(v * PI)),
  );
  for (const [start, width, tint] of [
    [3.39, 0.18, ivory],
    [3.72, 0.52, amber],
  ]) {
    shell.grid(40, 2, tint, (u, v) => {
      const a = wrap(u);
      return surface(a, start + v * width + 1.72 * (1 - cos(a)), 2.1);
    });
  }

  // The eye port narrows and kicks up at the temples. Seat the shield in
  // a larger black gasket, with a rounded return along its top and bottom.
  function shield(u: number, v: number, seal: boolean) {
    const s = 2 * u - 1;
    const corner = s ** 6;
    const a = s * ((seal ? 1.56 : 1.52) - 0.13 * (2 * v - 1) ** 4);
    const low = 6.21 + 0.87 * corner + 0.27 * Math.exp(-30 * s * s);
    const high = 8.75 - 0.77 * corner - 0.15 * s * s;
    const row =
      T.MathUtils.lerp(low, high, v) + (seal ? 0.18 * (2 * v - 1) : 0);
    return surface(a, row, seal ? 4 : 7 + (7 - 6 * corner) * sin(v * PI));
  }
  shell.raised(32, 6, rubber, (u, v) => shield(u, v, true));
  const smoke = [
    0x19232d, 0x263a4e, 0x334961, 0x415d72, 0x526d80, 0x607d90, 0x506a80,
    0x344858, 0x1d2938,
  ];
  glass.raised(
    32,
    8,
    (_: number, v: number) => smoke[8 * v],
    (u, v) => shield(u, v, false),
  );

  // Curved air scoops. Their raised shoulders and inset louvres follow
  // the shell even when the vent straddles the slope of the chin bar.
  function intake(
    angle: number,
    bottom: number,
    height: number,
    span: number,
    slats: number,
  ) {
    function patch(u: number, v: number, inset: number, lift: number) {
      const t = T.MathUtils.lerp(inset, 1 - inset, v);
      const width = span * (0.72 + 0.28 * t) * (1 - inset);
      const sweep = Math.sin(angle) * (0.24 * t - 0.1);
      return surface(
        angle + sweep + (2 * u - 1) * width,
        bottom + t * height,
        lift,
      );
    }
    shell.raised(8, 3, 0x434b56, (u, v) => patch(u, v, 0, 3 + 3 * sin(PI * v)));
    shell.grid(8, 3, 0x080b10, (u, v) => patch(u, v, 0.1, 6.6));
    for (let i = 0; i < slats; i++)
      shell.grid(8, 2, 0x485563, (u, v) =>
        patch(
          u,
          (i + 0.53 + 0.37 * v) / (slats + 0.45),
          0.16,
          5.8 + 3.3 * sin(PI * v),
        ),
      );
  }
  intake(0, 4.42, 1.54, 0.28, 3);
  intake(PI, 8.55, 1.06, 0.55, 2);
  for (const side of [-1, 1]) {
    intake(side * 0.56, 9.18, 1.21, 0.235, 2);
    intake(side * 0.83, 5.2, 0.82, 0.19, 1);
    // A small winged diamond above the brow and twin rear reflectors.
    for (const [row, span] of [
      [9.52, 0.19],
      [9.83, 0.26],
    ]) {
      shell.grid(5, 1, ivory, (u, v) => {
        const t = side > 0 ? u : 1 - u;
        return surface(side * (0.1 + t * span), row + 0.18 * v + 0.21 * t, 1.8);
      });
    }
    shell.grid(6, 1, 0xd0351d, (u, v) =>
      surface(PI + side * 0.36 + (u - 0.5) * 0.44, 5.9 + 0.23 * v, 2),
    );

    // Recessed hinge pivots with a brushed rim and a keyed centre screw.
    for (const [r0, r1, x0, x1, tint] of [
      [28, 24, 122, 144, rubber],
      [24, 20, 144, 146, alloy],
      [20, 10, 146, 146, graphite],
      [10, 7, 146, 148, alloy],
      [7, 0, 148, 148, rubber],
    ]) {
      shell.grid(20, 1, tint, (u, v) => {
        const a = side * wrap(u),
          r = T.MathUtils.lerp(r0, r1, v);
        return [
          side * T.MathUtils.lerp(x0, x1, v),
          8 + r * cos(a),
          17 + r * sin(a),
        ];
      });
    }
  }
  shell.grid(2, 2, amber, (u, v) =>
    surface(0.093 * (u + v - 1), 9.73 + 0.47 * (v - u), 2),
  );
  // Raised aerodynamic lip over the rear exhaust.
  shell.raised(20, 3, graphite, (u, v) => {
    const a = (2 * u - 1) * 1.06;
    return surface(
      PI + a,
      9.68 + 1.31 * v,
      2 + (1 - a * a * 0.85) * [0, 21, 15, 0][v * 3],
    );
  });
  return [
    new T.Mesh(
      shell.finish(),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.34,
        metalness: 0.23,
      }),
    ),
    new T.Mesh(
      glass.finish(),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.14,
        metalness: 0.62,
        envMapIntensity: 1.65,
      }),
    ),
  ];
}

let parts: T.Mesh[] | undefined;
export function ridingHelmet() {
  parts ??= buildHelmet();
  const helmet = new T.Group();
  helmet.name = "Road helmet";
  const [shell, visor] = parts.map((part) => part.clone());
  shell.name = "Shell";
  visor.name = "Smoked visor";
  helmet.add(shell, visor);
  return helmet;
}
