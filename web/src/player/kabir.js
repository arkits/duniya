// The walking and motorcycle rigs share bind geometry. Fit it once, before
// skinning, so straps and sleeves stay registered through every pose.
import { BufferAttribute, MathUtils } from "three";

const fitted = new WeakSet();
const { smoothstep: ramp, clamp } = MathUtils;

function shape(mesh) {
  const g = mesh.geometry;
  if (fitted.has(g)) return;
  const { position: p, normal: n, uv } = g.attributes;
  const name = mesh.material.name;
  const hair = name === "Kabir_Hair" ? p.array.slice() : null;
  const blink =
    hair || name === "Kabir_Skin"
      ? new BufferAttribute(new Float32Array(p.count * 3), 3)
      : null;
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      r = Math.abs(x);
    const u = uv.getX(i),
      v = uv.getY(i);
    const crown = ramp(y, 1.676, 1.79);
    if (hair && v < 0.94) {
      // Each hair card has six vertex pairs, ordered from root to tip.
      const tip = (0.92 - v) / 0.9;
      const lift = Math.sin(Math.floor(i / 12) * 47.79) * 0.0037 * tip;
      const nx = 1.24 * x,
        ny = 0.89 * (y - 1.657),
        nz = z - 0.012;
      const len = Math.hypot(nx, ny, nz);
      n.setXYZ(i, nx / len, ny / len, nz / len);
      const other = (i ^ 1) * 3;
      const taper = 0.065 + 0.19 * tip * tip;
      p.setXYZ(
        i,
        x * (1 - 0.058 * ramp(y, 1.643, 1.72)) +
          (hair[other] - x) * taper +
          (nx * lift) / len -
          0.006 * crown,
        y +
          (hair[other + 1] - y) * taper +
          (ny * lift) / len -
          0.026 * crown +
          0.004 * Math.sin(x * 67) * crown,
        z + (hair[other + 2] - z) * taper + (nz * lift) / len,
      );
      continue;
    }
    let eyelid = 0;
    if (blink && y > 1.63 && y < 1.66 && z > 0.076) {
      // Web GLB eye centres in metres, measured before skinning. The lash
      // vertices live on the hair atlas. Exclude the separate cornea UVs.
      if (!hair && ((u > 0.715 && v < 0.34) || v > 0.8)) continue;
      const across = (r - 0.028) / 0.013;
      const h = y - 1.646;
      const weight =
        (1 - ramp(Math.abs(across), 0.57, 1.06)) *
        (1 - ramp(Math.abs(h), 0.0066, 0.012)) *
        ramp(z, 0.079, 0.087);
      // Relax the upper lid over the iris, reserving the rest of the
      // travel for a full blink. Lashes and skin move together.
      const seal = clamp(-0.0017 - 0.0004 * across - h, -0.008, 0.005) * weight;
      eyelid = 0.205 * seal;
      blink.setXYZ(i, 0, seal - eyelid, 0.002 * weight);
    }
    if (blink && y > 1.5) {
      // Taper the jaw below the cheekbones, shorten the projecting chin
      // and lower the brows without moving the eyeballs.
      const front = ramp(z, 0.016, 0.078);
      const chin = front * ramp(y, 1.5, 1.528) * (1 - ramp(y, 1.533, 1.584));
      const jaw =
        ramp(z, -0.012, 0.061) *
        ramp(y, 1.505, 1.54) *
        (1 - ramp(y, 1.54, 1.597));
      const cheek =
        ramp(r, 0.02, 0.053) *
        ramp(y, 1.565, 1.616) *
        (1 - ramp(y, 1.616, 1.64)) *
        front;
      const brow =
        front *
        ramp(y, 1.65, 1.662) *
        (1 - ramp(y, 1.662, 1.68)) *
        (1 - ramp(r, 0.04, 0.06));
      p.setXYZ(
        i,
        x * (1 - 0.125 * jaw + 0.04 * cheek - 0.029 * crown),
        y + chin * (0.008 + r * 0.085) + eyelid - 0.0032 * brow - 0.021 * crown,
        z - 0.011 * chin + 0.003 * cheek + 0.002 * brow,
      );
      continue;
    }
    if (hair) continue;
    // Keep the folded collar in front of the tee and under the sling.
    // The collar and tee occupy separate islands on the cloth atlas.
    const collar =
      name === "Kabir_Cloth" &&
      y > 1.38 &&
      u >= 0.666 &&
      v >= 0.29 &&
      v <= 0.54 &&
      r < 0.21
        ? ramp(z, -0.075, 0.041)
        : 0;
    const neckline =
      name === "Kabir_Cloth" && u >= 0.666 && v < 0.29
        ? ramp(y, 1.37, 1.425) * ramp(z, 0, 0.045) * (1 - ramp(r, 0.032, 0.067))
        : 0;
    const strap =
      name === "Kabir_Leather" && x > 0 && r < 0.22
        ? ramp(y, 1.32, 1.39) *
          (1 - ramp(y, 1.418, 1.49)) *
          ramp(z, 0.014, 0.065)
        : 0;
    const chest =
      ramp(y, 1.01, 1.36) *
      (1 - ramp(y, 1.42, 1.53)) *
      (1 - ramp(r, 0.164, 0.265));
    const sleeve =
      ramp(r, 0.17, 0.246) *
      (1 - ramp(r, 0.56, 0.668)) *
      (0.078 + 0.071 * ramp(r, 0.49, 0.56));
    const thigh =
      name === "Kabir_Denim"
        ? ramp(y, 0.39, 0.69) * (1 - ramp(y, 0.79, 0.98))
        : 0;
    const pouch =
      name === "Kabir_Leather" && y > 0.84 && r < 0.24
        ? ramp(-z, 0.008, 0.075) * (1 - ramp(y, 1.2, 1.38))
        : 0;
    p.setXYZ(
      i,
      x * (1 + 0.081 * chest - 0.217 * collar) +
        (x - Math.sign(x) * 0.081) * 0.068 * thigh,
      y +
        (y - 1.402) * sleeve +
        0.061 * pouch +
        0.014 * collar +
        0.011 * neckline,
      z * (1 + 0.069 * chest + 0.058 * thigh) +
        (z + 0.047) * sleeve -
        0.009 * pouch +
        0.016 * collar +
        0.001 * neckline +
        0.024 * strap,
    );
  }
  if (blink) {
    blink.name = "blink";
    g.morphTargetsRelative = true;
    g.morphAttributes.position = [blink];
  }
  p.needsUpdate = n.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  fitted.add(g);
}

// As in the Unreal pawn, a quick close and a slower release, with a double
// blink. Morph weights belong to each mesh, even when geometry is shared.
export function createBlink(body) {
  const lids = [];
  body.traverse((mesh) => {
    const index = mesh.morphTargetDictionary?.blink;
    if (index != null) lids.push([mesh.morphTargetInfluences, index]);
  });
  const starts = [2.16, 6.24, 6.58, 10.43, 13.89];
  return (seconds) => {
    let blink = 0;
    for (const t of starts) {
      const phase = (seconds % 15.3) - t;
      blink += ramp(phase, 0, 0.074) * (1 - ramp(phase, 0.101, 0.227));
    }
    for (const [weights, index] of lids) weights[index] = blink;
  };
}

// Work in the unposed mesh so freckles, stubble, fabric and catchlights
// stay on the character. Keep the baked normals and metallic hardware.
const skin = /* glsl */ `
  vec3 p = bindPoint * 100.;
  float x = abs(p.x);
  float h = p.y;
  vec2 uv = vMapUv;
  bool eye = h > 163.4 && h < 165.8 && p.z > 7. && x < 4.1
          && ((uv.x > .715 && uv.y < .34) || uv.y > .80);
  vec2 q = uv * vec2(1640.,1800.);
  vec2 pixel = fwidth(q);
  float fade = 1. - smoothstep(.55,3.5,max(pixel.x,pixel.y));
  vec3 seed = fract(floor(q).xyx * vec3(.1031,.103,.0973));
  seed += dot(seed, seed.yzx + 33.33);
  float grain = (fract((seed.x + seed.y) * seed.z) - .5) * fade;
  vec3 base = diffuseColor.rgb;
  float face = smoothstep(148.,154.,h) * smoothstep(1.,6.,p.z);
  float lip = face * (1.-smoothstep(.72,1.12,length(vec2(x*.42,(h-158.4)*1.40))));
  float jaw = smoothstep(152.,154.,h)*(1.-smoothstep(157.,160.,h-.62*x))*(1.-smoothstep(6.,7.7,x));
  float moustache = (1.-smoothstep(2.02,2.82,x))*smoothstep(158.8,159.32,h+.21*x)*(1.-smoothstep(160.05,160.69,h+.43*x));
  float tuft = 1.-smoothstep(.58,1.15,length(vec2(x*.87,(h-157.14)*2.)));
  float beard = face * max(jaw,max(tuft,moustache)) * (1.-lip);
  float cheeks = face*smoothstep(1.7,3.5,x)*(1.-smoothstep(5.7,7.,x))*(1.-smoothstep(160.,163.,h));
  vec3 soft = texture2D(map,uv,3.45).rgb;
  base = mix(base,soft,cheeks*.45+.13*beard);
  base = mix(base,vec3(.31,.135,.084),cheeks*.30);
  // Irregularly spaced bristles follow the upward sweep of the moustache.
  vec2 st = vec2((x+.23*h)*21.,h*8.);
  float fleck = fract(sin(dot(floor(st),vec2(19.731,43.21)))*1331.31);
  float bristle = mix(.53,fleck,1.-smoothstep(.46,1.47,fwidth(st.x)));
  float growth = min(1.,face*(.49*moustache+.42*tuft+.06*jaw)+.21*beard);
  base = mix(base,vec3(.012,.008,.006),clamp(growth*(.94+.68*(bristle-.5)),0.,.93));
  vec2 flushPos = vec2((h-162.6)*.57,(x-4.)*.44);
  float flush = exp(-dot(flushPos,flushPos))*face;
  float shine = face * (1.-smoothstep(1.,2.6,x)) * smoothstep(161.,163.5,h);
  // Shade the crease immediately below the lids and the lower lip.
  float underEye = length(vec2((x-2.8)*.68,(h-163.78)*2.8));
  float underLip = length(vec2(x*.8,(h-157.35)*2.7));
  base *= 1.-face*(.18*exp(-underEye*underEye)+.23*exp(-underLip*underLip));
  base *= vec3(.77,.79,.82) * (1.+.15*grain);
  base *= mix(vec3(1.),vec3(1.11,.89,.86),flush+.6*lip);
  base *= 1.-beard*(.115+.28*grain);
  roughnessFactor = clamp(.63+.09*beard-.08*shine-.08*lip+.08*grain,.39,.79);
  if (eye) {
    vec2 iris = vec2(p.x-sign(p.x)*2.795, h-164.63)/.563;
    float radius = length(iris);
    float rays = .5+.5*sin(41.*atan(iris.y,iris.x)+11.*radius);
    vec3 brown = vec3(.127,.064,.026)*(.62+.58*rays)*(1.-.75*smoothstep(.68,1.,radius));
    brown = mix(vec3(.004,.0025,.002),brown,smoothstep(.34,.46,radius));
    base = mix(brown,diffuseColor.rgb*vec3(.59,.63,.66),smoothstep(.87,1.04,radius));
    vec2 glint = iris - vec2(.27,.28);
    float sky = exp(-dot(glint,glint)*79.)+.13*exp(-dot(glint,glint)*9.);
    totalEmissiveRadiance += .08*base + vec3(.72,.82,.96)*sky*.69;
    roughnessFactor = .36;
  }
  diffuseColor.rgb = base;
`;

const jacket = /* glsl */ `
  vec3 p = bindPoint;
  float front = smoothstep(.014,.056,p.z);
  float arm = smoothstep(.18,.236,abs(p.x));
  vec2 backUV = vec2(.5+p.x*2.38,(p.y-.964)*1.91);
  vec2 chestUV = vec2(.5+p.x*2.52,(p.y-.955)*1.85);
  vec2 sleeveUV = vec2(.5+p.z*3.4,1.3-abs(p.x)*2.25);
  vec3 weave = mix(texture2D(detailFabric, mix(backUV,chestUV,front)).rgb,
                   texture2D(detailFabric,sleeveUV).rgb,arm);
  vec3 cloth = diffuseColor.rgb;
  float wash = sqrt(clamp(10.*cloth.g,.25,2.15));
  // Retain the twill folds, wash out the blue dye and bring back the
  // olive canvas and faded graphic on the original character sheet.
  float shade = dot(weave,vec3(.26,.53,.21))*wash;
  vec3 canvas = vec3(1.30,1.49,1.43)*shade*(1.+.25*smoothstep(1.23,1.48,p.y));
  canvas = mix(canvas,cloth*vec3(.87,1.01,1.28),.34);
  float tee = step(.666,vMapUv.x)*step(vMapUv.y,.29);
  float worn = clamp(0.65+10.*weave.g,.72,1.65);
  vec3 cotton = cloth*vec3(.23,.35,.49)*worn;
  float rib = smoothstep(1.399,1.415,p.y-abs(p.x)*.21);
  cotton *= 1.-rib*(.42+.09*sin(p.x*1800.));
  diffuseColor.rgb = mix(mix(canvas,cotton,tee),cloth,metalnessFactor);
  roughnessFactor = mix(clamp(.86-.65*weave.g,.56,.88),roughnessFactor,metalnessFactor);
`;

const leather = /* glsl */ `
  vec3 p = bindPoint;
  vec3 grain = texture2D(detailFabric,vec2(p.x+.37*p.z,p.y)*3.5).rgb;
  float strap = smoothstep(.78,.87,p.y)*(1.-smoothstep(.24,.32,abs(p.x)));
  float toe = (1.-smoothstep(.018,.16,p.y))*smoothstep(.047,.128,p.z);
  diffuseColor.rgb = mix(diffuseColor.rgb,grain*vec3(.94,1.12,1.23),.38*strap);
  diffuseColor.rgb += toe * vec3(.034,.024,.017);
  roughnessFactor = mix(clamp(.5+.19*toe-1.1*grain.g,.24,.66),roughnessFactor,metalnessFactor);
`;

export function fitKabir(mesh, twill, hide) {
  shape(mesh);
  if (mesh.geometry.morphAttributes.position) mesh.updateMorphTargets();
  const mat = mesh.material;
  const fragment = {
    Kabir_Skin: skin,
    Kabir_Cloth: jacket,
    Kabir_Leather: leather,
  }[mat.name];
  if (mat.name === "Kabir_Hair") {
    mat.color.setRGB(0.42, 0.5, 0.57);
    mat.alphaTest = 0.31;
    mat.roughness = 0.78;
    mat.customProgramCacheKey = () => mat.name;
    mat.onBeforeCompile = (shader) => {
      // Both sides of a card carry the same smooth scalp normal. A
      // flipped backface normal would catch the sun through the skull.
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          float strand = sin(vMapUv.x * 488. + sin(8. * vMapUv.y));
          float fade = 1. - smoothstep(.002,.014,fwidth(vMapUv.x));
          diffuseColor.rgb *= 1. + .43 * strand * fade;`,
        )
        .replace(
          "#include <normal_fragment_begin>",
          "#include <normal_fragment_begin>\n normal *= faceDirection;",
        )
        .replace(
          "#include <lights_fragment_end>",
          "#include <lights_fragment_end>\n reflectedLight.directSpecular *= 0.35; reflectedLight.indirectSpecular *= 0.35;",
        );
    };
    return;
  }
  if (!fragment) return;
  mat.normalScale.setScalar(mat.name === "Kabir_Cloth" ? 1.35 : 1.1);
  mat.customProgramCacheKey = () => mat.name;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.detailFabric = {
      value: mat.name === "Kabir_Cloth" ? twill : hide,
    };
    shader.vertexShader =
      "varying vec3 bindPoint;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n bindPoint = position;",
      );
    shader.fragmentShader =
      "varying vec3 bindPoint; uniform sampler2D detailFabric;\n" +
      shader.fragmentShader.replace(
        "#include <metalnessmap_fragment>",
        "#include <metalnessmap_fragment>\n" + fragment,
      );
    if (mat.name === "Kabir_Skin") {
      // The sky fills the entire cornea at portrait zoom. Keep the small
      // directional catchlight above and suppress that broad reflection.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
          if (eye) {
            reflectedLight.indirectSpecular *= .045;
            reflectedLight.directSpecular *= .18;
          }`,
      );
    }
  };
}
