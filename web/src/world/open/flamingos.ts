// Wading flock in the tidal inlet at Bhandup. Three poses share one material.
// Waders swivel their heads. In flight they stretch out necks and legs.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SEA_LEVEL } from "../../render/atmosphere.ts";
import {
  WATER_GLSL,
  WATER_LIFT,
  waterUniforms,
} from "../../render/water-surface.ts";
import { sampleOf, withSamples } from "./samples.ts";
import { windTime } from "../../render/breeze.ts";
import { groundAt } from "./tile.ts";
import { hash } from "./scatter.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { Site, Tile } from "../../types/open-world.ts";

function bird(feeding: boolean, flying = false) {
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
      uv.setX(i, flying ? 2 : swivel ? 1 : 0);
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
  if (flying) {
    oval(0, 0, 0, 0.41, 0.142, 0.133, blush);
    curve(
      [
        [0.25, 0.04],
        [0.53, 0.083],
        [0.91, 0.066],
      ],
      0.039,
      blush,
      7,
    );
    oval(0.92, 0.074, 0, 0.095, 0.074, 0.071, blush);
    curve(
      [
        [0.97, 0.075],
        [1.057, 0.054],
        [1.12, -0.017],
      ],
      0.034,
      dark,
      4,
    );
    for (const side of [-1, 1]) {
      curve(
        [
          [-0.29, 0, 0.059 * side],
          [-0.71, -0.023, 0.045 * side],
          [-1.13, -0.056, 0.031 * side],
        ],
        0.016,
        0xc65c61,
        4,
      );
      // The red coverts overlap black primary feathers at the wrist.
      oval(-0.035, 0.051, side * 0.45, 0.211, 0.046, 0.518, coral);
      for (let j = 0; j < 7; j++)
        oval(
          -0.186 + 0.013 * j,
          0.02,
          side * (0.51 + j * 0.084),
          0.206 - 0.007 * j,
          0.028,
          0.083,
          dark,
        );
      oval(-0.03, 0.048, side * 0.848, 0.125, 0.033, 0.241, blush);
    }
    return mergeGeometries(parts);
  }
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

// Project a small, broken reflection directly under each wader. The
// projection on the water stretches towards a low eye. Its ripples stay
// centred at the feet irrespective of the angle of the camera.
function reflections() {
  const geometry = new T.PlaneGeometry(1, 1, 6, 14);
  const material = new T.ShaderMaterial({
    uniforms: { ...waterUniforms, time: windTime },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      ${WATER_GLSL}
      ${WATER_LIFT}
      varying vec2 st;
      varying float phase;
      void main(){
        vec3 foot=(modelMatrix*instanceMatrix[3]).xyz;
        vec3 eye=cameraPosition-foot;
        vec2 along=normalize(eye.xz+vec2(.0001));
        float stretch=clamp(length(eye.xz)/max(eye.y,.3),1.,6.);
        st=vec2((uv.x-.5)*1.44,uv.y*1.68-.16);
        vec3 at=foot;
        at.xz+=along*st.y*stretch+vec2(-along.y,along.x)*st.x;
        at.y+=waterLift(at.xz)+.026;
        phase=foot.x*1.62+foot.z;
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 st;
      varying float phase;
      void main(){
        float r=length(st);
        float wave=sin(st.y*116.+phase+time*2.2)+.62*sin(st.y*207.-time*3.4);
        float x=st.x+(.018+.06*st.y)*wave;
        float feet=1.-smoothstep(.012,.048,abs(abs(x)-.064));
        float legs=feet*smoothstep(-.03,.05,st.y)*(1.-smoothstep(.41,.57,st.y));
        float breast=1.-smoothstep(.63,1.,length(vec2(x*3.1,(st.y-.55)*5.6)));
        float rings=smoothstep(.75,.99,cos(54.*r-time*3.+phase))*(1.-smoothstep(.04,.27,r));
        vec3 tint=mix(vec3(.081,.051,.041),vec3(.527,.223,.196),breast);
        gl_FragColor=vec4(mix(tint,vec3(.64,.61,.48),rings),max(.23*rings,max(legs,breast)*(.38+.15*wave)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return (matrices: T.Matrix4[]) => {
    const mesh = new T.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.name = "Wader reflections";
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 10;
    mesh.renderOrder = 2;
    return mesh;
  };
}

export function createFlock() {
  const reflect = reflections();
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
      if(uv.x>1.5){
        // Two loose files bank around the same ellipse. A delayed stroke
        // at the wrist folds the outer wing on the upstroke.
        float id=float(gl_InstanceID)-7.5;
        float theta=time*.198+id*.073;
        float span=max(abs(position.z)-.088,0.);
        float beat=time*12.4+id*1.82;
        float flap=.71*sin(beat)+.21*sin(beat-.9)*span;
        float wrist=max(0.,span-.48);
        float sweep=flap+.43*sin(beat-1.13);
        transformed.y+=(span-wrist)*sin(flap)+wrist*sin(sweep);
        transformed.z+=sign(position.z)*((span-wrist)*(cos(flap)-1.)+wrist*(cos(sweep)-1.));
        vec2 tangent=normalize(vec2(29.*cos(theta),-10.*sin(theta)));
        transformed.xz=mat2(tangent,vec2(-tangent.y,tangent.x))*transformed.xz;
        transformed+=vec3(29.*sin(theta),.21*sin(theta*3.+id)+.054*cos(beat),10.*cos(theta));
      }else if(uv.x>.5){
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
  const poses: T.BufferGeometry[] = [];
  const pose = (k: number) => (poses[k] ??= bird(k === 1, k === 2));
  return withSamples(
    (tile: Tile, site: Site) => {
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
          // Keep the flock clear of the stilt walk on the east bank.
          if (x - site.x > 6.2 && x - site.x < 12.9) continue;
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
      // Spread the formation into two files with staggered heights.
      const flying = [];
      for (let i = 0; i < 16; i++) {
        const lane = i % 2 ? 1 : -1;
        const id = i - 7.5;
        flying.push(
          new T.Matrix4().setPosition(
            site.x - tile.ox,
            SEA_LEVEL + 1.77 + 0.32 * lane + 0.19 * Math.sin(i * 13),
            site.z - tile.oz + 16 + lane * (1 + 0.42 * Math.abs(id)),
          ),
        );
      }
      const water = reflect(groups.flat());
      groups.push(flying);
      const flock = groups.map((list, k) => {
        const mesh = new T.InstancedMesh(pose(k), material, list.length);
        list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.name = k === 2 ? "Flamingos in flight" : site.name;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        mesh.boundingSphere!.radius += k === 2 ? 32 : 0.5;
        return mesh;
      });
      return [...flock, water];
    },
    () => [
      ...[0, 1, 2].map((k) => sampleOf(pose(k), material)),
      reflect([new T.Matrix4()]),
    ],
  );
}
