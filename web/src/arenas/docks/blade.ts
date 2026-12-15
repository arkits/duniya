import * as T from "three";
import {
  ball,
  batch,
  mesh,
  patch,
  ring,
  sweep,
  metalwork,
} from "../temple/sculpt.ts";

const { sin, PI, pow } = Math;
export function alloys(
  map: T.Texture<HTMLImageElement>,
  clock: { value: T.Vector2 },
) {
  const m = metalwork(map) as Alloys;
  m.gem.color.set(0x8734b9);
  m.gem.emissive.set(0x7812ac);
  m.bronze.bumpScale = m.chased.bumpScale = 0.8;
  m.steel.emissive.set(0x6873a1);
  m.steel.color.set(0xf3f0ff);
  m.edge = new T.MeshStandardMaterial({
    color: 0xebeaff,
    emissive: 0x9973ff,
    roughness: 0.24,
  });
  m.wrap = new T.MeshStandardMaterial({ color: 0x40202e, roughness: 0.55 });
  m.corona = new T.ShaderMaterial({
    uniforms: { motion: clock },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v;
    void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec2 motion; varying vec2 v;
    void main(){
      float t=motion.x, x=v.y, y=v.x;
      float arc=sin(x*32.+t*4.+sin(17.*x-t*3.)*3.);
      float f=.5+.5*sin(16.*x+arc*1.9+t*7.);
      float streak=.22+.13*arc+.1*sin(t*4.+56.*x);
      float a=exp(-y*5.)*(.18+f)+.3*exp(-abs(y-streak)*55.)*f;
      float spark=exp(-abs(x-fract(.63*t))*23.-y*6.);
      vec3 c=vec3(.44,.15,1.3)*a+vec3(1.5,1.1,3.)*spark;
      gl_FragColor=vec4(c*sin(x*3.14159)*(.93+motion.y),1.);
    }`,
  });
  for (const material of Object.values(m)) material.side = T.DoubleSide;
  return m;
}

// Model along +X. Each flank has a separate damascened fuller, raised
// rails and two polished bevels. The hooked tip sweeps back across the spine.
/** The shared metals plus what this arena adds to them. */
export interface Alloys extends ReturnType<typeof metalwork> {
  edge: T.MeshStandardMaterial;
  wrap: T.MeshStandardMaterial;
  corona: T.ShaderMaterial;
}
/** Everything Simhika is made of. */
export interface Materials extends Alloys {
  skin: T.MeshStandardMaterial;
  shadow: T.MeshStandardMaterial;
  velvet: T.MeshStandardMaterial;
  silk: T.MeshStandardMaterial;
  plum: T.MeshStandardMaterial;
  trim: T.MeshStandardMaterial;
  ornament: T.MeshStandardMaterial;
}

export function crescent(
  m: Alloys,
  length = 275,
  width = 1,
  grip = 55,
  curve = 1,
) {
  const group = new T.Group();
  const { gold, bronze, steel, chased, edge, gem, wrap } = m;
  const rod = (mat: T.MeshStandardMaterial, x: number, h: number, r: number) =>
    (mesh(group, mat, new T.CylinderGeometry(r, r, h, 16), x).rotation.z =
      PI / 2);
  rod(wrap, 0, grip * 2, 6.6);
  for (let i = -8; i <= 8; i++)
    ring(
      group,
      i % 4 === 0 ? gold : wrap,
      (grip * i) / 8,
      0,
      0,
      6.6,
      1.15,
      true,
    ).rotation.y = PI / 2 + 0.13;
  for (const s of [-1, 1]) {
    rod(bronze, s * (grip - 5), 10, 8);
    ball(group, gold, s * grip, 0, 0, 11, 12, 7);
    ball(group, gem, s * grip, 0, 7, 4, 5, 2);
    sweep(
      group,
      bronze,
      [
        [grip, 0, 0],
        [grip - 4, s * 17, 0],
        [grip, s * 26, 0],
        [grip + 10, s * 31, 0],
      ],
      (t) => 6.8 * pow(1 - t, 0.58),
    );
    sweep(
      group,
      gold,
      [
        [grip, 0, 6],
        [grip - 4, s * 16, 4],
        [grip, s * 25, 2],
        [grip + 10, s * 31, 0],
      ],
      (t) => 1.6 * (1 - t),
    );
  }
  const surface = (t: number, k: number, side: number) => {
    const hook = t ** 4;
    const cusp = (center: number) =>
      Math.max(0, 1 - Math.sqrt(Math.abs(t - center) * 8));
    const w =
      width *
      ((12 + 19 * t) * Math.sqrt(1 - hook) + cusp(0.32) * 10 + cusp(0.64) * 7);
    return [
      grip + t * length,
      length * curve * (0.036 * sin(t * PI * 2) - 0.045 * t + 0.274 * hook) +
        w * k,
      side *
        (1 - t ** 3) *
        (5.8 -
          2.3 * Math.abs(k) -
          3.45 * Math.max(0, (Math.abs(k) - 0.72) / 0.28)),
    ];
  };
  for (const s of [-1, 1]) {
    for (const [lo, hi, mat] of [
      [-1, -0.895, edge],
      [-0.895, -0.72, steel],
      [-0.72, -0.65, gold],
      [-0.65, 0.71, chased],
      [0.71, 1, steel],
    ] as [lo: number, hi: number, metal: T.Material][]) {
      const g = patch(5, 80, (u, v) => surface(v, lo + (hi - lo) * u, s));
      const uv = g.attributes.uv;
      for (let j = 0; j < uv.count; j++)
        uv.setXY(j, uv.getX(j) * 0.52, uv.getY(j) * 3.4);
      mesh(group, mat, g);
    }
    // Continuous inlaid scroll.
    const scroll = Array.from({ length: 80 }, (_, i) => {
      const t = i / 80;
      return surface(t, sin(PI * t * 16) * 0.38, s * 1.04);
    });
    sweep(group, bronze, scroll, (t) => 1.2 * (1 - t ** 4), 100, 5);
  }
  const fire = mesh(
    group,
    m.corona,
    patch(1, 88, (u, v) => {
      const [x, y] = surface(v, -1, 0);
      return [x, y + 1.1 - u * 36, 0];
    }),
  );
  fire.castShadow = false;
  group.userData.tip = new T.Vector3(...surface(1, 0, 0));
  batch(group);
  return group;
}

export function playerBlade(
  map: T.Texture<HTMLImageElement>,
  clock: { value: T.Vector2 },
) {
  const m = alloys(map, clock);
  const weapon = new T.Group();
  weapon.name = "Moon sickle";
  const blade = crescent(m, 206, 0.55, 43, 0.43);
  blade.rotation.z = Math.PI / 2;
  blade.scale.setScalar(0.00245);
  weapon.add(blade);
  return {
    weapon,
    edge: m.edge,
    gripAngle: 1.89,
    grip: 0.0185,
    droop: 0.55,
    trail: {
      base: new T.Vector3(0, 0.11, 0),
      tip: new T.Vector3(-0.05, 0.61, 0),
      tint: new T.Color(1.48, 0.71, 3.8),
    },
  };
}
