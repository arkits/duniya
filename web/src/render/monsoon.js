import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { windTime } from "./breeze.js";
import {
  clipHorizontalReflection,
  reflectionCache,
  reflectionParallax,
} from "./reflection.js";

// One planar reflection shared by all the shallow patches in the road.
export function wetAsphalt(scene, camera) {
  const shader = Reflector.ReflectorShader;
  // Stop at the seawall so puddles cannot float above the harbour.
  const sheet = new Reflector(new T.PlaneGeometry(241, 528), {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
    clipBias: 0.00012,
    shader: {
      ...shader,
      vertexShader:
        "varying vec3 worldPoint;\n" +
        shader.vertexShader.replace(
          "vUv =",
          "worldPoint=(modelMatrix*vec4(position,1.)).xyz; vUv =",
        ),
      fragmentShader: `
 varying vec3 worldPoint;
 varying vec4 vUv;
 uniform sampler2D tDiffuse;
 uniform sampler2D mirrorDepth;
 uniform vec4 inverseDepth;
 uniform vec4 mirrorOrigin;
 uniform float windTime;
 float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){
 vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 // Occasional drips on standing water. Each impact sends out a short
 // train of ripples. The last crest fades before reaching the next cell.
 vec2 ripple(vec2 p){
   vec2 cell=floor(p/1.54);
   float tick=windTime*.23+hash(cell);
   float age=fract(tick)*4.35;
   if(age>1.25)return vec2(0.);
   vec2 seed=cell+floor(tick)*17.91;
   vec2 centre=vec2(hash(seed+.37),hash(seed+7.9));
   vec2 delta=p-1.54*(cell+.32+.36*centre);
   float r=length(delta), lag=age*.36-r;
   float envelope=smoothstep(0.,.04,lag)*(1.-smoothstep(.04,.23,lag));
   float slope=sin(lag*78.)*envelope*(1.-smoothstep(.08,1.25,age));
   return slope*delta/max(.025,r);
 }
 void main(){
 vec2 p=worldPoint.xz;
 vec3 v=cameraPosition-worldPoint;
 float d=length(v);
 if(d>46.)discard;
 vec2 lane=abs(mod(p+vec2(36.,42.),vec2(72.,84.))-vec2(36.,42.));
 float curb=min(lane.x,lane.y);
 float footprint=length(fwidth(p));
 float detail=1.-smoothstep(.02,.12,footprint);
 float grain=mix(.5,noise(p*61.),detail);
 // Connected depressions along the wheel paths. Break up the waterline
 // with exposed aggregate, fading each octave before it starts to shimmer.
 // Turn the low pockets with the street without a seam through junctions.
 float basin=mix(noise(p*vec2(.48,.215)),noise(p*vec2(.215,.48)),
                 smoothstep(-1.,1.,lane.x-lane.y));
 float stones=mix(.5,noise(p*14.),detail);
 float grit=mix(.5,noise(p*5.1),1.-smoothstep(.07,.26,footprint));
 float wear=noise(p*1.8);
 float rut=1.-smoothstep(.11,.7,abs(mod(curb+.2*(wear-.5),1.875)-.9375));
 float depth=.52*basin+.25*wear+.12*grit+.075*stones+.035*grain;
 depth+=.096*rut+.069*smoothstep(5.8,7.72,curb)-.047;
 // Water gathers on the low side of the sunken service covers.
 float side=mod(p.x+36.,72.)-36.;
 float coverZ=side>0.?27.4:54.9;
 vec2 lid=vec2(abs(side)-4.84,mod(p.y-coverZ+42.,84.)-42.);
 float hollow=length((lid+vec2(.24,.36))*vec2(1.,.68));
 float fill=.76-.145*hollow+.14*(wear-.5)+.076*(grit-.5)+.044*(stones-.5);
 depth=mix(depth,max(depth,fill),smoothstep(.4,.53,length(lid)));
 // A second, shallower rut where the patch has subsided towards the crown.
 vec2 groove=lid+vec2(3.58,-2.9);
 groove.x+=.23*groove.y;
 float rutFill=.716-.155*length(groove*vec2(1.16,.52));
 depth=max(depth,rutFill+.16*(wear-.5)+.087*(grit-.5)+.055*(stones-.5));
 float wet=smoothstep(.546,.641,depth);
 if(wet<.01) discard;
 vec2 uv=vUv.xy/vUv.w;
 // Trace the new eye ray through the road into the cached depth image.
 // Clamp to the plane at contact and to infinity for sky pixels.
 float invZ=dot(inverseDepth,vec4(uv,texture2D(mirrorDepth,uv).x,1.));
 float parallax=clamp(1.-vUv.w*invZ,0.,1.);
 vec2 shifted=uv+(uv*mirrorOrigin.w-mirrorOrigin.xy)*parallax/max(.1,vUv.w-mirrorOrigin.w);
 // Past the cached frame the clamp smears its rim texel; keep the road's
 // own texel there, nearer in content than a streak, and blend in over
 // a few texels so the shift does not tear at the border.
 vec2 rim=max(-shifted,shifted-1.)*vec2(640.,360.);
 uv=mix(shifted,uv,smoothstep(0.,4.,max(rim.x,rim.y)));
 float pool=smoothstep(.612,.689,depth);
 uv.y+=((stones-.5)*.013+(grain-.5)*.006)*(1.-.8*pool);
 vec2 slope=vec2(0.);
 if(pool>.02 && footprint<.085){
   slope=ripple(p)*pool*(1.-smoothstep(.026,.085,footprint));
   vec2 eye=v.xz/max(.1,length(v.xz));
   uv+=vec2(dot(slope,vec2(eye.y,-eye.x)),dot(slope,eye))*vec2(.005,.014);
 }
 vec3 reflected=texture2D(tDiffuse,uv).rgb;
 // The upturned face of each crest catches a sliver of bright sky
 // even where the water reflects a stretch of unbroken masonry.
 float glint=max(0.,dot(slope,vec2(.6,-.8)));
 reflected+=vec3(.066,.058,.049)*glint*glint;
 float fresnel=pow(1.-clamp((v.y+.033*dot(slope,v.xz))/d,0.,1.),4.);
 float sheen=.34+.16*pool+.41*fresnel;
 gl_FragColor=vec4(reflected*(.12+.77*pool)+.008,wet*sheen*(1.-smoothstep(23.,46.,d)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    },
  });
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.set(107.5, 0.023, 0);
  sheet.material.transparent = true;
  sheet.material.depthWrite = false;
  sheet.renderOrder = -2;
  // Depth reprojection handles small translations between traffic updates.
  // Limit reuse across large disocclusions and turns at the image edges.
  const target = sheet.getRenderTarget();
  target.depthTexture = new T.DepthTexture(target.width, target.height);
  const offset = reflectionParallax();
  Object.assign(sheet.material.uniforms, {
    windTime,
    mirrorDepth: { value: target.depthTexture },
    inverseDepth: { value: offset.inverseDepth },
    mirrorOrigin: { value: offset.origin },
  });
  const reflect = sheet.onBeforeRender;
  const cache = reflectionCache({ height: 360, translationBudget: 9 });
  sheet.onBeforeRender = function (renderer, world, cam, ...args) {
    const now = performance.now();
    const view = sheet.getReflectionCamera(cam);
    if (!cache.stale(cam, now)) {
      offset.update(view, cam, sheet.position.y);
      return;
    }
    reflect.call(this, renderer, world, cam, ...args);
    offset.store(view);
    cache.store(cam, now);
  };
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, world, cam, ...rest) {
    before.call(this, renderer, world, cam, ...rest);
    clipHorizontalReflection(sheet, sheet.position.y, cam, camera);
  };
  scene.add(sheet);
  return sheet;
}
