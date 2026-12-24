// What a crash looks like: sparks, flying glass and trim, the body rocking
// on its springs, flat tyres sagging a corner, smoke from a broken engine and
// sparks off a fallen bike or a car grinding along a wall.
//
//   const fx = createImpactFx(scene, space?);   space: where fallen parts
//                                              tumble (physics/space.ts)
//   fx.update(dt, { camera, active, speed });   once per frame, after physics
//   fx.smash(smash)                            street furniture coming apart
//                                              (physics/breakables.ts)
//   fx.crack(crack)                            its pieces breaking up, or a
//                                              felled lamp or tree landing
//   fx.crumble(point, normal, force, stuff)    dust and bits out of a wall
//   fx.puff(at, drift, size)                   smoke behind a rocket
//   fx.explode(x, y, z, size?)                 a fuel tank going up
//   fx.shake                                   0..1 camera shake for the
//                                              player's vehicle
//
// Impacts arrive through damage.ts onImpact(), so every hit the drive model
// or the contact solver charges shows up here without extra plumbing.

import * as T from "three";
import type { Spec } from "../physics/props.ts";
import type { Vehicle } from "../types/vehicles.ts";
import { onImpact } from "./damage.ts";
import { rushOf, specFor } from "./handling.ts";
import { clearDebris, stepPanels } from "./panels.ts";
import { engineAt, stepFire } from "./fire.ts";
import { isTree } from "../physics/props.ts";
import type { Crack, Smash } from "../physics/breakables.ts";
import { rearTyres } from "../render/skid-marks.ts";
import type { DriveState, XZ } from "../types/vehicles.ts";
import type { createSpace } from "../physics/space.ts";

/** How a body sits on its springs. */
interface Sway {
  pitch: number;
  pitchV: number;
  roll: number;
  rollV: number;
  /** What was written last, and the pose under it. */
  wroteX: number;
  wroteZ: number;
  baseX: number;
  baseZ: number;
  smokeT: number;
  last: { x: number; z: number; [detail: string]: any } | null;
  [detail: string]: any;
}
interface ImpactFx {
  shake: number;
  smash(smash: Smash): void;
  crack(crack: Crack): void;
  crumble(
    point: T.Vector3,
    normal: T.Vector3,
    force: number,
    stuff?: Spec["stuff"],
  ): void;
  explode(x: number, y: number, z: number, size?: number): void;
  /** Pale smoke off a rocket, drifting at `drift` m/s. */
  puff(at: T.Vector3, drift: T.Vector3, size: number): void;
  shakeCamera(camera: T.Camera): void;
  /** Nothing in the air or on the road any more. */
  clear(): void;
  update(
    dt: number,
    frame?: { camera?: T.Camera; active?: Vehicle | null; speed?: number },
  ): void;
}

const GRAVITY = 9.81;
const SPARKS = 900,
  DEBRIS = 220,
  SMOKE = 420,
  FLAMES = 700,
  FIRE_LIGHTS = 2;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

// Camera-facing ribbons from each spark's tail to its head.
function sparkLayer(scene: T.Scene) {
  const base = new T.PlaneGeometry(1, 1);
  base.translate(0.5, 0, 0); // x: 0 at tail, 1 at head; y: -0.5..0.5 across
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.attributes.position = base.attributes.position;
  const head = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3),
    tail = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3),
    glow = new T.InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4);
  for (const a of [head, tail, glow]) a.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("head", head);
  geometry.setAttribute("tail", tail);
  geometry.setAttribute("glow", glow);
  geometry.instanceCount = 0;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec3 head;
      attribute vec3 tail;
      attribute vec4 glow;
      varying vec4 vGlow;
      varying float vAcross;
      void main() {
        vec4 h = modelViewMatrix * vec4(head, 1.0);
        vec4 t = modelViewMatrix * vec4(tail, 1.0);
        vec2 dir = h.xy - t.xy;
        float len = length(dir);
        dir = len > 1e-5 ? dir / len : vec2(1.0, 0.0);
        vec2 across = vec2(-dir.y, dir.x);
        float width = 0.009 * glow.a + 0.003;
        vec4 p = mix(t, h, position.x);
        p.xy += across * position.y * width * 2.0;
        // Round the tail end off a little past the head.
        p.xy += dir * (position.x - 0.5) * width;
        vGlow = glow;
        vAcross = position.y * 2.0;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vGlow;
      varying float vAcross;
      void main() {
        float edge = 1.0 - vAcross * vAcross;
        gl_FragColor = vec4(vGlow.rgb * edge * vGlow.a, 1.0);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  const pool = Array.from({ length: SPARKS }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    floor: 0,
    life: 0,
    max: 1,
    heat: 1,
  }));
  let used = 0,
    next = 0;
  return {
    spawn(
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      floor: number,
      heat = 1,
    ) {
      const s = pool[next];
      next = (next + 1) % SPARKS;
      Object.assign(s, { x, y, z, vx, vy, vz, floor, heat });
      s.max = s.life = rand(0.25, 0.7) * heat;
      used = Math.min(SPARKS, used + 1);
    },
    clear() {
      for (const d of pool) d.life = 0;
    },
    update(dt: number) {
      let n = 0;
      for (const s of pool) {
        if (s.life <= 0) continue;
        s.life -= dt;
        if (s.life <= 0) continue;
        s.vy -= GRAVITY * dt;
        const drag = Math.exp(-1.8 * dt);
        s.vx *= drag;
        s.vz *= drag;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y < s.floor && s.vy < 0) {
          // Skip off the road and lose most of the bounce.
          s.y = s.floor;
          s.vy *= -0.35;
          s.vx *= 0.7;
          s.vz *= 0.7;
          s.life *= 0.8;
        }
        const k = s.life / s.max; // 1 fresh, 0 dead
        const streak = 0.07;
        head.setXYZ(n, s.x, s.y, s.z);
        tail.setXYZ(
          n,
          s.x - s.vx * streak,
          s.y - s.vy * streak,
          s.z - s.vz * streak,
        );
        // White-hot to orange to a dull red ember.
        const r = 4 * Math.min(1, 0.45 + k),
          g = 3.2 * k ** 1.2 + 0.15,
          b = 1.8 * k ** 3;
        glow.setXYZW(n, r, g, b, Math.min(1, k * 1.6));
        n++;
      }
      geometry.instanceCount = n;
      if (n || used) {
        head.needsUpdate = tail.needsUpdate = glow.needsUpdate = true;
        used = n;
      }
    },
  };
}

// Glass, trim and paint chips: small tumbling boxes that come to rest.
function debrisLayer(scene: T.Scene) {
  const geometry = new T.BoxGeometry(1, 1, 1);
  const material = new T.MeshStandardMaterial({
    roughness: 0.25,
    metalness: 0.35,
  });
  const mesh = new T.InstancedMesh(geometry, material, DEBRIS);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  scene.add(mesh);
  const color = new T.Color(),
    m = new T.Matrix4(),
    q = new T.Quaternion(),
    e = new T.Euler(),
    p = new T.Vector3(),
    s = new T.Vector3();
  const pool = Array.from({ length: DEBRIS }, () => ({
    life: 0,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    floor: 0,
    color: 0,
  }));
  let next = 0;
  const TINTS = [0xcfe4ec, 0xdde9ee, 0xa9c4cf, 0x1d2022, 0x2b2d2f, 0xb8bcbf];
  return {
    // `size` makes them splinters of `paint` and nothing else.
    spawn(
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      floor: number,
      paint: number,
      size = 0,
    ) {
      const d = pool[next];
      next = (next + 1) % DEBRIS;
      const glass = !size && Math.random() < 0.55;
      Object.assign(d, {
        life: rand(5, 9),
        x,
        y,
        z,
        vx,
        vy,
        vz,
        floor,
        rx: rand(0, 6),
        ry: rand(0, 6),
        rz: rand(0, 6),
        wx: rand(-18, 18),
        wy: rand(-18, 18),
        wz: rand(-18, 18),
        sx: glass ? rand(0.02, 0.06) : rand(0.03, 0.1),
        sy: glass ? 0.006 : rand(0.008, 0.02),
        sz: glass ? rand(0.02, 0.05) : rand(0.03, 0.08),
        color:
          !glass && paint != null && Math.random() < 0.6
            ? paint
            : TINTS[glass ? Math.floor(rand(0, 3)) : Math.floor(rand(3, 6))],
      });
      if (size) {
        d.sx = size * rand(0.5, 1.6);
        d.sz = size * rand(0.15, 0.4);
        d.color = paint;
      }
    },
    clear() {
      for (const d of pool) d.life = 0;
    },
    update(dt: number) {
      let n = 0;
      for (const d of pool) {
        if (d.life <= 0) continue;
        d.life -= dt;
        if (d.life <= 0) continue;
        if (d.y > d.floor || d.vy > 0) {
          d.vy -= GRAVITY * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
          d.rx += d.wx * dt;
          d.ry += d.wy * dt;
          d.rz += d.wz * dt;
          if (d.y <= d.floor) {
            d.y = d.floor;
            if (Math.abs(d.vy) > 1) {
              d.vy *= -0.3;
              d.vx *= 0.5;
              d.vz *= 0.5;
              d.wx *= 0.5;
              d.wz *= 0.5;
            } else {
              // Settle flat on the road.
              d.vx = d.vy = d.vz = 0;
              d.rx = d.rz = 0;
            }
          }
        }
        const fade = Math.min(1, d.life / 1.2);
        p.set(d.x, d.y + d.sy / 2, d.z);
        q.setFromEuler(e.set(d.rx, d.ry, d.rz));
        s.set(d.sx * fade, d.sy * fade, d.sz * fade);
        mesh.setMatrixAt(n, m.compose(p, q, s));
        mesh.setColorAt(n, color.setHex(d.color));
        n++;
      }
      mesh.count = n;
      if (n) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}

// Soft billowing puffs from a wrecked engine.
function smokeLayer(scene: T.Scene) {
  const geometry = new T.InstancedBufferGeometry();
  const base = new T.PlaneGeometry(1, 1);
  geometry.index = base.index;
  geometry.attributes.position = base.attributes.position;
  const centre = new T.InstancedBufferAttribute(new Float32Array(SMOKE * 3), 3),
    look = new T.InstancedBufferAttribute(new Float32Array(SMOKE * 4), 4);
  centre.setUsage(T.DynamicDrawUsage);
  look.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("centre", centre);
  geometry.setAttribute("look", look);
  geometry.instanceCount = 0;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 centre;
      attribute vec4 look; // size, alpha, shade, spin
      varying vec2 vUv;
      varying vec2 vLook;
      void main() {
        vec4 c = modelViewMatrix * vec4(centre, 1.0);
        float s = sin(look.w), k = cos(look.w);
        vec2 corner = mat2(k, s, -s, k) * position.xy;
        c.xy += corner * look.x;
        vUv = position.xy * 2.0;
        vLook = look.yz;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec2 vLook;
      void main() {
        float r = dot(vUv, vUv);
        if (r > 1.0) discard;
        float lump = 0.8 + 0.2 * sin(vUv.x * 7.0 + vUv.y * 5.0);
        float a = (1.0 - r) * (1.0 - r) * vLook.x * lump;
        gl_FragColor = vec4(vec3(vLook.y), a);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);
  const pool = Array.from({ length: SMOKE }, () => ({
    life: 0,
    max: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0,
    shade: 0,
    spin: 0,
    dark: 0,
  }));
  let next = 0;
  return {
    // `burst` throws a puff instead of letting it rise: { vy, size, life }.
    spawn(
      x: number,
      y: number,
      z: number,
      vx: number,
      vz: number,
      dark: number,
      burst: { vy: number; size: number; life: number } | null = null,
    ) {
      const d = pool[next];
      next = (next + 1) % SMOKE;
      Object.assign(d, {
        x,
        y,
        z,
        vx: vx * 0.4 + rand(-0.15, 0.15),
        vy: rand(0.7, 1.2),
        vz: vz * 0.4 + rand(-0.15, 0.15),
        size: rand(0.25, 0.4),
        spin: rand(0, 6),
        dark,
      });
      d.max = d.life = rand(1.6, 2.6);
      if (burst) {
        d.vx = vx;
        d.vy = burst.vy;
        d.vz = vz;
        d.size = burst.size;
        d.max = d.life = burst.life;
      }
    },
    clear() {
      for (const d of pool) d.life = 0;
    },
    update(dt: number) {
      let n = 0;
      for (const d of pool) {
        if (d.life <= 0) continue;
        d.life -= dt;
        if (d.life <= 0) continue;
        const k = 1 - d.life / d.max; // 0 new, 1 gone
        d.x += (d.vx + 0.35) * dt; // a light sea breeze
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.vx *= Math.exp(-1.5 * dt);
        d.vz *= Math.exp(-1.5 * dt);
        d.vy *= Math.exp(-0.4 * dt);
        centre.setXYZ(n, d.x, d.y, d.z);
        look.setXYZW(
          n,
          d.size * (1 + 3.2 * k),
          (0.55 + 0.25 * d.dark) * Math.min(1, k * 8) * (1 - k) ** 1.3,
          0.42 - 0.3 * d.dark + 0.1 * k,
          d.spin + k * 0.8,
        );
        n++;
      }
      geometry.instanceCount = n;
      if (n) centre.needsUpdate = look.needsUpdate = true;
    },
  };
}

// Licking flames: additive camera-facing tongues that rise, stretch and
// cool from white-yellow through orange to a dull red as they die.
function flameLayer(scene: T.Scene) {
  const geometry = new T.InstancedBufferGeometry();
  const base = new T.PlaneGeometry(1, 1);
  geometry.index = base.index;
  geometry.attributes.position = base.attributes.position;
  const centre = new T.InstancedBufferAttribute(
      new Float32Array(FLAMES * 3),
      3,
    ),
    look = new T.InstancedBufferAttribute(new Float32Array(FLAMES * 4), 4);
  centre.setUsage(T.DynamicDrawUsage);
  look.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("centre", centre);
  geometry.setAttribute("look", look);
  geometry.instanceCount = 0;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec3 centre;
      attribute vec4 look; // size, age 0..1, seed, brightness
      varying vec2 vUv;
      varying vec3 vLook;
      void main() {
        vec4 c = modelViewMatrix * vec4(centre, 1.0);
        // Taller than wide: a tongue of flame.
        c.xy += position.xy * vec2(look.x, look.x * 1.7);
        vUv = position.xy * 2.0;
        vLook = look.yzw;
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vLook;
      void main() {
        float age = vLook.x;
        // Teardrop: wide at the base, pinched at the tip, wavering.
        float y = vUv.y * 0.5 + 0.5;
        float w = (1.0 - y) * 0.9 + 0.1;
        float x = vUv.x + 0.25 * sin(y * 6.0 + vLook.y * 20.0) * y;
        float body = 1.0 - smoothstep(w * 0.55, w, abs(x));
        body *= smoothstep(0.0, 0.15, y) * (1.0 - smoothstep(0.6, 1.0, y));
        float core = 1.0 - smoothstep(0.0, w * 0.6, abs(x));
        vec3 hot = vec3(4.0, 3.1, 1.6), warm = vec3(3.2, 1.25, 0.25),
             cool = vec3(0.9, 0.18, 0.04);
        vec3 col = mix(mix(hot, warm, smoothstep(0.0, 0.45, age)), cool,
                       smoothstep(0.4, 1.0, age));
        col = mix(col, hot, core * (1.0 - age) * 0.5);
        float a = body * (1.0 - age) * vLook.z;
        gl_FragColor = vec4(col * a, 1.0);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  const pool = Array.from({ length: FLAMES }, () => ({
    life: 0,
    max: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    size: 0,
    seed: 0,
    glow: 1,
  }));
  let next = 0;
  return {
    // `burst` throws a flame: { vx, vy, vz, life }.
    spawn(
      x: number,
      y: number,
      z: number,
      size: number,
      glow = 1,
      burst: { vx: number; vy: number; vz: number; life: number } | null = null,
    ) {
      const d = pool[next];
      next = (next + 1) % FLAMES;
      Object.assign(d, {
        x,
        y,
        z,
        vx: rand(-0.2, 0.2) + 0.25, // the sea breeze leans them
        vy: rand(1.4, 2.6),
        vz: rand(-0.2, 0.2),
        size,
        seed: Math.random(),
        glow,
      });
      d.max = d.life = rand(0.45, 0.85);
      if (burst) Object.assign(d, burst, { max: burst.life });
    },
    clear() {
      for (const d of pool) d.life = 0;
    },
    update(dt: number) {
      let n = 0;
      for (const d of pool) {
        if (d.life <= 0) continue;
        d.life -= dt;
        if (d.life <= 0) continue;
        const k = 1 - d.life / d.max;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.vy += 1.5 * dt; // buoyant
        centre.setXYZ(n, d.x, d.y, d.z);
        look.setXYZW(
          n,
          d.size * (0.7 + 0.8 * Math.sin(Math.PI * Math.min(1, k * 1.3))),
          k,
          d.seed,
          d.glow,
        );
        n++;
      }
      geometry.instanceCount = n;
      if (n) centre.needsUpdate = look.needsUpdate = true;
    },
  };
}

// Paint colour of a vehicle, for chips that fly off it.
function paintOf(root: Vehicle): number {
  if (root.userData.paintHex !== undefined) return root.userData.paintHex;
  let best = null as number | null,
    area = 0;
  root.traverse?.((o) => {
    const m = o.material;
    if (!o.isMesh || !m?.color || m.transparent || o.name.startsWith("Wheel"))
      return;
    if (o.isSkinnedMesh) return; // the driver
    const n = o.geometry.attributes.position?.count ?? 0;
    const c = m.color;
    const vivid = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    if (n * (0.2 + vivid) > area) {
      area = n * (0.2 + vivid);
      best = c.getHex();
    }
  });
  return (root.userData.paintHex = best!);
}

export function createImpactFx(
  scene: T.Scene,
  space: ReturnType<typeof createSpace> | null = null,
) {
  const sparks = sparkLayer(scene),
    debris = debrisLayer(scene),
    smoke = smokeLayer(scene),
    flames = flameLayer(scene);
  // Firelight: a fixed pool (so shaders never recompile) given to the
  // burning vehicles nearest the camera.
  const fireLights = Array.from({ length: FIRE_LIGHTS }, () => {
    const l = new T.PointLight(0xff7a2e, 0, 14, 1.6);
    scene.add(l);
    return l;
  });
  const burning: { root: Vehicle; [detail: string]: any }[] = [];
  // Per-vehicle body motion: spring-mounted pitch and roll on top of
  // whatever else poses the body, plus flat-tyre sag.
  const bodies: Map<Vehicle, Sway> = new Map();
  const local = new T.Vector3();
  let activeRoot: Vehicle | null = null,
    eyeAt: XZ | null = null;
  const fx = { shake: 0 } as ImpactFx;
  const flash = { x: 0, y: 0, z: 0, life: 0 };
  const calm = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")
    .matches;
  let rush = 0, // 0..1, how fast the player's vehicle feels
    travelled = 0; // m

  function bodyOf(root: Vehicle): Sway {
    let b = bodies.get(root);
    if (!b)
      bodies.set(
        root,
        (b = {
          pitch: 0,
          pitchV: 0,
          roll: 0,
          rollV: 0,
          wroteX: NaN,
          wroteZ: NaN,
          baseX: 0,
          baseZ: 0,
          smokeT: 0,
          last: null,
        }),
      );
    return b;
  }

  function burst(
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    count: number,
    speed: number,
    floor: number,
    heat = 1,
  ) {
    // Sparks fan out away from the struck body and along the surface.
    for (let i = 0; i < count; i++) {
      const out = rand(0.3, 1.2) * speed,
        along = rand(-1, 1) * speed * 0.9;
      sparks.spawn(
        x + rand(-0.1, 0.1),
        y + rand(-0.15, 0.15),
        z + rand(-0.1, 0.1),
        -nx * out + -nz * along + rand(-0.6, 0.6),
        rand(0.5, 3.2) + speed * 0.12,
        -nz * out + nx * along + rand(-0.6, 0.6),
        floor,
        heat,
      );
    }
  }

  onImpact((e) => {
    const root = e.root;
    if (!root?.position) return;
    const floor = root.position.y + 0.02;
    if (e.kind === "tip") {
      // A bike slapping down onto the road.
      bodyOf(root);
      burst(
        e.x,
        floor + 0.15,
        e.z,
        0,
        0,
        Math.min(24, 6 + e.loss * 4),
        2.5,
        floor,
        0.7,
      );
      for (let i = 0; i < 4; i++)
        debris.spawn(
          e.x,
          floor + 0.3,
          e.z,
          rand(-1.5, 1.5),
          rand(0.5, 2),
          rand(-1.5, 1.5),
          floor,
          paintOf(root),
        );
      if (root === activeRoot) fx.shake = Math.max(fx.shake, 0.25);
      return;
    }
    const l = Math.hypot(e.nx, e.nz) || 1,
      nx = e.nx / l,
      nz = e.nz / l;
    const hard = Math.max(0, e.loss - 1.4);
    burst(
      e.x,
      e.y,
      e.z,
      nx,
      nz,
      Math.min(70, Math.round(4 + hard * 5)),
      2 + hard * 0.5,
      floor,
    );
    if (e.amount > 0.015) {
      const chips = Math.min(26, Math.round(e.amount * 120));
      const paint = paintOf(root);
      for (let i = 0; i < chips; i++)
        debris.spawn(
          e.x + rand(-0.25, 0.25),
          e.y + rand(-0.2, 0.3),
          e.z + rand(-0.25, 0.25),
          -nx * rand(1, 3.5) + rand(-1.5, 1.5),
          rand(1, 3.5),
          -nz * rand(1, 3.5) + rand(-1.5, 1.5),
          floor,
          paint,
        );
    }
    // The body rocks away from the blow: a frontal hit dives the nose, a
    // side hit rolls the roof away from the impact.
    const b = bodyOf(root);
    const y = root.rotation.y,
      c = Math.cos(y),
      s = Math.sin(y);
    const lx = c * nx - s * nz,
      lz = s * nx + c * nz;
    const kick = Math.min(1.6, hard * 0.11) * (root.userData.bike ? 0.5 : 1);
    b.pitchV += -lz * kick;
    if (!root.userData.bike) b.rollV += -lx * kick;
    if (root === activeRoot)
      fx.shake = Math.max(fx.shake, Math.min(1, hard / 12));
  });

  const CHIPS = {
    wood: 0x8a6239,
    plastic: 0x4c6f86,
    metal: 0x8d9193,
    stone: 0xa59a8a,
    glass: 0xc4dfe4,
  };
  const LEAVES = [0x3f5a22, 0x55702c, 0x6d7f35, 0x2f4a1e];
  // Leaves and twigs shaken out of a crown `wide` metres across.
  function shed(
    x: number,
    y: number,
    z: number,
    wide: number,
    count: number,
    floor: number,
  ) {
    for (let i = 0; i < count; i++)
      debris.spawn(
        x + rand(-0.5, 0.5) * wide,
        y + rand(-0.35, 0.35) * wide,
        z + rand(-0.5, 0.5) * wide,
        rand(-1.6, 1.6),
        rand(-0.5, 1.8),
        rand(-1.6, 1.6),
        floor,
        LEAVES[i % LEAVES.length],
        rand(0.06, 0.13),
      );
  }
  fx.smash = ({ prop, spec, x, y, z, nx, nz, speed }: Smash) => {
    const size = Math.sqrt(Math.max(prop.w, 0.3) * Math.min(2.5, prop.h)),
      floor = prop.y + 0.02;
    if (spec.stuff === "metal")
      burst(
        x,
        y,
        z,
        -nx,
        -nz,
        Math.round(14 + 12 * size),
        2 + 0.3 * speed,
        floor,
      );
    const chips = Math.round((spec.stuff === "metal" ? 5 : 16) * size);
    for (let i = 0; i < chips; i++)
      debris.spawn(
        x + rand(-0.5, 0.5) * size,
        prop.y + rand(0.1, 0.9) * Math.min(2, prop.h),
        z + rand(-0.5, 0.5) * size,
        nx * speed * rand(0.2, 0.9) + rand(-2, 2),
        rand(0.8, 3.5),
        nz * speed * rand(0.2, 0.9) + rand(-2, 2),
        floor,
        CHIPS[spec.stuff],
        0.09,
      );
    if (isTree(prop))
      shed(prop.x, prop.y + prop.h * 0.7, prop.z, 0.6 * prop.h, 55, floor);
    // Dust off whatever it stood on.
    for (let i = 0; i < 4 + 4 * size; i++)
      smoke.spawn(
        x + rand(-0.6, 0.6) * size,
        prop.y + rand(0.1, 0.5),
        z + rand(-0.6, 0.6) * size,
        nx * speed * 0.15 + rand(-0.5, 0.5),
        nz * speed * 0.15 + rand(-0.5, 0.5),
        -0.4,
        { vy: rand(0.2, 0.6), size: rand(0.2, 0.4), life: rand(0.6, 1.3) },
      );
  };

  // A piece coming apart, or something heavy coming down.
  fx.crack = ({ x, y, z, stuff, speed, tree, mass }: Crack) => {
    const n = Math.min(14, Math.round(2 + 0.8 * speed));
    if (stuff === "metal")
      burst(x, y, z, rand(-1, 1), rand(-1, 1), n, 2, y - 0.5, 0.8);
    for (let i = 0; i < n; i++)
      debris.spawn(
        x,
        y,
        z,
        rand(-2, 2),
        rand(0.5, 2.5),
        rand(-2, 2),
        y - 0.3,
        CHIPS[stuff],
        0.07,
      );
    if (tree) shed(x, y + 0.6, z, 3, 40, y - 0.5);
    if (mass < 60) return;
    for (let i = 0; i < 12; i++)
      smoke.spawn(
        x + rand(-1.6, 1.6),
        y + rand(-0.2, 0.2),
        z + rand(-1.6, 1.6),
        rand(-1.4, 1.4),
        rand(-1.4, 1.4),
        -0.5,
        { vy: rand(0.1, 0.5), size: rand(0.3, 0.6), life: rand(0.8, 1.7) },
      );
    const gap = eyeAt ? Math.hypot(eyeAt.x - x, eyeAt.z - z) : 0;
    fx.shake = Math.max(
      fx.shake,
      Math.min(0.5, mass / 900) * Math.max(0, 1 - gap / 22),
    );
  };

  // Dust and bits bursting out of a wall or a shop front; force 0..1.
  fx.crumble = (
    p: T.Vector3,
    n: T.Vector3,
    force: number,
    stuff: Spec["stuff"] = "stone",
  ) => {
    const stone = stuff === "stone",
      count = (8 + 22 * force) * (stuff === "glass" ? 2 : 1);
    if (stuff === "metal")
      burst(p.x, p.y, p.z, n.x, n.z, 12 + 20 * force, 3, p.y - 0.6);
    for (let i = 0; i < count; i++) {
      const out = rand(0.6, 2.2 + 3 * force),
        along = rand(-1.8, 1.8);
      // Only masonry raises a cloud.
      if (stone || i % 5 === 0)
        smoke.spawn(
          p.x + n.x * 0.15 - n.z * rand(-0.5, 0.5),
          p.y + rand(-0.4, 0.8),
          p.z + n.z * 0.15 + n.x * rand(-0.5, 0.5),
          n.x * out - n.z * along,
          n.z * out + n.x * along,
          -0.8,
          {
            vy: rand(0, 0.9),
            size: rand(0.25, 0.4 + 0.5 * force),
            life: rand(0.9, 2.4),
          },
        );
      debris.spawn(
        p.x + n.x * 0.1,
        p.y + rand(-0.3, 0.6),
        p.z + n.z * 0.1,
        n.x * out * 1.3 - n.z * along,
        rand(0.5, 3),
        n.z * out * 1.3 + n.x * along,
        p.y - 0.6,
        stone && i % 3 === 0 ? 0x8d5840 : CHIPS[stuff],
        rand(0.04, 0.1),
      );
    }
  };

  fx.puff = (at, drift, size) =>
    smoke.spawn(at.x, at.y, at.z, drift.x, drift.z, -1.1, {
      vy: 0.25 + 0.4 * drift.y,
      size: size * rand(0.8, 1.2),
      life: rand(0.7, 1.5),
    });

  // `size` 1 is a car's tank.
  fx.explode = (x: number, y: number, z: number, size = 1) => {
    Object.assign(flash, { x, y: y + 1.6, z, life: size });
    // A ball of burning petrol that rolls up into black smoke.
    for (let i = 0; i < 150 * size; i++) {
      const a = rand(0, 2 * Math.PI),
        up = Math.random() ** 0.7,
        out = Math.sqrt(1 - up * up) * rand(1, 7);
      flames.spawn(
        x + Math.cos(a) * 0.5,
        y + rand(0.3, 1.2),
        z + Math.sin(a) * 0.5,
        rand(0.7, 1.9) * size,
        rand(0.5, 1),
        {
          vx: Math.cos(a) * out,
          vy: up * rand(2, 8),
          vz: Math.sin(a) * out,
          life: rand(0.3, 0.75),
        },
      );
    }
    for (let i = 0; i < 70 * size; i++) {
      const a = rand(0, 2 * Math.PI),
        out = rand(0.5, 5);
      smoke.spawn(
        x + Math.cos(a) * rand(0, 1.4),
        y + rand(0.4, 2.2),
        z + Math.sin(a) * rand(0, 1.4),
        Math.cos(a) * out,
        Math.sin(a) * out,
        1,
        { vy: rand(1.5, 5), size: rand(0.7, 1.5), life: rand(1.8, 3.8) },
      );
    }
    for (let i = 0; i < 110 * size; i++) {
      const a = rand(0, 2 * Math.PI),
        out = rand(3, 15);
      sparks.spawn(
        x,
        y + 0.8,
        z,
        Math.cos(a) * out,
        rand(2, 12),
        Math.sin(a) * out,
        y + 0.02,
        2.2,
      );
    }
    for (let i = 0; i < 40 * size; i++) {
      const a = rand(0, 2 * Math.PI),
        out = rand(2, 10);
      debris.spawn(
        x,
        y + 0.8,
        z,
        Math.cos(a) * out,
        rand(3, 9),
        Math.sin(a) * out,
        y + 0.02,
        0x1b1a19,
        rand(0.08, 0.2),
      );
    }
    const gap = eyeAt ? Math.hypot(eyeAt.x - x, eyeAt.z - z) : 0;
    fx.shake = Math.max(
      fx.shake,
      1.6 * size * Math.max(0, 1 - gap / 55) ** 1.5,
    );
  };

  // Sag of each corner from flat tyres, as (pitch, roll) offsets.
  function sag(root: Vehicle) {
    const parts = root.userData.parts;
    let pitch = 0,
      roll = 0;
    if (!parts) return [0, 0];
    for (const w of parts.wheels) {
      if (w.damage < 0.7) continue;
      // With the wheel gone the hub is down on the road.
      const drop = w.lost ? 0.17 : ((w.damage - 0.7) / 0.3) * 0.06;
      if (w.z) pitch += (Math.sign(w.z) * drop) / 1.3;
      if (w.x && !root.userData.bike) roll += (Math.sign(-w.x) * drop) / 0.75;
    }
    return [pitch, roll];
  }

  // Smoke off the back tyres of a car that slides.
  let rubber = 0;
  function burnRubber(root: Vehicle, { skid = 0 }: DriveState, dt: number) {
    if (skid < 0.3 || root.userData.riderPose === "tractor") return;
    rubber += dt * 75 * skid;
    const { at } = rearTyres(root);
    for (; rubber >= 1; rubber--) {
      const tyre = at[Math.floor(Math.random() * at.length)];
      root.localToWorld(local.set(tyre.x, 0.12, tyre.z));
      smoke.spawn(
        local.x + rand(-0.12, 0.12),
        local.y,
        local.z + rand(-0.12, 0.12),
        rand(-0.5, 0.5),
        rand(-0.5, 0.5),
        -1.7, // pale and thin: it takes many to make a cloud
        {
          vy: rand(0.2, 0.5),
          size: rand(0.4, 0.75) * (0.6 + 0.5 * skid),
          life: rand(0.6, 1.2),
        },
      );
    }
  }

  // Add our offset to whatever posed the body this frame. If nothing
  // rewrote the angle since we last did, the base is the one we kept.
  function pose(root: Vehicle, b: Sway, pitch: number, roll: number) {
    const r = root.rotation;
    b.baseX = r.x === b.wroteX ? b.baseX : r.x;
    r.x = b.wroteX = b.baseX + pitch;
    // Bikes: rotation.z belongs to the lean and to tipping.
    if (root.userData.bike) return;
    b.baseZ = r.z === b.wroteZ ? b.baseZ : r.z;
    r.z = b.wroteZ = b.baseZ + roll;
  }

  fx.update = (
    dt: number,
    {
      camera,
      active = null,
      speed = 0,
    }: { camera?: T.Camera; active?: Vehicle | null; speed?: number } = {},
  ) => {
    activeRoot = active;
    if (!(dt > 0)) return;
    const driven =
      active && !active.userData.roll && !active.userData.afloat
        ? active.userData.physics
        : null;
    if (driven) bodyOf(active!);
    rush = driven ? rushOf(active!, speed) : 0;
    travelled += Math.abs(speed) * dt;
    if (driven) burnRubber(active!, driven, dt);
    const eye = camera?.position;
    eyeAt = eye ?? eyeAt;
    for (const [root, b] of bodies) {
      if (!root.parent || root.position.y < -100) {
        bodies.delete(root);
        continue;
      }
      const { ride } = specFor(root);
      // Squat, dive and lean of the car being driven, and the road under it.
      let squat = 0,
        lean = 0;
      if (root === active && driven) {
        const jiggle = ride.rough * rush;
        squat =
          ((driven.surge ?? 0) / 9.81) * ride.pitch +
          jiggle * Math.sin(travelled * 1.3) * Math.sin(travelled * 0.47);
        lean =
          (-(driven.sway ?? 0) / 9.81) * ride.roll +
          jiggle * Math.sin(travelled * 0.9 + 2) +
          1.5 * (active!.userData.ride?.roll ?? 0);
        b.rollV += 0.35 * (active!.userData.ride?.tug ?? 0);
      }
      b.pitchV +=
        (ride.spring * (squat - b.pitch) - ride.damping * b.pitchV) * dt;
      b.rollV += (ride.spring * (lean - b.roll) - ride.damping * b.rollV) * dt;
      b.pitch = Math.max(-0.16, Math.min(0.16, b.pitch + b.pitchV * dt));
      b.roll = Math.max(-0.16, Math.min(0.16, b.roll + b.rollV * dt));
      const [sp, sr] = sag(root);
      pose(root, b, b.pitch + sp, b.roll + sr);
      const tilt = (root.userData.sway ??= { pitch: 0, roll: 0 });
      tilt.pitch = b.pitch;
      tilt.roll = b.roll;
      const moved = b.last
        ? Math.hypot(root.position.x - b.last.x, root.position.z - b.last.z) /
          dt
        : 0;
      b.last ??= { x: 0, z: 0 };
      b.last.x = root.position.x;
      b.last.z = root.position.z;
      const near =
        !eye ||
        (eye.x - root.position.x) ** 2 + (eye.z - root.position.z) ** 2 <
          90 ** 2;
      // A bike grinding along on its side, or a car on its door or roof.
      const tip = root.userData.tip,
        roll = root.userData.roll;
      const down = tip
        ? tip.angle > 1
        : roll && roll.angle > 1 && Math.abs(roll.angle - 2 * Math.PI) > 0.4;
      if (near && down && !root.userData.afloat && moved > 1.2 && moved < 40) {
        const n = Math.min(
          roll ? 10 : 6,
          Math.round(moved * dt * (roll ? 45 : 30) + Math.random()),
        );
        const side = (tip ?? roll)!.side,
          y = root.rotation.y;
        local.set(
          side * (roll ? 0.9 : 0.35),
          0.08,
          rand(-1.2, 1.2) * (roll ? 1.6 : 0.5),
        );
        const wx =
            root.position.x + Math.cos(y) * local.x + Math.sin(y) * local.z,
          wz = root.position.z - Math.sin(y) * local.x + Math.cos(y) * local.z;
        const vx = (root.position.x - (b.px ?? root.position.x)) / dt,
          vz = (root.position.z - (b.pz ?? root.position.z)) / dt;
        for (let i = 0; i < n; i++)
          sparks.spawn(
            wx,
            root.position.y + 0.06,
            wz,
            -vx * rand(0.2, 0.6) + rand(-1, 1),
            rand(0.3, 1.8),
            -vz * rand(0.2, 0.6) + rand(-1, 1),
            root.position.y + 0.02,
            0.8,
          );
      }
      b.px = root.position.x;
      b.pz = root.position.z;
      // Fire: flames across the engine bay, black smoke, embers.
      const fire = stepFire(root, dt);
      if (fire && near) {
        engineAt(root, local);
        const across = root.userData.bike
          ? 0.2
          : (root.userData.halfWidth ?? 0.85) * 0.8;
        const heat = fire.heat;
        if (heat > 0) {
          burning.push({ root, heat, t: fire.t });
          b.flameT = (b.flameT ?? 0) + dt * (25 + 70 * heat);
          while (b.flameT >= 1) {
            b.flameT -= 1;
            const p = local.clone();
            p.x += rand(-across, across) * (0.4 + 0.6 * heat);
            p.z += rand(-0.45, 0.45);
            p.y += rand(-0.15, 0.1);
            root.localToWorld(p);
            flames.spawn(
              p.x,
              p.y,
              p.z,
              rand(0.25, 0.45) * (0.5 + heat),
              0.6 + 0.4 * heat,
            );
          }
          if (Math.random() < dt * 14 * heat) {
            const p = root.localToWorld(local.clone());
            sparks.spawn(
              p.x,
              p.y + 0.4,
              p.z,
              rand(-0.8, 0.8),
              rand(2, 4.5),
              rand(-0.8, 0.8),
              root.position.y,
              1.6,
            );
          }
        }
        // Thick black smoke the whole time, heavier while it blazes.
        b.fireSmokeT = (b.fireSmokeT ?? 0) + dt * (10 + 22 * heat);
        const top = local.clone();
        top.y += 0.6 + 1.2 * heat;
        root.localToWorld(top);
        while (b.fireSmokeT >= 1) {
          b.fireSmokeT -= 1;
          smoke.spawn(
            top.x + rand(-0.3, 0.3),
            top.y,
            top.z + rand(-0.3, 0.3),
            0,
            0,
            1,
          );
        }
      }
      // Engine smoke once it is badly hurt.
      const engine = root.userData.parts?.engine ?? 0;
      if (near && engine > 0.45 && !fire?.heat && !root.userData.soaked) {
        const rate = 4 + 26 * ((engine - 0.45) / 0.55);
        b.smokeT += dt * rate;
        const data = root.userData,
          half = data.half ?? 1.19;
        const rear = data.auto || (!data.bike && half < 0.9);
        local.set(
          0,
          data.bike ? 0.55 : 0.95,
          data.bike ? 0 : rear ? half + 0.3 : -(half + 0.45),
        );
        root.localToWorld(local);
        while (b.smokeT >= 1) {
          b.smokeT -= 1;
          smoke.spawn(
            local.x + rand(-0.2, 0.2),
            local.y,
            local.z + rand(-0.2, 0.2),
            0,
            0,
            Math.min(1, (engine - 0.45) * 2),
          );
        }
      }
      const resting =
        Math.abs(b.pitch) +
          Math.abs(b.roll) +
          Math.abs(b.pitchV) +
          Math.abs(b.rollV) <
        1e-3;
      if (
        resting &&
        root !== active &&
        !root.userData.parts &&
        !root.userData.tip &&
        !root.userData.fire
      ) {
        pose(root, b, 0, 0);
        tilt.pitch = tilt.roll = 0;
        bodies.delete(root);
      }
    }
    // The player's car grinding along a wall.
    const scrape = active?.userData.physics?.scrape;
    if (scrape && scrape.speed > 2.5) {
      const data = active.userData,
        width = data.halfWidth ?? (data.bike ? 0.39 : 0.9),
        y = active.rotation.y,
        fx0 = -Math.sin(y),
        fz0 = -Math.cos(y),
        dir = Math.sign(speed) || 1,
        half = (data.half ?? 1.19) * 0.7 * dir;
      const x = active.position.x + scrape.x * width + fx0 * half,
        z = active.position.z + scrape.z * width + fz0 * half;
      const n = Math.min(
        10,
        Math.round(scrape.speed * dt * 40 + Math.random()),
      );
      for (let i = 0; i < n; i++)
        sparks.spawn(
          x,
          active.position.y + rand(0.25, 0.6),
          z,
          -fx0 * dir * scrape.speed * rand(0.2, 0.6) -
            scrape.x * rand(0, 1.5) +
            rand(-0.5, 0.5),
          rand(0.2, 2.2),
          -fz0 * dir * scrape.speed * rand(0.2, 0.6) -
            scrape.z * rand(0, 1.5) +
            rand(-0.5, 0.5),
          active.position.y + 0.02,
        );
      fx.shake = Math.max(fx.shake, Math.min(0.18, scrape.speed / 80));
    }
    stepPanels(dt, space);
    // Light the nearest fires; flicker like flame.
    if (eye)
      burning.sort(
        (a, b) =>
          a.root.position.distanceToSquared(eye) -
          b.root.position.distanceToSquared(eye),
      );
    fireLights.forEach((l, i) => {
      const f = burning[i];
      if (!f) {
        l.intensity = 0;
        return;
      }
      engineAt(f.root, local);
      local.y += 0.7;
      f.root.localToWorld(local);
      l.position.copy(local);
      const flicker =
        0.75 +
        0.15 * Math.sin(f.t * 17 + i) +
        0.1 * Math.sin(f.t * 41 + 2 * i) +
        rand(-0.05, 0.05);
      l.intensity = 38 * f.heat * flicker;
    });
    burning.length = 0;
    // An explosion borrows the first of the lights for its flash.
    if (flash.life > 0) {
      const l = fireLights[0];
      l.position.set(flash.x, flash.y, flash.z);
      l.intensity = Math.max(l.intensity, 900 * flash.life ** 2);
      l.distance = 14 + 26 * flash.life;
      flash.life -= dt * 2.4;
      if (flash.life <= 0) l.distance = 14;
    }
    flames.update(dt);
    sparks.update(dt);
    debris.update(dt);
    smoke.update(dt);
    fx.shake *= Math.exp(-5 * dt);
    if (fx.shake < 0.002) fx.shake = 0;
  };

  fx.clear = () => {
    for (const layer of [flames, sparks, debris, smoke]) layer.clear();
    clearDebris();
    fireLights[0].distance = 14;
    fx.shake = flash.life = 0;
  };

  // Jitter the camera after the chase camera placed it.
  fx.shakeCamera = (camera: T.Camera) => {
    // The road coming up through the car, stronger the faster it goes.
    if (rush > 0.2 && activeRoot && !calm) {
      const a = (rush - 0.2) ** 1.5 * (specFor(activeRoot).ride.rough / 0.004),
        t = travelled;
      camera.position.y +=
        0.014 * a * Math.sin(t * 1.1) * Math.sin(t * 0.37 + 1);
      camera.rotation.z += 0.0022 * a * Math.sin(t * 0.83 + 2);
    }
    if (!fx.shake) return;
    const a = fx.shake * fx.shake;
    camera.position.x += rand(-1, 1) * 0.12 * a;
    camera.position.y += rand(-1, 1) * 0.09 * a;
    camera.position.z += rand(-1, 1) * 0.12 * a;
    camera.rotation.z += rand(-1, 1) * 0.02 * a;
  };

  return fx;
}
