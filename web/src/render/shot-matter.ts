// What bullets leave behind: blood, chips, shards, juice and brass in flight,
// and the marks they make when they land.
//
//   const matter = createShotMatter(scene, { ground });
//   matter.spray(point, dir, kind, { count, speed, color, cone })
//       kind: "blood" | "mist" | "chips" | "glass" | "juice"
//       droplets fly ballistically (gravity, drag), bounce or splash on the
//       ground and leave a stain where liquid lands
//   matter.casing(origin, right, up)  eject a spent case from the gun
//   matter.mark(point, normal, kind, size, color)
//       kind: "hole" | "blood" | "smear": a decal on any surface
//   matter.pool(point, radius, delay)  a blood pool spreading under a body
//   matter.update(dt)
//   matter.clear()
//   matter.onLand = (kind, point, speed) => {}   for sounds (cases, glass)
//
// ground(x, z, feet) gives the surface height under a point (road, kerb, beach).

import * as T from "three";

/** A drop of liquid or a solid bit in flight. */
interface Speck {
  kind: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  rx: number;
  ry: number;
  rz: number;
  wx: number;
  wy: number;
  wz: number;
  flat: number;
  color: T.Color;
  rest: boolean;
  drag: number;
}
interface SprayOptions {
  count?: number;
  cone?: number; // 0 straight on, 1 every way
  speed?: number;
  color?: T.ColorRepresentation;
  size?: number; // times the usual
}

const GRAVITY = 9.81;
const DROPS = 700,
  BITS = 260,
  MARKS = 360,
  POOLS = 24;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// Stains and holes drawn once into small canvases. White shapes, tinted
// per instance, so one texture serves blood, juice and soot.
function canvasTexture(
  draw: (g: CanvasRenderingContext2D, s: number) => void,
  size = 128,
) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  draw(g, size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function blob(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lumps: number,
  alpha = 1,
) {
  g.beginPath();
  const n = 18;
  const phase = Math.random() * 6.28;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k =
      1 +
      lumps *
        (0.5 * Math.sin(a * 3 + phase) + 0.35 * Math.sin(a * 7 + 2 * phase)) +
      lumps * 0.3 * (Math.random() - 0.5);
    const px = x + Math.cos(a) * r * k,
      py = y + Math.sin(a) * r * k;
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.fillStyle = `rgba(255,255,255,${alpha})`;
  g.fill();
}
const textures = {
  splat: () =>
    canvasTexture((g, s) => {
      const c = s / 2;
      blob(g, c, c, s * 0.2, 0.35);
      // Satellite drops thrown out from the impact.
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * 6.28,
          d = s * rand(0.2, 0.46);
        blob(
          g,
          c + Math.cos(a) * d,
          c + Math.sin(a) * d,
          s * rand(0.008, 0.035),
          0.2,
        );
      }
      // Thin rays where drops skidded.
      g.strokeStyle = "rgba(255,255,255,.85)";
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * 6.28;
        g.lineWidth = rand(1, 3);
        g.beginPath();
        g.moveTo(c + Math.cos(a) * s * 0.15, c + Math.sin(a) * s * 0.15);
        g.lineTo(
          c + Math.cos(a) * s * rand(0.3, 0.45),
          c + Math.sin(a) * s * rand(0.3, 0.45),
        );
        g.stroke();
      }
    }),
  pool: () =>
    canvasTexture((g, s) => {
      const c = s / 2;
      g.filter = "blur(2px)";
      blob(g, c, c, s * 0.36, 0.16);
      blob(g, c + s * 0.08, c - s * 0.05, s * 0.26, 0.2);
    }, 256),
  hole: () =>
    canvasTexture((g, s) => {
      const c = s / 2;
      // Scorched, chipped crater with a dark core: the colour is mostly in
      // the alpha so it darkens any surface.
      const ring = g.createRadialGradient(c, c, 0, c, c, s * 0.48);
      ring.addColorStop(0, "rgba(10,10,10,1)");
      ring.addColorStop(0.12, "rgba(20,18,16,1)");
      ring.addColorStop(0.22, "rgba(70,66,60,.85)");
      ring.addColorStop(0.5, "rgba(120,114,104,.35)");
      ring.addColorStop(1, "rgba(120,114,104,0)");
      g.fillStyle = ring;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = "rgba(25,22,20,.7)";
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * 6.28;
        g.lineWidth = rand(0.8, 2);
        g.beginPath();
        g.moveTo(c + Math.cos(a) * s * 0.08, c + Math.sin(a) * s * 0.08);
        g.lineTo(
          c + Math.cos(a + rand(-0.3, 0.3)) * s * rand(0.2, 0.36),
          c + Math.sin(a + rand(-0.3, 0.3)) * s * rand(0.2, 0.36),
        );
        g.stroke();
      }
    }),
};

function decalLayer(
  scene: T.Scene,
  texture: T.CanvasTexture | null,
  count: number,
  { roughness, white }: { roughness?: number; white?: boolean },
) {
  const geometry = new T.PlaneGeometry(1, 1);
  const material = new T.MeshStandardMaterial({
    map: texture,
    color: white ? 0xffffff : 0xffffff,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    roughness,
    metalness: 0,
  });
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.setColorAt(0, new T.Color());
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  scene.add(mesh);
  let next = 0;
  return {
    mesh,
    add(matrix: T.Matrix4, color: T.Color) {
      const i = next;
      next = (next + 1) % count;
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
      mesh.count = Math.max(mesh.count, i + 1);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      return i;
    },
    set(i: number, matrix: T.Matrix4) {
      mesh.setMatrixAt(i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() {
      mesh.count = next = 0;
    },
  };
}

interface Spreading {
  index: number;
  at: T.Vector3;
  spin: number;
  radius: number;
  t: number;
  grow: number;
}

export function createShotMatter(
  scene: T.Scene,
  {
    ground = () => 0,
    water = null,
  }: {
    ground?: (x: number, z: number, feet: number) => number;
    /** Height of the water, or null where there is none. */
    water?: ((x: number, z: number) => number | null) | null;
  } = {},
) {
  // ── droplets (liquid) and bits (solid) ──
  const dropMesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshStandardMaterial({ roughness: 0.2, metalness: 0 }),
    DROPS,
  );
  const bitMesh = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }),
    BITS,
  );
  for (const m of [dropMesh, bitMesh]) {
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.setColorAt(0, new T.Color());
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = false;
    scene.add(m);
  }
  const drops: Speck[] = [],
    bits: Speck[] = [];
  const splats = decalLayer(scene, textures.splat(), MARKS, {
    roughness: 0.18,
  });
  const holes = decalLayer(scene, textures.hole(), MARKS, { roughness: 0.9 });
  const pools = decalLayer(scene, textures.pool(), POOLS, { roughness: 0.08 });
  const spreading: Spreading[] = [];

  const m = new T.Matrix4(),
    q = new T.Quaternion(),
    q2 = new T.Quaternion(),
    p = new T.Vector3(),
    s = new T.Vector3(),
    v = new T.Vector3(),
    e = new T.Euler(),
    zAxis = new T.Vector3(0, 0, 1),
    up = new T.Vector3(0, 1, 0),
    color = new T.Color();
  const BLOOD = new T.Color(0x5e0707),
    DARK = new T.Color(0x3a0405);

  function orient(
    point: T.Vector3,
    normal: T.Vector3,
    size: number,
    spin: number,
    lift = 0.004,
  ) {
    q.setFromUnitVectors(zAxis, normal);
    q2.setFromAxisAngle(zAxis, spin);
    q.multiply(q2);
    p.copy(point).addScaledVector(normal, lift);
    s.set(size, size, size);
    return m.compose(p, q, s);
  }

  /** Gone into the water, if that is where it came down. */
  function drowned(b: Speck) {
    const level = b.vy < 0 && water ? water(b.x, b.z) : null;
    if (level === null || b.y > level) return false;
    if (b.kind !== "mist") api.onPlip?.(b.x, b.z, -b.vy);
    return true;
  }

  const api = {
    /** Something small fell in the water. */
    onPlip: null as ((x: number, z: number, speed: number) => void) | null,
    onLand: null as
      | ((kind: string, point: T.Vector3, speed: number) => void)
      | null,
    spray(
      point: T.Vector3,
      dir: T.Vector3,
      kind: string,
      opts: SprayOptions = {},
    ) {
      const liquid = kind === "blood" || kind === "mist" || kind === "juice";
      const list = liquid ? drops : bits;
      const cap = liquid ? DROPS : BITS;
      const count = opts.count ?? (kind === "mist" ? 18 : 14);
      const cone = opts.cone ?? (kind === "mist" ? 0.9 : 0.45);
      const speed = opts.speed ?? 4;
      const tint = new T.Color(
        opts.color ?? (kind === "blood" || kind === "mist" ? BLOOD : 0x9a958c),
      );
      const d = dir.clone().normalize();
      for (let i = 0; i < count; i++) {
        if (list.length >= cap) list.shift();
        v.randomDirection()
          .multiplyScalar(cone * Math.random())
          .add(d)
          .normalize()
          .multiplyScalar(speed * rand(0.35, 1.15));
        const size =
          (opts.size ?? 1) *
          (kind === "mist"
            ? rand(0.004, 0.009)
            : kind === "blood"
              ? rand(0.006, 0.016)
              : kind === "juice"
                ? rand(0.006, 0.014)
                : kind === "glass"
                  ? rand(0.008, 0.026)
                  : rand(0.006, 0.02));
        list.push({
          kind,
          x: point.x,
          y: point.y,
          z: point.z,
          vx: v.x,
          vy: v.y,
          vz: v.z,
          size,
          life: liquid ? 3 : kind === "glass" ? 14 : 6,
          rx: rand(0, 6),
          ry: rand(0, 6),
          rz: rand(0, 6),
          wx: rand(-25, 25),
          wy: rand(-25, 25),
          wz: rand(-25, 25),
          flat: kind === "glass" ? 0.18 : 0.7,
          color: tint
            .clone()
            .multiplyScalar(
              kind === "glass" ? rand(0.85, 1.1) : rand(0.75, 1.15),
            ),
          rest: false,
          drag: kind === "mist" ? 3.2 : liquid ? 0.5 : 0.25,
        });
      }
    },
    casing(origin: T.Vector3, right: T.Vector3, upward: T.Vector3) {
      if (bits.length >= BITS) bits.shift();
      v.copy(right)
        .multiplyScalar(rand(1.6, 2.6))
        .addScaledVector(upward, rand(1.4, 2.4));
      bits.push({
        kind: "casing",
        x: origin.x,
        y: origin.y,
        z: origin.z,
        vx: v.x,
        vy: v.y,
        vz: v.z,
        size: 0.0105,
        life: 25,
        rx: rand(0, 6),
        ry: rand(0, 6),
        rz: rand(0, 6),
        wx: rand(-30, 30),
        wy: rand(-30, 30),
        wz: rand(-30, 30),
        flat: 2.2, // long brass cylinder: 1.05 cm by 2.3 cm
        color: new T.Color(0xc9a24a),
        rest: false,
        drag: 0.1,
      });
    },
    mark(
      point: T.Vector3,
      normal: T.Vector3,
      kind: string,
      size: number,
      tint?: T.ColorRepresentation,
    ) {
      const layer = kind === "hole" ? holes : splats;
      color.set(tint ?? (kind === "hole" ? 0xffffff : BLOOD));
      if (kind === "smear") color.multiplyScalar(0.8);
      layer.add(orient(point, normal, size, Math.random() * 6.28), color);
    },
    pool(point: T.Vector3, radius: number, delay = 0.6) {
      const normal = up;
      const at = point.clone();
      at.y = ground(at.x, at.z, at.y);
      color.copy(DARK);
      const index = pools.add(
        orient(at, normal, 0.001, Math.random() * 6.28, 0.006),
        color,
      );
      spreading.push({
        index,
        at,
        spin: Math.random() * 6.28,
        radius,
        t: -delay,
        grow: 9 + Math.random() * 5,
      });
    },
    update(dt: number) {
      if (!(dt > 0)) return;
      dt = Math.min(dt, 0.05);
      // Liquids: ballistic flight with drag, a stain where they land.
      let n = 0;
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.life -= dt;
        const k = Math.exp(-d.drag * dt);
        d.vx *= k;
        d.vz *= k;
        d.vy = d.vy * k - GRAVITY * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        if (drowned(d)) {
          drops.splice(i, 1);
          continue;
        }
        const floor = ground(d.x, d.z, d.y);
        if (d.y <= floor || d.life <= 0) {
          if (d.y <= floor + 0.02 && d.kind !== "mist") {
            p.set(d.x, floor, d.z);
            const speed = Math.hypot(d.vx, d.vy, d.vz);
            color.copy(d.color).multiplyScalar(0.8);
            // Big, fast drops splash wider.
            const size = d.size * (5 + Math.min(10, speed * 1.4));
            splats.add(orient(p, up, size, Math.random() * 6.28), color);
          } else if (
            d.kind === "mist" &&
            d.y <= floor + 0.02 &&
            Math.random() < 0.25
          ) {
            p.set(d.x, floor, d.z);
            splats.add(
              orient(p, up, d.size * 5, Math.random() * 6.28),
              d.color,
            );
          }
          drops.splice(i, 1);
          continue;
        }
        v.set(d.vx, d.vy, d.vz);
        const speed = v.length();
        q.setFromUnitVectors(zAxis, v.divideScalar(speed || 1));
        p.set(d.x, d.y, d.z);
        s.set(d.size, d.size, d.size * (1 + Math.min(3, speed * 0.25)));
        dropMesh.setMatrixAt(n, m.compose(p, q, s));
        dropMesh.setColorAt(n++, d.color);
      }
      dropMesh.count = n;
      if (n) {
        dropMesh.instanceMatrix.needsUpdate = true;
        dropMesh.instanceColor!.needsUpdate = true;
      }
      // Solids: tumble, bounce, slide to rest.
      n = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        if ((b.life -= dt) <= 0) {
          bits.splice(i, 1);
          continue;
        }
        if (!b.rest) {
          const k = Math.exp(-b.drag * dt);
          b.vx *= k;
          b.vz *= k;
          b.vy -= GRAVITY * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.rx += b.wx * dt;
          b.ry += b.wy * dt;
          b.rz += b.wz * dt;
          if (drowned(b)) {
            bits.splice(i, 1);
            continue;
          }
          const floor = ground(b.x, b.z, b.y) + b.size * 0.5;
          if (b.y <= floor) {
            b.y = floor;
            const impact = -b.vy;
            if (impact > 0.6) {
              api.onLand?.(b.kind, p.set(b.x, b.y, b.z), impact);
              const e = b.kind === "casing" ? 0.42 : 0.25;
              b.vy = impact * e;
              b.vx *= 0.6;
              b.vz *= 0.6;
              b.wx *= -0.6;
              b.wz *= 0.6;
            } else {
              // Lie flat; a case may still roll a little.
              b.vy = 0;
              b.vx *= 0.2;
              b.vz *= 0.2;
              b.rx = 0;
              b.rz = 0;
              if (Math.hypot(b.vx, b.vz) < 0.05) b.rest = true;
            }
          }
        }
        const fade = Math.min(1, b.life / 1.5);
        p.set(b.x, b.y, b.z);
        q.setFromEuler(e.set(b.rx, b.ry, b.rz));
        if (b.kind === "casing") s.set(b.size, b.size, b.size * b.flat);
        else s.set(b.size, b.size * b.flat * 0.4, b.size * 0.8);
        s.multiplyScalar(fade);
        bitMesh.setMatrixAt(n, m.compose(p, q, s));
        bitMesh.setColorAt(n++, b.color);
      }
      bitMesh.count = n;
      if (n) {
        bitMesh.instanceMatrix.needsUpdate = true;
        bitMesh.instanceColor!.needsUpdate = true;
      }
      // Pools spread fast at first, then creep.
      for (let i = spreading.length - 1; i >= 0; i--) {
        const pl = spreading[i];
        pl.t += dt;
        if (pl.t < 0) continue;
        const k = 1 - Math.exp(-pl.t / (pl.grow * 0.35));
        pools.set(
          pl.index,
          orient(pl.at, up, Math.max(0.001, pl.radius * 2 * k), pl.spin, 0.006),
        );
        if (pl.t > pl.grow * 2.5) spreading.splice(i, 1);
      }
    },
    clear() {
      drops.length = bits.length = spreading.length = 0;
      dropMesh.count = bitMesh.count = 0;
      splats.clear();
      holes.clear();
      pools.clear();
    },
  };
  return api;
}
