// Temple effects: torch and brazier flames, embers, crimson energy orbs and
// ribbon trails, water splashes, the shockwave band, the skylight shaft and
// low mist. HDR colours (> 1) feed the film pass glare.
import * as T from "three";
import { glowTexture } from "./textures.ts";
import type { Point } from "../../types/vehicles.ts";

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.1)*0.28 + vnoise(p*4.3)*0.17; }`;

/** Vertical billboard flames, one draw call for all fires. */
export function createFlames(
  fires: { x: number; y: number; z: number; size: number }[],
  fire: T.Texture<HTMLImageElement>,
) {
  const n = fires.length,
    pos = new Float32Array(n * 4 * 3),
    corner = new Float32Array(n * 4 * 2),
    data = new Float32Array(n * 4 * 2),
    index: number[] = [];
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
  const uniforms = { time: { value: 0 }, fire: { value: fire } };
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
      uniform sampler2D fire; uniform float time; varying vec2 vC; varying float vSeed;
      ${NOISE}
      void main(){
        float y = vC.y;
        float t = time * 2.4 + vSeed;
        float n = fbm(vec2(vC.x * 2.5 + vSeed, y * 3.0 - t * 1.6));
        float sway = (vnoise(vec2(t * 0.7, vSeed)) - 0.5) * 0.35 * y;
        float x = vC.x - sway;
        vec2 uv=vec2(.5+x*.45+(n-.5)*.16,y*(.86+.21*n));
        vec3 flame=texture2D(fire,uv).rgb;
        float hot=exp(-x*x*11.-(y-.21)*(y-.21)*27.);
        gl_FragColor=vec4(flame*vec3(5.,4.5,3.)+hot*vec3(1.8,.62,.15),1.);
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return { mesh, update: (t: number) => (uniforms.time.value = t) };
}

/** Rising sparks above fires, animated entirely on the GPU. */
export function createEmbers(sources: Point[], perSource = 14) {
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
        gl_PointSize = 39.0 / -mv.z * (0.6 + fract(seed * 3.1));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying float vA;
      void main(){ gl_FragColor = vec4(vec3(3.0, 1.2, 0.3) * texture2D(map, gl_PointCoord).a * vA, 1.0); }`,
  });
  const points = new T.Points(g, mat);
  points.frustumCulled = false;
  return { mesh: points, update: (t: number) => (uniforms.time.value = t) };
}

/** Camera-facing ribbon that follows a moving head point. */
export class Ribbon {
  declare n: number;
  declare width: number;

  declare points: T.Vector3[];
  declare pos: Float32Array;
  declare uniforms: {
    color: { value: T.Color };
    time: { value: number };
    fade: { value: number };
  };
  declare mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;

  constructor(length: number, width: number, color: number, intensity = 1) {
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
            float edge = max(0.,1.0 - abs(vS));
            float head = smoothstep(0.0, 0.08, vT);
            float tail = 1.0 - vT;
            float streak = 0.65 + 0.35 * sin(vT * 40.0 - time * 12.0);
            float thread=abs(vS+.23*sin(vT*26.-time*3.));
            float a = (pow(edge, 3.0)+.24*edge+.2*exp(-thread*18.)) * head * tail * streak * fade;
            vec3 c = mix(color, vec3(4.,.42,.61),pow(edge, 14.0)*.42);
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
  build(
    path: (time: number, out: T.Vector3) => void,
    t: number,
    span: number,
    camLocal: T.Vector3,
  ) {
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

// A cloud of cinders spirals in from the water. It reverses and disperses
// when the spell breaks, independently of the animation mixer.
export function spellCinders() {
  const g = new T.BufferGeometry();
  const seeds = new Float32Array(460 * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  g.setAttribute("position", new T.BufferAttribute(seeds, 3));
  const uniforms = {
    time: { value: 0 },
    charge: { value: 0 },
    release: { value: 0 },
  };
  const points = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float time, charge, release;
    varying float fade;
    void main(){
      float t=fract(position.x+time*(.21+.24*position.y));
      float a=position.z*6.283+time*(1.2+.5*position.y)+t*3.;
      float r=(.7+position.y*2.8)*(1.-.6*t)+release*(1.+position.z*2.);
      vec3 p=vec3(r*cos(a),t*(3.8+charge*2.2)+.25*sin(3.*a),r*sin(a));
      vec4 mv=modelViewMatrix*vec4(p,1.);
      fade=(.17+charge)*sin(t*3.14159)*(.65+.35*sin(a*19.));
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp((9.+position.z*26.)/max(.2,-mv.z),1.,9.);
    }`,
      fragmentShader: `varying float fade;
    void main(){
      float s=1.-smoothstep(.08,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(vec3(2.7,.144,.124)*fade*s,1.);
    }`,
    }),
  );
  points.frustumCulled = false;
  return {
    points,
    update(time: number, charge: number, release: number) {
      uniforms.time.value = time;
      uniforms.charge.value = charge;
      uniforms.release.value = release;
    },
  };
}

/** Glowing orb: hot core plus a soft halo sprite. */
export function createOrb(radius: number) {
  const group = new T.Group();
  const core = new T.Mesh(
    new T.SphereGeometry(radius * 0.35, 16, 12),
    new T.MeshBasicMaterial({ color: new T.Color(4, 0.36, 0.56) }),
  );
  const halo = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTexture(),
      color: new T.Color(1.25, 0.012, 0.06),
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
          float rim = pow(max(0.,1.0 - abs(dot(vN, vV))), 1.5);
          float a = atan(vP.z, vP.x);
          float s = fbm(vec2(a * 2.0 + time * 3.0 + vP.y * 4.0, vP.y * 3.0 - time * 2.0));
          float bands = smoothstep(0.45, 0.8, s);
          gl_FragColor = vec4(vec3(1.2, 0.013, 0.075) * (rim * 0.8 + bands * 0.9), 1.0);
        }`,
    }),
  );
  group.add(halo, swirl, core);
  return {
    group,
    update(t: number, power: number) {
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
        gl_PointSize = life > 0.0 ? size * 205.0 / -mv.z : 0.0; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform sampler2D map; varying float vL; varying float vT;
      void main(){ float a = texture2D(map, gl_PointCoord).a * clamp(vL * 2.0, 0.0, 1.0);
        vec3 c = mix(vec3(1.32, 1.3, 1.32), vec3(2.2, 0.42, 0.38), vT);
        gl_FragColor = vec4(c * a * 0.8, 1.0); }`,
  });
  const points = new T.Points(g, mat);
  points.frustumCulled = false;
  let next = 0;
  return {
    mesh: points,
    /** Burst of droplets at (x, y, z). */
    burst(
      x: number,
      y: number,
      z: number,
      count: number,
      speed: number,
      spread = 1,
      red = 0,
    ) {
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
    update(dt: number, floor: number) {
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
        float a=pow(max(0.,1.-vUv.y),3.)*smoothstep(.2,.64,n-vUv.y*.4)*fade;
        gl_FragColor = vec4(vec3(2.4,.067,.12) * a, 1.0);
      }`,
  });
  const mesh = new T.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    set(
      x: number,
      y: number,
      z: number,
      radius: number,
      strength: number,
      t: number,
    ) {
      mesh.visible = strength > 0.01;
      mesh.position.set(x, y, z);
      mesh.scale.set(radius, 0.4 + 0.9 * strength, radius);
      uniforms.fade.value = strength;
      uniforms.time.value = t;
    },
  };
}

/** Dusty daylight shaft from the skylight. */
export function createLightShaft(
  x: number,
  top: number,
  z: number,
  radius: number,
  floor: number,
) {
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
          // The roots break the skylight into long narrow rays. Sampling on
          // a circle avoids a hard seam where the shaft UV wraps around.
          float theta = vUv.x * 6.283185;
          vec2 circle = vec2(cos(theta),sin(theta));
          float rays = fbm(circle*5. + time*.017);
          float dust = fbm(circle*14.+vec2(0.,vUv.y*5.-time*.1));
          float a = edge * smoothstep(.01,.69,vUv.y) *
            (.027+.124*smoothstep(.31,.82,rays)) * (.55+dust);
          gl_FragColor = vec4(vec3(.86, .9, 1.) * a, 1.);
        }`,
    }),
  );
  mesh.renderOrder = 4;
  return { mesh, update: (t: number) => (uniforms.time.value = t) };
}

/** Low drifting mist over the water. */
export function createMist(
  width: number,
  length: number,
  y: number,
  z: number,
) {
  const uniforms = {
    time: { value: 0 },
    tint: { value: new T.Color(0.69, 0.12, 0.084) },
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
          float a = smoothstep(0.37, 0.85, n * 0.7 + m * 0.4) * 0.17;
          gl_FragColor = vec4(tint * a, 1.0);
        }`,
    }),
  );
  mesh.renderOrder = 3;
  return { mesh, update: (t: number) => (uniforms.time.value = t) };
}

// A thin aerated sheet forms where each moving foot or prong meets the
// flood. The torn crest and the falling ballistic droplets share an origin.
export function createWake() {
  const geo = new T.CylinderGeometry(1, 1, 1, 120, 12, true).translate(
    0,
    0.5,
    0,
  );
  const uniforms = {
    time: { value: 0 },
    impact: { value: 0 },
    tint: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `uniform float time,impact;
   varying vec2 vUv;
   ${NOISE}
   void main(){
    vUv=uv;
    float n=fbm(vec2(uv.x*39.,time*4.));
    float height=(.035+.377*pow(n,2.))*(1.+impact*2.2);
    float v=uv.y;
    vec3 p=vec3(position.x,0.,position.z)*(.18+v*(.42+impact*.67)+n*.11);
    p.y=height*v*(1.7-v*.7);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
    fragmentShader: `uniform float time,impact,tint;
   varying vec2 vUv;
   ${NOISE}
   void main(){
    float n=fbm(vUv*vec2(160.,14.)-vec2(0.,time*11.));
    float a=smoothstep(.35,.7,n+.25-.51*vUv.y);
    vec3 c=mix(vec3(.87,.68,.59),vec3(2.8,.32,.39),tint);
    gl_FragColor=vec4(c*a*(.28+.39*impact),1.);
   }`,
  });
  const mesh = new T.Mesh(geo, mat);
  return {
    mesh,
    update(
      x: number,
      z: number,
      y: number,
      time: number,
      impact: number,
      tint: number,
    ) {
      mesh.position.set(x, y - 0.015, z);
      uniforms.time.value = time;
      uniforms.impact.value = impact;
      uniforms.tint.value = tint;
    },
  };
}

// Camera-facing pools of scattered light. Each sprite tests scene depth
// so columns and the boss silhouette occlude the haze behind them.
export function haze(
  parent: T.Group,
  map: T.DataTexture,
  color: T.Color | number,
  size: number,
  opacity: number,
) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color,
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity,
      fog: false,
    }),
  );
  sprite.scale.setScalar(size);
  parent.add(sprite);
  return sprite;
}
