import * as T from "three";

export function dressPlayer(body) {
  let kabir = false;
  body.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.normalMap) mat.normalMap.anisotropy = 4;
    if (/^(Kabir|Mira)_/.test(mat.name)) {
      kabir = mat.name.startsWith("Kabir_");
      mat.side = T.DoubleSide;
      if (mat.name.endsWith("_Strands")) {
        mat.side = T.FrontSide;
        // A grazing lock can cover only one MSAA sample. The extrapolated
        // pixel centre and coarse mip levels can both reach unrelated atlas
        // islands. Fade to the mean fibre colour beyond the useful footprint.
        mat.customProgramCacheKey = () => "Player_Strands";
        mat.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <map_fragment>",
            `vec2 texels = vec2(textureSize(map, 0));
             vec2 uvPx = vMapUv * texels;
             vec2 hairUV = clamp(uvPx, vec2(592., 1004.), vec2(840., 1252.)) / texels;
             vec2 footprint = fwidth(uvPx);
             float fade = smoothstep(3., 14., max(footprint.x, footprint.y));
             vec3 grain = texture2D(map, hairUV).rgb;
             diffuseColor.rgb *= mix(grain, vec3(.011, .009, .008), fade);`,
          );
        };
      }
      // Follow the authored seams and weave through every pose.
      if (/_(Cloth|Denim|Leather)$/.test(mat.name)) {
        mat.bumpMap = mat.map;
        mat.bumpScale = mat.name.endsWith("_Leather") ? 0.045 : 0.07;
      }
    }
  });
  return kabir ? "Kabir" : "Mira";
}

// Sample the lowest bind-pose vertex in each 2 cm cell of the boots. This
// retains the edge and toe profiles without skinning a whole shoe twice.
export function createSoleProbe(root) {
  const boots = [];
  const point = new T.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const p = mesh.geometry.attributes.position;
    const cells = new Map();
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.05) continue;
      const cell =
        Math.floor(p.getX(i) * 50) * 256 + Math.floor(p.getZ(i) * 50);
      const prev = cells.get(cell);
      if (prev === undefined || p.getY(i) < p.getY(prev)) cells.set(cell, i);
    }
    if (cells.size) boots.push({ mesh, indices: Array.from(cells.values()) });
  });
  return () => {
    root.updateMatrixWorld(true);
    let y = Infinity;
    for (const { mesh, indices } of boots)
      for (const i of indices) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        y = Math.min(y, point.y);
      }
    return y - root.matrixWorld.elements[13];
  };
}
