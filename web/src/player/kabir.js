// The walking and motorcycle rigs share bind geometry. Fit it once, before
// skinning, so straps and sleeves stay registered through every pose.
import { BufferAttribute, MathUtils } from "three";
import { sweptHair } from "./hair.js";
const fitted = new WeakSet();
const { smoothstep: ramp, clamp } = MathUtils;

function shape(mesh) {
  if (mesh.material.name === "Kabir_Hair")
    mesh.geometry = sweptHair(mesh.geometry);
  const g = mesh.geometry;
  if (fitted.has(g)) return;
  const { position: p, normal: n, uv } = g.attributes;
  const name = mesh.material.name;
  const hair = name === "Kabir_Hair";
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
    if (hair && v < 0) continue;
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
      eyelid = 0.215 * seal;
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
      const nose =
        front *
        (1 - ramp(r, 0.009, 0.023)) *
        ramp(y, 1.596, 1.61) *
        (1 - ramp(y, 1.618, 1.64));
      const neck = (1 - ramp(y, 1.5, 1.552)) * (1 - ramp(z, 0.012, 0.072));
      p.setXYZ(
        i,
        x *
          (1 -
            0.093 * jaw -
            0.026 * cheek -
            0.029 * crown -
            0.065 * nose -
            0.113 * neck),
        y + chin * (0.004 + r * 0.05) + eyelid - 0.0015 * brow - 0.021 * crown,
        z -
          0.007 * chin -
          0.0012 * nose +
          0.001 * cheek +
          0.001 * brow -
          0.023 * ramp(y, 1.701, 1.734) * front,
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
      x *
        (1 +
          0.048 * chest -
          0.235 * collar -
          0.115 * ramp(y, 1.38, 1.48) * (1 - ramp(r, 0.06, 0.12))) +
        (x - Math.sign(x) * 0.081) * 0.023 * thigh,
      y +
        (y - 1.402) * sleeve +
        0.045 * pouch +
        0.008 * collar +
        0.012 * neckline,
      z * (1 + 0.069 * chest + 0.058 * thigh) +
        (z + 0.047) * sleeve -
        0.009 * pouch +
        0.016 * collar +
        0.001 * neckline +
        0.025 * strap,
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
  float lip = face * (1.-smoothstep(.70,1.05,length(vec2(x*.395,(h-158.4)*1.47))));
  float jaw = smoothstep(151.,153.,h)*(1.-smoothstep(155.7,158.1,h-.84*x+.1*grain))*(1.-smoothstep(6.,7.7,x));
  float moustache = (1.-smoothstep(2.38,3.04,x))*smoothstep(158.68,159.16,h+.38*x)*(1.-smoothstep(159.98,160.43,h+.42*x));
  float tuft = 1.-smoothstep(.58,1.15,length(vec2(x*.87,(h-157.14)*2.)));
  float beard = face * max(jaw,max(tuft,moustache)) * (1.-lip);
  float cheeks = face*smoothstep(1.7,3.5,x)*(1.-smoothstep(5.7,7.,x))*(1.-smoothstep(160.,163.,h));
  vec3 soft = texture2D(map,uv,3.45).rgb;
  base = mix(base,soft,cheeks*.48+.17*beard);
  // Soften the hard edge of the underlying beard bake along the cheeks.
  float transition = cheeks*(1.-smoothstep(.3,1.65,abs(h-156.55-.87*x)));
  base = mix(base,vec3(.25,.103,.061),transition*.21);
  base = mix(base,vec3(.31,.135,.084),cheeks*.14);
  // Irregularly spaced bristles follow the upward sweep of the moustache.
  vec2 st = vec2((x+.23*h)*21.,h*8.);
  float fleck = fract(sin(dot(floor(st),vec2(19.731,43.21)))*1331.31);
  float bristle = mix(.53,fleck,1.-smoothstep(.46,1.47,fwidth(st.x)));
  float growth = min(1.,face*(.61*moustache+.55*tuft+.15*jaw)+.14*beard);
  // Break up the baked shadow around the sockets and underneath the cheeks.
  float socket = exp(-pow(abs((x-2.85)*.43),2.)-pow(abs((h-164.23)*.97),2.));
  float fill = face*(1.-smoothstep(.017,.11,base.r));
  base += vec3(.09,.042,.024)*fill*(.46+.65*socket);
  base += vec3(.07,.033,.019)*socket*face;
  base = mix(base,vec3(.012,.008,.006),clamp(growth*(.94+.68*(bristle-.5)),0.,.93));
  vec2 flushPos = vec2((h-162.6)*.57,(x-4.)*.44);
  float flush = exp(-dot(flushPos,flushPos))*face;
  float shine = face * (1.-smoothstep(1.,2.6,x)) * smoothstep(161.,163.5,h);
  // Shade the crease immediately below the lids and the lower lip.
  float underEye = length(vec2((x-2.8)*.68,(h-163.78)*2.8));
  float underLip = length(vec2(x*.8,(h-157.35)*2.7));
  base *= 1.-face*(.05*exp(-underEye*underEye)+.23*exp(-underLip*underLip));
  base *= vec3(.94,.96,.98) * (1.+.15*grain);
  base *= mix(vec3(1.),vec3(1.11,.89,.86),flush+.6*lip);
  base *= 1.-beard*(.07+.32*grain);
  // Rough, short whiskers break up the dark jaw line and the chin tuft.
  base += vec3(.067,.042,.029)*beard*smoothstep(.65,.94,bristle)*fade;
  base += vec3(.056,.023,.013)*lip;
  float crease = exp(-pow(abs(.39*x),2.))*smoothstep(167.2,168.,h)*(1.-smoothstep(169.6,170.2,h));
  base *= 1.-.095*crease*face*pow(.5+.5*cos(7.8*h+.22*x*x),8.);
  totalEmissiveRadiance += base * .11 * face;
  roughnessFactor = clamp(.56+.09*beard-.08*shine-.08*lip+.08*grain,.39,.79);
  if (eye) {
    vec2 iris = vec2(p.x-sign(p.x)*2.795, h-164.63)/.563;
    float radius = length(iris);
    float rays = .5+.5*sin(41.*atan(iris.y,iris.x)+11.*radius);
    vec3 brown = vec3(.071,.033,.014)*(.62+.58*rays)*(1.-.75*smoothstep(.68,1.,radius));
    brown = mix(vec3(.004,.0025,.002),brown,smoothstep(.34,.46,radius));
    base = mix(brown,diffuseColor.rgb*vec3(.61,.59,.54),smoothstep(.87,1.04,radius));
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
  vec3 canvas = vec3(1.61,1.78,1.52)*shade*(1.+.25*smoothstep(1.23,1.48,p.y));
  canvas = mix(canvas,cloth*vec3(.87,1.01,1.28),.34);
  float tee = step(.666,vMapUv.x)*step(vMapUv.y,.29);
  float worn = clamp(0.65+10.*weave.g,.72,1.65);
  // Faded blue across the back yoke and sleeves, olive on the front panels.
  vec3 denim = vec3(.53,.68,.91)*(shade*1.55+.36*cloth.g);
  canvas = mix(canvas,denim,.84*(1.-smoothstep(-.06,.06,p.z)));
  vec3 cotton = cloth*vec3(.5,.67,.78)*worn + .16*weave;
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
    mat.color.setRGB(0.32, 0.37, 0.42);
    // The lash strip is opaque, as are the tapered strands. This also
    // keeps the depth and shadow passes independent of the old card mask.
    mat.alphaTest = 0;
    mat.alphaToCoverage = false;
    mat.roughness = 0.555;
    mat.customProgramCacheKey = () => mat.name;
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
        if(vMapUv.y < 0.) {
          float u=vMapUv.x, t=-vMapUv.y;
          float k=96.*u+1.7*sin(6.*t+u);
          float fiber=(.48*sin(k)+.26*sin(k*2.43))*(1.-smoothstep(.4,3.,fwidth(k)));
          float hue=.85+.18*sin(33.*u)+.12*sin(91.*u+2.*t);
          diffuseColor=vec4(vec3(.018,.013,.010)*max(.2,hue+fiber)*(t<2.5?.55:1.),1.);

        }`,
        )
        .replace(
          "#include <lights_fragment_end>",
          "#include <lights_fragment_end>\n reflectedLight.directSpecular *= .68; reflectedLight.indirectSpecular *= .72;",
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
