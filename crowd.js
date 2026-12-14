import * as T from "three";
import { dress, stature, idlePose, PIECES } from "./crowd-outfits.js";

// Frame layout written by scripts/crowd.mjs: three conversation poses, a
// seated pose, eight stride keys, a riding pose, photographing and reading a phone.
export const POSE = { sit: 3, walk: 4, ride: 12, photo: 13, phone: 14 };
const STANDING = [0, 1, 2, 3, 4, POSE.photo, POSE.phone];
// Mean linear value of each scan's skin, used to keep its shading while retinting.
const SKIN_REF = { a46bc9: 0.3, acf520: 0.25 };

function weldNormals(frames) {
  // Seams in the scan split vertices; average normals over shared positions so
  // the UV islands do not show as creases.
  const p = frames[0].attributes.position,
    key = new Map(),
    group = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k =
      Math.round(p.getX(i) * 2000) +
      "," +
      Math.round(p.getY(i) * 2000) +
      "," +
      Math.round(p.getZ(i) * 2000);
    if (!key.has(k)) key.set(k, i);
    group[i] = key.get(k);
  }
  for (const g of frames) {
    g.computeVertexNormals();
    const nrm = g.attributes.normal.array,
      sum = new Float32Array(nrm.length);
    for (let i = 0; i < p.count; i++)
      for (let c = 0; c < 3; c++) sum[group[i] * 3 + c] += nrm[i * 3 + c];
    for (let i = 0; i < p.count; i++) {
      const j = group[i] * 3,
        l = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1;
      for (let c = 0; c < 3; c++) nrm[i * 3 + c] = sum[j + c] / l;
    }
  }
}

function morphs(frames) {
  const walking = frames[POSE.walk];
  for (const a of ["position", "normal"])
    walking.morphAttributes[a] = frames
      .slice(5, 12)
      .map((g) => g.attributes[a]);
  // The three idle bakes share joint weights and vertex order. Blend a
  // small amount of the other two gestures while people talk.
  for (let i = 0; i < 3; i++)
    for (const a of ["position", "normal"])
      frames[i].morphAttributes[a] = [
        frames[(i + 1) % 3].attributes[a],
        frames[(i + 2) % 3].attributes[a],
      ];
}

const BODY_VERTEX = `
attribute vec4 zone;attribute vec3 patternPoint;
attribute vec4 oBottom;attribute vec4 oDrape;attribute vec4 oStyle;attribute vec4 oExtra;
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;varying vec4 vStyle;varying vec4 vExtra;
uniform float stand;
`;
const BODY_FRAGMENT = `
varying vec4 vZone;varying vec3 garment;varying vec4 vBottom;varying vec4 vDrape;varying vec4 vStyle;varying vec4 vExtra;
uniform float stand;uniform float skinRef;
float bit(float m,float b){return mod(floor(m/b),2.);}
vec3 skinTone(float t){return mix(vec3(.5,.27,.155),vec3(.13,.055,.028),t);}
vec3 weave(vec3 c,float kind,vec3 g,float seed){
 vec2 q=vec2(g.x+g.z*.6,g.y);
 if(kind>2.5){
  vec2 cell=fract(q*vec2(26.,30.)+seed*7.)-.5;
  float dotm=1.-smoothstep(.12,.2,length(cell));
  return mix(c,mix(vec3(.85,.62,.2),c*.35,step(.5,fract(seed*13.))),dotm*.6);
 }
 if(kind>1.5)return c*(1.-.28*smoothstep(.35,.6,abs(sin(q.x*70.+seed*9.))));
 if(kind>.5){vec2 t=smoothstep(vec2(.55),vec2(.9),cos(q*vec2(80.,80.)));return c*(1.04-.3*t.x-.27*t.y);}
 return c;
}
`;
// Recolour the scan in place: garments get the outfit colour with the scan's
// own folds (texture over its blurred mip), skin and hair take the person's tone.
const BODY_COLOR = `
 vec3 tex=diffuseColor.rgb;
 float val=dot(tex,vec3(.3,.59,.11));
 float blurV=dot(texture2D(map,vMapUv,5.).rgb,vec3(.3,.59,.11));
 float fold=clamp((val+.015)/(blurV+.015),.6,1.35);
 float H=stand;
 float bare=clamp(1.-vZone.x-vZone.y-vZone.z-vZone.w,0.,1.);
 float topW=smoothstep(.3,.7,vZone.x),foreW=smoothstep(.3,.7,vZone.y),legW=smoothstep(.3,.7,vZone.z),footW=smoothstep(.3,.7,vZone.w);
 float mask=vStyle.x,kind=vStyle.y,sleeve=vStyle.z;
 vec3 skin=skinTone(vBottom.w)*clamp(val/skinRef,.45,1.5);
 // Hair and brows: dark texels on the head.
 float headPart=step(.8*H,garment.y)*bare;
 float hairM=headPart*(1.-smoothstep(.06,.16,val));
 vec3 hair=mix(vec3(.012,.01,.009),vec3(.32,.3,.28),vExtra.y)*(.6+val*4.);
 float chroma=(tex.r-tex.b)/(tex.r+.03);
 float skinM=bare*smoothstep(.15,.4,chroma)*(1.-hairM);
 vec3 top=weave(vColor.rgb,kind,garment,vExtra.z)*mix(1.,clamp(fold,.8,1.2),.6)*.95;
 vec3 bottom=vBottom.rgb*fold*.95;
 vec3 shoe=mix(vec3(.035,.025,.02),vec3(.25,.15,.08),vStyle.w)*fold;
 vec3 c=mix(tex*vec3(.9,.82,.76),skin,skinM);
 c=mix(c,hair,hairM);
 // Collars and cuffs of the scanned shirt take the outfit: shirt colour at
 // the neck, skin or sleeve at the wrists.
 float cloth=bare*(1.-skinM)*(1.-hairM)*(1.-step(.86*H,garment.y));
 c=mix(c,step(.7*H,garment.y)>.5?top:mix(skin,top,sleeve),cloth);
 // Short sleeves bare the forearms; long ones wear the shirt colour.
 c=mix(c,top,topW);
 c=mix(c,mix(skin,top,sleeve),foreW);
 // Under a kameez or sari the hips wear the drape colour.
 float hips=smoothstep(.49*H,.51*H,garment.y)*legW;
 if(bit(mask,2.)>.5)bottom=mix(bottom,vColor.rgb*mix(1.,fold,.3),hips);
 if(bit(mask,1.)>.5)bottom=mix(bottom,vDrape.rgb*mix(1.,fold,.3),hips);
 c=mix(c,bottom,legW);
 c=mix(c,shoe,footW);
 if(bit(mask,64.)>.5){
  // Sari pallu across the chest from the left shoulder to the right hip,
  // and a bare midriff between blouse and skirt.
  vec2 a=vec2(.17,.84*H),b=vec2(-.17,.57*H);
  vec2 d=b-a;float h=clamp(dot(garment.xy-a,d)/dot(d,d),0.,1.);
  float band=1.-smoothstep(.07,.1,length(garment.xy-a-d*h));
  band*=step(-.02,garment.z)*topW;
  float mid=smoothstep(.565*H,.575*H,garment.y)*(1.-smoothstep(.61*H,.62*H,garment.y))*topW;
  c=mix(c,skin,mid*(1.-band));
  c=mix(c,weave(vDrape.rgb,kind,garment,vExtra.z)*fold,band);
 }
 if(bit(mask,32.)>.5){
  float belt=smoothstep(.555*H,.56*H,garment.y)*(1.-smoothstep(.585*H,.59*H,garment.y));
  c=mix(c,vec3(.04,.025,.015)*fold,belt*max(topW,legW));
 }
 diffuseColor.rgb=c;`;

const GARMENT_VERTEX = `
attribute vec4 gAttr;attribute vec4 oBottom;attribute vec4 oDrape;attribute vec4 oStyle;attribute vec4 oExtra;
varying vec4 vG;varying vec4 vDrape;varying vec4 vStyle;varying vec4 vExtra;varying vec3 vTop;
float bit(float m,float b){return mod(floor(m/b),2.);}
`;
const GARMENT_HIDE = `
 {
  float piece=gAttr.x,mask=oStyle.x;
  float on=piece<.5?bit(mask,1.):piece<1.5?bit(mask,2.):piece<2.5?bit(mask,4.):piece<3.5?bit(mask,8.):bit(mask,16.);
  if(on<.5)transformed=vec3(0.,-50.,0.);
 }`;
const GARMENT_FRAGMENT = `
varying vec4 vG;varying vec4 vDrape;varying vec4 vStyle;varying vec4 vExtra;varying vec3 vTop;
`;
const GARMENT_COLOR = `
 float piece=vG.x,t=vG.y,u=vG.z,kind=vStyle.y,seed=vExtra.z;
 vec3 c=piece>.5&&piece<1.5?vTop:vDrape.rgb;
 vec3 gold=vec3(.62,.42,.12);
 if(piece<.5||(piece>1.5&&piece<2.5)){
  // Sari and pallu: zari border, soft pleats and a small woven print.
  float border=piece<.5?smoothstep(.9,.93,t):max(smoothstep(.78,.84,t),1.-smoothstep(.1,.16,min(u,1.-u)));
  float pleat=piece<.5?.88+.12*sin(u*6.283*18.)*smoothstep(.2,.8,t):1.;
  vec2 q=vec2(u*(piece<.5?40.:6.),t*(piece<.5?22.:12.));
  float motif=1.-smoothstep(.13,.21,length(fract(q+seed*5.)-.5));
  c=mix(c,mix(gold,c*.5,step(.6,fract(seed*7.))),motif*step(2.5,kind)*.55);
  c=mix(c,mix(gold,c*.45+gold*.3,step(.5,fract(seed*11.))),border*.85);
  c*=pleat;
 } else if(piece<1.5){
  // Kameez or kurta hem, with a print for some.
  vec2 q=vec2(u*36.,t*14.);
  float motif=1.-smoothstep(.12,.2,length(fract(q+seed*5.)-.5));
  c=mix(c,c*.55+vDrape.rgb*.3,motif*step(2.5,kind)*.5);
  c*=1.-.25*smoothstep(.93,.97,t)*step(.5,fract(seed*3.));
  c*=.92+.08*sin(u*6.283*10.);
 } else if(piece<3.5){
  c*=t>.99?.7:1.;
 } else {
  c=t>.5?vec3(.02,.025,.035):vec3(.012);
 }
 diffuseColor.rgb=c;`;

async function loadCrowd(id) {
  const path = "/crowd/" + id;
  const [buffer, map] = await Promise.all([
    fetch(path + ".bin").then((r) => r.arrayBuffer()),
    new T.TextureLoader().loadAsync(path + ".jpg"),
  ]);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const [magic, n, m, F, na, ma] = new Uint32Array(buffer, 0, 6);
  if (magic !== 0x32575243)
    throw new Error("crowd: rebuild with scripts/crowd.mjs");
  let at = 24;
  const take = (Type, count) => {
    const a = new Type(buffer, at, count);
    at += Math.ceil((count * Type.BYTES_PER_ELEMENT) / 4) * 4;
    return a;
  };
  const metres = (a) => Float32Array.from(a, (v) => v / 2000);
  const index = new T.BufferAttribute(take(Uint16Array, m), 1);
  const uv = new T.BufferAttribute(take(Float32Array, n * 2), 2);
  const zone = new T.BufferAttribute(take(Float32Array, n * 4), 4);
  const bodyPos = Array.from({ length: F }, () =>
    metres(take(Int16Array, n * 3)),
  );
  const gIndex = new T.BufferAttribute(take(Uint16Array, ma), 1);
  const gAttr = new T.BufferAttribute(take(Float32Array, na * 4), 4);
  const gPos = Array.from({ length: F }, () =>
    metres(take(Int16Array, na * 3)),
  );

  const standing = new T.BufferAttribute(bodyPos[0], 3);
  let height = 0;
  for (let i = 1; i < bodyPos[0].length; i += 3)
    height = Math.max(height, bodyPos[0][i]);
  const frames = bodyPos.map((p) => {
    const g = new T.BufferGeometry();
    g.setIndex(index);
    g.setAttribute("uv", uv);
    g.setAttribute("zone", zone);
    g.setAttribute("patternPoint", standing);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    return g;
  });
  weldNormals(frames);
  morphs(frames);
  const garments = gPos.map((p) => {
    const g = new T.BufferGeometry();
    g.setIndex(gIndex);
    g.setAttribute("gAttr", gAttr);
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.computeVertexNormals();
    return g;
  });
  morphs(garments);

  const mat = new T.MeshStandardMaterial({ map, roughness: 0.82 });
  const uniforms = {
    stand: { value: height },
    skinRef: { value: SKIN_REF[id] },
  };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader =
      BODY_VERTEX +
      CHILD_HEAD +
      s.vertexShader
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vZone=zone;garment=patternPoint;vBottom=oBottom;vDrape=oDrape;vStyle=oStyle;vExtra=oExtra;",
        )
        .replace(
          "#include <morphtarget_vertex>",
          "#include <morphtarget_vertex>\n transformed=childHead(transformed);",
        );
    s.fragmentShader =
      BODY_FRAGMENT +
      s.fragmentShader.replace("#include <color_fragment>", BODY_COLOR);
  };
  mat.customProgramCacheKey = () => "crowd-body";
  const gMat = new T.MeshStandardMaterial({
    roughness: 0.78,
    side: T.DoubleSide,
    sheen: 0,
  });
  gMat.onBeforeCompile = (s) => {
    s.vertexShader =
      GARMENT_VERTEX +
      s.vertexShader
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n vG=gAttr;vDrape=oDrape;vStyle=oStyle;vExtra=oExtra;\n#ifdef USE_INSTANCING_COLOR\n vTop=instanceColor;\n#else\n vTop=vec3(1.);\n#endif",
        )
        .replace(
          "#include <morphtarget_vertex>",
          "#include <morphtarget_vertex>" + GARMENT_HIDE,
        );
    s.fragmentShader =
      GARMENT_FRAGMENT +
      s.fragmentShader.replace("#include <color_fragment>", GARMENT_COLOR);
  };
  gMat.customProgramCacheKey = () => "crowd-garment";
  const gDepth = new T.MeshDepthMaterial();
  gDepth.onBeforeCompile = (s) => {
    s.vertexShader =
      GARMENT_VERTEX +
      s.vertexShader.replace(
        "#include <morphtarget_vertex>",
        "#include <morphtarget_vertex>" + GARMENT_HIDE,
      );
    s.vertexShader = s.vertexShader.replace(
      /varying vec4 vG;.*?vec3 vTop;/,
      "",
    );
  };
  gDepth.customProgramCacheKey = () => "crowd-garment-depth";
  return { frames, garments, mat, gMat, gDepth, height };
}

// Children reuse the adult scans with a larger head, scaled about the neck.
const CHILD_HEAD = `
vec3 childHead(vec3 p){
 float head=step(.835*stand,patternPoint.y)*clamp(1.-zone.x-zone.y-zone.z-zone.w,0.,1.);
 vec3 neck=vec3(0.,.835*stand,0.);
 return p+(patternPoint-neck)*head*oExtra.x*.3;
}
`;

export async function populate(scene, sites, shadow, movers) {
  const models = await Promise.all(["a46bc9", "acf520"].map(loadCrowd));
  let seed = 7431;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const people = [],
    batches = [];
  const dummy = new T.Object3D();
  const linear = (hex) => new T.Color(hex);
  function outfit(o) {
    const top = linear(o.top),
      bottom = linear(o.bottom),
      drape = linear(o.drape);
    return {
      top,
      a: [bottom.r, bottom.g, bottom.b, o.skin],
      b: [drape.r, drape.g, drape.b, 0],
      c: [o.mask, o.pattern, o.sleeve, o.shoe],
    };
  }
  function add(site, x, z, yaw, pose, range = 0, role = null) {
    const ground = site?.height ?? (() => 0.11);
    if (
      site &&
      (!site.clear(x, z, 0.28) ||
        Math.hypot(x - site.spawn.x, z - site.spawn.z) < 4.3)
    )
      return;
    if (people.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < 0.59)) return;
    const model = role === "police" ? 0 : rnd() < 0.48 ? 1 : 0;
    const female = model === 1;
    const child =
      role == null && pose !== POSE.sit && rnd() < 0.09 && people.length > 0;
    if (pose == null) pose = idlePose(rnd, role);
    if (child && pose >= POSE.photo) pose = Math.floor(rnd() * 3);
    const o = dress(rnd, { female, role, child });
    if (pose === POSE.photo || pose === POSE.phone) o.mask |= PIECES.phone;
    const scale = stature(rnd, female, child) / models[model].height;
    const p = {
      site,
      x,
      z,
      yaw,
      pose,
      range,
      model,
      ground,
      scale,
      girth: (child ? 1.08 : 0.93) + rnd() * 0.14,
      z0: z,
      phase: rnd() * 6.28,
      look: outfit(o),
      extra: [child ? 1 : 0, o.hair, rnd(), 0],
    };
    people.push(p);
  }
  const beach = sites.chowpatty,
    jetty = sites.gateway;
  for (const s of [beach, jetty])
    if (s)
      for (const q of s.people) {
        const walking = q.role === "promenade" || q.role === "surf";
        add(
          s,
          q.x,
          q.z,
          q.yaw + Math.PI,
          q.role === "picnic" ? 3 : walking ? 4 : null,
          walking ? 7 : 0,
          q.role === "police" || q.role === "photo" ? q.role : null,
        );
      }
  if (beach) {
    for (let i = 0; i < 51; i++) {
      const x = -29 - rnd() * 20,
        z = 35 + rnd() * 169;
      for (let j = 0; j < 3; j++) {
        const a = j * 2.094 + i;
        add(
          beach,
          x + Math.sin(a) * 0.89,
          z + Math.cos(a) * 0.89,
          a + Math.PI,
          i % 3 ? 3 : null,
        );
      }
    }
    for (let i = 0; i < 49; i++)
      add(
        beach,
        -22.6 - rnd() * 6.4,
        27 + rnd() * 191,
        i % 2 ? Math.PI : 0,
        4,
        7,
      );
  }
  if (jetty) {
    for (let i = 0; i < 100; i++) {
      const x = -95 + rnd() * 68,
        z = -145 + rnd() * 62;

      const angle = rnd() * Math.PI * 2;
      add(jetty, x, z, angle, i % 3 ? null : 4, i % 3 ? 0 : 5);
      if (i % 3)
        add(
          jetty,
          x + Math.sin(angle) * 1.1,
          z + Math.cos(angle) * 1.1,
          angle + Math.PI,
        );
    }
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 60; i++) {
      const z = 15 + rnd() * 56;
      add(
        null,
        72 + sign * (9.87 + rnd() * 1.04),
        z,
        -sign * Math.PI * 0.5 + rnd() * 2 - 1,
      );
    }
  const instanced = (geometry, count) => {
    const attrs = {};
    for (const k of ["oBottom", "oDrape", "oStyle", "oExtra"]) {
      attrs[k] = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
      attrs[k].setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(k, attrs[k]);
    }
    return attrs;
  };
  const write = (attrs, mesh, i, p) => {
    mesh.setColorAt(i, p.look.top);
    attrs.oBottom.array.set(p.look.a, i * 4);
    attrs.oDrape.array.set(p.look.b, i * 4);
    attrs.oStyle.array.set(p.look.c, i * 4);
    attrs.oExtra.array.set(p.extra, i * 4);
  };
  const flush = (attrs) => {
    for (const a of Object.values(attrs)) a.needsUpdate = true;
  };
  for (const [
    model,
    { mat, gMat, gDepth, frames, garments },
  ] of models.entries())
    for (const pose of STANDING) {
      const list = people.filter((p) => p.model === model && p.pose === pose);
      if (!list.length) continue;
      const mesh = new T.InstancedMesh(frames[pose], mat, list.length);
      // Allocate the morph texture before the first visibility pass reduces
      // mesh.count. A whole district can be offscreen on the first frame.
      const keys = frames[pose].morphAttributes.position?.length;
      if (keys)
        mesh.setMorphAt(0, { morphTargetInfluences: Array(keys).fill(0) });
      mesh.setColorAt(0, new T.Color());
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = "Residents";
      const attrs = instanced(frames[pose], list.length);
      // The garments share the body's per-instance data.
      const cloth = new T.InstancedMesh(garments[pose], gMat, list.length);
      cloth.instanceMatrix = mesh.instanceMatrix;
      cloth.instanceColor = mesh.instanceColor;
      cloth.morphTexture = mesh.morphTexture;
      for (const [k, a] of Object.entries(attrs))
        garments[pose].setAttribute(k, a);
      cloth.customDepthMaterial = gDepth;
      cloth.frustumCulled = false;
      cloth.castShadow = cloth.receiveShadow = true;
      cloth.name = "Resident clothing";
      scene.add(mesh, cloth);
      batches.push({ list, mesh, cloth, pose, attrs });
    }
  // Share one rider mesh across all moving rickshaws, sedans and motorcycles.
  const drivers = movers
    .map((t) => t.root)
    .filter((o) => o.userData.half < 1 || o.userData.sedan);
  const riders = new T.InstancedMesh(
    models[0].frames[POSE.ride],
    models[0].mat,
    Math.max(1, drivers.length),
  );
  riders.setColorAt(0, new T.Color());
  const riderAttrs = instanced(
    models[0].frames[POSE.ride],
    Math.max(1, drivers.length),
  );
  const riderLooks = drivers.map(() => ({
    look: outfit(dress(rnd, { female: false })),
    extra: [0, 0, rnd(), 0],
  }));
  for (const r of riderLooks) r.look.c[0] = 0;
  riders.castShadow = riders.receiveShadow = true;
  riders.frustumCulled = false;
  scene.add(riders);
  const seat = new T.Matrix4(),
    ridePose = new T.Matrix4(),
    facing = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(0, 1, 0),
      Math.PI,
    );
  const helmet = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshStandardMaterial({
      color: 0x27272b,
      metalness: 0.37,
      roughness: 0.26,
    }),
    Math.max(1, drivers.length),
  );
  const visor = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 14),
    new T.MeshStandardMaterial({
      color: 0x343338,
      metalness: 0.62,
      roughness: 0.13,
    }),
    Math.max(1, drivers.length),
  );
  for (const mesh of [helmet, visor]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const local = new T.Matrix4();
  // The rider bake is Eric's height; seat offsets below were tuned for it.
  const riderScale = 1.859 / models[0].height;
  function seatDrivers(pos) {
    let count = 0,
      h = 0;
    for (const [i, root] of drivers.entries()) {
      if (!root.visible || root.position.distanceToSquared(pos) > 65 ** 2)
        continue;
      const bike = root.userData.bike;
      if (root.userData.sedan) {
        dummy.position.set(0.36, 0.211, 0.018);
        dummy.scale.setScalar(0.806 * riderScale);
      } else {
        dummy.position.set(0, bike ? 0.296 : 0.556, bike ? 0.114 : -0.18);
        dummy.scale.setScalar((bike ? 0.985 : 0.813) * riderScale);
      }
      seat.compose(dummy.position, facing, dummy.scale);
      root.updateMatrix();
      ridePose.multiplyMatrices(root.matrix, seat);
      riders.setMatrixAt(count, ridePose);
      write(riderAttrs, riders, count++, riderLooks[i]);
      if (bike) {
        local.makeScale(0.147, 0.173, 0.158).setPosition(0, 1.336, 0.104);
        helmet.setMatrixAt(h, local.premultiply(ridePose));
        local.makeScale(0.144, 0.068, 0.099).setPosition(0, 1.338, 0.196);
        visor.setMatrixAt(h++, local.premultiply(ridePose));
      }
    }
    for (const m of [riders, helmet, visor]) {
      m.count = m === riders ? count : h;
      m.instanceMatrix.needsUpdate = true;
    }
    if (count) {
      riders.instanceColor.needsUpdate = true;
      flush(riderAttrs);
    }
  }
  const disc = shadow(1, 1);
  const shade = new T.InstancedMesh(
    disc.geometry,
    disc.material,
    people.length,
  );
  shade.frustumCulled = false;
  scene.add(shade);
  const weights = { morphTargetInfluences: Array(7).fill(0) };
  const gesture = { morphTargetInfluences: [0, 0] };
  let elapsed = 0;
  return function updateCrowd(dt, pos, camera) {
    elapsed += dt;
    seatDrivers(pos);
    let cnt = 0;
    for (const { list, mesh, cloth, pose, attrs } of batches) {
      let n = 0;
      for (const p of list) {
        if (Math.abs(p.x - pos.x) > 85 || Math.abs(p.z - pos.z) > 85) continue;
        let x = p.x,
          z = p.z;
        if (pose === POSE.walk) {
          const delta = dt * 1.18 * p.scale * (1 - 0.3 * p.extra[0]);
          const dx = Math.sin(p.yaw) * delta,
            dz = Math.cos(p.yaw) * delta;
          if (
            Math.abs(z + dz - p.z0) > p.range ||
            !p.site.clear(x + dx, z + dz, 0.36)
          )
            p.yaw += Math.PI;
          else if (Math.hypot(x + dx - pos.x, z + dz - pos.z) > 0.65) {
            p.x = x += dx;
            p.z = z += dz;
            p.phase += dt * 6.8 * (1 + 0.25 * p.extra[0]);
          }
        }
        const d = (x - pos.x) ** 2 + (z - pos.z) ** 2;
        if (d > 74 ** 2 || d < 0.37) continue;
        if (d < 64) {
          const dx = camera.x - pos.x,
            dz = camera.z - pos.z;
          const t = T.MathUtils.clamp(
            ((x - pos.x) * dx + (z - pos.z) * dz) / (dx * dx + dz * dz + 0.001),
            0,
            1,
          );
          if (
            (x - pos.x - t * dx) ** 2 + (z - pos.z - t * dz) ** 2 <
            0.54 + t * t * 1.25
          )
            continue;
        }
        const y = p.ground(x, z);
        dummy.position.set(x, y + 0.006, z);
        dummy.scale.set(p.scale * p.girth, p.scale, p.scale * p.girth);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        write(attrs, mesh, n, p);
        if (pose === POSE.walk) {
          const f = p.phase % 8,
            k = Math.floor(f),
            t = f - k,
            a = weights.morphTargetInfluences;
          a.fill(0);
          if (k > 0) a[k - 1] = 1 - t;
          if (k < 7) a[k] = t;
          mesh.setMorphAt(n, weights);
        } else if (pose < 3) {
          const phase = p.phase + elapsed * (0.98 + 0.09 * p.phase);
          gesture.morphTargetInfluences[0] = 0.04 + 0.04 * Math.sin(phase);
          gesture.morphTargetInfluences[1] =
            0.044 + 0.044 * Math.sin(phase * 1.78 + 0.8);
          mesh.setMorphAt(n, gesture);
        }
        n++;
        if (d < 42 ** 2) {
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.position.y += 0.014;
          const s = p.scale * 1.08;
          dummy.scale.set(
            (pose === POSE.sit ? 1.35 : 0.83) * s,
            (pose === POSE.sit ? 1.16 : 0.68) * s,
            1,
          );
          dummy.updateMatrix();
          shade.setMatrixAt(cnt++, dummy.matrix);
        }
      }
      mesh.count = cloth.count = n;
      mesh.visible = cloth.visible = n > 0;
      if (n) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        flush(attrs);
        if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
      }
    }
    shade.count = cnt;
    shade.instanceMatrix.needsUpdate = true;
  };
}
