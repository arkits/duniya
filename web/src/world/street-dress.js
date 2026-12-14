import * as T from "three";
import {
  ADS,
  BLADES,
  BOARDS,
  cableSpans,
  layoutFrontage,
  parkedBikes,
} from "./street-layout.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Builds the Fort street dressing laid out by street-layout.js through the
// instancing helpers from world.js: put(geo, mat, colour, x, y, z, sx, sy, sz, yaw).
const V = T.Vector3,
  pi = Math.PI;

function atlasCanvas(width, height, cells, cols, draw) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const g = c.getContext("2d");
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
    const t = map.clone();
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
function weather(g, w, h, seed) {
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
function fit(g, text, x, y, width, px, font, weight = 800) {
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
  const mat = (map) =>
    new T.MeshStandardMaterial({ map, roughness: 0.72, side: T.FrontSide });
  return {
    board: board.map(mat),
    blade: blade.map(mat),
    ad: ad.map(mat),
  };
}

// A low-poly parked motorcycle baked into one geometry with vertex colours.
// White parts take the per-instance paint; dark and chrome parts stay put.
function motorbike() {
  const parts = [];
  const add = (geo, color, x, y, z, rx = 0, rz = 0) => {
    geo = geo.toNonIndexed();
    geo.rotateX(rx).rotateZ(rz).translate(x, y, z);
    const c = new T.Color(color),
      n = geo.attributes.position.count;
    geo.setAttribute(
      "color",
      new T.Float32BufferAttribute(
        Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(),
        3,
      ),
    );
    parts.push(geo);
  };
  const tyre = 0x0d0d0d,
    chrome = 0x8a8a86,
    black = 0x1a1a1a,
    paint = 0xffffff;
  for (const x of [-0.66, 0.66]) {
    add(new T.TorusGeometry(0.27, 0.065, 6, 18), tyre, x, 0.33, 0);
    add(
      new T.CylinderGeometry(0.21, 0.21, 0.04, 14),
      chrome,
      x,
      0.33,
      0,
      pi / 2,
    );
    add(
      new T.CylinderGeometry(0.29, 0.29, 0.1, 12, 1, true, 0, pi),
      paint,
      x,
      0.37,
      0,
      pi / 2,
      0,
    );
  }
  add(new T.BoxGeometry(0.42, 0.3, 0.26), 0x2b2b2b, 0.02, 0.43, 0);
  add(
    new T.SphereGeometry(0.5, 10, 6).scale(0.5, 0.22, 0.28),
    paint,
    0.2,
    0.8,
    0,
  );
  add(new T.BoxGeometry(0.62, 0.08, 0.27), black, -0.28, 0.8, 0);
  add(new T.BoxGeometry(0.4, 0.2, 0.2), paint, -0.32, 0.64, 0);
  add(new T.BoxGeometry(0.5, 0.04, 0.12), black, -0.66, 0.66, 0, 0, -0.35);
  for (const z of [-0.1, 0.1])
    add(
      new T.CylinderGeometry(0.022, 0.022, 0.72, 6),
      chrome,
      0.6,
      0.66,
      z,
      0,
      0.35,
    );
  add(new T.BoxGeometry(0.05, 0.04, 0.72), black, 0.49, 1.03, 0);
  add(new T.SphereGeometry(0.09, 8, 6), chrome, 0.74, 0.92, 0);
  add(
    new T.CylinderGeometry(0.045, 0.045, 0.8, 8),
    chrome,
    -0.35,
    0.33,
    0.16,
    0,
    pi / 2 - 0.08,
  );
  add(
    new T.CylinderGeometry(0.02, 0.02, 0.3, 5),
    black,
    0.1,
    0.15,
    -0.16,
    0,
    0.5,
  );
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  return geo;
}

export function streetDress({ put, beam, base, plane, posts, art, frontage }) {
  const { blades, boards, hoardings, clutter } = layoutFrontage(frontage);
  const signs = signMaterials();
  const cube = new T.BoxGeometry(),
    drum = new T.CylinderGeometry(0.5, 0.5, 1, 14),
    taper = new T.CylinderGeometry(0.5, 0.36, 1, 12, 1, true),
    sack = new T.IcosahedronGeometry(0.5, 1),
    tyre = new T.TorusGeometry(0.31, 0.03, 6, 20);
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
      const ox = Math.sin(b.yaw) * side * 0.047,
        oz = Math.cos(b.yaw) * side * 0.047;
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
      b.x + nx * 0.052,
      b.y,
      b.z + nz * 0.052,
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
      h.x + nx * 0.205,
      mid,
      h.z + nz * 0.205,
      h.w,
      h.h,
      1,
      h.yaw,
    );
  }
  const palette = [0x8e2a22, 0x2a4f7c, 0xb38f2c, 0x35603e, 0xb9b5aa];
  for (const c of clutter) {
    const s = Math.sin(c.yaw),
      k = Math.cos(c.yaw);
    // u along the wall, t away from it.
    const at = (u, t) => [c.x + k * u + s * t, c.z - s * u + k * t];
    if (c.radius) posts.push([c.x, c.z]);
    const tone = palette[c.seed % palette.length];
    switch (c.kind) {
      case "crates": {
        const cols = 1 + (c.seed % 2);
        for (let col = 0; col < cols; col++)
          for (let n = 0; n < 2 + ((c.seed >> col) % 3); n++) {
            const [x, z] = at((col - (cols - 1) / 2) * 0.56, 0);
            put(
              cube,
              plastic,
              palette[(c.seed + col + n * 3) % 4],
              x,
              0.29 + n * 0.32,
              z,
              0.52,
              0.3,
              0.36,
              c.yaw + n * 0.05,
            );
          }
        break;
      }
      case "sacks":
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
        for (let n = 0; n < 3; n++) {
          const [x, z] = at(n * 0.36 - 0.36, 0);
          put(drum, steel, 0xa4271f, x, 0.52, z, 0.32, 0.8, 0.32);
          put(drum, steel, 0x6b6a66, x, 0.97, z, 0.12, 0.12, 0.12);
        }
        break;
      case "bin": {
        const [x, z] = at(0, 0);
        put(taper, plastic, 0x2f6d3b, x, 0.55, z, 0.62, 0.9, 0.62);
        put(drum, plastic, 0x25562f, x, 1.01, z, 0.64, 0.04, 0.64);
        break;
      }
      case "aboard": {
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
      case "bicycle":
      case "scooter": {
        // Parked parallel to the wall.
        const bike = c.kind === "bicycle";
        for (const end of [-0.52, 0.52]) {
          const [x, z] = at(end, 0);
          put(
            tyre,
            base,
            0x1a1a1a,
            x,
            bike ? 0.33 : 0.25,
            z,
            bike ? 1 : 0.78,
            bike ? 1 : 0.78,
            bike ? 1 : 1.9,
            c.yaw,
          );
        }
        if (bike) {
          const p = (u, y) => {
            const [x, z] = at(u, 0);
            return new V(x, y, z);
          };
          beam(p(-0.52, 0.33), p(0, 0.33), 0.03, 0x22452f);
          beam(p(0, 0.33), p(-0.12, 0.8), 0.03, 0x22452f);
          beam(p(-0.12, 0.75), p(0.42, 0.78), 0.03, 0x22452f);
          beam(p(0.52, 0.33), p(0.42, 0.95), 0.03, 0x22452f);
          beam(p(-0.52, 0.33), p(-0.12, 0.78), 0.025, 0x22452f);
          const [x, z] = at(-0.14, 0);
          put(cube, base, 0x111111, x, 0.86, z, 0.22, 0.05, 0.1, c.yaw);
        } else {
          const [x, z] = at(0, 0);
          const shell = [0x8a8f94, 0xc0bdb6, 0x8c1f1f, 0x1f3e66, 0x232323][
            c.seed % 5
          ];
          put(sack, steel, shell, x, 0.47, z, 1.05, 0.5, 0.42, c.yaw);
          const [fx, fz] = at(0.5, 0);
          put(cube, steel, shell, fx, 0.62, fz, 0.18, 0.78, 0.36, c.yaw);
          const [sx, sz] = at(-0.15, 0);
          put(cube, base, 0x161514, sx, 0.75, sz, 0.62, 0.09, 0.3, c.yaw);
          const [hx, hz] = at(0.55, 0);
          put(cube, base, 0x1c1c1c, hx, 1.03, hz, 0.06, 0.04, 0.68, c.yaw);
        }
        break;
      }
    }
  }
  const bikeGeo = motorbike(),
    bikePaint = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.35,
    });
  for (const b of parkedBikes([72, 144], [-252, -168, -84, 0, 84, 168])) {
    posts.push([b.x, b.z]);
    put(bikeGeo, bikePaint, b.tint, b.x, 0.11, b.z, 1, 1, 1, b.yaw);
  }
  // Cable bundles strung between facades across the market avenues.
  const blocksZ = [-252, -168, -84, 0, 84, 168];
  for (const span of cableSpans([72, 144], blocksZ)) {
    const a = new V(...span.from),
      b = new V(...span.to);
    const point = (t) =>
      a
        .clone()
        .lerp(b, t)
        .setY(a.y + (b.y - a.y) * t - span.sag * Math.sin(t * pi));
    for (let k = 0; k < 10; k++)
      beam(point(k / 10), point((k + 1) / 10), span.width, 0x1e1d1c);
  }
}
