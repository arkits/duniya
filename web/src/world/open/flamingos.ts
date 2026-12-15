// Wading flock in the tidal inlet at Bhandup. Two poses share one material.
// Only the head and neck move, pivoting where the neck joins the breast.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import { windTime } from "../../render/breeze.ts";
import { groundAt } from "./tile.ts";
import { hash } from "./scatter.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { Site, Tile } from "../../types/open-world.ts";

function bird(feeding: boolean) {
  const parts: T.BufferGeometry[] = [];
  const blush = 0xffb2af,
    coral = 0xf66865,
    dark = 0x372a31;
  let swivel = false;
  function add(geometry: T.BufferGeometry, colour: number) {
    const g = geometry.toNonIndexed(),
      { uv } = g.attributes;
    const rgb = new Float32Array(uv.count * 3),
      tone = new T.Color(colour);
    for (let i = 0; i < uv.count; i++) {
      tone.toArray(rgb, i * 3);
      uv.setX(i, swivel ? 1 : 0);
    }
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    parts.push(g);
  }
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: number,
    tilt = 0,
  ) =>
    add(
      new T.SphereGeometry(1, 9, 6)
        .scale(w, h, d)
        .rotateZ(tilt)
        .translate(x, y, z),
      colour,
    );
  const curve = (
    points: number[][],
    r: number,
    colour: number,
    steps: number,
  ) =>
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(
          points.map(([x, y, z = 0]) => new T.Vector3(x, y, z)),
        ),
        steps,
        r,
        5,
        false,
      ),
      colour,
    );
  for (const s of [-1, 1]) {
    const z = s * 0.073;
    curve(
      [
        [s * 0.08, -0.27, z],
        [-0.06, 0.22, z],
        [0.018, 0.55, z],
      ],
      0.015,
      0xd55964,
      4,
    );
  }
  oval(0, 0.59, 0, 0.365, 0.177, 0.153, blush, 0.08);
  for (const s of [-1, 1]) {
    oval(-0.115, 0.6, s * 0.104, 0.26, 0.124, 0.061, coral, 0.15);
    oval(-0.29, 0.555, s * 0.076, 0.132, 0.051, 0.032, dark, 0.19);
  }
  swivel = true;
  const x = feeding ? 0.67 : 0.365,
    y = feeding ? 0.127 : 1.365;
  curve(
    feeding
      ? [
          [0.22, 0.63],
          [0.43, 0.69],
          [0.61, 0.47],
          [x, y],
        ]
      : [
          [0.22, 0.63],
          [0.39, 0.84],
          [0.245, 1.19],
          [0.263, 1.318],
          [x, y],
        ],
    0.046,
    blush,
    13,
  );
  oval(x, y, 0, 0.103, 0.084, 0.076, blush);
  for (const s of [-1, 1])
    oval(x + 0.029, y + 0.015, s * 0.071, 0.015, 0.015, 0.009, dark);
  curve(
    [
      [x + 0.06, y],
      [x + 0.136, y - 0.018],
      [x + 0.17, y - 0.06],
    ],
    0.039,
    0xf78885,
    4,
  );
  curve(
    [
      [x + 0.17, y - 0.06],
      [x + 0.18, y - 0.091],
      [x + 0.179, y - 0.146],
    ],
    0.033,
    dark,
    3,
  );
  return mergeGeometries(parts);
}

export function createFlock() {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = windTime;
    shader.vertexShader =
      "uniform float time;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      if(uv.x>.5){
        float phase=instanceMatrix[3].x*1.8+instanceMatrix[3].z;
        float turn=.34*sin(time*1.2+phase)+.23*sin(.63*time+phase*.34);
        vec3 q=position-vec3(.22,.63,0.);
        q.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q.xz;
        float tilt=.09*sin(time*1.7+phase);
        q.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*q.xy;
        transformed=q+vec3(.22,.63,0.);
      }`,
      ]);
  };
  const poses: (T.BufferGeometry | undefined)[] = [];
  return (tile: Tile, site: Site) => {
    const groups: T.Matrix4[][] = [[], []];
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 14; i++) {
        if (hash(i, row, 87) < 0.28) continue;
        const x = site.x + (i - 6.5) * 2.55 + hash(i, row, 12) * 1.1;
        const z =
          site.z -
          6.3 +
          row * 3.7 +
          Math.sin(i * 0.71) * 1.6 +
          hash(i, row, 13) * 1.3;
        if (groundAt(tile, x, z) > SEA_LEVEL - 0.14) continue;
        const scale = 0.83 + 0.28 * hash(i, row, 15);
        groups[(i + row) % 2].push(
          new T.Matrix4()
            .makeRotationY(hash(i, row, 16) * 6.28)
            .scale(new T.Vector3(scale, scale, scale))
            .setPosition(x - tile.ox, SEA_LEVEL, z - tile.oz),
        );
      }
    }
    return groups.map((list, k) => {
      poses[k] ??= bird(k === 1);
      const mesh = new T.InstancedMesh(poses[k], material, list.length);
      list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.name = site.name;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += 0.5;
      return mesh;
    });
  };
}
