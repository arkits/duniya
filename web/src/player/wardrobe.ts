import * as T from "three";
import { shadeFabric } from "./fabric.ts";
import { skin } from "./skin.ts";
import { patchShader } from "../render/patch-shader.ts";

function strands(shader: T.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = patchShader(
    shader.fragmentShader,
    [
      "#include <lights_physical_pars_fragment>",
      `
      #include <lights_physical_pars_fragment>
      void lightHair(IncidentLight light, vec3 p, vec3 n, vec3 v, vec3 coat,
          PhysicalMaterial surface, inout ReflectedLight result) {
        RE_Direct_Physical(light, p, n, v, coat, surface, result);
        // Offset the narrow cuticle glint from the broad, warm reflection
        // inside the fibre. V follows growth even when the braid swings.
        vec3 halfway = normalize(light.direction + v);
        float h = dot(normalize(vBitangent),halfway);
        float grain = saturate(surface.diffuseColor.r * 25.);
        float offset = (.08 + .09 * grain) * saturate(dot(n,halfway));
        float primary = pow(saturate(1. - (h - offset)*(h - offset)), 38.);
        float secondary = pow(saturate(1. - (h + offset)*(h + offset)), 10.);
        result.directSpecular += light.color * saturate(.20 + dot(light.direction,n)) *
          (primary * (.001 + .016 * grain) + secondary * .13 * surface.diffuseColor);
        // Backlit flyaways transmit a little warm light around the silhouette.
        float rim = 1. - saturate(dot(n,v));
        float back = saturate(-dot(light.direction,v));
        result.directDiffuse += light.color * vec3(.056,.033,.016) * back * back *
          rim * rim * saturate(.42 + dot(n,light.direction)) * (.3 + grain);
      }
      #undef RE_Direct
      #define RE_Direct lightHair
    `,
    ],
    [
      "#include <map_fragment>",
      `
      // Limit grazing UVs to the opaque groom tile. Blend to its mean
      // before the coarse mips can pick up neighbouring atlas islands.
      vec2 texels = vec2(textureSize(map,0));
      vec2 uvPx = vMapUv * texels;
      vec2 hairUV = clamp(uvPx,vec2(592.,1004.),vec2(840.,1252.)) / texels;
      vec2 footprint = fwidth(uvPx);
      float fade = smoothstep(3.,14.,max(footprint.x,footprint.y));
      vec3 grain = texture2D(map,hairUV).rgb;
      // The last 64 columns hold the paler loose fibres. Keep them out of
      // the fine grain pass so they don't stripe the crown at each repeat.
      vec2 fineUV = vec2(596. + 176. * fract(uvPx.x / 44.),uvPx.y) / texels;
      vec3 fine = textureGrad(map,fineUV,dFdx(vMapUv)*vec2(4.,1.),dFdy(vMapUv)*vec2(4.,1.)).rgb;
      float loose = step(780.,uvPx.x);
      vec3 mean = vec3(.009,.008,.007) + loose * vec3(.021,.018,.016);
      diffuseColor.rgb *= mix(mix(grain,fine,.31 - .19 * loose),mean,fade);
    `,
    ],
    [
      "#include <lights_physical_fragment>",
      `
      #include <lights_physical_fragment>
      material.specularColor *= .51;
    `,
    ],
  );
}

function clothes(shader: T.WebGLProgramParametersWithUniforms) {
  shadeFabric(shader, "vMapUv * vec2(6.,4.5)", "1.");
  // The raised fibres catch a broad highlight along the folds facing the
  // light. Use the shadowed light colour so this fades under awnings.
  shader.fragmentShader = patchShader(shader.fragmentShader, [
    "#include <lights_physical_pars_fragment>",
    `
    #include <lights_physical_pars_fragment>
    void lightTwill(IncidentLight light, vec3 p, vec3 n, vec3 v, vec3 coat,
        PhysicalMaterial surface, inout ReflectedLight result) {
      RE_Direct_Physical(light, p, n, v, coat, surface, result);
      float grazing = 1. - saturate(dot(n,v));
      float fuzz = grazing * grazing * saturate(dot(n,light.direction) + .19);
      result.directSpecular += light.color * fuzz * surface.roughness *
        (.038 + .14 * surface.diffuseColor);
    }
    #undef RE_Direct
    #define RE_Direct lightTwill
    `,
  ]);
}

function leather(shader: T.WebGLProgramParametersWithUniforms) {
  // The slider, snaps and zip pull share the brass swatch. Polished
  // edges reflect more sharply than the creases in the hide.
  shader.fragmentShader = patchShader(shader.fragmentShader, [
    "#include <lights_physical_fragment>",
    `
    vec2 px = vMapUv * vec2(2048.,1536.);
    vec2 snap = abs(px - vec2(886.,1020.));
    float brass = 1. - step(21.,max(snap.x,snap.y));
    float wear = smoothstep(.032,.19,diffuseColor.g);
    roughnessFactor = mix(.74 - .29 * wear, .32, brass);
    metalnessFactor = .68 * brass;
    #include <lights_physical_fragment>
    `,
  ]);
}

// A soft contact shadow under the leather is less than a shadow texel
// wide in chase view. Work in the sling's bind pose so it follows the
// torso under animation. Mira wears the mirrored, fitted pattern.
function jacket(shader: T.WebGLProgramParametersWithUniforms) {
  clothes(shader);
  shader.vertexShader =
    "varying vec3 jacketRest;\n" +
    patchShader(shader.vertexShader, [
      "#include <begin_vertex>",
      "#include <begin_vertex>\njacketRest = position;",
    ]);
  shader.fragmentShader =
    "varying vec3 jacketRest;\n" +
    patchShader(shader.fragmentShader, [
      "#include <map_fragment>",
      `
      #include <map_fragment>
      // The bleached patches between the seams are painted on, and from
      // behind they read as marbling. Even them out against their
      // surroundings, which leaves the weave, the seams and the creases.
      const vec3 grey = vec3(.2126,.7152,.0722);
      float patch_ = dot(textureLod(map,vMapUv,4.6).rgb,grey);
      float around = dot(textureLod(map,vMapUv,6.6).rgb,grey);
      diffuseColor.rgb *= pow(clamp((around+.004)/(patch_+.004),.5,1.5),.8);
      vec3 p = jacketRest;
      #ifdef FITTED_JACKET
        p /= .97;
        p.x /= -(.858 - .162 * exp(-pow(abs(p.y-1.11)/.128,2.)));
        p.y -= .009;
      #endif
      float strap = abs(p.x - .78 * (p.y - 1.304));
      if (p.z < 0.) strap = abs(p.x - .31 * (p.y - 1.05));
      float occlusion = (1. - smoothstep(.016,.052,strap)) *
        smoothstep(p.z < 0. ? 1.2 : 1.04, p.z < 0. ? 1.25 : 1.09,p.y);
      if (p.z < -.04) {
        vec2 bag = mat2(-.842,.54,-.54,-.842) * (p.xy - vec2(-.041,1.161));
        float edge = length(max(abs(bag) - vec2(.091,.039),0.));
        occlusion = max(occlusion,1. - smoothstep(.027,.084,edge));
      }
      diffuseColor.rgb *= 1. - .46 * occlusion;
    `,
    ]);
}

export function dressPlayer(body: T.Object3D) {
  let kabir = false;
  body.traverse((o) => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 8;
    if (mat.normalMap) mat.normalMap.anisotropy = 4;
    if (/^(Kabir|Mira)_/.test(mat.name)) {
      kabir = mat.name.startsWith("Kabir_");
      mat.side = T.DoubleSide;
      if (mat.name.endsWith("_Skin")) mat.onBeforeCompile = skin;
      else if (mat.name.endsWith("_Strands")) {
        mat.side = T.FrontSide;
        // Follow the V axis of the UVs along each lock. Interpolating the
        // skinned tangent removes faceted bands at the rings of a curl.
        if (!o.geometry.attributes.tangent) o.geometry.computeTangents();
        mat.defines.USE_TANGENT = "";
        mat.onBeforeCompile = strands;
      }
      // Follow the authored seams and weave through every pose.
      if (/_(Cloth|Denim|Leather)$/.test(mat.name)) {
        mat.bumpMap = mat.map;
        mat.bumpScale = mat.name.endsWith("_Leather") ? 0.045 : 0.07;
        if (mat.name.endsWith("_Leather")) mat.onBeforeCompile = leather;
        else {
          mat.onBeforeCompile = clothes;
          if (mat.name.endsWith("_Cloth")) {
            mat.onBeforeCompile = jacket;
            if (kabir) mat.color.setRGB(0.46, 0.51, 0.62);
            else {
              mat.defines.FITTED_JACKET = "";
              mat.color.setRGB(0.76, 0.83, 0.97);
            }
          }
        }
      }
    }
  });
  return kabir ? "Kabir" : "Mira";
}

// Sample the lowest bind-pose vertex in each 2 cm cell of the boots. This
// retains the edge and toe profiles without skinning a whole shoe twice.
export function createSoleProbe(root: T.Group) {
  const boots: { mesh: T.Object3D; indices: number[] }[] = [];
  const point = new T.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const p = mesh.geometry.attributes.position;
    const cells = new Map<number, number>();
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
        (mesh as T.Mesh)
          .getVertexPosition(i, point)
          .applyMatrix4(mesh.matrixWorld);
        y = Math.min(y, point.y);
      }
    return y - root.matrixWorld.elements[13];
  };
}
