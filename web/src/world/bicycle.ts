import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Batch = T.BufferGeometry[];

// A single-speed roadster. Build in millimetres, +X towards the headlamp,
// then rotate the finished parts to face local -Z like the rest of the fleet.
const { PI, cos, sin } = Math;
const radius = 348,
  axle = 550,
  crankX = -91,
  crankY = 297;
const black = 0x191a1b,
  rubber = 0x252325,
  steel = 0xc3c5be,
  iron = 0x484744;
const hide = 0x653821,
  brass = 0xe7b864,
  reflector = 0xc02218,
  paint = 0xffffff;
export const bicyclePaint = [0x185242, 0x972d23, 0x194670, 0x222327, 0x3c695b];

export function bicycleModel(envMap = null) {
  const scene = new T.Group();
  Object.assign(scene.userData, {
    bike: true,
    bicycle: true,
    half: 0.5,
    halfWidth: 0.33,
    height: 1.85,
  });
  const finish = (roughness: number, metalness: number) =>
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness,
      envMap,
    });
  const enamel = finish(0.29, 0.28),
    metal = finish(0.32, 0.66),
    mixed = finish(0.61, 0.14);
  const frame: Batch = [],
    hardware: Batch = [],
    trim: Batch = [],
    steering: Batch = [],
    blades: Batch = [],
    stand: Batch = [],
    wheel: Batch = [],
    crank: Batch = [],
    pedal: Batch = [];
  function add(
    batch: Batch,
    geo: T.BufferGeometry,
    color: number,
    x = 0,
    y = 0,
    z = 0,
  ) {
    geo.translate(x, y, z);
    geo.deleteAttribute("uv");
    const tint = new T.Color(color);
    const colors = new T.Float32BufferAttribute(
      new Float32Array(geo.attributes.position.count * 3),
      3,
    );
    for (let i = 0; i < colors.count; i++)
      colors.setXYZ(i, tint.r, tint.g, tint.b);
    geo.setAttribute("color", colors);
    batch.push(geo);
  }
  function tube(
    batch: Batch,
    color: number,
    a: number[],
    b: number[],
    r: number,
    n = 8,
    end = r,
  ) {
    const start = new T.Vector3(...a),
      axis = new T.Vector3(...b).sub(start);
    const g = new T.CylinderGeometry(end, r, axis.length(), n, 1, true);
    const mid = start.addScaledVector(axis, 0.5);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        axis.normalize(),
      ),
    );
    add(batch, g, color, ...mid.toArray());
  }
  function oval(
    batch: Batch,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    add(batch, new T.SphereGeometry(1, 14, 7).scale(w, h, d), color, x, y, z);
  }
  function ring(
    batch: Batch,
    color: number,
    x: number,
    y: number,
    z: number,
    r: number,
    w: number,
    n = 32,
  ) {
    add(batch, new T.TorusGeometry(r, w, 6, n), color, x, y, z);
  }
  function hub(
    batch: Batch,
    color: number,
    x: number,
    y: number,
    z: number,
    r: number,
    w: number,
  ) {
    add(
      batch,
      new T.CylinderGeometry(r, r, w, 16).rotateX(PI / 2),
      color,
      x,
      y,
      z,
    );
  }
  function bend(
    batch: Batch,
    color: number,
    points: number[][],
    r: number,
    n = 12,
  ) {
    const line = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    add(batch, new T.TubeGeometry(line, n, r, 6, false), color);
  }

  // Cross-laced stainless spokes, cream sidewall stripe and valve. Both
  // wheels share the same buffer but spin independently of the fork.
  add(wheel, new T.TorusGeometry(326, 22, 10, 48), rubber);
  ring(wheel, steel, 0, 0, 0, 302, 10, 48);
  hub(wheel, steel, 0, 0, 0, 15, 123);
  for (const s of [-1, 1]) {
    ring(wheel, 0xd9bf8b, 0, 0, s * 20, 320, 2.5, 48);
    hub(wheel, iron, 0, 0, s * 32, 29, 6);
    hub(wheel, steel, 0, 0, s * 61, 11, 16);
    for (let i = 0; i < 16; i++) {
      const a = ((2 * i + (s > 0 ? 1 : 0)) * PI) / 16,
        b = a + (i % 2 ? 0.61 : -0.61);
      tube(
        wheel,
        steel,
        [24 * cos(b), 24 * sin(b), 32 * s],
        [300 * cos(a), 300 * sin(a), 0],
        1.55,
        4,
      );
    }
  }
  tube(wheel, iron, [0, 278, 0], [0, 300, 0], 4);

  // Lugged diamond frame with enamel mudguards and gold coach lines.
  const bb = [crankX, crankY, 0],
    seat = [-221, 810, 0],
    top = [366, 814, 0],
    down = [399, 695, 0];
  for (const [a, b, r] of [
    [bb, seat, 17],
    [seat, top, 15],
    [bb, down, 19],
    [[405, 676, 0], [357, 846, 0], 23],
  ] as [number[], number[], number][]) {
    tube(frame, paint, a, b, r, 12);
    const point = (t: number) => a.map((v: number, i) => v + (b[i] - v) * t);
    for (const t of [0.1, 0.86]) {
      tube(hardware, brass, point(t), point(t + 0.021), r + 1, 12);
      tube(hardware, brass, point(t + 0.03), point(t + 0.038), r + 1, 12);
    }
  }
  for (const s of [-1, 1]) {
    const back = [-axle, radius, s * 49];
    tube(frame, paint, back, [-91, 297, s * 30], 11);
    tube(frame, paint, back, [-221, 810, s * 12], 9);
    tube(hardware, brass, [-163, 813, s * 14], [313, 816, s * 14], 1.5, 4);
    bend(
      blades,
      paint,
      [
        [axle, radius, s * 48],
        [498, 398, s * 51],
        [437, 604, s * 46],
        [400, 719, s * 25],
      ],
      12,
      9,
    );
    tube(steering, steel, [422, 654, s * 39], [400, 717, s * 22], 15);
    // Rack stays, rear mudguard braces and fork stays.
    tube(hardware, iron, back, [-702, 763, 58 * s], 6);
    tube(hardware, iron, back, [-486, 763, 58 * s], 5);
    tube(hardware, steel, back, [-912, 426, 22 * s], 3);
    tube(steering, steel, [axle, radius, s * 48], [823, 597, s * 19], 3);
  }
  for (const s of [-1, 1]) {
    const from = s < 0 ? 0.5 : 0.68,
      arc = s < 0 ? 2.73 : 2.27;
    const guard = new T.TorusGeometry(371, 30, 8, 30, arc);
    // Flatten the guard radially, preserving its rolled transverse profile.
    const p = guard.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      const k = (371 + (r - 371) * 0.18) / r;
      p.setXY(i, p.getX(i) * k, p.getY(i) * k);
    }
    guard.computeVertexNormals();
    add(s < 0 ? frame : blades, guard.rotateZ(from), paint, s * axle, radius);
  }
  // Carrier with a spring clip and a rear reflector.
  for (const z of [-61, -28, 28, 61])
    tube(hardware, iron, [-827, 763, z], [-330, 763, z], 6);
  for (const x of [-826, -655, -455, -330])
    tube(hardware, iron, [x, 763, -65], [x, 763, 65], 6);
  bend(
    hardware,
    steel,
    [
      [-427, 764, -50],
      [-694, 782, -45],
      [-727, 784, 0],
      [-694, 782, 45],
      [-427, 764, 50],
    ],
    5,
  );
  oval(trim, black, -830, 743, 0, 20, 32, 41);
  oval(trim, reflector, -841, 744, 0, 15, 25, 34);

  // Sprung leather saddle, seat post and clamp.
  tube(hardware, steel, seat, [-238, 884, 0], 13);
  tube(hardware, iron, [-218, 804, 0], [-225, 828, 0], 21);
  for (const s of [-1, 1]) {
    tube(hardware, steel, [-304, 845, s * 51], [-145, 878, s * 18], 5);
    tube(hardware, iron, [-231, 854, 0], [-277, 852, s * 53], 7);
    const coils = Array.from({ length: 31 }, (_, i) => [
      -300 + 17 * cos(i * 0.84),
      845 + i * 1.5,
      54 * s + 17 * sin(i * 0.84),
    ]);
    bend(hardware, steel, coils, 3.8, 32);
  }
  oval(trim, hide, -265, 895, 0, 100, 30, 94);
  oval(trim, hide, -178, 894, 0, 103, 22, 41);
  for (const s of [-1, 1])
    for (const x of [-294, -263, -232])
      oval(hardware, brass, x, 895, s * (x === -263 ? 92 : 87), 5, 5, 5);

  // Chain, rear sprocket, front chainwheel and opposing crank arms.
  hub(hardware, iron, crankX, crankY, 0, 28, 157);
  hub(hardware, iron, -axle, radius, 60, 40, 9);
  for (const sign of [-1, 1])
    tube(
      trim,
      black,
      [-axle, radius + sign * 40, 60],
      [crankX, crankY + sign * 102, 60],
      5,
    );
  tube(frame, paint, [-549, 399, 58], [-89, 413, 58], 13);
  ring(crank, iron, 0, 0, 60, 98, 7);
  ring(crank, steel, 0, 0, 67, 88, 4);
  for (let i = 0; i < 5; i++) {
    const a = (2 * PI * i) / 5;
    tube(crank, steel, [0, 0, 65], [94 * cos(a), 94 * sin(a), 65], 9, 6, 6);
  }
  for (const s of [-1, 1]) {
    hub(crank, steel, 0, 0, s * 83, 19, 15);
    tube(crank, steel, [0, 0, s * 85], [s * 156, 0, s * 92], 13, 8, 9);
    hub(crank, steel, s * 156, 0, s * 106, 9, 43);
  }
  add(pedal, new T.BoxGeometry(84, 23, 92), black);
  for (const s of [-1, 1])
    add(pedal, new T.BoxGeometry(5, 13, 67), 0xea941c, s * 42);
  tube(stand, iron, [-315, 322, -39], [-385, 9, -194], 9);
  oval(stand, black, -385, 9, -194, 28, 9, 17);

  // Quill stem, swept bars, brake controls, bell and chrome headlight.
  tube(steering, steel, [358, 836, 0], [325, 966, 0], 14);
  tube(steering, steel, [325, 956, 0], [418, 984, 0], 15);
  oval(steering, steel, 418, 984, 0, 24, 22, 26);
  for (const s of [-1, 1]) {
    bend(
      steering,
      steel,
      [
        [418, 984, 0],
        [412, 999, s * 136],
        [370, 1064, s * 218],
        [299, 1065, s * 254],
      ],
      12,
    );
    tube(steering, hide, [331, 1066, s * 241], [213, 1061, s * 291], 19, 12);
    oval(steering, steel, 213, 1061, s * 291, 9, 19, 19);
    tube(steering, steel, [337, 1064, s * 239], [344, 1017, s * 249], 7);
    tube(steering, steel, [344, 1017, s * 249], [248, 1013, s * 288], 6);
    bend(
      steering,
      black,
      [
        [344, 1017, s * 249],
        [455, 955, s * 199],
        [474, 830, s * 70],
        [409, 725, s * 31],
      ],
      3.5,
    );
  }
  oval(steering, brass, 372, 1085, 205, 34, 31, 34);
  // Its thumb lever.
  tube(steering, steel, [352, 1070, 212], [290, 1086, 226], 4);
  oval(steering, steel, 290, 1087, 226, 8, 5, 8);
  tube(steering, steel, [366, 864, 0], [441, 909, 0], 10);
  oval(steering, iron, 446, 920, 0, 56, 62, 62);
  add(
    steering,
    new T.CylinderGeometry(63, 63, 17, 24).rotateZ(PI / 2),
    steel,
    494,
    920,
  );
  oval(steering, 0xffecbc, 506, 920, 0, 17, 54, 54);
  for (let z = -40; z <= 40; z += 10) {
    const h = Math.sqrt(51 * 51 - z * z);
    bend(
      steering,
      0xe2d5b6,
      [-h, 0, h].map((y) => [
        506 + 17 * Math.sqrt(1 - (y * y + z * z) / (54 * 54)),
        920 + y,
        z,
      ]),
      1,
      5,
    );
  }

  function assemble(
    batch: Batch,
    material: T.MeshStandardMaterial,
    name: string,
    parent = scene as T.Object3D,
  ) {
    const geo = mergeGeometries(batch)
      .rotateY(PI / 2)
      .scale(0.001, 0.001, 0.001);
    const mesh = new T.Mesh(geo, material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  assemble(frame, enamel, "Frame");
  assemble(hardware, metal, "Brightwork");
  assemble(trim, mixed, "Saddle");
  assemble(stand, mixed, "Stand");
  const front = assemble(wheel, mixed, "WheelFront");
  const rear = front.clone();
  rear.name = "WheelRear";
  scene.add(rear);
  front.position.set(0, radius / 1000, -axle / 1000);
  rear.position.set(0, radius / 1000, axle / 1000);
  const fork = new T.Group();
  fork.name = "Fork";
  fork.position.copy(front.position);
  scene.add(fork);
  assemble(steering, metal, "Handlebars", fork);
  assemble(blades, enamel, "Fork blades", fork);
  for (const part of fork.children)
    part.geometry.translate(0, -fork.position.y, -fork.position.z);
  const drive = assemble(crank, metal, "Crank");
  drive.position.set(0, crankY / 1000, -crankX / 1000);
  const right = assemble(pedal, mixed, "Right pedal", drive);
  right.position.set(0.137, 0, -0.156);
  const left = right.clone();
  left.name = "Left pedal";
  left.position.copy(right.position).negate();
  drive.add(left);
  return { scene };
}
