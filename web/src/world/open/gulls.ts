// Gulls wheeling over the beach, the sea walls and the docks. Orbit, banking
// and wingbeats all run in the vertex shader.
import * as T from "three";
import { windTime } from "../../render/breeze.ts";
import { patchShader } from "../../render/patch-shader.ts";
import { districts } from "./district-layout.ts";
import { sampleOf, withSamples } from "./samples.ts";
import { TILE } from "./geo.ts";
import type { Tile } from "../../types/open-world.ts";

type Flock = { site: string; u: number; v: number; y: number; n: number };
export const flocks: Flock[] = [
  { site: "juhu", u: -27, v: -20, y: 7.5, n: 11 },
  { site: "carter", u: -27, v: 14, y: 7, n: 9 },
  { site: "worli", u: -29, v: -12, y: 8, n: 9 },
  { site: "harbour", u: 20, v: -90, y: 30, n: 10 },
];

// Half a metre long with a 1.3 m span, beak along +Z. UV.x is the distance
// out along the wing.
function gull() {
  const position: number[] = [],
    color: number[] = [],
    uv: number[] = [];
  const white = [0.86, 0.84, 0.8],
    grey = [0.42, 0.45, 0.49],
    black = [0.04, 0.04, 0.05],
    beak = [0.8, 0.42, 0.06];
  type P = [number, number, number];
  function face(points: P[], c: number[]) {
    for (let k = 1; k + 1 < points.length; k++)
      for (const p of [points[0], points[k], points[k + 1]]) {
        position.push(...p);
        color.push(...c);
        uv.push(Math.abs(p[0]), 0);
      }
  }
  const rings: [z: number, r: number, y: number][] = [
    [-0.28, 0.012, 0.01],
    [-0.14, 0.05, 0],
    [0.04, 0.072, 0],
    [0.17, 0.048, 0.02],
    [0.25, 0.04, 0.035],
    [0.29, 0.016, 0.03],
  ];
  for (let i = 0; i + 1 < rings.length; i++)
    for (let k = 0; k < 6; k++) {
      const p = ([z, r, y]: number[], j: number): P => [
        0.001 * Math.sign(Math.sin((j * Math.PI) / 3)) +
          Math.sin((j * Math.PI) / 3) * r,
        y + Math.cos((j * Math.PI) / 3) * r,
        z,
      ];
      face(
        [
          p(rings[i], k),
          p(rings[i + 1], k),
          p(rings[i + 1], k + 1),
          p(rings[i], k + 1),
        ],
        white,
      );
    }
  face(
    [
      [-0.013, 0.03, 0.28],
      [0, 0.02, 0.35],
      [0.013, 0.03, 0.28],
    ],
    beak,
  );
  face(
    [
      [0, 0.012, -0.2],
      [-0.07, 0.008, -0.36],
      [0.07, 0.008, -0.36],
    ],
    white,
  );
  for (const s of [-1, 1]) {
    const w = (x: number, y: number, z: number): P => [x * s, y, z];
    face(
      [
        w(0.04, 0.04, 0.1),
        w(0.3, 0.06, 0.14),
        w(0.3, 0.06, -0.03),
        w(0.04, 0.03, -0.09),
      ],
      grey,
    );
    face(
      [
        w(0.3, 0.06, 0.14),
        w(0.55, 0.05, 0.05),
        w(0.52, 0.05, -0.03),
        w(0.3, 0.06, -0.03),
      ],
      grey,
    );
    face(
      [w(0.55, 0.05, 0.05), w(0.7, 0.04, -0.08), w(0.52, 0.05, -0.03)],
      black,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function createGulls(low: boolean) {
  const model = gull();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.9,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = windTime;
    shader.vertexShader =
      "uniform float time;attribute vec4 orbit;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float phase=orbit.z,turn=phase+time*orbit.y;
  // A few beats, then a long glide.
  float beat=smoothstep(.1,.6,sin(time*.55+phase*3.));
  float out1=max(uv.x-.04,0.),out2=max(uv.x-.3,0.);
  float stroke=sin(time*(8.5+phase*.2)+phase*5.)*beat+.16;
  transformed.y+=out1*stroke*.62+out2*sin(time*(8.5+phase*.2)+phase*5.-.9)*beat*.5;
  float bank=-.32*sign(orbit.y);
  transformed.xy=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*transformed.xy;
  transformed*=1.35;
  float c=cos(turn),s=sin(turn),way=sign(orbit.y);
  // Along the tangent of the ring.
  vec3 f=vec3(-s*way,0.,c*way),side=vec3(f.z,0.,-f.x);
  transformed=side*transformed.x+vec3(0.,transformed.y,0.)+f*transformed.z;
  transformed+=vec3(c*orbit.x*1.5,orbit.w*sin(turn*1.7+phase)+.4*beat,s*orbit.x);
}`,
      ]);
  };
  material.customProgramCacheKey = () => "gulls";
  return withSamples(
    (tile: Tile) =>
      flocks.flatMap((flock) => {
        const s = districts.find((s) => s.id === flock.site)!;
        if (
          Math.floor(s.x / TILE) !== tile.tx ||
          Math.floor(s.z / TILE) !== tile.tz
        )
          return [];
        const n = low ? Math.ceil(flock.n / 2) : flock.n;
        const geometry = model.clone(),
          orbit = new Float32Array(n * 4);
        const mesh = new T.InstancedMesh(geometry, material, n),
          matrix = new T.Matrix4();
        for (let i = 0; i < n; i++) {
          const k = Math.abs(Math.sin(i * 12.9898 + flock.n) * 43758.5453) % 1,
            r = 7 + 15 * k;
          mesh.setMatrixAt(
            i,
            matrix.makeTranslation(
              s.x -
                tile.ox +
                flock.u * s.cos +
                flock.v * s.sin +
                14 * (k - 0.5),
              s.y + flock.y + 6 * ((k * 7) % 1),
              s.z -
                tile.oz -
                flock.u * s.sin +
                flock.v * s.cos +
                22 * (((k * 13) % 1) - 0.5),
            ),
          );
          orbit.set([r, ((i % 3 ? 1 : -1) * 5.2) / r, i * 2.4, 1 + k], i * 4);
        }
        geometry.setAttribute(
          "orbit",
          new T.InstancedBufferAttribute(orbit, 4),
        );
        mesh.name = "gulls";
        mesh.userData.whole = true;
        mesh.computeBoundingSphere();
        mesh.boundingSphere!.radius += 40;
        return [mesh];
      }),
    () => {
      const geometry = model.clone();
      geometry.setAttribute(
        "orbit",
        new T.InstancedBufferAttribute(new Float32Array(4), 4),
      );
      return [sampleOf(geometry, material)];
    },
  );
}
