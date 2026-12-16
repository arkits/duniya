import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Batch = T.BufferGeometry[];

// A pressed-steel step-through, facing +X with the pavement at y=0.
// Model in millimetres. Merge by finish once for all the parked instances.
const { sin, cos, PI } = Math;
const paint = 0xffffff,
  chrome = 0xc8cccb,
  alloy = 0x838988;
const tyre = 0x19191a,
  rubber = 0x252327,
  leather = 0x704d3b;
const red = 0xc42113,
  amber = 0xff8a13,
  glass = 0xfff1cd;
const sides = [-1, 1];
const axle = 222;
const halfWheelbase = 580;
export const wheelOffsets = [-halfWheelbase / 1000, halfWheelbase / 1000];

// The seat and small printed details share one map with a white swatch
// for the plain rubber parts. The paint can still vary per instance.
export function scooterMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "white";
  g.fillRect(0, 0, 512, 512);
  const rib = g.createLinearGradient(0, 0, 48, 0);
  for (const [at, shade] of [
    [0, "#555"],
    [0.1, "#999"],
    [0.26, "#ddd"],
    [0.65, "#ccc"],
    [0.92, "#999"],
    [1, "#555"],
  ] as const)
    rib.addColorStop(at, shade);
  for (let i = 0; i < 11; i++) {
    g.fillStyle = rib;
    g.fillRect(0, 0, 48, 252);
    g.translate(48, 0);
  }
  g.resetTransform();
  g.strokeStyle = "#e2be90";
  g.lineWidth = 2;
  g.setLineDash([5, 3]);
  g.beginPath();
  g.roundRect(45, 42, 416, 168, 40);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = "#efe8d8";
  g.fillRect(0, 272, 256, 162);
  g.strokeStyle = "#242120";
  g.lineWidth = 5;
  g.strokeRect(5, 277, 246, 152);
  g.textAlign = "center";
  g.fillStyle = "#14161a";
  g.font = "bold 66px Arial";
  g.fillText("MH 01", 128, 348);
  g.fillText("DX 8126", 128, 411, 222);
  g.fillStyle = "#2a2522";
  g.fillRect(268, 272, 244, 98);
  g.fillStyle = "#ffe3a2";
  g.font = "bold italic 64px Georgia";
  g.fillText("Savera", 390, 340, 209);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Speedometer set into the top of the headlight nacelle, tilted back to the
// rider. Its scale runs 2.3 rad either side of upright (animateVehicle).
const dial = { x: 348, y: 1050, tilt: 0.55, needle: 17 };
const needleRed = 0xd53926;

export const scooterPaint = [0x519396, 0xe5d4af, 0xa82f22, 0x284964, 0x667861];

// In static scenes the whole scooter batches by finish. The playable
// version keeps each wheel, the steering assembly, lamp and stand separate.
export function parkedScooter(moving = false) {
  const front: Batch = [],
    rear: Batch = [],
    stand: Batch = [],
    lamp: Batch = [],
    fork: Batch = [],
    nacelle: Batch = [];
  let part: Batch | null = null;
  const enamel: Batch = [],
    trim: Batch = [],
    matte: Batch = [];
  function add(
    g: T.BufferGeometry,
    c: number,
    x = 0,
    y = 0,
    z = 0,
    print?: (x: number, y: number, z: number) => number[],
  ) {
    g.translate(x, y, z);
    g.deleteAttribute("uv");
    const tint = new T.Color(c);
    const colors = new T.Float32BufferAttribute(
      new Float32Array(g.attributes.position.count * 3),
      3,
    );
    for (let i = 0; i < colors.count; i++)
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    g.setAttribute("color", colors);
    if (moving && part) {
      (part === fork && c === paint ? nacelle : part).push(g);
      return;
    }
    const group =
      print || [tyre, rubber, leather].includes(c)
        ? matte
        : c === paint
          ? enamel
          : trim;
    if (group === matte) {
      const p = g.attributes.position;
      const uv = new T.Float32BufferAttribute(new Float32Array(p.count * 2), 2);
      for (let i = 0; i < p.count; i++) {
        let u = 256,
          v = 480;
        if (c === leather) {
          u = 256 + (p.getX(i) + 417) * 0.63;
          v = 126 + p.getZ(i) * 0.65;
        } else if (print) [u, v] = print(p.getX(i), p.getY(i), p.getZ(i));
        uv.setXY(i, u / 512, 1 - v / 512);
      }
      g.setAttribute("uv", uv);
    }
    group.push(g);
  }
  function rod(
    c: number,
    a: number[],
    b: number[],
    r: number,
    segments = 8,
    r2 = r,
    open = true,
  ) {
    const p = new T.Vector3(...a),
      q = new T.Vector3(...b),
      axis = q.clone().sub(p);
    const tube = new T.CylinderGeometry(
      r2,
      r,
      axis.length(),
      segments,
      1,
      open,
    );
    tube.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    );
    add(tube, c, ...p.lerp(q, 0.5).toArray());
  }
  function oval(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    add(new T.SphereGeometry(1, 12, 5).scale(w, h, d), c, x, y, z);
  }
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    add(new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  // Smooth closed sections. Each row gives the station, lower and upper
  // bounds across it, and the half width. A squarer section rolls the
  // edges of the saddle and floor without rounding away their flat tops.
  function form(
    c: number,
    vertical: boolean,
    rows: number[][],
    power = 1,
    n = 16,
  ) {
    const xyz: number[] = [],
      index = [];
    const curve = (t: number) => Math.sign(t) * Math.abs(t) ** power;
    rows.forEach(([station, lo, hi, width], j) => {
      for (let i = 0; i < n; i++) {
        const a = (2 * PI * i) / n;
        const h = (hi + lo) / 2 + ((hi - lo) / 2) * curve(cos(a));
        const z = width * curve(sin(a));
        if (vertical) xyz.push(h, station, -z);
        else xyz.push(station, h, z);
        if (!j) continue;
        const p = (j - 1) * n + i,
          q = (j - 1) * n + ((i + 1) % n);
        index.push(p, q, q + n, p, q + n, p + n);
      }
    });
    const last = (rows.length - 1) * n;
    for (let i = 1; i < n - 1; i++)
      index.push(0, i + 1, i, last, last + i, last + i + 1);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    add(g, c);
  }

  // Balloons on pressed rims with a polished bead, drum and five studs.
  for (const end of sides) {
    part = end > 0 ? front : rear;
    const x = end * halfWheelbase;
    add(new T.TorusGeometry(174, 48, 8, 28).scale(1, 1, 1.08), tyre, x, axle);
    add(
      new T.CylinderGeometry(135, 135, 62, 24).rotateX(PI / 2),
      alloy,
      x,
      axle,
    );
    for (const s of sides) {
      add(new T.TorusGeometry(128, 8, 5, 24), chrome, x, axle, 32 * s);
      add(new T.TorusGeometry(96, 6, 5, 20), rubber, x, axle, 33 * s);
      add(
        new T.CylinderGeometry(64, 64, 14, 16).rotateX(PI / 2),
        chrome,
        x,
        axle,
        37 * s,
      );
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * PI) / 5;
        add(
          new T.CylinderGeometry(9, 9, 8, 5).rotateX(PI / 2),
          rubber,
          x + 78 * cos(a),
          axle + 78 * sin(a),
          34 * s,
        );
      }
    }
  }

  part = null;
  // Underfloor spine, floor runners and two-legged centre stand.
  form(
    paint,
    true,
    [
      [170, -276, 292, 124],
      [190, -318, 338, 179],
      [224, -330, 356, 192],
      [238, -320, 353, 182],
    ],
    0.35,
  );
  for (const s of sides) {
    for (const z of [57, 111, 163])
      rod(rubber, [-149, 238, s * z], [280, 238, s * z], 7);
    rod(chrome, [-228, 219, s * 190], [303, 219, s * 190], 7);
    part = stand;
    rod(rubber, [-78, 192, 102 * s], [-137, 10, 148 * s], 13);
    box(tyre, -139, 8, 148 * s, 66, 16, 37);
    part = null;
    rod(alloy, [-590, 222, s * 61], [-215, 211, s * 61], 29);
  }

  // Tunnel from the floor into the under-seat frame, and the engine case.
  form(
    paint,
    true,
    [
      [185, -327, -190, 101],
      [226, -348, -130, 138],
      [282, -366, -147, 153],
      [420, -387, -182, 142],
    ],
    0.54,
  );
  oval(alloy, -465, 242, 0, 203, 85, 134);
  // The arch of the rear mudguard is enclosed by two bulging side covers.
  form(
    paint,
    true,
    [
      [289, -805, -208, 95],
      [409, -825, -156, 138],
      [567, -812, -114, 167],
      [674, -741, -66, 154],
      [711, -645, -85, 135],
    ],
    0.54,
  );
  form(
    paint,
    false,
    [
      [-851, 377, 426, 92],
      [-816, 316, 519, 164],
      [-710, 289, 602, 222],
      [-541, 284, 632, 250],
      [-386, 283, 625, 253],
      [-267, 285, 576, 238],
      [-199, 315, 497, 201],
      [-185, 361, 432, 153],
    ],
    0.84,
    20,
  );
  // Saddle with contrasting piping around the lower seam.
  form(
    rubber,
    true,
    [
      [678, -752, -67, 145],
      [700, -781, -51, 165],
      [718, -784, -49, 169],
    ],
    0.57,
  );
  form(
    0xcfaf80,
    true,
    [
      [716, -785, -49, 170],
      [723, -785, -49, 170],
    ],
    0.57,
  );
  form(
    leather,
    true,
    [
      [722, -785, -49, 169],
      [762, -781, -57, 166],
      [786, -748, -78, 149],
      [797, -678, -163, 104],
    ],
    0.57,
  );
  for (const s of sides) {
    for (let i = 0; i < 5; i++) {
      const x = -516 + i * 34,
        z = s * (248 + i * 0.8);
      rod(rubber, [x, 405, z], [x + 25, 507, z], 7, 6);
    }
    rod(chrome, [-724, 693, 120 * s], [-822, 774, 155 * s], 11);
    rod(chrome, [-822, 774, 155 * s], [-859, 786, 119 * s], 11);
    oval(chrome, -821, 774, 155 * s, 12, 12, 12);
    oval(chrome, -859, 786, 119 * s, 12, 12, 12);
    rod(rubber, [-782, 524, 76 * s], [-817, 542, 147 * s], 18);
    oval(amber, -815, 542, s * 143, 29, 30, 38);
    // A small, brass-edged nameplate on each pressed side cover.
    const badge = new T.BoxGeometry(135, 54, 13).rotateY(-s * 0.19);
    add(badge, 0xd5ae6f, -629, 459, s * 235);
    const label = new T.PlaneGeometry(125, 45).rotateY(
      (s < 0 ? PI : 0) - s * 0.19,
    );
    add(label, 0xffffff, -631, 459, s * 243, (x, y) => [
      390 + s * (x + 631) * 1.9,
      321 - (y - 459) * 2,
    ]);
    rod(chrome, [-552, 343, s * 205], [-345, 343, s * 209], 6);
    rod(rubber, [-318, 344, s * 169], [-318, 344, s * 246], 13);
    rod(rubber, [-318, 344, s * 246], [-415, 344, s * 246], 15, 8, 15, false);
  }
  rod(chrome, [-859, 786, -119], [-859, 786, 119], 11);
  box(rubber, -802, 610, 0, 64, 95, 177);
  part = lamp;
  oval(red, -841, 614, 0, 35, 47, 82);
  part = null;
  box(rubber, -857, 451, 0, 25, 156, 212);
  const plate = new T.PlaneGeometry(194, 125).rotateY(-PI / 2);
  add(plate, 0xffffff, -872, 454, 0, (_x, y, z) => [
    128 + z * 1.3,
    353 - (y - 454) * 1.28,
  ]);
  rod(rubber, [-307, 221, 124], [-824, 181, 147], 47, 12, 42, false);
  rod(chrome, [-396, 223, 134], [-766, 193, 149], 51, 12, 47, false);
  add(
    new T.CylinderGeometry(31, 31, 18, 12).rotateZ(PI / 2),
    tyre,
    -827,
    181,
    147,
  );

  // Pressed leg shield curves up from the footboard into the steering neck.
  const shield = [
    [209, 263, 337, 163],
    [253, 279, 374, 202],
    [388, 315, 415, 226],
    [570, 347, 452, 232],
    [741, 365, 460, 212],
    [822, 355, 438, 187],
    [847, 361, 424, 142],
    [851, 365, 423, 104],
  ];
  form(paint, true, shield, 0.84, 20);
  for (const s of sides) {
    for (let i = 1; i < shield.length; i++) {
      const edge = ([y, back, front, w]: number[]) => [
        (back + front) * 0.5,
        y,
        w * s,
      ];
      rod(chrome, edge(shield[i - 1]), edge(shield[i]), 7, 6);
    }
    oval(chrome, 433, 741, 162 * s, 24, 56, 33);
    oval(amber, 448, 741, 162 * s, 19, 49, 27);
    part = fork;
    rod(alloy, [580, 222, s * 67], [428, 649, s * 67], 19);
    rod(chrome, [580, 222, s * 67], [527, 366, s * 67], 26);
    add(
      new T.CylinderGeometry(34, 34, 24, 12).rotateX(PI / 2),
      alloy,
      580,
      222,
      s * 70,
    );
    part = null;
  }
  form(
    paint,
    true,
    [
      [437, 399, 463, 63],
      [533, 416, 493, 73],
      [717, 427, 494, 58],
      [830, 401, 464, 47],
      [942, 345, 429, 44],
    ],
    0.64,
    12,
  );
  box(rubber, 492, 633, 0, 10, 121, 64);
  for (let i = 0; i < 6; i++) box(chrome, 498, 587 + i * 18, 0, 8, 6, 59);
  part = fork;
  // The fender clears the full tyre, with a longer trailing skirt.
  form(
    paint,
    false,
    [
      [323, 252, 295, 44],
      [358, 297, 389, 78],
      [430, 393, 463, 94],
      [518, 444, 502, 101],
      [611, 454, 505, 102],
      [713, 414, 475, 94],
      [786, 359, 423, 79],
      [823, 333, 361, 47],
    ],
    0.86,
    12,
  );

  // Headlight nacelle, fluted lens, steering controls and mirror stalks.
  form(
    paint,
    false,
    [
      [284, 925, 995, 62],
      [314, 901, 1028, 121],
      [390, 897, 1054, 156],
      [459, 911, 1050, 117],
      [493, 921, 1040, 70],
    ],
    0.86,
  );
  const onDial = (g: T.BufferGeometry, c: number) =>
    add(g.rotateZ(dial.tilt), c, dial.x, dial.y);
  for (const [r, from, to, c] of [
    [47, -42, 12, chrome],
    [41, 12, 14, 0x101113],
    [5, 14, 20, chrome],
  ])
    onDial(
      new T.CylinderGeometry(r, r, to - from, 28).translate(
        0,
        (from + to) / 2,
        0,
      ),
      c,
    );
  onDial(
    new T.TorusGeometry(44, 3.5, 6, 32).rotateX(PI / 2).translate(0, 13, 0),
    chrome,
  );
  for (let i = 0; i <= 20; i++) {
    const long = i % 2 ? 5 : 10;
    onDial(
      new T.BoxGeometry(long, 1.5, i % 2 ? 1.2 : 2.2)
        .translate(37 - long / 2, 14.5, 0)
        .rotateY(2.3 - i * 0.23),
      i > 16 ? needleRed : glass,
    );
  }
  // The playable scooter has a needle of its own.
  if (!moving)
    onDial(
      new T.BoxGeometry(32, 2, 3).translate(12, dial.needle, 0).rotateY(2.3),
      needleRed,
    );
  for (const [x, r, d, c] of [
    [488, 82, 27, rubber],
    [509, 79, 24, chrome],
    [523, 68, 10, glass],
  ]) {
    add(new T.CylinderGeometry(r, r, d, 24).rotateZ(PI / 2), c, x, 981, 0);
  }
  for (let z = -50; z <= 50; z += 10) {
    const dy = Math.sqrt(65 ** 2 - z ** 2);
    rod(0xd1c5a3, [528, 981 - dy, z], [528, 981 + dy, z], 1.5, 4);
  }
  for (const s of sides) {
    rod(paint, [377, 977, s * 104], [315, 973, s * 239], 43, 10, 24);
    oval(rubber, 315, 973, s * 239, 25, 25, 13);
    rod(tyre, [316, 973, s * 232], [283, 972, s * 353], 20, 10);
    oval(chrome, 283, 972, s * 355, 21, 21, 10);
    // Switches by the grips. The left one is the horn.
    rod(rubber, [311, 982, s * 224], [301, 1006, s * 225], 12, 12, 12, false);
    rod(
      s < 0 ? red : chrome,
      [302, 1005, s * 225],
      [299, 1011, s * 225],
      7,
      12,
      7,
      false,
    );
    rod(chrome, [333, 967, s * 205], [335, 949, s * 340], 7, 6);
    oval(chrome, 335, 949, s * 340, 10, 10, 10);
    rod(chrome, [355, 992, s * 195], [392, 1138, s * 243], 8);
    rod(chrome, [392, 1138, s * 243], [397, 1199, s * 307], 8);
    oval(rubber, 397, 1199, 307 * s, 27, 59, 67);
    oval(chrome, 383, 1199, 307 * s, 17, 53, 61);
  }
  function merge(pieces: Batch, name: string) {
    const geometry = mergeGeometries(pieces).scale(0.001, 0.001, 0.001);
    geometry.name = name;
    return geometry;
  }
  const body = {
    enamel: merge(enamel, "Scooter body"),
    trim: merge(trim, "Scooter trim"),
    matte: merge(matte, "Scooter wheels and upholstery"),
  };
  if (!moving) return body;
  return {
    ...body,
    front: merge(front, "WheelFront"),
    rear: merge(rear, "WheelRear"),
    fork: merge(fork, "Steering hardware"),
    nacelle: merge(nacelle, "Steering paint"),
    stand: merge(stand, "Stand"),
    lamp: merge(lamp, "TailLamp"),
  };
}

// Convert the model's +X nose to the vehicle system's -Z. Wheel spin and
// fork rotation happen about the axles, never about the centre of the body.
export function scooterModel(reflection: T.Texture, upholstery = scooterMap()) {
  const parts = parkedScooter(true) as Record<string, T.BufferGeometry>;
  const scene = new T.Group();
  Object.assign(scene.userData, {
    bike: true,
    scooter: true,
    half: 0.48,
    halfWidth: 0.37,
    height: 1.78,
  });
  const enamel = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.29,
    metalness: 0.25,
    envMap: reflection,
  });
  const trim = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0.46,
    envMap: reflection,
  });
  const matte = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.78,
    map: upholstery,
  });
  const lamp = new T.MeshStandardMaterial({
    vertexColors: true,
    name: "a71512",
  });
  const mesh = (
    geo: T.BufferGeometry,
    material: T.MeshStandardMaterial,
    parent = scene,
  ) => {
    const m = new T.Mesh(geo.rotateY(PI / 2), material);
    m.name = geo.name;
    parent.add(m);
    return m;
  };
  mesh(parts.enamel, enamel);
  mesh(parts.trim, trim);
  mesh(parts.matte, matte);
  mesh(parts.stand, trim);
  mesh(parts.lamp, lamp);
  const fork = new T.Group();
  fork.name = "Fork";
  scene.add(fork);
  mesh(parts.fork, trim, fork);
  mesh(parts.nacelle, enamel, fork);
  const radius = axle / 1000;
  const wheel = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.17,
  });
  for (const [geo, offset] of [
    [parts.front, wheelOffsets[1]],
    [parts.rear, wheelOffsets[0]],
  ] as [T.BufferGeometry, number][]) {
    const m = mesh(geo, wheel);
    m.position.set(0, radius, -offset);
    geo.translate(0, -radius, offset);
  }
  fork.position.set(0, radius, -wheelOffsets[1]);
  for (const m of fork.children)
    m.geometry.translate(0, -radius, wheelOffsets[1]);
  const needle = new T.Mesh(
    new T.BoxGeometry(0.003, 0.032, 0.002).translate(0, 0.012, 0),
    new T.MeshStandardMaterial({ color: needleRed, roughness: 0.4 }),
  );
  needle.name = "ScooterNeedle";
  const { x, y, tilt, needle: lift } = dial;
  needle.position.set(
    0,
    (y + lift * cos(tilt)) / 1000 - radius,
    wheelOffsets[1] - (x - lift * sin(tilt)) / 1000,
  );
  needle.rotation.set(tilt - PI / 2, 0, 2.3);
  fork.add(needle);
  return { scene };
}
