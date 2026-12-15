import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { finish } from "./coachwork.ts";
import { patchShader } from "../render/patch-shader.ts";

const V = T.Vector3;
const chrome = 0xdcd6c9,
  brass = 0xdda457,
  steel = 0x787876,
  rubber = 0x171616,
  vinyl = 0x33302e,
  seam = 0x100e0c,
  leather = 0x824729,
  piping = 0xcb8854,
  ivory = 0xd2bda0,
  ochre = 0xf8ac1d;
const sides = [-1, 1];
const roughness = new Map([
  [chrome, 0.2],
  [brass, 0.2],
  [steel, 0.37],
  [rubber, 0.68],
  [vinyl, 0.67],
  [leather, 0.61],
  // Denim, jacket and cuffs.
  [0x262b32, 0.91],
  [0x252931, 0.91],
  [0x34373b, 0.91],
]);

export function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}

// Bake the non-moving parts of each assembly into one draw.
export function batch(parent: T.Group | T.Bone, mat: T.MeshStandardMaterial) {
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, col: number) {
    const metal = col === chrome || col === steel || col === brass;
    const rough = roughness.get(col) ?? 0.43;
    parts.push(
      finish(g.index ? g.toNonIndexed() : g, col, metal ? 0.88 : 0.04, rough),
    );
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
    r = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 1, r)
      : new T.BoxGeometry(w, h, d);
    add(g.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x, y, z), col);
  }
  function rod(
    a: number[],
    b: number[],
    r: number,
    col: number,
    end = r,
    n = 10,
  ) {
    const v = new V(...b).sub(new V(...a));
    const p = new V(...a).addScaledVector(v, 0.5);
    add(
      new T.CylinderGeometry(end, r, v.length(), n)
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), v.normalize()),
        )
        .translate(p.x, p.y, p.z),
      col,
    );
  }
  function ring(
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    col: number,
  ) {
    add(
      new T.TorusGeometry(r, t, 10, r > 0.1 ? 96 : 48).translate(x, y, z),
      col,
    );
  }
  function build() {
    const mesh = new T.Mesh(mergeGeometries(parts), mat);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  return { add, box, rod, ring, build };
}

// Bind the grain to part coordinates, including the unbent hand mesh.
// Fade below pixel size so the leather stays still as the wheel rotates.
export function grain(material: T.MeshStandardMaterial) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "|grain";
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader =
      "varying vec3 restPoint;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nrestPoint = position;",
      ]);
    shader.fragmentShader =
      `varying vec3 restPoint;
      float fleck(vec3 p) {
        p = fract(floor(p)*vec3(.1031,.11369,.13787));
        p += dot(p,p.yzx+19.19);
        return fract((p.x+p.y)*p.z)-.5;
      }
    ` +
      patchShader(
        shader.fragmentShader,
        [
          "#include <color_fragment>",
          `
      #include <color_fragment>
      float footprint=length(fwidth(restPoint));
      float tooth=fleck(restPoint*627.)*(1.-smoothstep(.001,.004,footprint));
      float mottling=fleck(restPoint*246.)*(1.-smoothstep(.003,.009,footprint));
      diffuseColor.rgb*=1.+.19*tooth+.082*mottling;
    `,
        ],
        [
          "#include <lights_physical_fragment>",
          `
      roughnessFactor=clamp(roughnessFactor+.19*tooth+.08*mottling,.14,1.);
      #include <lights_physical_fragment>
    `,
        ],
      );
  };
}

export {
  chrome,
  brass,
  steel,
  rubber,
  vinyl,
  seam,
  leather,
  piping,
  ivory,
  ochre,
  sides,
};

export function controls(
  b: ReturnType<typeof batch>,
  driverX: number,
  truck: boolean,
) {
  const { box, rod } = b;
  // Trouser legs under the column. The knees sit just below the lower rim.
  for (const side of sides) {
    const x = driverX + side * 0.132;
    b.add(
      new T.SphereGeometry(1, 24, 16)
        .scale(0.102, 0.097, 0.301)
        .rotateX(0.13)
        .translate(x, 0.688, -0.12),
      0x262b32,
    );
    rod([x, 0.725, -0.368], [x, 0.381, -0.58], 0.081, 0x262b32, 0.061, 24);
  }
  // Transmission tunnel and boot.
  box(0, 0.442, -0.109, 0.186, 0.193, 0.928, rubber, 0.048);
  for (let j = 0; j < 5; j++)
    rod(
      [0, 0.538 + j * 0.015, -0.311],
      [0, 0.553 + j * 0.015, -0.311],
      0.082 - 0.012 * j,
      vinyl,
      0.072 - 0.012 * j,
      24,
    );
  rod([0, 0.601, -0.311], [0.012, 0.767, -0.241], 0.012, chrome);
  box(0.012, 0.77, -0.241, 0.067, 0.071, 0.067, rubber, 0.033);
  for (const x of [-0.012, 0, 0.012])
    rod([0.012 + x, 0.803, -0.25], [0.012 + x, 0.803, -0.232], 0.001, ivory);
  rod([0, 0.803, -0.241], [0.024, 0.803, -0.241], 0.001, ivory);
  rod(
    [driverX, 0.839, -0.698],
    [driverX, truck ? 0.88 : 0.913, truck ? -0.48 : -0.428],
    0.065,
    rubber,
    0.047,
    32,
  );
  for (const s of sides) {
    rod(
      [driverX, 0.874, -0.546],
      [driverX + s * 0.198, 0.88, -0.531],
      0.008,
      steel,
    );
    rod(
      [driverX + s * 0.143, 0.877, -0.533],
      [driverX + s * 0.211, 0.883, -0.531],
      0.013,
      rubber,
      0.019,
      16,
    );
  }
}
