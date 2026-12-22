import * as T from "three";
import { patchShader } from "../render/patch-shader.ts";

// A small tile shared by the two player atlases, commuter jackets and
// instanced clothing. The long ridges follow the tension across folded
// panels. Finer diagonal ribs and thread variation disappear in the mips.
function makeTwill() {
  const size = 256;
  const height = new Float32Array(size * size);
  const data = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number) => (x & 255) + (y & 255) * size;
  let seed = 9631;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 40; i++) {
    const cx = Math.floor(random() * size),
      cy = Math.floor(random() * size);
    const angle = (random() - 0.5) * 1.1 + (i % 4 ? 0 : Math.PI / 2);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const length = 24 + random() * 60,
      width = 2 + random() * 5;
    const bend = (random() - 0.5) * 20;
    const reach = Math.ceil(length + width);
    for (let y = -reach; y <= reach; y++) {
      for (let x = -reach; x <= reach; x++) {
        const u = (x * c + y * s) / length;
        if (Math.abs(u) > 1) continue;
        const d = (y * c - x * s - bend * u * u) / width;
        if (Math.abs(d) > 3) continue;
        height[at(cx + x, cy + y)] +=
          (1 - u * u) ** 2 *
          (0.55 * Math.exp(-((d - 1.1) ** 2)) - Math.exp(-d * d));
      }
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = at(x, y) * 4;
      const rib = Math.sin(((x + 2 * y) * Math.PI) / 4);
      const grain = random() - 0.5;
      data[i] =
        128 + 72 * (height[at(x - 1, y)] - height[at(x + 1, y)]) + 10 * rib;
      data[i + 1] =
        128 + 72 * (height[at(x, y - 1)] - height[at(x, y + 1)]) + 16 * rib;
      data[i + 2] = 128 + 40 * height[i / 4] + 8 * rib + 23 * grain;
      data[i + 3] = 128 + 66 * grain + 24 * rib;
    }
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

let twill;
// Derive the frame from the deformed surface so the same relief follows
// skeletal animation, morph targets and mirrored/rotated pattern pieces.
export function shadeFabric(
  shader: T.WebGLProgramParametersWithUniforms,
  uv: string,
  mask: string,
  // How deep the folds of the hanging cloth are. Unlike the weave, these are
  // wide enough to see across a street.
  drape = 0,
) {
  shader.uniforms.fabricRelief = { value: (twill ??= makeTwill()) };
  shader.fragmentShader =
    "uniform sampler2D fabricRelief;\n" +
    patchShader(
      shader.fragmentShader,
      [
        "#include <normal_fragment_maps>",
        `
        #include <normal_fragment_maps>
        vec2 clothUV = ${uv};
        float fibres = (${mask}) * (1. - smoothstep(7., 19., length(vViewPosition)));
        vec4 weaveSample = texture2D(fabricRelief, clothUV) - 128./255.;
        vec3 X = -dFdx(vViewPosition), Y = -dFdy(vViewPosition);
        vec2 U = dFdx(clothUV), V = dFdy(clothUV);
        vec3 tx = cross(Y, normal), ty = cross(normal, X);
        vec3 warp = tx * U.x + ty * V.x;
        vec3 weft = tx * U.y + ty * V.y;
        float scaleT = inversesqrt(max(1.e-20, max(dot(warp,warp), dot(weft,weft))));
        normal = normalize(normal + faceDirection * fibres * scaleT *
          (warp * weaveSample.x + weft * weaveSample.y));
        diffuseColor.rgb *= 1. + fibres * weaveSample.b;
        ${
          drape
            ? `
        float hang = (${mask}) * (1. - smoothstep(28., 60., length(vViewPosition)));
        // Stretched downwards, the way cloth falls.
        vec4 folds = texture2D(fabricRelief, clothUV * vec2(.34,.17) + .31) - 128./255.;
        normal = normalize(normal + faceDirection * hang * scaleT * ${drape.toFixed(2)} *
          (warp * folds.x + weft * folds.y * .5));
        diffuseColor.rgb *= 1. + hang * ${(drape * 0.8).toFixed(2)} * clamp(folds.b, -.4, .25);`
            : ""
        }
        roughnessFactor = clamp(roughnessFactor + fibres * weaveSample.a * .38, .24, 1.);
      `,
      ],
      [
        "#include <opaque_fragment>",
        `
        float nap = 1. - saturate(dot(normal, geometryViewDir));
        outgoingLight += fibres * nap * nap * .28 *
          (reflectedLight.indirectDiffuse + reflectedLight.directDiffuse);
        #include <opaque_fragment>
      `,
      ],
    );
}
