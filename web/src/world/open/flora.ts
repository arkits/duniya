// Instanced plants for planting.ts. They share the palm fronds, leaf sprays
// and wind of the street trees, so a thicket costs a few draws per tile.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sampleOf, withSamples } from "./samples.ts";
import { windDepth, windMaterial, windTime } from "../../render/breeze.ts";
import { planting, type Plant } from "./planting.ts";
import type { Tile } from "../../types/open-world.ts";

const noise = (k: number) => {
  const v = Math.sin(k * 91.7) * 43758.5453;
  return v - Math.floor(v);
};

/** A frond folded along its rib, rising from the origin and arching out. */
function frond(length: number, width: number, rise: number, droop: number) {
  const blade = new T.PlaneGeometry(1, 1, 2, 4);
  const { position, uv } = blade.attributes;
  const flex = new Float32Array(position.count);
  for (let j = 0; j < position.count; j++) {
    const t = 0.5 - position.getY(j),
      x = position.getX(j);
    uv.setXY(j, t, x + 0.5);
    flex[j] = 0.12 * t * t;
    position.setXYZ(
      j,
      x * width,
      length * (t * rise - t * t * droop) - Math.abs(x) * width * 0.24,
      t * length,
    );
  }
  blade.setAttribute("flex", new T.BufferAttribute(flex, 1));
  blade.computeVertexNormals();
  return blade;
}

const fern = () =>
  mergeGeometries(
    Array.from({ length: 11 }, (_, i) =>
      frond(
        0.95 + 0.4 * noise(i),
        0.46,
        0.75 + 0.65 * noise(i + 4),
        0.72 + 0.2 * noise(i + 9),
      ).rotateY(i * 2.4),
    ),
  );

// Culms lean out from a tight base and nod at the tip. Leaves hang from the
// upper two thirds in short sprays.
function bamboo() {
  const culms: T.BufferGeometry[] = [],
    leaves: T.BufferGeometry[] = [];
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4,
      r = 0.14 + 0.085 * i ** 0.72 * 1.4,
      lean = 0.5 + 1.7 * noise(i * 3),
      h = 7.4 + 4.4 * noise(i * 7);
    const at = (t: number) =>
      new T.Vector3(
        Math.sin(a) * (r + lean * t * t * 1.5),
        h * (t - 0.11 * t ** 4),
        Math.cos(a) * (r + lean * t * t * 1.5),
      );
    const culm = new T.TubeGeometry(
      new T.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(at)),
      7,
      1,
      5,
      false,
    );
    const { position, normal, uv } = culm.attributes;
    const flex = new Float32Array(position.count);
    for (let j = 0; j < position.count; j++) {
      const t = uv.getX(j);
      // Thin the unit tube to the taper, about its own centre line.
      const k = 1 - (0.052 - 0.04 * t);
      position.setXYZ(
        j,
        position.getX(j) - normal.getX(j) * k,
        position.getY(j) - normal.getY(j) * k,
        position.getZ(j) - normal.getZ(j) * k,
      );
      flex[j] = 0.2 * t * t;
    }
    culm.setAttribute("flex", new T.BufferAttribute(flex, 1));
    culms.push(culm);
    for (let k = 0; k < 11; k++) {
      const t = 0.3 + 0.7 * ((k + noise(i * 11 + k)) / 11),
        p = at(t);
      const spray = frond(
        0.85 + 0.7 * noise(i + k * 13),
        0.62,
        0.5 * noise(k * 3 + i),
        0.85,
      )
        .rotateY(k * 2.4 + i)
        .translate(p.x, p.y, p.z);
      const bend = spray.attributes.flex;
      for (let j = 0; j < bend.count; j++)
        bend.setX(j, bend.getX(j) + 0.2 * t * t);
      leaves.push(spray);
    }
  }
  return [mergeGeometries(culms), mergeGeometries(leaves)];
}

// Sun through the canopy: three crossed sheets along the light.
function shaft() {
  const g = mergeGeometries(
    [0, 1, 2].map((k) =>
      new T.PlaneGeometry(3.4, 17)
        .translate(0, 8.5, 0)
        .rotateY((k * Math.PI) / 3),
    ),
  );
  return g;
}
const beam = (sky?: Record<string, T.IUniform>) =>
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: {
      time: windTime,
      sun: sky?.SUN ?? { value: new T.Vector3(0, 1, 0) },
      overcast: sky?.overcast ?? { value: 0 },
    },
    vertexShader: `varying vec2 vAt;varying float vFar,vSeed,vLight;uniform vec3 sun;uniform float overcast;
      void main(){
        vAt=uv;
        vSeed=instanceMatrix[3].x*.37+instanceMatrix[3].z*.21;
        vLight=smoothstep(.1,.45,sun.y)*(1.-overcast);
        vec3 right=normalize(cross(sun,vec3(0.,0.,1.)));
        vec3 ray=mat3(right,sun,cross(right,sun))*position;
        vec4 mv=viewMatrix*modelMatrix*instanceMatrix*vec4(ray,1.);
        vFar=-mv.z;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `varying vec2 vAt;varying float vFar,vSeed,vLight;uniform float time;
      void main(){
        float across=1.-abs(vAt.x*2.-1.);
        float along=smoothstep(0.,.2,vAt.y)*(1.-smoothstep(.45,1.,vAt.y));
        float leaves=.62+.38*sin(vAt.x*17.+vSeed+.31*time)*sin(vAt.x*7.-.23*time+vSeed*3.);
        float near=smoothstep(2.5,11.,vFar)*(1.-smoothstep(70.,120.,vFar));
        gl_FragColor=vec4(vec3(1.,.86,.6)*.055*across*across*(3.-2.*across)*along*leaves*near*vLight,1.);
      }`,
  });

export function createFlora(
  palmLeaves: T.Material,
  sprigs: T.Material,
  flowering: T.BufferGeometry,
  shrub: T.BufferGeometry,
  low: boolean,
  sky?: Record<string, T.IUniform>,
) {
  const culmMaterial = windMaterial(
    new T.MeshStandardMaterial({ color: 0x7d8a3c, roughness: 0.62 }),
  );
  const [culms, leaves] = bamboo();
  const kinds: Record<
    Plant["kind"],
    [geometry: T.BufferGeometry, material: T.Material, shadow: boolean][]
  > = {
    fern: [[fern(), palmLeaves, false]],
    bamboo: [
      [culms, culmMaterial, true],
      [leaves, palmLeaves, true],
    ],
    bloom: [[flowering, sprigs, true]],
    hedge: [[shrub, sprigs, true]],
    shaft: [[shaft(), beam(sky), false]],
  };
  const depthOf = (material: T.Material) =>
    material === palmLeaves || material === culmMaterial
      ? windDepth
      : undefined;
  const matrix = new T.Matrix4(),
    place = new T.Vector3(),
    turn = new T.Quaternion(),
    scale = new T.Vector3(),
    up = new T.Vector3(0, 1, 0),
    tone = new T.Color();
  return withSamples(
    (tile: Tile) => {
      const all = planting(tile),
        meshes: T.InstancedMesh[] = [];
      for (const [kind, layers] of Object.entries(kinds)) {
        const list = all.filter(
          (p, i) => p.kind === kind && !(low && kind === "fern" && i % 2),
        );
        if (!list.length) continue;
        for (const [geometry, material, shadow] of layers) {
          const mesh = new T.InstancedMesh(geometry, material, list.length);
          list.forEach((p, i) => {
            const hedge = kind === "hedge";
            mesh.setMatrixAt(
              i,
              matrix.compose(
                place.set(p.x - tile.ox, p.y, p.z - tile.oz),
                // Every beam keeps the direction of the sun.
                turn.setFromAxisAngle(up, kind === "shaft" ? 0 : p.yaw),
                hedge
                  ? scale.set(p.size * 1.75, p.size * 1.85, p.size * 1.75)
                  : scale.setScalar(p.size),
              ),
            );
            if (material === palmLeaves)
              tone.setRGB(0.42 + 0.3 * p.tone, 0.66 + 0.3 * p.tone, 0.3);
            // Red above the palette of the ordinary trees asks for pink bracts.
            else if (kind === "bloom") tone.setRGB(0.3, 0.2, 0.05);
            else if (hedge)
              tone.setRGB(0.07 + 0.03 * p.tone, 0.14 + 0.04 * p.tone, 0.03);
            else tone.setRGB(1, 1, 1);
            mesh.setColorAt(i, tone);
          });
          mesh.name = "planting-" + kind;
          mesh.castShadow = shadow;
          mesh.receiveShadow = kind !== "shaft";
          mesh.customDepthMaterial = depthOf(material);
          mesh.computeBoundingSphere();
          mesh.boundingSphere!.radius += 0.6;
          meshes.push(mesh);
        }
      }
      return meshes;
    },
    () =>
      Object.values(kinds).flatMap((layers) =>
        layers.map(([geometry, material, shadow]) =>
          sampleOf(geometry, material, {
            tinted: true,
            shadow,
            depth: depthOf(material),
          }),
        ),
      ),
  );
}
