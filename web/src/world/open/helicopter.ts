// Four-blade light utility helicopter, nose towards +Z. Dimensions in metres.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { aircraft } from "./airport-layout.ts";
const { paint, trim, span } = aircraft.helicopter;
const white = 0xfaf7e7,
  black = 0x14212c,
  metal = 0x85919d,
  rubber = 0x202429;
const V = T.Vector3,
  pi = Math.PI;
type XYZ = [number, number, number];

// Batch the fixed parts and each set of rotating parts independently.
function parts() {
  const pieces: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, col: number) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute("uv");
    const rgb = new T.Color(col);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(geo);
  }
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    a = 0,
  ) {
    add(new T.BoxGeometry(w, h, d).rotateX(a).translate(x, y, z), c);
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
    add(new T.SphereGeometry(1, 24, 16).scale(w, h, d).translate(x, y, z), c);
  }
  function rod(c: number, a: XYZ, b: XYZ, r: number, end = r) {
    const start = new V(...a),
      to = new V(...b),
      dir = to.clone().sub(start);
    add(
      new T.CylinderGeometry(end, r, dir.length(), 12)
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(
            new V(0, 1, 0),
            dir.normalize(),
          ),
        )
        .translate(...start.lerp(to, 0.5).toArray()),
      c,
    );
  }
  function mesh() {
    const m = new T.Mesh(
      mergeGeometries(pieces),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.42,
        metalness: 0.17,
        side: T.DoubleSide,
      }),
    );
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  return { add, box, oval, rod, mesh };
}

export function helicopter() {
  const { add, box, oval, rod, mesh } = parts();
  // Stations along the cabin: centre height, beam radius and depth radius.
  const stations = [
    [-2.65, 1.8, 0.17, 0.2],
    [-2.15, 1.66, 0.48, 0.47],
    [-1.5, 1.51, 0.76, 0.76],
    [-1, 1.46, 0.91, 0.91],
    [-0.7, 1.45, 0.96, 0.98],
    [0.38, 1.45, 1, 1],
    [0.51, 1.45, 1, 1],
    [1.56, 1.44, 0.96, 0.98],
    [1.65, 1.43, 0.95, 0.97],
    [2, 1.37, 0.88, 0.87],
    [2.39, 1.26, 0.74, 0.69],
    [2.72, 1.14, 0.52, 0.46],
    [2.91, 1.09, 0.25, 0.23],
    [2.96, 1.09, 0.0001, 0.0001],
  ];
  const panes: T.BufferGeometry[] = [];
  function skin(i: number, t: number, k = 1): XYZ {
    const [z, y, w, h] = stations[i];
    return [w * Math.sin(t) * k, y + h * Math.cos(t) * k, z];
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < stations.length - 1; i++) {
      const wind = i >= 8 && i < 13,
        window = i === 4 || i === 6;
      const cuts = [0, 0.035, 0.7, 1.73, 1.84, 1.97, 2.14, 2.28, pi];
      for (let j = 0; j < cuts.length - 1; j++) {
        const glass = (wind && j >= 1 && j <= 3) || (window && j === 2);
        const start = cuts[j],
          arc = cuts[j + 1] - start;
        const g = new T.PlaneGeometry(1, 1, 1, Math.ceil(arc * 15)),
          p = g.attributes.position;
        for (let n = 0; n < p.count; n++) {
          const u = i + (n % 2),
            t = side * (start + arc * (0.5 - p.getY(n)));
          p.setXYZ(n, ...skin(u, t));
          // Share the normal at adjacent stations across paint and glass seams.
          const along = new V(
            ...skin(Math.min(stations.length - 1, u + 1), t),
          ).sub(new V(...skin(Math.max(0, u - 1), t)));
          const across = new V(...skin(u, t + 0.001)).sub(
            new V(...skin(u, t - 0.001)),
          );
          const normal = across.cross(along).normalize().multiplyScalar(side);
          g.attributes.normal.setXYZ(n, normal.x, normal.y, normal.z);
        }
        if (glass) panes.push(g);
        else
          add(
            g,
            (wind && j === 0) || ((window || i === 5 || i === 7) && j === 1)
              ? black
              : j === 5
                ? trim
                : j === 6
                  ? white
                  : j >= 7 || i < 3
                    ? paint
                    : white,
          );
      }
    }
    // Door cut lines, rubber window seals and handles follow the shell.
    for (const i of [4, 5, 6, 7, 8]) {
      for (let j = 0; j < 20; j++) {
        const t = 0.63 + j * 0.097;
        rod(
          black,
          skin(i, side * t, 1.003),
          skin(i, side * (t + 0.097), 1.003),
          t < 1.76 ? 0.018 : 0.008,
        );
      }
      if (i === 4 || i === 6) {
        for (const t of [0.7, 1.73, 2.57])
          rod(
            black,
            skin(i, t * side, 1.004),
            skin(i + 1, t * side, 1.004),
            t > 2 ? 0.009 : 0.021,
          );
        const [x, y, z] = skin(i, side * 1.79, 1.025);
        box(black, x, y, z + 0.24, 0.05, 0.044, 0.205);
      }
    }
    const s = side;
    // Seats, headrests, harnesses and controls.
    for (const z of [-0.35, 0.88]) {
      const x = s * 0.43;
      box(black, x, 1, z, 0.57, 0.16, 0.52);
      box(0x485663, x, 1.32, z - 0.22, 0.55, 0.71, 0.14, -0.14);
      box(black, x, 1.8, z - 0.29, 0.31, 0.2, 0.1, -0.14);
      for (const d of [-1, 1])
        box(black, x + d * 0.149, 1.36, z - 0.143, 0.057, 0.61, 0.025, -0.14);
    }
    rod(metal, [s * 0.43, 0.8, 1.29], [s * 0.43, 1.28, 1.14], 0.022);
    rod(black, [s * 0.43, 1.26, 1.14], [s * 0.43, 1.41, 1.16], 0.034);
    // Landing gear with swept toes and entry steps.
    rod(black, [s * 0.99, 0.065, -1.53], [s * 0.99, 0.065, 1.81], 0.066);
    rod(black, [s * 0.99, 0.065, 1.81], [s * 0.99, 0.19, 2.12], 0.066, 0.052);
    rod(black, [s * 0.99, 0.19, 2.12], [s * 0.99, 0.34, 2.23], 0.052, 0.037);
    for (const z of [-0.87, 1.31]) {
      rod(metal, [s * 0.99, 0.1, z], [s * 0.56, 0.82, z], 0.055);
      rod(black, [s * 0.99, 0.1, z], [s * 0.9, 0.25, z], 0.075);
      rod(metal, [s * 0.84, 0.33, z], [s * 1.12, 0.33, z], 0.028);
    }
    rod(black, [s * 1.12, 0.33, -0.95], [s * 1.12, 0.33, 1.42], 0.037);
    // Turbine intake, cooling slots and rolled exhaust lip.
    oval(black, s * 0.42, 2.438, 0.27, 0.185, 0.17, 0.345);
    for (let j = 0; j < 8; j++)
      box(black, s * 0.58, 2.39, -0.39 - j * 0.072, 0.044, 0.19, 0.036, -0.31);
    rod(metal, [s * 0.36, 2.45, -1.15], [s * 0.49, 2.64, -1.94], 0.205, 0.146);
    rod(rubber, [s * 0.49, 2.64, -1.94], [s * 0.494, 2.648, -1.966], 0.125);
    box(paint, s * 0.77, 1.995, -5.18, 1.54, 0.078, 0.52);
    box(trim, s * 1.51, 2.055, -5.18, 0.09, 0.21, 0.54);
  }
  box(black, 0, 0.78, 0.44, 1.29, 0.09, 2.68);
  box(black, 0, 1.23, 1.79, 1.25, 0.48, 0.29, -0.16);
  for (const x of [-0.4, 0, 0.4])
    box(0x62bac3, x, 1.3, 1.628, 0.31, 0.22, 0.025, -0.16);
  // The engine fairings, without what would hang through the cabin roof.
  const inCabin = (x: number, y: number, z: number) => {
    const i = stations.findIndex((s) => s[0] >= z);
    if (i < 1) return false;
    const [a, b] = [stations[i - 1], stations[i]],
      t = (z - a[0]) / (b[0] - a[0]);
    const [, mid, wide, high] = a.map((v, k) => v + (b[k] - v) * t);
    return (x / wide) ** 2 + ((y - mid) / high) ** 2 < 0.94;
  };
  for (const [c, y, z, w, h, d] of [
    [paint, 2.32, -0.64, 0.625, 0.49, 1.27],
    [white, 2.12, -1.06, 0.72, 0.37, 1.29],
  ]) {
    const g = new T.SphereGeometry(1, 48, 32).scale(w, h, d).translate(0, y, z),
      p = g.attributes.position,
      kept: number[] = [];
    for (let i = 0; i < g.index!.count; i += 3) {
      const corners = [0, 1, 2].map((k) => g.index!.getX(i + k));
      if (corners.some((v) => !inCabin(p.getX(v), p.getY(v), p.getZ(v))))
        kept.push(...corners);
    }
    g.setIndex(kept);
    add(g, c);
  }
  rod(paint, [0, 1.72, -1.83], [0, 2.17, -7.39], 0.363, 0.105);
  for (const z of [-6.65, -6.34])
    rod(trim, [0, 2.086, z], [0, 2.1, z + 0.17], 0.153, 0.16);
  box(paint, 0, 2.29, -7.04, 0.134, 2.36, 0.61, -0.31);
  box(trim, 0, 3.37, -7.39, 0.14, 0.22, 0.63, -0.31);

  rod(metal, [0, 2.65, 0], [0, 3.19, 0], 0.088);
  for (const y of [2.84, 2.96, 3.13])
    rod(black, [0, y, 0], [0, y + 0.057, 0], 0.195);
  for (const s of [-1, 1])
    rod(metal, [s * 0.17, 2.86, 0], [s * 0.31, 3.15, 0], 0.022);
  rod(metal, [0, 2.18, -7.11], [0.26, 2.18, -7.11], 0.09);
  // Rounded chin fairing and recessed landing lamp.
  oval(paint, 0, 0.89, 2.704, 0.268, 0.192, 0.256);
  rod(black, [0, 0.88, 2.917], [0, 0.88, 2.967], 0.123, 0.102);
  oval(white, 0, 0.88, 2.965, 0.084, 0.084, 0.026);
  const body = mesh();
  body.name = "Parked helicopter";
  for (const [x, y, z, color] of [
    [0, 3.51, -7.45, 0xff2822],
    [1.55, 2.15, -5.18, 0xff1526],
    [-1.55, 2.15, -5.18, 0x15ff87],
  ]) {
    const lamp = new T.Mesh(
      new T.SphereGeometry(0.067, 10, 8),
      new T.MeshBasicMaterial({ color }),
    );
    lamp.position.set(x, y, z);
    body.add(lamp);
  }
  const glass = new T.Mesh(
    mergeGeometries(panes),
    new T.MeshPhongMaterial({
      color: 0x286083,
      specular: 0xb8deed,
      shininess: 36,
      transparent: true,
      opacity: 0.43,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  body.add(glass);
  // Operator lettering on both sides of the boom.
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "italic bold 59px sans-serif";
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.fillText("SAGAR AIR", 256, 53);
    const map = new T.CanvasTexture(canvas);
    for (const s of [-1, 1]) {
      const mark = new T.Mesh(
        new T.PlaneGeometry(1.98, 0.25),
        new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      );
      mark.position.set(s * 0.295, 1.866, -3.65);
      mark.rotation.set(0.077, (s * pi) / 2 + 0.046 * s, 0, "XYZ");
      body.add(mark);
    }
  }
  for (const tail of [false, true]) {
    const rotor = new T.Group();
    rotor.name = "Rotor";
    if (tail) rotor.position.set(0.27, 2.18, -7.11);
    else rotor.position.set(0, 3.18, 0);
    const blades = parts(),
      r = tail ? 0.83 : span / 2;
    blades.oval(metal, 0, 0, 0, 0.047 * r, 0.024 * r, 0.047 * r);
    for (let j = 0; j < (tail ? 2 : 4); j++) {
      const angle = j * (tail ? pi : pi / 2);
      for (const [start, end, c] of [
        [0.04, 0.12, metal],
        [0.12, 0.91, black],
        [0.91, 0.95, white],
        [0.95, 1, trim],
      ]) {
        const width = tail ? 0.096 : 0.235;
        blades.add(
          new T.BoxGeometry(
            (end - start) * r,
            0.009 * r,
            start < 0.1 ? width * 0.58 : width,
          )
            .translate(((start + end) * r) / 2, 0, 0)
            .rotateY(angle),
          c,
        );
      }
    }
    const blade = blades.mesh();
    blade.material.transparent = true;
    const blur = new T.Mesh(
      new T.RingGeometry(0.11 * r, r, 80).rotateX(-pi / 2),
      new T.MeshBasicMaterial({
        color: 0x384452,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      }),
    );
    if (tail) rotor.rotation.z = -pi / 2;
    rotor.add(blade, blur);
    body.add(rotor);
  }
  return body;
}
export function spin(rotors: T.Object3D[], power: number, dt: number) {
  const blur = T.MathUtils.smoothstep(power, 0.36, 0.93);
  for (const rotor of rotors) {
    rotor.rotateY(dt * power * (rotor.position.x ? 206 : 41));
    const [blade, disc] = rotor.children as T.Mesh<
      T.BufferGeometry,
      T.Material
    >[];
    blade.material.opacity = 1 - 0.82 * blur;
    disc.material.opacity = 0.135 * blur;
    disc.visible = blur > 0;
  }
}
