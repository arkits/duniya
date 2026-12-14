import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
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
 float hash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
 float noise(vec2 p){
 vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 void main(){
 vec2 p=worldPoint.xz;
 vec3 v=cameraPosition-worldPoint;
 float d=length(v);
 if(d>46.)discard;
 vec2 lane=abs(mod(p+vec2(36.,42.),vec2(72.,84.))-vec2(36.,42.));
 float curb=min(lane.x,lane.y);
 vec2 q=lane.x<lane.y?p:p.yx;
 float detail=1.-smoothstep(.02,.12,length(fwidth(p)));
 float grain=mix(.5,noise(p*61.),detail);
 // Rain collects in long wheel ruts and low pockets beside both kerbs.
 float basin=noise(q*vec2(.72,.39));
 float depth=.48*basin+.23*noise(p*1.8)+.14*noise(p*5.1)+.1*noise(p*14.)+.05*grain;
 depth+=.087*smoothstep(3.2,7.4,curb)+.036*cos(curb*3.38);
 float wet=smoothstep(.565,.657,depth);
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
 float pool=smoothstep(.64,.68,depth);
 uv.y+=((noise(p*14.)-.5)*.013+(grain-.5)*.006)*(1.-.7*pool);
 vec3 reflected=texture2D(tDiffuse,uv).rgb;
 float fresnel=pow(1.-clamp(v.y/d,0.,1.),4.);
 gl_FragColor=vec4(reflected*(.14+.78*pool)+.008,wet*(.39+.49*fresnel)*(1.-smoothstep(23.,46.,d)));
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
