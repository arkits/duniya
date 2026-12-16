import * as T from "three";
import { CHOWPATTY } from "../world/sites.ts";
import { patchShader } from "./patch-shader.ts";
import { siteGLSL } from "./site-glsl.ts";

// Half-metre samples along the lit part of the beach, on its own axes. The direction in RGB
// is the first moment of the incoming light divided by total energy (A).
// Keeping its length lets opposite lamps cancel without losing their fill.
const left = -37,
  start = 12,
  width = 48,
  depth = 454;
export function marketLight(
  lights: readonly number[][],
  night: { value: number },
) {
  const data = new Uint8Array(width * depth * 4);
  for (let j = 0; j < depth; j++) {
    const z = start + (j + 0.5) * 0.5;
    const local = lights.filter((l) => Math.abs(l[2] - z) < l[3]);
    for (let i = 0; i < width; i++) {
      const x = left + (i + 0.5) * 0.5;
      let dx = 0,
        dy = 0,
        dz = 0,
        sum = 0;
      for (const [lx, ly, lz, r] of local) {
        const u = lx - x,
          v = ly - 1.32,
          w = lz - z;
        const d2 = u * u + v * v + w * w;
        if (d2 >= r * r) continue;
        const falloff = 1 - d2 / (r * r);
        const strength = (falloff * falloff * (r * r * 0.14)) / (d2 + 1);
        const weight = strength / Math.sqrt(d2 + 0.01);
        dx += weight * u;
        dy += weight * v;
        dz += weight * w;
        sum += strength;
      }
      const k = (j * width + i) * 4;
      const scale = 127 / Math.max(sum, 0.001);
      data[k] = Math.round(128 + dx * scale);
      data[k + 1] = Math.round(128 + dy * scale);
      data[k + 2] = Math.round(128 + dz * scale);
      data[k + 3] = Math.round(255 * (1 - Math.exp(-sum)));
    }
  }
  const map = new T.DataTexture(data, width, depth);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return { marketIrradiance: { value: map }, marketNight: night };
}

// Unlike the four real point lights, the baked fill stays with its source
// as the camera moves. Use the final surface normal, including cloth folds.
export function lightMarketVisitor(
  shader: T.WebGLProgramParametersWithUniforms,
  light: ReturnType<typeof marketLight>,
) {
  Object.assign(shader.uniforms, light);
  shader.fragmentShader =
    `uniform sampler2D marketIrradiance;\nuniform float marketNight;\n${siteGLSL(CHOWPATTY)}\n` +
    patchShader(shader.fragmentShader, [
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
    {
      vec3 p=toSite(cameraPosition-vViewPosition*mat3(viewMatrix));
      vec2 uv=(p.xz-vec2(${left}.,${start}.))/vec2(${width / 2}.,${depth / 2}.);
      if(marketNight>0. && min(uv.x,uv.y)>0. && max(uv.x,uv.y)<1.){
        vec4 probe=texture2D(marketIrradiance,uv,0.);
        vec3 incoming=(probe.rgb*255.-128.)/127.;
        vec3 N=siteDir(inverseTransformDirection(normal,viewMatrix));
        float key=max(dot(N,incoming),0.);
        vec2 edge=min(uv,1.-uv)*vec2(${width / 2}.,${depth / 2}.);
        float glow=marketNight*probe.a*smoothstep(0.,1.,min(edge.x,edge.y));
        glow*=smoothstep(-.25,.83,p.y)*(1.-smoothstep(2.2,3.,p.y));
        vec3 amber=vec3(1.,.59,.29)*glow;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*amber*(.24+.98*key+.12*max(-N.y,0.));
        float grazing=1.-abs(dot(normal,normalize(vViewPosition)));
        reflectedLight.indirectSpecular+=amber*.084*key*grazing*grazing;
      }
    }`,
    ]);
}
