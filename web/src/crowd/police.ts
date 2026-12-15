import * as T from "three";

// The source scan wears a jacket. Follow the connected sleeves up from
// the forearms, stopping below the armpits so a bent elbow beside the
// belt never picks up the shirt projection. Join duplicated UV seams.
export function fitArms(frames: T.BufferGeometry[]) {
  const { index, attributes } = frames[0];
  const rest = attributes.position;
  const zone = attributes.zone.clone();
  const seams = new Map();
  const arms = new Set<number>();
  const edges = Array.from({ length: rest.count }, (_, i) => {
    const key = rest.getX(i) + "," + rest.getY(i) + "," + rest.getZ(i);
    if (!seams.has(key)) seams.set(key, new Set());
    if (zone.getY(i) > 0.9) arms.add(i);
    return seams.get(key);
  });
  for (let i = 0; i < index!.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index!.getX(i + j),
        b = index!.getX(i + ((j + 1) % 3));
      edges[a].add(b);
      edges[b].add(a);
    }
  }
  for (const i of arms)
    for (const j of edges[i]) if (rest.getY(j) < 1.39) arms.add(j);

  // Preserve the hands and shoulder seams. Smooth the jacket folds
  // before the game blends the stride keys, tapering at the wrist.
  const weights = new Map<number, number>();
  for (const i of arms) {
    const y = rest.getY(i);
    if (y > 0.935) zone.setXYZW(i, 0, 1, 0, 0);
    const w =
      T.MathUtils.smoothstep(y, 0.947, 1.008) *
      (1 - T.MathUtils.smoothstep(y, 1.24, 1.34));
    if (w > 0) weights.set(i, w);
  }
  const avg = new T.Vector3(),
    v = new T.Vector3();
  const fitted = frames.map((source) => {
    const geometry = new T.BufferGeometry();
    geometry.setIndex(index);
    const pos = source.attributes.position.clone();
    const next = pos.clone();
    for (let pass = 0; pass < 6; pass++) {
      for (const [i, w] of weights) {
        avg.set(0, 0, 0);
        for (const j of edges[i]) avg.add(v.fromBufferAttribute(pos, j));
        avg.divideScalar(edges[i].size);
        v.fromBufferAttribute(pos, i).lerp(avg, 0.49 * w);
        next.setXYZ(i, v.x, v.y, v.z);
      }
      pos.array.set(next.array);
    }
    geometry.setAttribute("position", pos);
    geometry.setAttribute("uv", attributes.uv);
    geometry.setAttribute("zone", zone);
    return geometry;
  });
  const pattern = fitted[0].attributes.position.clone();
  for (const g of fitted) g.setAttribute("patternPoint", pattern);
  return { frames: fitted, arms };
}

// CRW2 carries a rigid head transform in the five rings of piece 3.
// Refit the male scan in that frame before building the morph targets.
// Measurements here are in metres from the centre of the bottom ring.
export function fitCap(
  index: T.BufferAttribute,
  attrs: T.BufferAttribute,
  poses: Float32Array[],
) {
  let start = 0;
  while (start < attrs.count && attrs.getX(start) !== 3) start++;
  const stride = 21;
  const visor = start + 5 * stride;
  // Width, depth, elevation and forward rise. The oval follows the temples,
  // with extra clearance over the hair and a pitched, flared crown.
  const rings = [
    [0.094, 0.115, -0.004, 0.004],
    [0.095, 0.116, 0.032, 0.005],
    [0.119, 0.138, 0.081, 0.018],
    [0.107, 0.124, 0.099, 0.013],
    [0, 0, 0.113, 0],
  ];
  for (const p of poses) {
    const read = (i: number) => new T.Vector3().fromArray(p, 3 * (start + i));
    const centre = read(0).lerp(read(10), 0.5);
    const right = read(5).sub(read(15)).normalize();
    const front = read(0).sub(centre).normalize();
    const up = new T.Vector3().crossVectors(front, right).normalize();
    const put = (i: number, x: number, y: number, z: number) =>
      centre
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(up, y)
        .addScaledVector(front, z)
        .toArray(p, 3 * i);
    for (const [r, [rx, rz, y, rise]] of rings.entries()) {
      for (let j = 0; j < stride; j++) {
        const a = (j * Math.PI) / 10;
        put(
          start + r * stride + j,
          rx * Math.sin(a),
          y + rise * Math.cos(a),
          rz * Math.cos(a),
        );
      }
    }
    // The visor starts inside the band and tapers at both corners.
    for (let j = 0; j <= 8; j++) {
      const u = (j - 4) / 4,
        a = u * 1.19;
      const z = 0.115 * Math.cos(a);
      put(visor + j, 0.09 * Math.sin(a), 0.005 - 0.006 * u * u, z - 0.005);
      put(
        visor + j + 9,
        0.094 * Math.sin(a),
        -0.017 + 0.014 * u * u,
        z + 0.061 - 0.058 * u * u,
      );
    }
  }
  for (let i = 0; i < 18; i++) attrs.setW(visor + i, 1);
  // Reconnect the rings with outward normals, a closed top and a single
  // winding for the visor. DoubleSide already handles the underside.
  const triangles = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (attrs.getX(a) !== 3) triangles.push(a, b, c);
  }
  for (let r = 0; r < 4; r++)
    for (let j = 0; j < stride - 1; j++) {
      const a = start + r * stride + j,
        b = a + stride;
      triangles.push(a, a + 1, b);
      if (r < 3) triangles.push(a + 1, b + 1, b);
    }
  for (let a = visor; a < visor + 8; a++) {
    triangles.push(a, a + 9, a + 1, a + 1, a + 9, a + 10);
  }
  return new T.Uint16BufferAttribute(triangles, 1);
}

// Project from the standing scan so details stay fixed during gestures,
// strides and falls. Atlas rows are Patil / Shinde, More / sleeve emblem.
export const UNIFORM = `
uniform sampler2D policeAtlas;
uniform sampler2D twill;
vec3 uniformColour(vec3 c, vec3 p, float kit, float fold, vec3 khaki){
 float x=abs(p.x), y=p.y;
 vec3 cloth=khaki*mix(1.,fold,.38);
 if(y>.91 && y<1.64){
  // Open neck, and the standing collar at the back.
  float neckline=mix(1.612,1.56+.43*x,smoothstep(-.03,.045,p.z));
  if(y>neckline){
    vec3 neck=skinTone(vBottom.w)*(.51+.25*fold);
    return mix(neck,c,smoothstep(1.61,1.64,y));
  }
  bool arm=vZone.y>.45 || (x>.18 && y<1.17);
  // Project the cloth around the arm using its resting centreline.
  // The inset cuff is perpendicular to the forearm at the wrist.
  float t=clamp((1.21-y)/.23,0.,1.);
  vec2 radial=vec2(x-(.193+.042*t),p.z-(.01+.098*t));
  float u=atan(radial.y,radial.x)/6.283185+.5;
  float h=y-.42*t*radial.y;
  // Use the shirt's dye on the whole garment. Divide out the twill's
  // mean linear luminance so it contributes only weave and creases.
  float roll=(1.56-h)/.59;
  vec3 fabric=texture2D(twill,vec2(u,roll)).rgb;
  float relief=dot(fabric,vec3(.30,.59,.11))/mix(.22,.20,clamp(roll,0.,1.));
  vec3 sleeve=khaki*relief*mix(1.,fold,.32*smoothstep(1.29,1.41,y));
  if(arm && y<1.35){
    float hem=vStyle.z>.5?.994:1.297;
    float d=h-hem;
    vec3 armSkin=skinTone(vBottom.w)*(.84+.085*fold);
    if(d<0.) return mix(c,armSkin,smoothstep(.91,.935,y))*(.68+.32*smoothstep(0.,.014,-d));
    if(d<.034)sleeve*=1.08;
    if(d<.003 || abs(d-.031)<.0015)sleeve*=.53;
    if(abs(d-.006)<.0009 || abs(d-.027)<.0009)sleeve*=.78;
    return sleeve;
  }
  if(y<1.039) return mix(c,vBottom.rgb*.95,smoothstep(.936,.985,y));
  c=cloth;
  c=mix(c,sleeve,max(smoothstep(.25,.75,vZone.y),smoothstep(.136,.184,x)));
  vec2 uv=vec2(.5+p.x/.346,(1.575-y)/.489);
  // The right edge of the second and third tiles carries a lanyard.
  float edge=kit>0. && p.x>0. ? .483 : .421;
  float chest=smoothstep(.028,.081,p.z)*(1.-smoothstep(edge,.5,abs(uv.x-.5)));
  if(arm)chest*=smoothstep(1.35,1.39,y);
  chest*=smoothstep(-.025,.025,uv.y)*(1.-smoothstep(.94,1.,uv.y));
  vec2 tile=vec2(mod(kit,2.),floor(kit*.5));
  vec3 shirt=texture2D(policeAtlas,(tile+clamp(uv,.004,.996))*.5).rgb;
  c=mix(c,shirt*.86,chest);
  // Buttoned shoulder tabs with a thin stitched border.
  if(y>1.50 && x>.079 && x<.185 && abs(p.z+.006)<.032){
   float z=abs(p.z+.006);
   c=cloth*(z>.028 || x<.082 || x>.18?.52:1.12);
   if(length(vec2(x-.093,z))<.008)c=vec3(.72,.48,.18);
   if(kit==1. && x>.145 && x<.163)c=x>.154?vec3(.45,.02,.02):vec3(.015,.04,.15);
  }
  // Outer sleeve. Keep the Marathi lettering upright on either arm.
  if(x>.196 && abs(y-1.426)<.062){
   vec2 q=vec2(.5-sign(p.x)*(p.z+.012)/.115,.5+(1.426-y)/.124);
   vec3 emblem=texture2D(policeAtlas,.5+clamp(q,.004,.996)*.5).rgb;
   float inside=step(abs(q.x-.5),.48)*(1.-smoothstep(.49,.5,abs(q.y-.5)));
   c=mix(c,emblem,inside*(1.-smoothstep(.35,.8,min(emblem.r,min(emblem.g,emblem.b)))));
  }
  // Leather belt, brass clasp and keeper loops.
  if(x<.185 && abs(y-1.074)<.035){
   float dy=abs(y-1.074);
   c=vec3(.043,.019,.01)*(dy>.03?.45:1.);
   if(abs(x-.067)<.008)c*=1.8;
   if(p.z>.10 && x<.039 && dy<.026){
    c=vec3(.71,.43,.13)*(x>.032||dy>.02?1.35:.74);
    float r=length(vec2(x,dy));
    if(r<.015)c*=r>.012?.4:1.45;
   }
  }
 }
 return c;
}
`;

export const CAP_COLOUR = `
 if(vG.w>.5) c=vec3(.012,.009,.008);
 else {
  float angle=min(u,1.-u)*6.283185;
  vec3 brass=vec3(.88,.55,.16);
  if(t<.25)c=vec3(.012,.017,.032);
  if(t<.028 || abs(t-.245)<.009)c*=.45;
  if(angle<1.43 && abs(t-.093)<.04)c=vec3(.095,.039,.014);
  if(angle<1.43 && abs(t-.125)<.008)c=brass;
  if(length(vec2(angle-1.40,(t-.093)*1.4))<.056)c=brass;
  // Reuse the embroidered hand and star from the centre of the sleeve.
  vec2 q=vec2((fract(u+.5)-.5)*.68,(.312-t)*.18);
  float r=length(q);
  if(r<.022)c=texture2D(policeAtlas,vec2(.75,.738)+q*6.3).rgb;
  if(abs(r-.022)<.0014)c=brass;
 }
`;
