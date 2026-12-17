import * as T from "three";
import { finished } from "../render/texture-budget.ts";
import { crate, cratePlastic } from "./produce-crate.ts";
import { bicycleModel, bicyclePaint } from "./bicycle.ts";
import {
  parkedScooter,
  scooterMap,
  scooterPaint,
  wheelOffsets,
} from "./scooter.ts";
import {
  ADS,
  BLADES,
  BOARDS,
  cableSpans,
  layoutFrontage,
  parkedBikes,
} from "./street-layout.ts";
import { unbreakable } from "../physics/props.ts";
import { AVENUES, ROWS } from "./fort-plan.ts";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Dressing } from "../types/dressing.ts";
import type { Lot } from "./street-layout.ts";
import type { Wire } from "../types/dressing.ts";

// Builds the Fort street dressing laid out by street-layout.ts through the
// instancing helpers from world.ts: put(geo, mat, colour, x, y, z, sx, sy, sz, yaw).
const V = T.Vector3,
  pi = Math.PI;

function atlasCanvas(
  width: number,
  height: number,
  cells: string[][],
  cols: number,
  draw: (
    g: CanvasRenderingContext2D,
    cell: string[],
    w: number,
    h: number,
    i: number,
  ) => void,
) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d")!;
  const w = width / cols,
    h = height / Math.ceil(cells.length / cols);
  cells.forEach((cell, i) => {
    g.save();
    g.translate((i % cols) * w, Math.floor(i / cols) * h);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    draw(g, cell, w, h, i);
    weather(g, w, h, i);
    g.restore();
  });
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return cells.map((_, i) => {
    const t = finished(map.clone());
    t.offset.set(
      ((i % cols) * w) / width + 0.002,
      1 - ((Math.floor(i / cols) + 1) * h) / height + 0.002,
    );
    t.repeat.set(w / width - 0.004, h / height - 0.004);
    t.needsUpdate = true;
    return t;
  });
}
// Sun fade, soot from above and rust bleeding from the fixings.
function weather(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
) {
  let s = seed * 9301 + 49297;
  const rand = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(40,30,20,.28)");
  fade.addColorStop(0.25, "rgba(40,30,20,0)");
  fade.addColorStop(0.8, "rgba(255,240,210,.05)");
  fade.addColorStop(1, "rgba(30,22,15,.32)");
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const x = rand() * w,
      len = h * (0.15 + rand() * 0.6);
    const streak = g.createLinearGradient(0, 0, 0, len);
    const rust = rand() < 0.4;
    streak.addColorStop(0, rust ? "rgba(110,55,20,.35)" : "rgba(20,15,10,.22)");
    streak.addColorStop(1, "rgba(20,15,10,0)");
    g.fillStyle = streak;
    g.fillRect(x, 0, 2 + rand() * 7, len);
  }
  for (let i = 0; i < 140; i++) {
    g.fillStyle = `rgba(${rand() < 0.5 ? "255,250,235" : "25,20,15"},${0.04 + rand() * 0.08})`;
    const r = 1 + rand() * 6;
    g.fillRect(rand() * w, rand() * h, r, r * (0.5 + rand()));
  }
}
const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",sans-serif';
function fit(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  px: number,
  font: string,
  weight = 800,
) {
  do g.font = `${weight} ${px--}px ${font}`;
  while (g.measureText(text).width > width && px > 12);
  g.fillText(text, x, y);
}
function signMaterials() {
  const board = atlasCanvas(2048, 1600, BOARDS, 2, (g, cell, w, h, i) => {
    const [mr, en, bg, ink] = cell;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = ink;
    g.lineWidth = 6;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (i % 3 === 0) {
      fit(g, mr, w / 2, h * 0.3, w - 80, 74, deva);
      fit(g, en, w / 2, h * 0.72, w - 80, 76, "Arial Black,Arial,sans-serif");
    } else {
      fit(
        g,
        en,
        w * 0.6,
        h * 0.52,
        w * 0.72,
        104,
        "Arial Black,Arial,sans-serif",
      );
      fit(g, mr, w * 0.13, h * 0.52, w * 0.2, 62, deva);
    }
    g.font = "600 22px Arial";
    g.fillText("☎ 2266 " + (1000 + i * 377), w - 120, h - 28);
  });
  const blade = atlasCanvas(2048, 1024, BLADES, 8, (g, cell, w, h) => {
    const [en, mr, bg, ink] = cell;
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = ink;
    g.fillRect(14, 14, w - 28, 8);
    g.fillRect(14, h - 22, w - 28, 8);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const step = (h * 0.72) / en.length;
    [...en].forEach((ch, k) =>
      fit(
        g,
        ch,
        w / 2,
        70 + step * (k + 0.5),
        w - 40,
        Math.min(150, step * 1.05),
        "Arial Black,Arial,sans-serif",
      ),
    );
    fit(g, mr, w / 2, h - 90, w - 30, 70, deva);
  });
  const ad = atlasCanvas(2048, 928, ADS, 2, (g, cell, w, h, i) => {
    const [head, sub, sky, accent] = cell;
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, sky);
    grd.addColorStop(1, "#111");
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = accent;
    g.beginPath();
    g.arc(w * 0.82, h * 0.48, h * 0.36, 0, 2 * pi);
    g.fill();
    g.fillStyle = sky;
    g.beginPath();
    g.arc(w * 0.82, h * 0.48, h * 0.25, 0, 2 * pi);
    g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "left";
    g.textBaseline = "middle";
    fit(g, head, 50, h * 0.38, w * 0.62, 120, "Arial Black,Arial,sans-serif");
    g.fillStyle = accent;
    fit(
      g,
      sub,
      54,
      h * 0.7,
      w * 0.58,
      64,
      i % 2 ? deva : "Arial,sans-serif",
      700,
    );
  });
  const mat = (map: T.Texture) =>
    new T.MeshStandardMaterial({ map, roughness: 0.72, side: T.FrontSide });
  return {
    board: board.map(mat),
    blade: blade.map(mat),
    ad: ad.map(mat),
  };
}

// Two instanced batches for the whole street. Only the tank and bodywork
// take the instance tint, so dark paint doesn't swallow the spokes and lamps.
export function parkedMotorbike() {
  const frame: T.BufferGeometry[] = [],
    panels: T.BufferGeometry[] = [];
  const rubber = 0x191a1b,
    steel = 0xacaeae,
    black = 0x292a2d,
    paint = 0xffffff;
  function add(
    g: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    g.translate(x, y, z);
    const c = new T.Color(color),
      n = g.attributes.position.count;
    const tint = new T.BufferAttribute(new Float32Array(n * 3), 3);
    for (let i = 0; i < n; i++) tint.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute("color", tint);
    (color === paint ? panels : frame).push(g);
  }
  function rod(
    a: number[],
    b: number[],
    r: number,
    c: number,
    r2 = r,
    segments = 6,
  ) {
    const p = new V(...a),
      q = new V(...b),
      axis = q.clone().sub(p);
    const g = new T.CylinderGeometry(r2, r, axis.length(), segments);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), axis.normalize()),
    );
    add(g, c, ...p.lerp(q, 0.5).toArray());
  }
  function oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
  ) {
    add(new T.SphereGeometry(1, 10, 6).scale(w, h, d), c, x, y, z);
  }
  for (const x of [-0.67, 0.68]) {
    add(
      new T.TorusGeometry(0.26, 0.058, 6, 20).scale(1, 1, x < 0 ? 1.45 : 1),
      rubber,
      x,
      0.318,
      0,
    );
    add(new T.TorusGeometry(0.206, 0.012, 4, 20), steel, x, 0.318, 0);
    rod([x, 0.318, -0.07], [x, 0.318, 0.07], 0.08, steel, 0.08, 10);
    for (let i = 0; i < 5; i++) {
      const a = (i * pi) / 5;
      const dx = 0.206 * Math.cos(a),
        dy = 0.206 * Math.sin(a);
      rod(
        [x - dx, 0.318 - dy, 0],
        [x + dx, 0.318 + dy, 0],
        0.012,
        black,
        0.012,
        4,
      );
    }
    add(
      new T.TorusGeometry(0.306, 0.052, 6, 10, 2.1)
        .scale(1, 1, 1.6)
        .rotateZ(0.52),
      paint,
      x,
      0.318,
      0,
    );
  }
  oval(0.19, 0.791, 0, 0.254, 0.164, 0.185, paint);
  oval(-0.243, 0.611, 0, 0.197, 0.121, 0.142, paint);
  oval(-0.427, 0.761, 0, 0.405, 0.063, 0.161, 0x37251f);
  add(new T.BoxGeometry(0.27, 0.082, 0.233), paint, -0.672, 0.685, 0);
  add(new T.BoxGeometry(0.06, 0.062, 0.171), 0xd83428, -0.828, 0.69, 0);
  add(
    new T.BoxGeometry(0.043, 0.105, 0.185).rotateZ(0.28),
    0xe9dfbd,
    -0.838,
    0.59,
    0,
  );
  add(new T.BoxGeometry(0.319, 0.163, 0.273), black, 0.031, 0.368, 0);
  for (let i = 0; i < 4; i++)
    add(
      new T.BoxGeometry(0.168, 0.021, 0.28),
      steel,
      0.107 + i * 0.009,
      0.466 + i * 0.043,
      0,
    );
  rod([-0.015, 0.367, -0.16], [-0.015, 0.367, 0.16], 0.092, steel, 0.092, 10);
  for (const s of [-1, 1]) {
    const z = 0.105 * s;
    rod([0.68, 0.318, z], [0.44, 0.991, z], 0.024, steel);
    rod([0.68, 0.318, z], [0.566, 0.646, z], 0.032, black);
    rod([-0.67, 0.318, z], [-0.084, 0.372, z], 0.028, black);
    rod([-0.61, 0.335, z], [-0.436, 0.713, z], 0.031, steel);
    rod([0.24, 0.261, z], [0.416, 0.881, z], 0.023, black);
    rod([0.24, 0.261, z], [-0.412, 0.69, z], 0.022, black);
    rod([0.448, 0.99, 0], [0.362, 1.044, s * 0.347], 0.017, black);
    rod([0.398, 1.04, 0.211 * s], [0.432, 1.19, s * 0.316], 0.009, steel);
    oval(0.432, 1.19, s * 0.316, 0.022, 0.044, 0.065, black);
    oval(-0.797, 0.69, 0.18 * s, 0.035, 0.029, 0.03, 0xed9325);
  }
  rod([0.449, 0.891, 0], [0.619, 0.891, 0], 0.119, black, 0.119, 12);
  rod([0.619, 0.891, 0], [0.638, 0.891, 0], 0.105, 0xffefc0, 0.105, 12);
  rod([0.249, 0.29, 0.126], [-0.298, 0.261, 0.195], 0.024, steel);
  rod([-0.298, 0.261, 0.195], [-0.837, 0.394, 0.213], 0.041, black, 0.055);
  rod([-0.803, 0.385, 0.213], [-0.857, 0.399, 0.213], 0.057, steel);
  rod([-0.152, 0.337, -0.102], [-0.239, 0.004, -0.226], 0.015, black);
  return { frame: mergeGeometries(frame), panels: mergeGeometries(panels) };
}

export function streetDress({
  put,
  beam,
  base,
  plane,
  shade,
  posts,
  art,
  frontage,
  staticBikes = true,
  cables = [],
  declare = unbreakable,
}: Omit<Dressing, "box"> & {
  frontage: Lot[];
  staticBikes?: boolean;
  cables?: Wire[];
}) {
  const { blades, boards, hoardings, clutter } = layoutFrontage(frontage);
  const signs = signMaterials();
  const cube = new T.BoxGeometry(),
    drum = new T.CylinderGeometry(0.5, 0.5, 1, 14),
    taper = new T.CylinderGeometry(0.5, 0.36, 1, 12, 1, true),
    sack = new T.IcosahedronGeometry(0.5, 1);
  const plastic = new T.MeshStandardMaterial({ roughness: 0.68 }),
    steel = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.55 }),
    jute = new T.MeshStandardMaterial({ roughness: 0.97 });
  plastic.side = T.DoubleSide;
  const metal = 0x3d3b39;
  for (const b of blades) {
    const s = Math.sin(b.yaw - pi / 2),
      c = Math.cos(b.yaw - pi / 2);
    put(
      cube,
      base,
      0x2c2a28,
      b.x,
      b.y,
      b.z,
      b.w + 0.04,
      b.h + 0.06,
      0.09,
      b.yaw,
    );
    for (const side of [1, -1]) {
      // Faces stand 1.5 cm proud of the 9 cm box: closer and the dark box
      // z-fights through the art at distance.
      const ox = Math.sin(b.yaw) * side * 0.06,
        oz = Math.cos(b.yaw) * side * 0.06;
      put(
        plane,
        signs.blade[b.id],
        0xffffff,
        b.x + ox,
        b.y,
        b.z + oz,
        b.w,
        b.h,
        1,
        side > 0 ? b.yaw : b.yaw + pi,
      );
    }
    // Two iron arms back to the wall.
    for (const dy of [-0.42, 0.42]) {
      const y = b.y + dy * b.h;
      beam(
        new V(b.x - s * (b.w / 2 + 0.26), y, b.z - c * (b.w / 2 + 0.26)),
        new V(b.x - s * (b.w / 2 - 0.02), y, b.z - c * (b.w / 2 - 0.02)),
        0.035,
        metal,
      );
    }
  }
  for (const b of boards) {
    const nx = Math.sin(b.yaw),
      nz = Math.cos(b.yaw);
    put(
      cube,
      base,
      0x34302b,
      b.x,
      b.y,
      b.z,
      b.w + 0.08,
      b.h + 0.08,
      0.1,
      b.yaw,
    );
    put(
      plane,
      signs.board[b.id],
      0xffffff,
      b.x + nx * 0.065,
      b.y,
      b.z + nz * 0.065,
      b.w,
      b.h,
      1,
      b.yaw,
    );
  }
  for (const h of hoardings) {
    const nx = Math.sin(h.yaw),
      nz = Math.cos(h.yaw);
    const tx = Math.cos(h.yaw),
      tz = -Math.sin(h.yaw);
    const mid = h.y + h.lift + h.h / 2;
    for (const u of h.wall ? [] : [-h.w * 0.3, h.w * 0.3]) {
      const fx = h.x + tx * u,
        fz = h.z + tz * u;
      beam(new V(fx, h.y, fz), new V(fx, mid + h.h / 2, fz), 0.16, 0x4a4744);
      beam(
        new V(fx - nx * 1.6, h.y, fz - nz * 1.6),
        new V(fx, mid, fz),
        0.09,
        0x4a4744,
      );
      beam(
        new V(fx - nx * 1.6, h.y, fz - nz * 1.6),
        new V(fx - nx * 0.1, h.y + h.lift, fz - nz * 0.1),
        0.06,
        0x4a4744,
      );
    }
    put(
      cube,
      base,
      0x55524d,
      h.x + nx * 0.12,
      mid,
      h.z + nz * 0.12,
      h.w + 0.24,
      h.h + 0.24,
      0.16,
      h.yaw,
    );
    // Catwalk and lamps under the board.
    if (!h.wall)
      put(
        cube,
        base,
        0x3b3936,
        h.x + nx * 0.55,
        h.y + h.lift - 0.05,
        h.z + nz * 0.55,
        h.w,
        0.06,
        0.8,
        h.yaw,
      );
    const lampY = h.wall ? mid + h.h / 2 + 0.12 : h.y + h.lift;
    for (const u of [-h.w * 0.35, 0, h.w * 0.35])
      beam(
        new V(h.x + tx * u + nx * 0.25, lampY, h.z + tz * u + nz * 0.25),
        new V(
          h.x + tx * u + nx * 1.1,
          lampY + (h.wall ? 0.25 : 0.5),
          h.z + tz * u + nz * 1.1,
        ),
        0.05,
        0x2f2e2c,
      );
    const material =
      h.id < ADS.length ? signs.ad[h.id] : art.posters[h.id - ADS.length];
    put(
      plane,
      material,
      0xffffff,
      h.x + nx * 0.215,
      mid,
      h.z + nz * 0.215,
      h.w,
      h.h,
      1,
      h.yaw,
    );
  }
  const palette = [0x8e2a22, 0x2a4f7c, 0xb38f2c, 0x35603e, 0xb9b5aa];
  const scooter = staticBikes && parkedScooter();
  const bicycle = staticBikes && bicycleModel().scene;
  if (bicycle) bicycle.updateMatrixWorld(true);
  const finish = (roughness: number, metalness: number) =>
    new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const enamel = finish(0.29, 0.25),
    brightwork = finish(0.31, 0.55),
    upholstery = finish(0.78, 0.02);
  if (scooter) upholstery.map = scooterMap();
  // Footprints of what gives way when a car ploughs into it; parked
  // two-wheelers stay put.
  const loose: Record<string, { w: number; d: number; h: number }> = {
    crates: { w: 1.08, d: 0.4, h: 1.4 },
    sacks: { w: 1.5, d: 0.6, h: 0.75 },
    drum: { w: 0.58, d: 0.58, h: 0.98 },
    stools: { w: 0.86, d: 0.36, h: 0.75 },
    cylinders: { w: 1.04, d: 0.32, h: 0.95 },
    bin: { w: 0.64, d: 0.64, h: 0.93 },
    aboard: { w: 0.56, d: 0.6, h: 0.98 },
  };
  for (const c of clutter) {
    const shape = loose[c.kind];
    if (!shape) clutterItem(c);
    else
      declare(c.kind, c.x, c.z, { ...shape, yaw: c.yaw, y: 0.11 }, () =>
        clutterItem(c),
      );
  }
  function clutterItem(c: {
    kind: string;
    x: number;
    z: number;
    yaw: number;
    seed: number;
    radius: number;
  }) {
    const s = Math.sin(c.yaw),
      k = Math.cos(c.yaw);
    // u along the wall, t away from it.
    const at = (u: number, t: number): [number, number] => [
      c.x + k * u + s * t,
      c.z - s * u + k * t,
    ];
    // Keep the footprint aligned with the prop's local axis. Low stacks
    // clear the player's feet during jumps.
    const solid = (u: number, radius: number, top: number) =>
      posts.push([...at(u, 0), radius, top]);
    const tone = palette[c.seed % palette.length];
    switch (c.kind) {
      case "crates": {
        const cols = 1 + (c.seed % 2);
        const near = Math.hypot(c.x - 72, c.z - 30) < 72;
        for (let col = 0; col < cols; col++)
          solid(
            (col - (cols - 1) / 2) * 0.56,
            0.24,
            0.76 + ((c.seed >> col) % 3) * 0.32,
          );
        for (let col = 0; col < cols; col++)
          for (let n = 0; n < 2 + ((c.seed >> col) % 3); n++) {
            const [x, z] = at((col - (cols - 1) / 2) * 0.56, 0);
            put(
              near ? crate : cube,
              near ? cratePlastic : plastic,
              palette[(c.seed + col + n * 3) % 4],
              x,
              0.27 + n * 0.32,
              z,
              0.52,
              0.32,
              0.36,
              c.yaw + n * 0.05,
            );
          }
        break;
      }
      case "sacks":
        for (const u of [-0.5, 0, 0.5]) solid(u, 0.27, 0.82);
        for (let n = 0; n < 5; n++) {
          const [x, z] = at((n % 3) * 0.5 - 0.5, n > 2 ? -0.08 : 0);
          put(
            sack,
            jute,
            n % 2 ? 0x7d6849 : 0x8f7a58,
            x,
            n > 2 ? 0.62 : 0.33,
            z,
            0.48,
            0.38,
            0.66,
            c.yaw + n,
          );
        }
        break;
      case "drum": {
        solid(0, 0.29, 1.085);
        const [x, z] = at(0, 0);
        put(
          drum,
          plastic,
          c.seed % 2 ? 0x24507a : 0x2f5f74,
          x,
          0.58,
          z,
          0.58,
          0.92,
          0.58,
        );
        put(drum, plastic, 0x1c3e60, x, 1.06, z, 0.4, 0.05, 0.4);
        break;
      }
      case "stools":
        for (const u of [-0.25, 0.25]) solid(u, 0.18, 0.83);
        for (let col = 0; col < 2; col++)
          for (let n = 0; n < 3 + col; n++) {
            const [x, z] = at(col * 0.5 - 0.25, 0);
            put(
              taper,
              plastic,
              col ? 0x9a2b22 : 0x2f5a8f,
              x,
              0.35 + n * 0.09,
              z,
              0.36,
              0.42,
              0.36,
            );
          }
        break;
      case "cylinders":
        for (const u of [-0.36, 0, 0.36]) solid(u, 0.16, 1.03);
        for (let n = 0; n < 3; n++) {
          const [x, z] = at(n * 0.36 - 0.36, 0);
          put(drum, steel, 0xa4271f, x, 0.52, z, 0.32, 0.8, 0.32);
          put(drum, steel, 0x6b6a66, x, 0.97, z, 0.12, 0.12, 0.12);
        }
        break;
      case "bin": {
        solid(0, 0.32, 1.03);
        const [x, z] = at(0, 0);
        put(taper, plastic, 0x2f6d3b, x, 0.55, z, 0.62, 0.9, 0.62);
        put(drum, plastic, 0x25562f, x, 1.01, z, 0.64, 0.04, 0.64);
        break;
      }
      case "aboard": {
        solid(0, 0.31, 1.07);
        for (const lean of [-0.16, 0.16]) {
          const [x, z] = at(0, lean * 1.5);
          const q = new T.Quaternion().setFromEuler(
            new T.Euler(lean, c.yaw, 0, "YXZ"),
          );
          put(
            cube,
            base,
            tone === 0xe9e5da ? 0x2a2a2a : tone,
            x,
            0.62,
            z,
            0.56,
            0.88,
            0.03,
            q,
          );
        }
        break;
      }
      case "scooter": {
        if (!scooter) break;
        const tint = scooterPaint[c.seed % scooterPaint.length];
        const place = (
          geo: T.BufferGeometry,
          mat: T.MeshStandardMaterial,
          color: number,
        ) => put(geo, mat, color, c.x, 0.11, c.z, 1, 1, 1, c.yaw);
        place(scooter.enamel, enamel, tint);
        place(scooter.trim, brightwork, 0xffffff);
        place(scooter.matte, upholstery, 0xffffff);
        // A soft contact patch under the wheels and stand in shaded streets.
        const flat = new T.Quaternion().setFromEuler(
          new T.Euler(-pi / 2, c.yaw, 0, "YXZ"),
        );
        put(plane, shade, 0xffffff, c.x, 0.114, c.z, 1.97, 0.7, 1, flat);
        for (const offset of wheelOffsets) {
          const [x, z] = at(offset, 0);
          put(plane, shade, 0xffffff, x, 0.115, z, 0.47, 0.26, 1, flat);
        }
        // Seat, step-through and steering column have different jump clearances.
        solid(-0.639, 0.235, 0.91);
        solid(-0.292, 0.24, 0.91);
        solid(0.053, 0.19, 0.35);
        solid(0.364, 0.233, 1.17);
        solid(0.65, 0.175, 0.62);
        break;
      }
      case "bicycle": {
        if (!bicycle) break;
        for (const u of [-0.61, -0.3, 0, 0.3, 0.61]) solid(u, 0.13, 1.18);
        const tint = bicyclePaint[c.seed % bicyclePaint.length];
        bicycle.traverse((part) => {
          if (!part.isMesh) return;
          const e = part.matrixWorld.elements;
          const [x, z] = at(-e[14], e[12]);
          const painted = part.name === "Frame" || part.name === "Fork blades";
          put(
            part.geometry,
            part.material,
            painted ? tint : 0xffffff,
            x,
            0.11 + e[13],
            z,
            1,
            1,
            1,
            c.yaw - pi / 2,
          );
        });
        break;
      }
    }
  }
  const blocksZ = ROWS.map((j) => 84 * j);
  if (staticBikes) {
    const bikeGeo = parkedMotorbike(),
      bikePaint = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.38,
        metalness: 0.35,
      });
    for (const b of parkedBikes(AVENUES.slice(1), blocksZ)) {
      // Cover the whole wheelbase along local X, including the two tyres.
      for (const offset of [-0.78, -0.39, 0, 0.39, 0.78])
        posts.push([
          b.x + Math.cos(b.yaw) * offset,
          b.z - Math.sin(b.yaw) * offset,
          0.21,
          1.12,
        ]);
      put(bikeGeo.frame, bikePaint, 0xffffff, b.x, 0.11, b.z, 1, 1, 1, b.yaw);
      put(bikeGeo.panels, bikePaint, b.tint, b.x, 0.11, b.z, 1, 1, 1, b.yaw);
    }
  }
  // Cable bundles strung between facades across the market avenues.
  for (const span of cableSpans(AVENUES.slice(1), blocksZ))
    cables.push({
      a: span.from,
      b: span.to,
      r: span.width / 2,
      sag: span.sag,
    });
}
