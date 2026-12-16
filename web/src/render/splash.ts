// Water thrown into the air, and air dragged under water.
//
//   const spray = createSpray(scene, { surface, floor, low });
//   spray.splash(x, y, z, radius)      something broke the surface: a crown of
//                                      drops, then a jet as the hole closes
//   spray.column(x, y, z, dx, dz, r)   a bullet: one tall narrow plume
//   spray.flick(...)                   a few drops off a hand or a foot
//   spray.bubbles(x, y, z, count, r)
//   spray.onDrop = (x, z, size)        a drop came back down on the water
//   spray.update(dt, light)
//
// The sizes follow from the energy of what fell in: splashRadius() is the
// cavity it opens, where the weight of the displaced water takes it all up,
// and everything leaves at a speed that goes with the root of that radius.
import * as T from "three";

const G = 9.81,
  RHO = 1000;

/** Radius in metres of the hole that `energy` joules open in water. */
export const splashRadius = (energy: number) =>
  Math.min(3.2, (Math.max(0, energy) / (RHO * G)) ** 0.25);
/** Speed of what is thrown out of a hole that size. */
export const splashSpeed = (radius: number) => Math.sqrt(G * radius);

const DROP = 0,
  MIST = 1,
  BUBBLE = 2;
interface Bit {
  kind: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  span: number;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function createSpray(
  scene: T.Object3D,
  {
    surface,
    floor,
    low = false,
  }: {
    /** Height of the moving water, or null where there is none. */
    surface(x: number, z: number): number | null;
    floor(x: number, z: number): number;
    low?: boolean;
  },
) {
  const MOST = low ? 420 : 1100;
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const spot = new T.InstancedBufferAttribute(new Float32Array(4 * MOST), 4),
    flight = new T.InstancedBufferAttribute(new Float32Array(4 * MOST), 4),
    kind = new T.InstancedBufferAttribute(new Float32Array(MOST), 1);
  for (const a of [spot, flight, kind]) a.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("spot", spot); // centre, radius
  geometry.setAttribute("flight", flight); // velocity, opacity
  geometry.setAttribute("kind", kind);
  geometry.instanceCount = 0;
  const uniforms = { light: { value: 1 } };
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
attribute vec4 spot,flight;attribute float kind;
varying vec2 q;varying float vKind,vAlpha;
void main(){
  q=position.xy;vKind=kind;vAlpha=flight.w;
  vec4 c=modelViewMatrix*vec4(spot.xyz,1.);
  vec3 v=mat3(modelViewMatrix)*flight.xyz;
  // A drop in flight smears along its way on the sensor (1/60 s).
  vec2 along=kind<.5&&length(v.xy)>.2?normalize(v.xy):vec2(0.,1.);
  // Right before the lens they would be beads the size of a fist.
  float close=-c.z;
  if(kind<.5)vAlpha*=smoothstep(.5,2.6,close);
  else vAlpha*=smoothstep(.2,1.2,close);
  float far=kind<.5?spot.w+length(v.xy)*.0085:spot.w;
  // No thinner than most of a pixel, only fainter.
  float thin=max(spot.w,-c.z*.0007);
  vAlpha*=mix(1.,spot.w/thin,.6);
  c.xy+=vec2(along.y,-along.x)*q.x*thin+along*q.y*max(far,thin);
  gl_Position=projectionMatrix*c;
}`,
      fragmentShader: `
uniform float light;varying vec2 q;varying float vKind,vAlpha;
void main(){
  float r=dot(q,q);
  if(r>1.)discard;
  vec3 c;float a;
  if(vKind<.5){
    // Bright rim and a glint, as a ball of water shows the sky.
    float glint=smoothstep(.5,.0,length(q-vec2(-.3,.4)));
    c=mix(vec3(.5,.6,.64),vec3(.93,.97,1.),.35+.65*r)+glint*.8;
    a=mix(.55,.95,r)*smoothstep(1.,.8,r);
  }else if(vKind<1.5){
    c=vec3(.84,.89,.92);
    a=.3*(1.-r)*(1.-r);
  }else{
    float rim=smoothstep(.45,.95,r);
    c=mix(vec3(.3,.52,.55),vec3(.85,1.,1.),rim)+smoothstep(.35,.0,length(q-vec2(-.3,.42)));
    a=mix(.14,.8,rim)*smoothstep(1.,.88,r);
  }
  gl_FragColor=vec4(c*light,a*vAlpha);
}`,
    }),
  );
  mesh.name = "spray";
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.userData.always = true;
  scene.add(mesh);

  const bits: Bit[] = [],
    later: { t: number; run(): void }[] = [];
  function add(
    k: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
  ) {
    if (bits.length >= MOST) return;
    bits.push({ kind: k, x, y, z, vx, vy, vz, size, life, span: life });
  }
  const some = (n: number) => Math.round(n * (low ? 0.45 : 1));
  function mist(x: number, y: number, z: number, r: number, n: number) {
    const v = splashSpeed(r);
    for (let i = 0; i < some(n); i++)
      add(
        MIST,
        x + rand(-0.6, 0.6) * r,
        y + rand(0.05, 0.5) * r,
        z + rand(-0.6, 0.6) * r,
        rand(-0.4, 0.4) * v,
        rand(0.3, 1.1) * v,
        rand(-0.4, 0.4) * v,
        rand(0.25, 0.6) * r,
        rand(0.35, 0.8),
      );
  }

  const api = {
    onDrop: null as ((x: number, z: number, size: number) => void) | null,
    get count() {
      return bits.length;
    },
    splash(x: number, y: number, z: number, radius: number) {
      const v = splashSpeed(radius),
        n = some(24 + 260 * Math.min(1.8, radius)),
        big = 0.7 + 0.8 * Math.min(0.8, radius);
      // The crown: a sheet that tears into drops as it leaves the rim.
      for (let i = 0; i < n; i++) {
        const a = rand(0, 2 * Math.PI),
          up = rand(0.9, 1.35),
          speed = v * rand(0.7, 1.75),
          r = radius * rand(0.5, 0.85);
        add(
          DROP,
          x + Math.cos(a) * r,
          y + 0.02,
          z + Math.sin(a) * r,
          Math.cos(a) * Math.cos(up) * speed,
          Math.sin(up) * speed,
          Math.sin(a) * Math.cos(up) * speed,
          rand(0.004, 0.013) * big,
          3,
        );
      }
      mist(x, y, z, radius, 8 + 12 * radius);
      if (radius < 0.16) return;
      // The hole falls shut about its own free-fall time later, and throws a
      // jet up the middle.
      later.push({
        t: 1.5 * Math.sqrt(radius / G),
        run() {
          const m = some(10 + 130 * Math.min(1.8, radius));
          for (let i = 0; i < m; i++) {
            const a = rand(0, 2 * Math.PI),
              out = rand(0, 0.16) * v;
            add(
              DROP,
              x + Math.cos(a) * 0.08 * radius,
              y,
              z + Math.sin(a) * 0.08 * radius,
              Math.cos(a) * out,
              v * rand(0.6, 2.1),
              Math.sin(a) * out,
              rand(0.005, 0.015) * big,
              3,
            );
          }
        },
      });
    },
    column(
      x: number,
      y: number,
      z: number,
      dx: number,
      dz: number,
      radius: number,
    ) {
      const v = splashSpeed(radius);
      for (let i = 0; i < some(58); i++) {
        const a = rand(0, 2 * Math.PI),
          out = rand(0, 0.28) * v,
          up = v * rand(0.5, 3);
        add(
          DROP,
          x + rand(-0.03, 0.03),
          y,
          z + rand(-0.03, 0.03),
          Math.cos(a) * out + dx * 0.16 * up,
          up,
          Math.sin(a) * out + dz * 0.16 * up,
          rand(0.004, 0.012),
          3,
        );
      }
      for (let i = 0; i < some(12); i++)
        add(
          MIST,
          x,
          y + 0.1,
          z,
          rand(-0.3, 0.3) + dx * 0.4,
          v * rand(0.4, 2),
          rand(-0.3, 0.3) + dz * 0.4,
          rand(0.07, 0.2),
          rand(0.3, 0.7),
        );
    },
    /** `n` drops thrown about (vx, vy, vz). */
    flick(
      x: number,
      y: number,
      z: number,
      vx: number,
      vy: number,
      vz: number,
      n: number,
    ) {
      for (let i = 0; i < some(n); i++)
        add(
          DROP,
          x + rand(-0.08, 0.08),
          y,
          z + rand(-0.08, 0.08),
          vx + rand(-0.8, 0.8),
          vy * rand(0.4, 1.3),
          vz + rand(-0.8, 0.8),
          rand(0.003, 0.009),
          2,
        );
    },
    bubbles(x: number, y: number, z: number, n: number, r = 0.1) {
      for (let i = 0; i < some(n); i++)
        add(
          BUBBLE,
          x + rand(-r, r),
          y + rand(-r, r),
          z + rand(-r, r),
          rand(-0.15, 0.15),
          rand(0.1, 0.5),
          rand(-0.15, 0.15),
          rand(0.003, 0.016),
          rand(2, 6),
        );
    },
    update(dt: number, light = 1) {
      uniforms.light.value = light;
      dt = Math.min(dt, 0.05);
      for (let i = later.length - 1; i >= 0; i--)
        if ((later[i].t -= dt) <= 0) later.splice(i, 1)[0].run();
      let n = 0;
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life -= dt;
        let gone = b.life <= 0,
          opacity = 1;
        if (b.kind === DROP) {
          b.vy -= G * dt;
          const drag = Math.exp(-0.35 * dt);
          b.vx *= drag;
          b.vz *= drag;
        } else if (b.kind === MIST) {
          const drag = Math.exp(-3.4 * dt);
          b.vx *= drag;
          b.vz *= drag;
          b.vy = b.vy * drag - 1.6 * dt;
          b.size += 0.35 * dt;
          const t = b.life / b.span;
          opacity = t * Math.min(1, 8 * (1 - t));
        } else {
          // Bigger bubbles rise faster, and none of them straight.
          const rise = 0.16 + 14 * b.size;
          b.vy += (rise - b.vy) * Math.min(1, 6 * dt);
          const t = b.life * 7 + b.span * 40;
          b.vx += (0.12 * Math.sin(t) - b.vx) * Math.min(1, 5 * dt);
          b.vz += (0.12 * Math.cos(1.3 * t) - b.vz) * Math.min(1, 5 * dt);
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.kind === BUBBLE || (b.kind === DROP && b.vy < 0)) {
          const level = surface(b.x, b.z);
          if (b.kind === BUBBLE) gone ||= level === null || b.y > level - 0.01;
          else if (level !== null && b.y <= level) {
            gone = true;
            api.onDrop?.(b.x, b.z, b.size);
          } else if (level === null && b.y <= floor(b.x, b.z)) gone = true;
        }
        if (gone) {
          bits[i] = bits[bits.length - 1];
          bits.pop();
          continue;
        }
        spot.setXYZW(n, b.x, b.y, b.z, b.size);
        flight.setXYZW(n, b.vx, b.vy, b.vz, opacity);
        kind.setX(n++, b.kind);
      }
      geometry.instanceCount = n;
      if (n) spot.needsUpdate = flight.needsUpdate = kind.needsUpdate = true;
    },
    clear() {
      bits.length = later.length = 0;
      geometry.instanceCount = 0;
    },
  };
  return api;
}
export type Spray = ReturnType<typeof createSpray>;
