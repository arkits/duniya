// Damage that stays on the city: plaster knocked off a wall down to the
// bricks, and the soot an explosion leaves on the road.
//
//   const scars = createScars(scene);
//   scars.wall(point, normal, size)     size: m across
//   scars.soot(point, normal, size)
//   scars.clear()
//
// The oldest go first. Both kinds are drawn once into a canvas and shared.

import * as T from "three";

const WALLS = 48,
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

  function layer(map: T.Texture | null, room: number, name: string) {
    const mesh = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshStandardMaterial({
        map,
        transparent: true,
        depthWrite: false,
        roughness: 0.96,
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
  const walls = layer(wallTexture(), WALLS, "Wall scars"),
    soot = layer(sootTexture(), SOOT, "Soot");

  return {
    walls: walls.mesh,
    wall(point: T.Vector3, normal: T.Vector3, size: number) {
      // Courses of brick stay level: upright, or mirrored for variety.
      _y.copy(UP).addScaledVector(normal, -normal.y).normalize();
      _x.crossVectors(_y, normal);
      _m.makeBasis(_x, _y, normal);
      _q.setFromRotationMatrix(_m);
      if (Math.random() < 0.5) _q.multiply(_turn.setFromAxisAngle(Z, Math.PI));
      _p.copy(point).addScaledVector(normal, 0.012);
      walls.add(_m.compose(_p, _q, _s.set(size * rand(0.95, 1.3), size, 1)));
    },
    soot(point: T.Vector3, normal: T.Vector3, size: number) {
      _q.setFromUnitVectors(Z, normal).multiply(
        _turn.setFromAxisAngle(Z, rand(0, 6.28)),
      );
      _p.copy(point).addScaledVector(normal, 0.02);
      soot.add(_m.compose(_p, _q, _s.set(size, size, 1)));
    },
    clear() {
      walls.clear();
      soot.clear();
    },
  };
}
