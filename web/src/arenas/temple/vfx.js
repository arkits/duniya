// Temple effects: torch and brazier flames, embers, crimson energy orbs and
// ribbon trails, water splashes, the shockwave band, the skylight shaft and
// low mist. HDR colours (> 1) feed the film pass glare.
import * as T from "three";
import { glowTexture } from "./textures.js";

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.1)*0.28 + vnoise(p*4.3)*0.17; }`;

/** Vertical billboard flames, one draw call for all fires. */
export function createFlames(fires) {
  const n = fires.length,
    pos = new Float32Array(n * 4 * 3),
    corner = new Float32Array(n * 4 * 2),
    data = new Float32Array(n * 4 * 2),
    index = [];
  fires.forEach((f, i) => {
    [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ].forEach(([cx, cy], k) => {
      const v = i * 4 + k;
      pos.set([f.x, f.y, f.z], v * 3);
      corner.set([cx, cy], v * 2);
      data.set([f.size, i * 7.31], v * 2);
    });
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("corner", new T.BufferAttribute(corner, 2));
  g.setAttribute("data", new T.BufferAttribute(data, 2));
  g.setIndex(index);
  const uniforms = { time: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 corner; attribute vec2 data;
      varying vec2 vC; varying float vSeed;
      void main(){
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        right = normalize(vec3(right.x, 0.0, right.z));
        vec3 p = position + right * corner.x * data.x * 0.42 + vec3(0.0, corner.y * data.x * 1.25 - data.x * 0.12, 0.0);
        vC = corner; vSeed = data.y;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float time; varying vec2 vC; varying float vSeed;
      ${NOISE}
      void main(){
        float y = vC.y;
        float t = time * 2.4 + vSeed;
        float n = fbm(vec2(vC.x * 2.5 + vSeed, y * 3.0 - t * 1.6));
        float sway = (vnoise(vec2(t * 0.7, vSeed)) - 0.5) * 0.35 * y;
        float x = vC.x - sway;
        float width = (1.0 - y) * (0.55 + 0.45 * smoothstep(0.0, 0.25, y)) * 0.95;
        float shape = width - abs(x) + (n - 0.5) * 0.55 * y;
        float a = smoothstep(0.0, 0.18, shape) * smoothstep(1.0, 0.55, y + (n - 0.5) * 0.3);
        float core = smoothstep(0.15, 0.5, shape) * (1.0 - y);
        vec3 c = mix(vec3(1.4, 0.22, 0.03), vec3(2.6, 1.0, 0.25), core);
        c = mix(c, vec3(3.2, 2.4, 1.2), core * core);
        gl_FragColor = vec4(c * a * 1.6, 1.0);
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, update: (t) => (uniforms.time.value = t) };
}

/** Rising sparks above fires, animated entirely on the GPU. */
export function createEmbers(sources, perSource = 14) {
  const n = sources.length * perSource,
    pos = new Float32Array(n * 3),
    seed = new Float32Array(n);
  let k = 0;
  for (const s of sources)
    for (let i = 0; i < perSource; i++, k++) {
      pos.set([s.x, s.y, s.z], k * 3);
      seed[k] = Math.random() * 100;
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("seed", new T.BufferAttribute(seed, 1));
  const uniforms = { time: { value: 0 }, map: { value: glowTexture() } };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float time; attribute float seed; varying float vA;
      void main(){
        float life = fract(time * (0.25 + fract(seed * 1.7) * 0.25) + fract(seed));
        vec3 p = position + vec3(sin(seed + time * 1.3) * 0.25 * life, life * 2.4, cos(seed * 2.1 + time) * 0.25 * life);
        vA = (1.0 - life) * smoothstep(0.0, 0.08, life);
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        gl_PointSize = 30.0 / -mv.z * (0.6 + fract(seed * 3.1));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying float vA;
      void main(){ gl_FragColor = vec4(vec3(3.0, 1.2, 0.3) * texture2D(map, gl_PointCoord).r * vA, 1.0); }`,
  });
  const points = new T.Points(g, mat);
  points.frustumCulled = false;
  return { mesh: points, update: (t) => (uniforms.time.value = t) };
}

/** Camera-facing ribbon that follows a moving head point. */
export class Ribbon {
  constructor(length, width, color, intensity = 1) {
    this.n = length;
    this.width = width;
    this.points = Array.from({ length }, () => new T.Vector3());
    const g = new T.BufferGeometry();
    this.pos = new Float32Array(length * 2 * 3);
    const t = new Float32Array(length * 2),
      side = new Float32Array(length * 2),
      index = [];
    for (let i = 0; i < length; i++) {
      t[i * 2] = t[i * 2 + 1] = i / (length - 1);
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      if (i < length - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    g.setAttribute(
      "position",
      new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage),
    );
    g.setAttribute("t", new T.BufferAttribute(t, 1));
    g.setAttribute("side", new T.BufferAttribute(side, 1));
    g.setIndex(index);
    this.uniforms = {
      color: { value: new T.Color(color).multiplyScalar(intensity) },
      time: { value: 0 },
      fade: { value: 1 },
    };
    this.mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float t; attribute float side; varying float vT; varying float vS;
          void main(){ vT = t; vS = side; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 color; uniform float time; uniform float fade; varying float vT; varying float vS;
          void main(){
            float edge = 1.0 - abs(vS);
            float head = smoothstep(0.0, 0.08, vT);
            float tail = 1.0 - vT;
            float streak = 0.65 + 0.35 * sin(vT * 40.0 - time * 12.0);
            float a = pow(edge, 1.6) * head * tail * tail * streak * fade;
            vec3 c = mix(color, vec3(3.0, 1.2, 1.0), pow(edge, 6.0) * 0.5);
            gl_FragColor = vec4(c * a, 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  /**
   * Rebuild the strip from a path function: point i is path(t - span * i / (n - 1)).
   * Sampling the path analytically keeps trails smooth at any frame rate.
   */
  build(path, t, span, camLocal) {
    const P = this.points;
    for (let i = 0; i < P.length; i++)
      path(t - (span * i) / (P.length - 1), P[i]);
    const tan = new T.Vector3(),
      view = new T.Vector3(),
      side = new T.Vector3();
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)];
      tan.subVectors(a, b);
      if (tan.lengthSq() < 1e-8) tan.set(0, 1, 0);
      view.subVectors(camLocal, P[i]);
      side.crossVectors(tan, view).normalize();
      const w =
        this.width *
        Math.sin(
          Math.min(1, (i / (P.length - 1)) * 1.3) * Math.PI * 0.5 + 0.35,
        );
      this.pos.set(
        [P[i].x - side.x * w, P[i].y - side.y * w, P[i].z - side.z * w],
        i * 6,
      );
      this.pos.set(
        [P[i].x + side.x * w, P[i].y + side.y * w, P[i].z + side.z * w],
        i * 6 + 3,
      );
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

/** Glowing orb: hot core plus a soft halo sprite. */
export function createOrb(radius) {
  const group = new T.Group();
  const core = new T.Mesh(
    new T.SphereGeometry(radius * 0.35, 16, 12),
    new T.MeshBasicMaterial({ color: new T.Color(6, 0.9, 0.6) }),
  );
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTexture(),
      color: new T.Color(2.6, 0.12, 0.08),
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  halo.scale.setScalar(radius * 3.2);
  const swirl = new T.Mesh(
    new T.SphereGeometry(radius, 20, 14),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vP; varying vec3 vV;
        void main(){ vN = normalize(normalMatrix * normal); vP = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `uniform float time; varying vec3 vN; varying vec3 vP; varying vec3 vV;
        ${NOISE}
        void main(){
          float rim = pow(1.0 - abs(dot(vN, vV)), 1.5);
          float a = atan(vP.z, vP.x);
          float s = fbm(vec2(a * 2.0 + time * 3.0 + vP.y * 4.0, vP.y * 3.0 - time * 2.0));
          float bands = smoothstep(0.45, 0.8, s);
          gl_FragColor = vec4(vec3(2.4, 0.15, 0.1) * (rim * 0.8 + bands * 0.9), 1.0);
        }`,
    }),
  );
  group.add(halo, swirl, core);
  return {
    group,
    update(t, power) {
      swirl.material.uniforms.time.value = t;
      const s = 0.85 + 0.15 * Math.sin(t * 7) + power * 0.25;
      swirl.scale.setScalar(s);
      halo.scale.setScalar(radius * (3 + power * 1.1) * s);
      core.scale.setScalar(0.9 + 0.2 * Math.sin(t * 13) + power * 0.3);
    },
  };
}

/** Pooled water droplets for splashes. */
export function createSplashes(max = 700) {
  const pos = new Float32Array(max * 3),
    life = new Float32Array(max),
    vel = new Float32Array(max * 3),
    size = new Float32Array(max),
    tint = new Float32Array(max);
  const g = new T.BufferGeometry();
  g.setAttribute(
    "position",
    new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage),
  );
  g.setAttribute(
    "life",
    new T.BufferAttribute(life, 1).setUsage(T.DynamicDrawUsage),
  );
  g.setAttribute("size", new T.BufferAttribute(size, 1));
  g.setAttribute("tint", new T.BufferAttribute(tint, 1));
  const mat = new T.ShaderMaterial({
    uniforms: { map: { value: glowTexture() } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `attribute float life; attribute float size; attribute float tint; varying float vL; varying float vT;
      void main(){ vL = life; vT = tint; vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_PointSize = life > 0.0 ? size * 300.0 / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform sampler2D map; varying float vL; varying float vT;
      void main(){ float a = texture2D(map, gl_PointCoord).r * clamp(vL * 2.0, 0.0, 1.0);
        vec3 c = mix(vec3(0.9, 0.62, 0.5), vec3(2.2, 0.25, 0.18), vT);
        gl_FragColor = vec4(c * a * 0.8, 1.0); }`,
  });
  const points = new T.Points(g, mat);
  points.frustumCulled = false;
  let next = 0;
  return {
    mesh: points,
    /** Burst of droplets at (x, y, z). */
    burst(x, y, z, count, speed, spread = 1, red = 0) {
      for (let i = 0; i < count; i++) {
        const k = next;
        next = (next + 1) % max;
        const a = Math.random() * Math.PI * 2,
          r = Math.random() * spread;
        pos.set(
          [x + Math.cos(a) * r * 0.3, y, z + Math.sin(a) * r * 0.3],
          k * 3,
        );
        const up = speed * (0.6 + Math.random() * 0.8);
        vel.set(
          [
            Math.cos(a) * speed * 0.45 * (0.3 + Math.random()),
            up,
            Math.sin(a) * speed * 0.45 * (0.3 + Math.random()),
          ],
          k * 3,
        );
        life[k] = 0.6 + Math.random() * 0.6;
        size[k] = 0.04 + Math.random() * 0.07;
        tint[k] = red * Math.random();
      }
      g.attributes.size.needsUpdate = g.attributes.tint.needsUpdate = true;
    },
    update(dt, floor) {
      for (let k = 0; k < max; k++) {
        if (life[k] <= 0) continue;
        life[k] -= dt;
        vel[k * 3 + 1] -= 9.8 * dt;
        pos[k * 3] += vel[k * 3] * dt;
        pos[k * 3 + 1] += vel[k * 3 + 1] * dt;
        pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
        if (pos[k * 3 + 1] < floor) life[k] = 0;
      }
      g.attributes.position.needsUpdate = g.attributes.life.needsUpdate = true;
    },
  };
}

/** Expanding red shockwave band standing just above the water. */
export function createShockRing() {
  const g = new T.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0);
  const uniforms = { time: { value: 0 }, fade: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform float time; uniform float fade; varying vec2 vUv;
      ${NOISE}
      void main(){
        float n = fbm(vec2(vUv.x * 60.0, vUv.y * 2.0 - time * 4.0));
        float a = pow(1.0 - vUv.y, 2.2) * (0.5 + n) * fade;
        gl_FragColor = vec4(vec3(3.0, 0.25, 0.12) * a, 1.0);
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    set(x, y, z, radius, strength, t) {
      mesh.visible = strength > 0.01;
      mesh.position.set(x, y, z);
      mesh.scale.set(radius, 0.4 + 0.9 * strength, radius);
      uniforms.fade.value = strength;
      uniforms.time.value = t;
    },
  };
}

/** Dusty daylight shaft from the skylight. */
export function createLightShaft(x, top, z, radius, floor) {
  const h = top - floor;
  const g = new T.CylinderGeometry(
    radius,
    radius * 1.9,
    h,
    32,
    1,
    true,
  ).translate(x, floor + h / 2, z);
  const uniforms = { time: { value: 0 } };
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `uniform float time; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        ${NOISE}
        void main(){
          float edge = pow(abs(dot(vN, vV)), 2.0);
          float n = fbm(vec2(vUv.x * 14.0, vUv.y * 3.0 + time * 0.08));
          float a = edge * smoothstep(0.0, 0.5, vUv.y) * (0.5 + 0.7 * n) * 0.09;
          gl_FragColor = vec4(vec3(1.0, 0.92, 0.78) * a, 1.0);
        }`,
    }),
  );
  mesh.renderOrder = 4;
  return { mesh, update: (t) => (uniforms.time.value = t) };
}

/** Low drifting mist over the water. */
export function createMist(width, length, y, z) {
  const uniforms = {
    time: { value: 0 },
    tint: { value: new T.Color(0.5, 0.25, 0.18) },
  };
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, length).rotateX(-Math.PI / 2).translate(0, y, z),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform float time; uniform vec3 tint; varying vec3 vP;
        ${NOISE}
        void main(){
          float n = fbm(vP.xz * 0.35 + vec2(time * 0.05, time * 0.03));
          float m = fbm(vP.xz * 0.9 - vec2(time * 0.08, 0.0));
          float a = smoothstep(0.45, 0.85, n * 0.7 + m * 0.4) * 0.12;
          gl_FragColor = vec4(tint * a, 1.0);
        }`,
    }),
  );
  mesh.renderOrder = 3;
  return { mesh, update: (t) => (uniforms.time.value = t) };
}
