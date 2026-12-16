// One shared mesh per silhouette. UV.x marks areas painted in the instance
// colour (hull enamel, cabin trim or petals). UV.y selects the motion.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pier } from "./pier-layout.ts";
import { windTime } from "../../render/breeze.ts";
import { patchShader } from "../../render/patch-shader.ts";
import {
  waterlife,
  type Kind,
  type Streets,
  type WaterTile,
} from "./waterlife.ts";

type Point = [number, number, number];
type Paint = number | "paint";
function workshop(motion: number) {
  const parts: T.BufferGeometry[] = [];
  function add(part: T.BufferGeometry, paint: Paint) {
    const g = part.index ? part.toNonIndexed() : part;
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3),
      uv = new Float32Array(count * 2);
    const color = new T.Color(paint === "paint" ? 0xffffff : paint);
    for (let i = 0; i < count; i++) {
      color.toArray(colors, i * 3);
      uv[2 * i] = paint === "paint" ? 1 : 0;
      uv[2 * i + 1] = motion;
    }
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    parts.push(g);
  }
  function face(a: Point, b: Point, c: Point, paint: Paint, d?: Point) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        d ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...b, ...c],
        3,
      ),
    );
    g.computeVertexNormals();
    add(g, paint);
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: Paint,
  ) {
    add(new T.BoxGeometry(w, h, d).translate(x, y, z), paint);
  }
  function oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: Paint,
  ) {
    add(new T.SphereGeometry(1, 8, 5).scale(w, h, d).translate(x, y, z), paint);
  }
  function rod(a: Point, b: Point, r: number, paint: Paint) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const g = new T.CylinderGeometry(r, r, dir.length(), 6);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.normalize(),
      ),
    );
    add(
      g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2),
      paint,
    );
  }
  return { add, face, box, oval, rod, finish: () => mergeGeometries(parts) };
}

function boat(launch: boolean) {
  const { face, box, rod, oval, add, finish } = workshop(0);
  const cream = 0xffecc6,
    wood = 0xa4693b,
    gold = 0xffbb36,
    dark = 0x222938,
    red = 0xce4125;
  // Stations from stem to transom: distance, half beam, height of the gunwale.
  const stations: Point[] = [
    [-4.7, 0.025, 1.38],
    [-3.85, 0.74, 1.04],
    [-2.5, 1.2, 0.85],
    [-0.8, 1.37, 0.76],
    [1.4, 1.39, 0.76],
    [3.1, 1.26, 0.82],
    [4, 1.04, 0.94],
  ];
  function section([z, r, h]: Point, s: number): Point[] {
    const x = r * s;
    return [
      [x * 0.6, -0.48, z * 0.91],
      [x * 0.87, 0.055, z * 0.98],
      [x * 0.91, 0.18, z * 0.99],
      [x * 0.98, h - 0.18, z],
      [x, h - 0.09, z],
      [x, h, z],
      [x * 0.88, h, z * 0.97],
      [x * 0.8, 0.33, z * 0.91],
    ];
  }
  const paints: Paint[] = [dark, red, "paint", cream, "paint", gold, "paint"];
  for (const side of [-1, 1]) {
    let a = section(stations[0], side);
    for (const station of stations.slice(1)) {
      const b = section(station, side);
      paints.forEach((paint, i) => face(a[i], b[i], b[i + 1], paint, a[i + 1]));
      face(a[7], b[7], [0, 0.33, b[7][2]], wood, [0, 0.33, a[7][2]]);
      a = b;
    }
    if (side > 0) {
      const mirror = section(stations[stations.length - 1], -side);
      paints.forEach((paint, i) =>
        face(a[i], mirror[i], mirror[i + 1], paint, a[i + 1]),
      );
    }
  }
  for (let i = -4; i <= 4; i++)
    box(i * 0.22, 0.333, 0, 0.012, 0.016, 5.6, 0x653e28);
  box(0, 0.68, -2.85, 1.77, 0.11, 0.54, cream);
  box(0, 0.68, 3.21, 2.12, 0.11, 0.58, cream);
  for (const s of [-1, 1]) {
    for (const z of launch ? [-2.18, 0.03, 2.36] : [-1.9, 2]) {
      const x = (Math.abs(z) < 1 ? 1.43 : 1.35) * s;
      rod([x * 0.85, 0.83, z], [x, 0.48, z], 0.028, cream);
      add(
        new T.TorusGeometry(0.23, 0.074, 5, 12)
          .rotateY(Math.PI / 2)
          .translate(x, 0.39, z),
        dark,
      );
    }
  }
  if (launch) {
    // Wheelhouse with wraparound glazing and a projecting sun visor.
    box(0, 0.75, -0.37, 1.96, 0.88, 2.54, cream);
    box(0, 1.08, -0.37, 2, 0.16, 2.58, "paint");
    box(0, 1.58, -0.37, 1.92, 0.84, 2.48, 0x224454);
    for (const side of [-1, 1]) {
      for (const z of [-1.59, -0.82, 0.03, 0.85])
        box(side * 0.95, 1.58, z, 0.09, 0.86, 0.085, cream);
      box(side * 0.34, 1.58, -1.62, 0.063, 0.86, 0.09, cream);
      const bow: Point[] = [
        [0, 1.62, -4.5],
        [side * 0.76, 1.46, -3.7],
        [side * 1.16, 1.29, -2.5],
      ];
      for (let i = 1; i < bow.length; i++) {
        const [x, y, z] = bow[i];
        rod(bow[i - 1], bow[i], 0.025, cream);
        rod([x, y - 0.55, z], bow[i], 0.028, cream);
      }
      rod([side * 1.15, 0.83, 3.27], [0, 4.32, 1.02], 0.019, dark);
      rod([side * 0.78, 1, -3.65], [0, 4.32, 1.02], 0.019, dark);
    }
    box(0, 2.06, -0.43, 2.4, 0.17, 2.94, "paint");
    box(0, 2.17, -0.43, 2.42, 0.07, 2.96, cream);
    box(0.39, 2.32, -0.6, 0.53, 0.26, 0.46, gold);
    rod([0, 0.34, 1.02], [0, 4.86, 1.02], 0.058, wood);
    rod([-0.87, 3.52, 1.02], [0.87, 3.52, 1.02], 0.043, cream);
    face([0, 4.84, 1.02], [0, 4.23, 1.02], [0.32, 4.42, 2.3], 0xff631b);
    oval(-0.45, 0.62, 2.13, 0.56, 0.43, 0.84, 0x377e65);
    for (let i = 0; i < 4; i++) {
      const y = 0.55 + i * 0.32;
      box(0.57, y, 2.48, 0.83, 0.29, 0.7, i % 2 ? gold : 0x3393b4);
      box(0.57, y + 0.11, 2.48, 0.87, 0.055, 0.74, cream);
    }
  } else {
    box(0, 0.62, 0.34, 2.49, 0.1, 0.58, "paint");
    for (const side of [-1, 1]) {
      const y = 0.92 + side * 0.05;
      rod([side * 1.37, y, -2.65], [-side * 1.37, y, 2.65], 0.047, wood);
      add(
        new T.BoxGeometry(0.26, 0.08, 0.91)
          .rotateY(-side * 0.478)
          .translate(-side * 1.24, y, 2.39),
        gold,
      );
    }
    oval(0.41, 0.5, -1.59, 0.46, 0.32, 0.65, 0x408184);
    box(0, 0.78, 4.06, 0.6, 0.6, 0.65, dark);
    box(0, 0.26, 4.18, 0.28, 0.8, 0.3, dark);
  }
  rod([0, 1.34, -4.65], [0.38, 0.13, -5.89], 0.026, wood);
  oval(0.38, 0.06, -5.89, 0.24, 0.31, 0.24, 0xf45a15);
  rod([0.38, 0.16, -5.89], [0.38, 0.245, -5.89], 0.232, cream);
  const m = finish();
  return launch ? m : m.scale(0.68, 0.68, 0.68);
}

function lilies() {
  const { add, oval, finish } = workshop(1);
  for (let i = 0; i < 16; i++) {
    const angle = i * 2.4,
      r = 0.51 * Math.sqrt(i);
    const x = r * Math.cos(angle),
      z = r * Math.sin(angle);
    const size = 0.29 + 0.058 * (i % 4);
    add(
      new T.CircleGeometry(size, 11, 0.18, 5.89)
        .rotateX(-Math.PI / 2)
        .rotateY(angle)
        .translate(x, 0.027 + 0.003 * i, z),
      [0x397641, 0x709536, 0x487b29, 0x286143][i % 4],
    );
    if (i % 5 !== 0) continue;
    for (let j = 0; j < 7; j++) {
      add(
        new T.SphereGeometry(1, 5, 3)
          .scale(0.13, 0.035, 0.067)
          .rotateZ(0.51)
          .translate(0.104, 0, 0)
          .rotateY((j * 2 * Math.PI) / 7)
          .translate(x, 0.154, z),
        "paint",
      );
    }
    oval(x, 0.147, z, 0.074, 0.08, 0.074, 0xffb423);
  }
  return finish();
}

function ducks() {
  const { add, oval, finish } = workshop(2);
  for (const [x, z, s] of [
    [0, -0.84, 1],
    [-0.46, 0.24, 0.65],
    [0.42, 0.66, 0.6],
    [-0.16, 1.44, 0.52],
  ]) {
    const adult = s === 1;
    const brown = adult ? 0x76432e : 0xe3b150;
    oval(x, 0.12 * s, z, 0.2 * s, 0.18 * s, 0.39 * s, brown);
    oval(
      x,
      0.31 * s,
      z - 0.2 * s,
      0.12 * s,
      0.18 * s,
      0.12 * s,
      adult ? 0xefe8cb : brown,
    );
    oval(
      x,
      0.45 * s,
      z - 0.24 * s,
      0.14 * s,
      0.14 * s,
      0.14 * s,
      adult ? 0x165944 : brown,
    );
    oval(x, 0.42 * s, z - 0.386 * s, 0.074 * s, 0.043 * s, 0.119 * s, 0xff9b20);
    for (const side of [-1, 1]) {
      oval(
        x + side * 0.12 * s,
        0.48 * s,
        z - 0.29 * s,
        0.022 * s,
        0.022 * s,
        0.022 * s,
        0x171919,
      );
      oval(
        x + side * 0.143 * s,
        0.135 * s,
        z + 0.067 * s,
        0.08 * s,
        0.12 * s,
        0.29 * s,
        adult ? 0xc4bdb0 : 0x8b6032,
      );
      add(
        new T.TorusGeometry(0.4, 0.013, 3, 12, 1.9)
          .rotateZ(-0.64)
          .rotateX(-Math.PI / 2)
          .scale(side * 0.72 * s, 1, 1.26 * s)
          .translate(x, 0.032, z + 0.14 * s),
        0x9ccac2,
      );
    }
  }
  return finish();
}

// The water shader does not sample the shadow map. Soften the contact
// between water and hull with a fading footprint, batched once per tile.
function createShadows() {
  const disk = new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const colors = new Float32Array(disk.attributes.position.count * 4);
  colors[3] = 0.72; // dark centre, transparent edge
  disk.setAttribute("color", new T.BufferAttribute(colors, 4));
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  return (tile: WaterTile, places: T.Matrix4[]) => {
    const lake = tile.lakes.find(
      (l) =>
        pier.x >= l.x0 &&
        pier.x < l.x1 &&
        pier.z - pier.walk >= l.z0 &&
        pier.z - pier.walk < l.z1,
    );
    if (lake) {
      for (const [z, xr, zr] of [
        [-16, 3.8, 16],
        [-27, 10, 7.7],
      ]) {
        places.push(
          new T.Matrix4()
            .makeScale(xr, 1, zr)
            .setPosition(
              pier.x - tile.ox,
              lake.y + 0.018,
              pier.z + z - tile.oz,
            ),
        );
      }
    }
    if (!places.length) return null;
    const mesh = new T.InstancedMesh(disk, material, places.length);
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    return mesh;
  };
}

export function createWaterLife(streets: Streets, low: boolean) {
  const shadows = createShadows();
  const models: Partial<Record<Kind, T.BufferGeometry>> = {};
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.79,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = windTime;
    shader.vertexShader =
      "uniform float time;\n" +
      patchShader(
        shader.vertexShader,
        [
          "#include <color_vertex>",
          "#include <color_vertex>\nvColor.rgb = color.rgb * mix(vec3(1.), instanceColor, uv.x);",
        ],
        [
          "#include <beginnormal_vertex>",
          `
        #include <beginnormal_vertex>
        float phase=dot(instanceMatrix[3].xz,vec2(.527,1.31));
        float angle=uv.y>1.5 ? time*.21+phase : .045*sin(time*1.6+phase);
        mat2 turn=mat2(cos(angle),-sin(angle),sin(angle),cos(angle));
        if(uv.y>1.5) objectNormal.xz=turn*objectNormal.xz;
        else if(uv.y<.5) objectNormal.xy=turn*objectNormal.xy;
      `,
        ],
        [
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        float swell=sin(time*1.34+phase);
        if(uv.y<.5){
          transformed.xy=turn*position.xy;
          transformed.y+=.052*swell+.016*position.z*cos(time+phase);
        }else if(uv.y>1.5){
          transformed.xz=turn*(position.xz+vec2(1.32,0.));
          transformed.y+=.016*swell;
        }else{
          transformed.y+=.012*sin(phase+time+position.z);
        }`,
        ],
      );
  };
  return (tile: WaterTile) => {
    const groups = new Map<Kind, ReturnType<typeof waterlife>>();
    for (const item of waterlife(tile, streets, low)) {
      if (!groups.has(item.kind)) groups.set(item.kind, []);
      groups.get(item.kind)!.push(item);
    }
    const parts: T.InstancedMesh[] = [],
      shade: T.Matrix4[] = [];
    for (const [kind, list] of groups) {
      const geometry = (models[kind] ??=
        kind === "ducks"
          ? ducks()
          : kind === "lilies"
            ? lilies()
            : boat(kind === "launch"));
      const mesh = new T.InstancedMesh(geometry, material, list.length);
      mesh.name = kind;
      list.forEach(({ x, y, z, size, yaw, tint }, i) => {
        mesh.setMatrixAt(
          i,
          new T.Matrix4()
            .makeRotationY(yaw)
            .scale(new T.Vector3(size, size, size))
            .setPosition(x - tile.ox, y, z - tile.oz),
        );
        mesh.setColorAt(i, new T.Color(tint));
        if (kind === "launch" || kind === "skiff") {
          const k = size * (kind === "launch" ? 1 : 0.68);
          shade.push(
            new T.Matrix4()
              .makeRotationY(yaw)
              .scale(new T.Vector3(2.45 * k, 1, 6.1 * k))
              .setPosition(x - tile.ox, y + 0.018, z - tile.oz),
          );
        }
      });
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += kind === "ducks" ? 2 : 1;
      mesh.receiveShadow = true;
      parts.push(mesh);
    }
    const shadow = shadows(tile, shade);
    if (shadow) parts.push(shadow);
    return parts;
  };
}
