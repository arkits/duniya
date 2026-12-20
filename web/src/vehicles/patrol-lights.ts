// What the patrol SUVs' strobes do to the street: a glow round each lamp,
// flashing headlamps, and red, blue and white light thrown on the road,
// walls and people nearby.
//
//   const lights = createPatrolLights(scene, cops, { lights: 2 })
//   lights.update(pos, eye)   every frame, after the SUVs have moved
//
// cops are { root, live, livery }; livery.levels comes from dressBeacons().
// The one the player drives is among them while its siren is on.
// The real lights are a fixed pool given to the SUVs nearest the player,
// because changing the number of lights recompiles every material.
import * as T from "three";
import type { Cop } from "../types/people.ts";

export type Beacon = Pick<Cop, "root" | "live" | "livery"> & {
  parked?: boolean;
  inside?: boolean; // seen from its own driver's seat
};

const RED = new T.Color(1, 0.04, 0.02),
  BLUE = new T.Color(0.03, 0.14, 1),
  WHITE = new T.Color(0.8, 0.9, 1);
// [x, y, z, glow radius in m, lamp, brightness, headlamp]; the front is -z. The
// headlamps wig-wag opposite the side lenses and only show from ahead.
type Lamp = [
  x: number,
  y: number,
  z: number,
  radius: number,
  lamp: number,
  power: number,
  head: boolean,
];
const LAMPS: Lamp[] = [
  [-0.36, 1.97, -0.21, 1.9, 0, 2.6, false],
  [0.36, 1.97, -0.21, 1.9, 1, 3.4, false],
  [0, 1.98, -0.21, 1.5, 2, 2.2, false],
  [-0.62, 0.88, -1.9, 0.8, 1, 1.5, true],
  [0.62, 0.88, -1.9, 0.8, 0, 1.5, true],
];
// The CID's are listed on the model: red on the roof and in the grille, then
// blue. There is no strobe between them, so white is left to the bar.
const lampsOf = (root: T.Object3D): Lamp[] =>
  (root.userData.glows ??= !root.userData.lamps
    ? LAMPS
    : root.userData.lamps.map(([x, y, z]: number[], i: number) => {
        const blue = i >= root.userData.lamps.length / 2,
          roof = y > 1.5;
        return [
          x,
          y,
          z,
          roof ? 1.9 : 0.75,
          +blue,
          (blue ? 3.4 : 2.6) * (roof ? 1 : 0.6),
          false,
        ];
      }));
const COLORS = [RED, BLUE, WHITE];
const DARK = [0, 0, 0];
const THROW = [170, 250, 90]; // candela: blue looks dimmer than red

export function glowMesh(count: number, name = "PatrolGlow") {
  const base = new T.PlaneGeometry(2, 2),
    geometry = new T.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.attributes.position);
  const centre = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4),
    glow = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  for (const a of [centre, glow]) a.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("centre", centre);
  geometry.setAttribute("glow", glow);
  geometry.instanceCount = 0;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
    vertexShader: /* glsl */ `
      attribute vec4 centre;
      attribute vec3 glow;
      varying vec3 vGlow;
      varying vec2 vAt;
      void main() {
        vec4 eye = modelViewMatrix * vec4(centre.xyz, 1.0);
        float d = length(eye.xyz);
        // Far off the lamp still reads as a point of light.
        float size = centre.w * max(1.0, d / 45.0);
        vec4 p = projectionMatrix * (eye + vec4(position.xy * size, 0.0, 0.0));
        // Test depth a little nearer the eye, so the SUV's own roof does
        // not slice the glow while buildings still hide it.
        vec4 near = projectionMatrix *
          vec4(eye.xyz * (1.0 - min(1.6, d * 0.4) / d), 1.0);
        p.z = near.z / near.w * p.w;
        vGlow = glow;
        vAt = position.xy;
        gl_Position = p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vGlow;
      varying vec2 vAt;
      void main() {
        float r = length(vAt);
        float rim = max(0.0, 1.0 - r);
        float halo = 0.34 * rim * rim * rim;
        float core = exp(-r * r * 160.0);
        // Thin lens streak across the lamp.
        float streak = 0.5 * exp(-vAt.y * vAt.y * 1800.0) *
          pow(max(0.0, 1.0 - abs(vAt.x)), 3.0);
        gl_FragColor = vec4(vGlow * (halo + core + streak), 1.0);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, geometry, centre, glow };
}

export function createPatrolLights(
  scene: T.Scene,
  cops: Beacon[],
  { lights = 2 } = {},
) {
  const most = cops.length * LAMPS.length,
    { mesh, geometry, centre, glow } = glowMesh(most);
  scene.add(mesh);
  const pool = Array.from({ length: lights }, () => {
    const l = new T.PointLight(0xffffff, 0, 34, 1.8);
    l.name = "PatrolLight";
    scene.add(l);
    return l;
  });
  const at = new T.Vector3();

  function shine(light: T.PointLight, cop: Beacon) {
    const levels = cop.livery?.levels ?? DARK;
    light.color.setRGB(0, 0, 0);
    for (const [i, c] of COLORS.entries()) {
      const k = levels[i] * THROW[i];
      light.color.r += c.r * k;
      light.color.g += c.g * k;
      light.color.b += c.b * k;
    }
    const side = levels[1] - levels[0];
    light.intensity = 1;
    // Above the bar and off to the lit side, clear of the roof. Nothing casts a
    // shadow from it, so from inside it goes out ahead: the roof would not keep
    // it off the dashboard.
    if (cop.inside) at.set(side * 1.1, 3.5, -9);
    else at.set(side * 1.1, 2.9, -0.6);
    light.position.copy(cop.root.localToWorld(at));
  }

  return {
    update(pos: T.Vector3, eye: T.Vector3) {
      let n = 0;
      const live = cops.filter((c) => c.live);
      for (const c of live) {
        const levels = c.livery?.levels ?? DARK,
          ahead = -c.root.worldToLocal(at.copy(eye)).z - 1.9;
        for (const [x, y, z, radius, lamp, power, head] of lampsOf(c.root)) {
          if (head && c.parked) continue;
          const k =
            levels[lamp] * power * (head ? T.MathUtils.clamp(ahead, 0, 1) : 1);
          if (!k) continue;
          c.root.localToWorld(at.set(x, y, z));
          centre.setXYZW(n, at.x, at.y, at.z, radius);
          const color = head ? WHITE : COLORS[lamp];
          glow.setXYZ(n, color.r * k, color.g * k, color.b * k);
          n++;
        }
      }
      geometry.instanceCount = n;
      mesh.visible = n > 0;
      centre.needsUpdate = glow.needsUpdate = n > 0;
      const far = (c: Beacon) => c.root.position.distanceToSquared(pos);
      live.sort((a, b) => far(a) - far(b));
      for (const [i, light] of pool.entries())
        if (live[i]) shine(light, live[i]);
        else light.intensity = 0;
    },
  };
}
