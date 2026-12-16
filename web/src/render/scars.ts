// Damage that stays on the city: plaster knocked off a wall down to the
// bricks, a shutter stove in, a cracked pane, a shop counter in splinters,
// and the soot an explosion leaves on the road.
//
//   const scars = createScars(scene);
//   scars.wall(point, normal, size, mark)     size: m across; mark: "brick",
//                                             "shutter", "glass", "counter"
//   scars.soot(point, normal, size)
//   scars.clear()
//
// The oldest go first. Each kind is drawn once into a canvas and shared.

import * as T from "three";

export type Mark = "brick" | "shutter" | "glass" | "counter";

const WALLS = 48,
  SHOPS = 24, // of each kind
  SOOT = 16;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function canvasTexture(
  size: number,
  draw: (g: CanvasRenderingContext2D, s: number) => void,
) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// The radius of a ragged hole at each of a few directions, and that outline
// drawn at some scale about (c, c).
function raggedEdge() {
  const phase = rand(0, 6.28);
  return Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * 2 * Math.PI;
    return (
      1 +
      0.17 * Math.sin(3 * a + phase) +
      0.09 * Math.sin(7 * a + 2 * phase) +
      0.05 * Math.sin(17 * a + 3 * phase) +
      rand(-0.045, 0.045)
    );
  });
}
function patch(
  g: CanvasRenderingContext2D,
  edge: number[],
  c: number,
  r: number,
  ragged = 0,
) {
  g.beginPath();
  edge.forEach((k, i) => {
    const a = (i / edge.length) * 2 * Math.PI,
      far = r * (k + rand(-ragged, ragged));
    g.lineTo(c + Math.cos(a) * far, c + Math.sin(a) * far * 0.86);
  });
  g.closePath();
}

const wallTexture = () =>
  canvasTexture(512, (g, s) => {
    const c = s / 2,
      edge = raggedEdge();
    // Dust and scuffs around it.
    for (let i = 0; i < 130; i++) {
      const a = rand(0, 6.28),
        d = s * rand(0.1, 0.36),
        r = s * rand(0.03, 0.11),
        x = c + Math.cos(a) * d,
        y = c + Math.sin(a) * d,
        puff = g.createRadialGradient(x, y, 0, x, y, r),
        tone = Math.random() < 0.6 ? "128,116,102" : "44,38,33";
      puff.addColorStop(0, `rgba(${tone},.16)`);
      puff.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = puff;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // Cracks run out of the hole into the plaster that held.
    g.lineCap = "round";
    for (let i = 0; i < 17; i++) {
      let a = rand(0, 6.28),
        x = c + Math.cos(a) * s * 0.2,
        y = c + Math.sin(a) * s * 0.18;
      const steps = 5 + Math.floor(rand(0, 4));
      for (let k = 0; k < steps; k++) {
        g.strokeStyle = `rgba(30,25,22,${0.75 * (1 - k / steps)})`;
        g.lineWidth = 2.6 * (1 - k / steps) + 0.6;
        g.beginPath();
        g.moveTo(x, y);
        a += rand(-0.6, 0.6);
        x += Math.cos(a) * s * 0.033;
        y += Math.sin(a) * s * 0.033;
        g.lineTo(x, y);
        g.stroke();
      }
    }
    // The broken edge of the render, then the wall behind it.
    g.fillStyle = "rgb(98,90,79)";
    patch(g, edge, c, s * 0.254, 0.035);
    g.fill();
    g.save();
    patch(g, edge, c, s * 0.24, 0.02);
    g.clip();
    g.fillStyle = "rgb(62,55,49)";
    g.fillRect(0, 0, s, s);
    const h = s / 23,
      w = h * 2.7;
    for (let row = 0; row * h < s; row++)
      for (let i = -1; i * w < s; i++) {
        if (Math.random() < 0.16) continue; // knocked out
        const l = rand(0.6, 1);
        g.fillStyle = `rgb(${112 * l},${76 * l},${60 * l})`;
        g.fillRect(
          i * w + (row % 2) * w * 0.5 + 2 + rand(-1.5, 1.5),
          row * h + 2,
          w - 5 + rand(-5, 1),
          h - 4 + rand(-2, 0),
        );
      }
    // Mortar and crumbs stuck to it.
    for (let i = 0; i < 1500; i++) {
      const tone = Math.random() < 0.55 ? "28,23,20" : "150,136,118";
      g.fillStyle = `rgba(${tone},${rand(0.12, 0.55)})`;
      g.fillRect(rand(0, s), rand(0, s), rand(1, 7), rand(1, 5));
    }
    const shade = g.createRadialGradient(c, c, 0, c, c, s * 0.27);
    shade.addColorStop(0, "rgba(12,9,8,.6)");
    shade.addColorStop(0.6, "rgba(12,9,8,.25)");
    shade.addColorStop(1, "rgba(12,9,8,.1)");
    g.fillStyle = shade;
    g.fillRect(0, 0, s, s);
    // The plaster stands proud of the brick and shades it from above.
    g.shadowColor = "rgba(0,0,0,.85)";
    g.shadowBlur = 12;
    g.shadowOffsetY = 9;
    g.strokeStyle = "rgb(64,57,50)";
    g.lineWidth = 3;
    patch(g, edge, c, s * 0.246);
    g.stroke();
    g.restore();
  });

// Slats bowed in around the blow, some of them pulled apart. The shutter
// itself shows through: this is only its shading.
const shutterTexture = () =>
  canvasTexture(512, (g, s) => {
    const c = s / 2,
      rows = 26,
      pitch = s / rows;
    const near = (x: number, y: number) =>
      Math.max(
        0,
        1 - Math.hypot((x - c) / (0.47 * s), (y - c) / (0.45 * s)) ** 1.5,
      );
    // How far a slat sags at (x, y), in px: to a crease left of the middle.
    const sag = (x: number, y: number) => {
      const off = Math.abs(x - 0.44 * s - 0.12 * (y - c)) / (0.45 * s);
      return 34 * near(x, y) ** 1.3 * Math.max(0, 1 - off) ** 1.2;
    };
    const glow = (
      x: number,
      y: number,
      r: number,
      tone: string,
      alpha: number,
    ) => {
      const soft = g.createRadialGradient(x, y, 0, x, y, r);
      soft.addColorStop(0, `rgba(${tone},${alpha})`);
      soft.addColorStop(1, `rgba(${tone},0)`);
      g.fillStyle = soft;
      g.fillRect(0, 0, s, s);
    };
    // A hollow lit from above: dark under its upper edge, light below.
    glow(0.46 * s, 0.4 * s, 0.4 * s, "8,10,11", 0.75);
    glow(0.54 * s, 0.45 * s, 0.3 * s, "8,10,11", 0.45);
    glow(0.5 * s, 0.76 * s, 0.22 * s, "222,228,226", 0.3);
    const strip = (
      from: number,
      to: number,
      y: number,
      high: (t: number) => number,
      tone: string,
    ) => {
      g.beginPath();
      const step = 6;
      for (let x = from; x <= to; x += step) g.lineTo(x, y + sag(x, y));
      for (let x = to; x >= from; x -= step)
        g.lineTo(x, y + sag(x, y) + high((x - from) / (to - from)));
      g.closePath();
      g.fillStyle = tone;
      g.fill();
    };
    for (let row = 1; row < rows; row++) {
      const y = row * pitch;
      for (let x = 0; x < s; x += 12) {
        const k = near(x + 6, y);
        if (k <= 0.04) continue;
        strip(x, x + 12.5, y, () => 5, `rgba(7,9,10,${0.6 * k ** 0.7})`);
        strip(x, x + 12.5, y + 6, () => 3, `rgba(205,212,211,${0.26 * k})`);
      }
    }
    // Gaps where slats came out of each other, with a worn lower lip.
    for (const [row, from, to, high] of [
      [10, 0.31, 0.6, 9],
      [12, 0.22, 0.71, 25],
      [14, 0.27, 0.78, 34],
      [16, 0.36, 0.66, 14],
    ]) {
      const y = row * pitch,
        ragged = [rand(0, 6), rand(0, 6)],
        gap = (t: number) =>
          high *
          Math.sin(Math.PI * t) ** 0.7 *
          (0.8 +
            0.2 * Math.sin(9 * t + ragged[0]) * Math.sin(23 * t + ragged[1]));
      strip(
        from * s,
        to * s,
        y,
        (t) => gap(t) + 4.5 * Math.sin(Math.PI * t),
        "rgba(150,158,157,.85)",
      );
      strip(from * s, to * s, y, gap, "rgb(8,8,9)");
    }
  });

// A pane starred from one point, with the middle fallen out.
const glassTexture = () =>
  canvasTexture(512, (g, s) => {
    const c = s / 2,
      spokes = 21;
    const turn = Array.from(
      { length: spokes },
      (_, i) => ((i + rand(-0.3, 0.3)) / spokes) * 2 * Math.PI,
    );
    const far = turn.map(() => s * rand(0.3, 0.49));
    const at = (i: number, r: number): Vec2 => {
      const a = turn[i % spokes];
      return [c + Math.cos(a) * r, c + Math.sin(a) * r];
    };
    const line = (from: Vec2, to: Vec2, alpha: number, wide: number) => {
      // A crack is a bright edge beside a dark one.
      for (const [shift, tone] of [
        [0, "226,240,242"],
        [1.6, "8,16,20"],
      ] as const) {
        g.strokeStyle = `rgba(${tone},${alpha})`;
        g.lineWidth = wide;
        g.beginPath();
        g.moveTo(from[0] + shift, from[1] + shift);
        g.lineTo(to[0] + shift, to[1] + shift);
        g.stroke();
      }
    };
    const haze = g.createRadialGradient(c, c, 0, c, c, 0.3 * s);
    haze.addColorStop(0, "rgba(214,230,232,.5)");
    haze.addColorStop(1, "rgba(214,230,232,0)");
    g.fillStyle = haze;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < spokes; i++) {
      const mid = 0.5 * far[i];
      line(at(i, 0), at(i, mid), 0.85, 2);
      line(at(i, mid), at(i, far[i]), 0.5, 1.2);
    }
    // Rings of cracks between the spokes.
    for (const r of [0.13, 0.17, 0.23, 0.31, 0.4])
      for (let i = 0; i < spokes; i++)
        if (
          Math.random() < 1.15 - 1.6 * r &&
          r * s < Math.min(far[i], far[(i + 1) % spokes])
        )
          line(
            at(i, s * r * rand(0.96, 1.04)),
            at(i + 1, s * r * rand(0.96, 1.04)),
            0.8 - r,
            1.4,
          );
    // The hole, in the facets the cracks cut.
    g.beginPath();
    for (let i = 0; i < spokes; i++)
      g.lineTo(...at(i, s * (i % 2 ? rand(0.07, 0.11) : rand(0.12, 0.19))));
    g.closePath();
    g.fillStyle = "rgb(7,10,12)";
    g.fill();
    g.strokeStyle = "rgba(218,236,238,.95)";
    g.lineWidth = 3;
    g.stroke();
  });

// The front of a shop's counter stove in: boards snapped off above and below
// a dark gap.
const counterTexture = () =>
  canvasTexture(512, (g, s) => {
    const c = s / 2;
    // Half the height of the gap at x, in px; nothing left at the ends.
    const gap = (x: number) =>
      0.27 * s * Math.max(0, 1 - Math.abs((x - c) / (0.45 * s)) ** 2.6);
    const shade = g.createRadialGradient(c, c, 0.1 * s, c, c, 0.49 * s);
    shade.addColorStop(0, "rgba(10,8,6,.9)");
    shade.addColorStop(0.55, "rgba(10,8,6,.5)");
    shade.addColorStop(1, "rgba(10,8,6,0)");
    g.fillStyle = shade;
    g.fillRect(0, 0, s, s);
    g.fillStyle = "rgb(13,10,8)";
    g.beginPath();
    for (let x = 0.07 * s; x <= 0.93 * s; x += 9)
      g.lineTo(x, c - gap(x) * rand(0.86, 1));
    for (let x = 0.93 * s; x >= 0.07 * s; x -= 9)
      g.lineTo(x, c + gap(x) * rand(0.86, 1));
    g.fill();
    // A fallen shelf and what is left standing inside.
    for (let i = 0; i < 4; i++) {
      g.save();
      g.translate(s * rand(0.28, 0.6), c + rand(-0.12, 0.14) * s);
      g.rotate(rand(-0.5, 0.5));
      g.fillStyle = `rgb(${timber(0.36)})`;
      g.fillRect(0, 0, rand(60, 150), rand(6, 11));
      g.restore();
    }
    for (const side of [-1, 1])
      for (let x = 0.09 * s; x < 0.91 * s;) {
        const wide = rand(17, 40),
          high = gap(x + wide / 2);
        // From behind the rim to a break at some way into the gap.
        const root = c + side * (high + rand(5, 16)),
          tip = c + side * high * rand(0.25, 1.05),
          lean = rand(-7, 7);
        const ends = [0, 0.25, 0.5, 0.75, 1].map((t): Vec2 => [
          x + lean + t * (wide - 3),
          tip + side * rand(-16, 12),
        ]);
        g.beginPath();
        g.moveTo(x, root);
        for (const [px, py] of ends) g.lineTo(px, py);
        g.lineTo(x + wide - 3, root);
        g.closePath();
        const wood = g.createLinearGradient(0, root, 0, tip);
        wood.addColorStop(0, `rgb(${timber(0.62)})`);
        wood.addColorStop(1, `rgb(${timber(0.95)})`);
        g.save();
        g.shadowColor = "rgba(0,0,0,.9)";
        g.shadowBlur = 9;
        g.shadowOffsetY = 5;
        g.fillStyle = wood;
        g.fill();
        g.restore();
        g.save();
        g.clip();
        for (let i = 0; i < 7; i++) {
          g.fillStyle = `rgba(20,12,8,${rand(0.15, 0.45)})`;
          g.fillRect(x + rand(-4, wide), 0, rand(0.8, 2.2), s);
        }
        g.restore();
        // Pale where the grain tore.
        g.strokeStyle = "rgba(146,118,88,.42)";
        g.lineWidth = 2;
        g.beginPath();
        for (const [px, py] of ends) g.lineTo(px, py);
        g.stroke();
        x += wide;
      }
  });
const timber = (k: number) => {
  const [r, gr, b] = [
    [104, 68, 45],
    [84, 55, 38],
    [121, 84, 55],
  ][Math.floor(Math.random() * 3)];
  return [r, gr, b].map((v) => Math.round(v * k * rand(0.85, 1.1))).join();
};

const sootTexture = () =>
  canvasTexture(256, (g, s) => {
    const c = s / 2;
    for (let i = 0; i < 90; i++) {
      const a = rand(0, 6.28),
        d = s * 0.3 * Math.random() ** 0.8,
        r = s * rand(0.05, 0.17),
        x = c + Math.cos(a) * d,
        y = c + Math.sin(a) * d;
      const puff = g.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, "rgba(10,9,8,.2)");
      puff.addColorStop(1, "rgba(10,9,8,0)");
      g.fillStyle = puff;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // Streaks thrown outward.
    g.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      const a = rand(0, 6.28),
        from = s * rand(0.14, 0.28),
        to = from + s * rand(0.05, 0.19);
      g.strokeStyle = `rgba(12,10,9,${rand(0.08, 0.3)})`;
      g.lineWidth = rand(1, 5);
      g.beginPath();
      g.moveTo(c + Math.cos(a) * from, c + Math.sin(a) * from);
      g.lineTo(c + Math.cos(a) * to, c + Math.sin(a) * to);
      g.stroke();
    }
  });

export function createScars(scene: T.Object3D) {
  const _m = new T.Matrix4(),
    _q = new T.Quaternion(),
    _turn = new T.Quaternion(),
    _p = new T.Vector3(),
    _s = new T.Vector3(),
    _x = new T.Vector3(),
    _y = new T.Vector3(),
    Z = new T.Vector3(0, 0, 1),
    UP = new T.Vector3(0, 1, 0);

  function layer(
    map: T.Texture | null,
    room: number,
    name: string,
    roughness = 0.96,
  ) {
    const mesh = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshStandardMaterial({
        map,
        transparent: true,
        depthWrite: false,
        roughness,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
      room,
    );
    mesh.name = name;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.userData.always = true;
    scene.add(mesh);
    let next = 0;
    return {
      mesh,
      add(matrix: T.Matrix4) {
        mesh.setMatrixAt(next, matrix);
        next = (next + 1) % room;
        mesh.count = Math.max(mesh.count, next || room);
        mesh.instanceMatrix.needsUpdate = true;
      },
      clear() {
        mesh.count = next = 0;
      },
    };
  }
  const marks = {
      brick: layer(wallTexture(), WALLS, "Wall scars"),
      shutter: layer(shutterTexture(), SHOPS, "Shutter scars", 0.5),
      glass: layer(glassTexture(), SHOPS, "Glass scars", 0.25),
      counter: layer(counterTexture(), SHOPS, "Shop scars"),
    },
    soot = layer(sootTexture(), SOOT, "Soot");

  return {
    walls: marks.brick.mesh,
    /** How many of a kind are on the walls. */
    count: (mark: Mark) => marks[mark].mesh.count,
    wall(
      point: T.Vector3,
      normal: T.Vector3,
      size: number,
      mark: Mark = "brick",
    ) {
      // Courses of brick stay level: upright, or mirrored for variety.
      _y.copy(UP).addScaledVector(normal, -normal.y).normalize();
      _x.crossVectors(_y, normal);
      _m.makeBasis(_x, _y, normal);
      _q.setFromRotationMatrix(_m);
      // Not a shutter: it is lit from above.
      if (mark !== "shutter" && Math.random() < 0.5)
        _q.multiply(_turn.setFromAxisAngle(Z, Math.PI));
      // The Fort's shop photographs stand a little off the wall.
      _p.copy(point).addScaledVector(normal, mark === "brick" ? 0.012 : 0.03);
      marks[mark].add(
        _m.compose(_p, _q, _s.set(size * rand(0.95, 1.3), size, 1)),
      );
    },
    soot(point: T.Vector3, normal: T.Vector3, size: number) {
      _q.setFromUnitVectors(Z, normal).multiply(
        _turn.setFromAxisAngle(Z, rand(0, 6.28)),
      );
      _p.copy(point).addScaledVector(normal, 0.02);
      soot.add(_m.compose(_p, _q, _s.set(size, size, 1)));
    },
    clear() {
      for (const mark of Object.values(marks)) mark.clear();
      soot.clear();
    },
  };
}
