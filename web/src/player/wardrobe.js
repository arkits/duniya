import * as T from "three";

export function dressPlayer(body, [jeans, leather] = []) {
  let kabir = false;
  body.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.normalMap) mat.normalMap.anisotropy = 4;
    if (mat.name.startsWith("Kabir_")) {
      kabir = true;
      mat.side = T.DoubleSide;
      if (mat.name === "Kabir_Strands") {
        mat.side = T.FrontSide;
        // A grazing lock can cover only one MSAA sample. The extrapolated
        // pixel centre and coarse mip levels can both reach unrelated atlas
        // islands. Fade to the mean fibre colour beyond the useful footprint.
        mat.customProgramCacheKey = () => "Kabir_Strands";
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
      if (/^Kabir_(Cloth|Denim|Leather)$/.test(mat.name)) {
        mat.bumpMap = mat.map;
        mat.bumpScale = mat.name === "Kabir_Leather" ? 0.045 : 0.07;
      }
      return;
    }
    if (mat.name.includes("Hair")) {
      mat.side = T.DoubleSide;
      mat.alphaToCoverage = true;
    }
    if (mat.name === "Fabric") {
      mat.customProgramCacheKey = () => mat.name;
      mat.onBeforeCompile = (s) => {
        s.uniforms.trousers = { value: jeans };
        s.uniforms.hideGrain = { value: leather };
        s.vertexShader =
          "varying vec3 clothPos;\n" +
          s.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n clothPos=position;",
          );
        s.fragmentShader =
          "varying vec3 clothPos; uniform sampler2D trousers,hideGrain;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `
          #include <map_fragment>
          vec3 p=clothPos;
          // Use the folds below the pocket. Keep original seams and fitted pockets.
          vec2 legUV=vec2(.5+(abs(p.x)-.09)*4.2+p.z*.62,.036+(p.y-.14)*.91);
          vec3 folds=texture2D(trousers,legUV).rgb;
          float blend=smoothstep(.11,.2,p.y)*(1.-smoothstep(.68,.82,p.y));
          float cotton=clamp(.41+folds.g*11.,.58,1.87);
          diffuseColor.rgb*=mix(1.,cotton,blend*.85);
          if(p.y>1.018 && p.z<-.098){
            // Mira's sling pouch (its zip is baked): a little coated-canvas grain.
            vec3 hide=texture2D(hideGrain,p.xy*3.7).rgb;
            diffuseColor.rgb*=1.35*(.88+.24*hide.g/max(hide.r+hide.g+hide.b,.05)*3.);
          }
        `,
          );
      };
    }
    if (mat.name === "Gear") mat.color.setRGB(1.3, 1.16, 1.04);
    if (mat.name === "Leather_Jacket") mat.color.setRGB(0.84, 0.97, 1.06);
  });
  if (!kabir) body.scale.set(1.05, 1, 1.035);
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
