import * as T from "three";
import { shadeFabric } from "./fabric.js";

// The skin and corneas share one material, including the eyelid morphs.
// The 144 px iris tile has the same UVs on both heads (kabir/anatomy.py).
function skin(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <lights_physical_pars_fragment>",
      `
      #include <lights_physical_pars_fragment>
      float tissue;
      void lightSkin(IncidentLight light, vec3 p, vec3 n, vec3 v, vec3 coat,
          PhysicalMaterial surface, inout ReflectedLight result) {
        RE_Direct_Physical(light, p, n, v, coat, surface, result);
        // Wrap red light farther across the terminator than blue light.
        // Use the shadowed irradiance, preserving occlusion under the jaw.
        float cosine = dot(n, light.direction);
        vec3 width = vec3(.31,.16,.09);
        vec3 wrapped = max(vec3(0.), cosine + width) / ((1. + width) * (1. + width));
        result.directDiffuse += (wrapped - saturate(cosine)) * tissue *
          light.color * BRDF_Lambert(surface.diffuseColor);
      }
      #undef RE_Direct
      #define RE_Direct lightSkin
    `,
    )
    .replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
      vec2 atlas = vMapUv * vec2(2048.,1536.);
      vec2 eye = atlas - vec2(1404.,830.);
      float cornea = 1. - step(72.,max(abs(eye.x),abs(eye.y)));
      float pigment = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      tissue = (1. - cornea) * smoothstep(.02,.095,pigment);
      vec3 complexion = mix(diffuseColor.rgb, vec3(pigment), .24);
      diffuseColor.rgb = mix(diffuseColor.rgb * .81,
        complexion * vec3(.79,.80,.88), 1. - cornea);
      // The brow occludes the upper sclera and iris. The lower rim still
      // catches the sky as the character turns.
      diffuseColor.rgb *= 1. - cornea * .37 * (1. - smoothstep(-7.,6.,eye.y));
    `,
    )
    .replace(
      "#include <roughnessmap_fragment>",
      `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(.78 - .22 * tissue, .29, cornea);
    `,
    )
    .replace(
      "#include <lights_physical_fragment>",
      `
      #include <lights_physical_fragment>
      material.specularColor *= mix(.53, .43, cornea);
    `,
    )
    .replace(
      "#include <lights_fragment_end>",
      `
      #include <lights_fragment_end>
      // The lids shade the clear cornea. Limit glints from the sun so
      // their footprint never washes out the painted pupil.
      vec3 glint = reflectedLight.directSpecular;
      reflectedLight.directSpecular = glint / (1. + cornea * glint * 4.);
    `,
    );
}

function strands(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace(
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
        float grain = saturate(surface.diffuseColor.r * 35.);
        float offset = (.08 + .09 * grain) * saturate(dot(n,halfway));
        float primary = pow(saturate(1. - (h - offset)*(h - offset)), 48.);
        float secondary = pow(saturate(1. - (h + offset)*(h + offset)), 12.);
        result.directSpecular += light.color * saturate(.20 + dot(light.direction,n)) *
          (primary * (.002 + .019 * grain) + secondary * .18 * surface.diffuseColor);
      }
      #undef RE_Direct
      #define RE_Direct lightHair
    `,
    )
    .replace(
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
      vec2 fineUV = vec2(596. + 236. * fract(uvPx.x / 63.),uvPx.y) / texels;
      vec3 fine = textureGrad(map,fineUV,dFdx(vMapUv)*vec2(3.75,1.),dFdy(vMapUv)*vec2(3.75,1.)).rgb;
      diffuseColor.rgb *= mix(grain * .63 + fine * .37,vec3(.009,.008,.007),fade);
    `,
    )
    .replace(
      "#include <lights_physical_fragment>",
      `
      #include <lights_physical_fragment>
      material.specularColor *= .51;
    `,
    );
}

function clothes(shader) {
  shadeFabric(shader, "vMapUv * vec2(6.,4.5)", "1.");
}

// A soft contact shadow under the leather is less than a shadow texel
// wide in chase view. Work in the sling's bind pose so it follows the
// torso under animation. Mira wears the mirrored, fitted pattern.
function jacket(shader) {
  clothes(shader);
  shader.vertexShader =
    "varying vec3 jacketRest;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\njacketRest = position;",
    );
  shader.fragmentShader =
    "varying vec3 jacketRest;\n" +
    shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      #include <map_fragment>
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
    );
}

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
        if (!mat.name.endsWith("_Leather")) {
          mat.onBeforeCompile = clothes;
          if (mat.name.endsWith("_Cloth")) {
            mat.onBeforeCompile = jacket;
            if (kabir) mat.color.setRGB(0.69, 0.77, 0.89);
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
