// Small surface builders shared by Taraka and the axe. Author in the
// armature's bind space (+Y up, +Z facing the player), in metres.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchShader } from "../../render/patch-shader.ts";

export function mesh<M extends T.Material>(
  parent: T.Group,
  material: M,
  geometry: T.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function ball<M extends T.Material>(
  parent: T.Group,
  material: M,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry = rx,
  rz = rx,
) {
  return mesh(
    parent,
    material,
    new T.SphereGeometry(1, 16, 12).scale(rx, ry, rz),
    x,
    y,
    z,
  );
}

// Parametric patch. The optional projection is in the original artwork's
// coordinate system (1254 units square, origin top left).
export function patch(
  cols: number,
  rows: number,
  point: (u: number, v: number) => number[],
  projection?: (u: number, v: number, p: number[]) => number[],
) {
  const g = new T.PlaneGeometry(1, 1, cols, rows);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i),
      v = 1 - uv.getY(i);
    const p = point(u, v);
    position.setXYZ(i, p[0], p[1], p[2]);
    if (projection) {
      const [x, y] = projection(u, v, p);
      uv.setXY(i, x / 1254, 1 - y / 1254);
    }
  }
  g.computeVertexNormals();
  return g;
}

// Bake a second facial pose once. Normals follow the moving jaw and brow,
// and the light stays on the painted irises even during a steep head tilt.
export function expressiveFace(
  parent: T.Group,
  material: T.MeshStandardMaterial,
  geometry: T.BufferGeometry,
  deform: (x: number, v: number) => number[],
  { iris, mark, light }: { iris: T.Vector2; mark: T.Vector2; light: T.Color },
) {
  const target = geometry.clone();
  const { position, uv } = target.attributes;
  for (let i = 0; i < position.count; i++) {
    const [dy, dz] = deform(Math.abs(uv.getX(i) - 0.5), 1 - uv.getY(i));
    if (position.getZ(i) > 0)
      position.setXYZ(
        i,
        position.getX(i),
        position.getY(i) + dy,
        position.getZ(i) + dz,
      );
  }
  target.computeVertexNormals();
  geometry.morphAttributes.position = [position];
  geometry.morphAttributes.normal = [target.attributes.normal];
  const intensity = { value: 1 };
  material.customProgramCacheKey = () => "asura-portrait";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.iris = { value: iris };
    shader.uniforms.mark = { value: mark };
    shader.uniforms.eyeLight = { value: light };
    shader.uniforms.eyePower = intensity;
    shader.fragmentShader =
      `
      uniform vec2 iris,mark;
      uniform vec3 eyeLight;
      uniform float eyePower;
      ` +
      patchShader(shader.fragmentShader, [
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      vec2 faceUV=vec2(abs(vMapUv.x-.5),1.-vMapUv.y);
      vec2 eye=faceUV-iris;
      eye.y+=.24*eye.x;
      vec2 core=eye/vec2(.046,.019);
      float shine=exp(-dot(core,core));
      float aura=exp(-dot(eye,eye)*123.);
      vec2 brow=vec2(faceUV.x/mark.y,(faceUV.y-mark.x)/.058);
      // Outline the forehead stone. Darken the facets beneath its lit rim
      // so the painted highlight still has a centre during a lightning flash.
      float diamond=dot(abs(brow),vec2(1.));
      float edge=clamp(fwidth(diamond)*.46,.09,.38);
      float inset=1.-smoothstep(.67-edge,.67+edge,diamond);
      diffuseColor.rgb*=1.-.78*inset;
      totalEmissiveRadiance*=1.-.78*inset;
      float jewel=1.-smoothstep(.1,.28+edge,abs(diamond-.8));
      totalEmissiveRadiance+=eyePower*(eyeLight*(shine*2.1+.25*aura+.68*jewel)
        +vec3(1.,.86,.66)*(shine*shine*1.54+.24*jewel*jewel));`,
      ]);
  };
  const portrait = mesh(parent, material, geometry);
  portrait.name = "Expression";
  return (tension: number, power: number) => {
    portrait.morphTargetInfluences![0] = T.MathUtils.clamp(tension, 0, 1);
    intensity.value = power;
  };
}

// A single skin spans both links. Blend through the crook of the arm so a
// flexed elbow can't separate or expose the open ends of two sleeves.
export function armSkin(
  parent: T.Group,
  material: T.MeshStandardMaterial,
  upper: T.Group,
  lower: T.Group,
  radius: number,
  length: number,
  linkLength: number,
) {
  const profile = new T.CatmullRomCurve3(
    [
      [0, -0.18],
      [0.8, -0.09],
      [1.1, 0.11],
      [1.03, 0.26],
      [0.93, 0.39],
      [1.01, 0.57],
      [0.86, 0.78],
      [0.72, 0.94],
      [0.76, 1.04],
      [0.87, 1.23],
      [0.79, 1.42],
      [0.58, 1.78],
      [0.51, 1.96],
      [0, 2.07],
    ].map(([x, y]) => new T.Vector3(x, y, 0)),
  );
  const geometry = patch(24, 52, (u, v) => {
    const { x: width, y: t } = profile.getPoint(1 - v);
    const a = u * Math.PI * 2;
    // Separate deltoid and biceps lobes, taper into the elbow and wrist.
    const bulge = (center: number, span: number) =>
      Math.exp(-(((t - center) / span) ** 2));
    const muscle =
      0.19 * bulge(0.55, 0.23) -
      0.12 * bulge(0.95, 0.12) +
      0.08 * bulge(1.24, 0.19);
    return [
      radius * width * Math.sin(a),
      t * length,
      radius * width * (0.96 * Math.cos(a) + muscle),
    ];
  });
  const p = geometry.attributes.position;
  const indices = new T.Uint16BufferAttribute(new Uint16Array(p.count * 4), 4);
  const weights = new T.Float32BufferAttribute(
    new Float32Array(p.count * 4),
    4,
  );
  for (let i = 0; i < p.count; i++) {
    const w = T.MathUtils.smoothstep(p.getY(i) / length, 0.77, 1.23);
    indices.setXY(i, 0, 1);
    weights.setXY(i, 1 - w, w);
  }
  geometry.setAttribute("skinIndex", indices);
  geometry.setAttribute("skinWeight", weights);
  const skin = new T.SkinnedMesh(geometry, material);
  skin.name = "ArmSkin";
  const inverse = [0, 1].map((i) =>
    new T.Matrix4()
      .makeScale(1, linkLength / length, 1)
      .setPosition(0, -i * linkLength, 0),
  );
  skin.bind(
    new T.Skeleton([upper, lower] as T.Object3D[] as T.Bone[], inverse),
    new T.Matrix4(),
  );
  skin.castShadow = skin.receiveShadow = true;
  skin.frustumCulled = false;
  parent.add(skin);
}

const axis = new T.Vector3(),
  fore = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);
// Transport the upper arm's roll through the bend. Aligning each link to
// world up separately can twist the skin 180 degrees as the wrist drops.
export function bendArm(
  upper: T.Group,
  lower: T.Group,
  shoulder: T.Vector3,
  elbow: T.Vector3,
  wrist: T.Vector3,
  linkLength: number,
) {
  axis.subVectors(elbow, shoulder);
  fore.subVectors(wrist, elbow);
  upper.position.copy(shoulder);
  lower.position.copy(elbow);
  upper.scale.y = axis.length() / linkLength;
  lower.scale.y = fore.length() / linkLength;
  upper.quaternion.setFromUnitVectors(up, axis.normalize());
  lower.quaternion
    .setFromUnitVectors(axis, fore.normalize())
    .multiply(upper.quaternion);
}

// Sweep UVs run from root to tip and once around each lock. Break up the
// specular band with fine fibres, fading the ridges below pixel resolution.
export function hairSheen(material: T.MeshStandardMaterial, tint: number) {
  const wind = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + "-hair";
  material.onBeforeCompile = (shader, renderer) => {
    wind(shader, renderer);
    shader.uniforms.hairTint = { value: new T.Color(tint) };
    shader.vertexShader =
      "varying vec2 vLock;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vLock=uv;",
      ]);
    shader.fragmentShader =
      "varying vec2 vLock; uniform vec3 hairTint;\n" +
      patchShader(shader.fragmentShader, [
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      float phase=vLock.y*43.982+1.15*sin(vLock.x*12.);
      float fibres=.5+.5*sin(phase)*(1.-smoothstep(.5,3.,fwidth(phase)));
      float grazing=1.-abs(dot(normalize(vViewPosition),normal));
      float gloss=.22+.78*grazing*grazing;
      float shine=gloss*(.4+.6*fibres)*(.33+.67*sin(3.14*vLock.x));
      totalEmissiveRadiance+=hairTint*shine;
      roughnessFactor=clamp(roughnessFactor+.19*(.5-fibres),.24,.54);
      `,
      ]);
  };
}

export function sweep(
  parent: T.Group,
  mat: T.MeshStandardMaterial,
  points: number[][],
  radius: (t: number) => number,
  segments = 32,
  sides = 10,
) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const g = new T.TubeGeometry(curve, segments, 1, sides, false);
  const { position, normal } = g.attributes;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments,
      p = curve.getPointAt(t),
      r = radius(t);
    for (let k = 0; k <= sides; k++) {
      const j = i * (sides + 1) + k;
      position.setXYZ(
        j,
        p.x + r * normal.getX(j),
        p.y + r * normal.getY(j),
        p.z + r * normal.getZ(j),
      );
    }
  }
  g.computeVertexNormals();
  return mesh(parent, mat, g);
}

// Batch rigid parts together without merging across a joint.
export function batch(group: T.Group) {
  const parts = new Map();
  for (const o of group.children) {
    if (!o.isMesh || o.isSkinnedMesh) continue;
    const list = parts.get(o.material) ?? [];
    list.push(o);
    parts.set(o.material, list);
  }
  for (const [mat, list] of parts) {
    if (list.length < 2) continue;
    const geometries = list.map((o: T.Object3D) => {
      o.updateMatrix();
      group.remove(o);
      const g = o.geometry.index ? o.geometry : o.geometry.clone();
      if (!g.index)
        g.setIndex(
          Array.from({ length: g.attributes.position.count }, (_, i) => i),
        );
      return g.applyMatrix4(o.matrix);
    });
    mesh(group, mat, mergeGeometries(geometries));
  }
}

export function ring(
  parent: T.Group,
  mat: T.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  r: number,
  tube: number,
  vertical = false,
) {
  const g = new T.TorusGeometry(r, tube, 6, 24);
  if (!vertical) g.rotateX(Math.PI / 2);
  return mesh(parent, mat, g, x, y, z);
}

export function metalwork(metal: T.Texture) {
  const alloy = (color: number, roughness: number, metalness: number) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const gold = alloy(0xeab679, 0.34, 0.68);
  const steel = alloy(0xcbd2df, 0.28, 0.7);
  const chased = alloy(0xf1ebeb, 0.42, 0.38);
  chased.map = chased.bumpMap = metal;
  chased.bumpScale = 0.002;
  const bronze = chased.clone();
  bronze.color.set(0xffbe77);
  const gem = alloy(0x900416, 0.18, 0.42);
  gem.emissive.set(0x740212);
  return { gold, steel, chased, bronze, gem };
}
