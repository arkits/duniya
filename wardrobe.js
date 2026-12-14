import * as T from "three";

// The jacket print is projected in the garment's bind pose. The UVs therefore
// follow the skinning at the shoulders, elbows and waist during a jump.
export function dressPlayer(body, [twill, jeans, leather]) {
  let kabir = false;
  body.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.normalMap) mat.normalMap.anisotropy = 4;
    if (mat.name.includes("Hair")) {
      mat.side = T.DoubleSide;
      mat.alphaToCoverage = true;
    }
    if (mat.name === "Kabir_Cloth") {
      kabir = true;
      mat.normalScale.setScalar(1.45);
      mat.onBeforeCompile = (s) => {
        s.uniforms.twill = { value: twill };
        s.vertexShader =
          "varying vec3 rest;\n" +
          s.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nrest=position;",
          );
        s.fragmentShader =
          "varying vec3 rest; uniform sampler2D twill;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `
          #include <map_fragment>
          vec2 backUV=vec2(.5+rest.x*2.38,(rest.y-.964)*1.91);
          vec2 armUV=vec2(.5+rest.z*3.4,1.3-abs(rest.x)*2.25);
          float arm=smoothstep(.18,.236,abs(rest.x));
          vec3 weave=mix(texture2D(twill,backUV).rgb,texture2D(twill,armUV).rgb,arm);
          float wash=clamp(10.*diffuseColor.g,.28,2.);
          float top=smoothstep(1.29,1.5,rest.y);
          vec3 indigo=weave*vec3(2.2,2.05,1.84)*sqrt(wash)*(1.+top*.27);
          float printArea=max(arm,1.-smoothstep(-.028,.056,rest.z));
          diffuseColor.rgb=mix(diffuseColor.rgb,indigo,.88*printArea);
        `,
          );
      };
    }
    if (mat.name === "Kabir_Leather") {
      // Move the leather pouch up the sling onto the lower back. Keep the
      // original hip/spine blend and taper the adjustment along the strap.
      o.geometry = o.geometry.clone();
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          z = pos.getZ(i);
        if (y < 0.84 || Math.abs(x) > 0.24 || z > 0) continue;
        const t =
          T.MathUtils.smoothstep(-z, 0.005, 0.103) *
          (1 - T.MathUtils.smoothstep(y, 1.055, 1.29));
        pos.setXYZ(
          i,
          x + t * (0.053 + 0.19 * (x + 0.085)),
          y + t * (0.163 + 0.3 * (y - 0.975) + 0.138 * (x + 0.085)),
          z - 0.041 * t,
        );
      }
      o.geometry.computeVertexNormals();
      mat.onBeforeCompile = (s) => {
        s.uniforms.hideGrain = { value: leather };
        s.vertexShader =
          "varying vec3 leatherPos;\n" +
          s.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\nleatherPos=position;",
          );
        s.fragmentShader =
          "varying vec3 leatherPos; uniform sampler2D hideGrain;\n" +
          s.fragmentShader.replace(
            "#include <map_fragment>",
            `
           #include <map_fragment>
           vec3 p=leatherPos;
           float pouch=smoothstep(.12,.16,-p.z)*smoothstep(1.01,1.055,p.y)*(1.-smoothstep(1.20,1.24,p.y));
           float seam=p.y-1.164-(p.x+.03)*.36+1.2*(p.x+.03)*(p.x+.03);
           float strip=1.-smoothstep(.004,.009,abs(seam));
           float teeth=step(.0,sin(p.x*980.))*(1.-smoothstep(.001,.004,abs(seam)));
           float stitch=step(-.3,sin(p.x*870.))*(1.-smoothstep(.0008,.0024,abs(abs(seam)-.011)));
           vec3 hide=texture2D(hideGrain,p.xy*2.8).rgb;
           diffuseColor.rgb=mix(diffuseColor.rgb,hide*vec3(1.03,1.34,1.63),.77*pouch);
           diffuseColor.rgb*=vec3(.85,.93,1.);
           diffuseColor.rgb*=1.-.85*strip*pouch;
           diffuseColor.rgb+=pouch*vec3(.26,.198,.129)*(teeth+.52*stitch);
           vec2 buckle=mat2(.55,.835,-.835,.55)*(p.xy-vec2(.081,1.334));
           vec2 rim=abs(buckle)-vec2(.021,.015);
           float brass=1.-smoothstep(.001,.003,abs(max(rim.x,rim.y)));
           if(p.z<-.09) diffuseColor.rgb+=vec3(.39,.28,.14)*brass;
        `,
          );
      };
    }
    if (mat.name === "Kabir_Denim" || mat.name === "Fabric") {
      const cargo = mat.name === "Fabric";
      if (!cargo) mat.color.setRGB(1.83, 1.71, 1.5);
      mat.customProgramCacheKey = () => mat.name;
      mat.onBeforeCompile = (s) => {
        s.uniforms.trousers = { value: jeans };
        s.uniforms.hideGrain = { value: leather };
        s.uniforms.cargo = { value: cargo };
        s.vertexShader =
          "varying vec3 clothPos;\n" +
          s.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n clothPos=position;",
          );
        s.fragmentShader =
          "varying vec3 clothPos; uniform sampler2D trousers,hideGrain; uniform bool cargo;\n" +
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
          if(!cargo) diffuseColor.rgb+=blend*folds*.19;
          if(cargo && p.y>1.018 && p.z<-.098){
            vec2 sling=mat2(.71,.70,.70,-.71)*(p.xy-vec2(.051,1.17));
            float seam=abs(sling.x-.012);
            vec3 hide=texture2D(hideGrain,p.xy*3.7).rgb;
            diffuseColor.rgb=mix(diffuseColor.rgb,hide*vec3(.49,.94,1.28),.67);
            diffuseColor.rgb*=.26+.74*smoothstep(.002,.005,seam);
            diffuseColor.rgb+=vec3(.23,.18,.1)*(1.-smoothstep(.0005,.002,abs(seam-.009)))*step(.0,sin(sling.y*1000.));
          }
        `,
          );
      };
    }
    if (mat.name === "Kabir_Leather" || mat.name === "Gear")
      mat.color.setRGB(1.3, 1.16, 1.04);
    if (mat.name === "Leather_Jacket") mat.color.setRGB(0.84, 0.97, 1.06);
  });
  body.scale.set(kabir ? 1.17 : 1.05, 1, kabir ? 1.12 : 1.035);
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
