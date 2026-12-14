import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { clipHorizontalReflection } from "./reflection.js";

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
  // The texture matrix stays paired with its reflection, so a parked camera
  // can reuse the previous view while traffic updates at a lower cadence.
  // Refresh immediately on a pan, zoom, teleport or appreciable translation.
  const reflect = sheet.onBeforeRender;
  const lastPosition = new T.Vector3();
  const lastOrientation = new T.Quaternion();
  let lastTime = -Infinity,
    lastFov = 0,
    lastAspect = 0;
  sheet.onBeforeRender = function (renderer, world, cam, ...args) {
    const now = performance.now();
    if (
      now - lastTime < 66 &&
      cam.position.distanceToSquared(lastPosition) < 0.24 ** 2 &&
      Math.abs(cam.quaternion.dot(lastOrientation)) > 0.99988 &&
      Math.abs(cam.fov - lastFov) < 0.7 &&
      cam.aspect === lastAspect
    )
      return;
    reflect.call(this, renderer, world, cam, ...args);
    lastTime = now;
    lastPosition.copy(cam.position);
    lastOrientation.copy(cam.quaternion);
    lastFov = cam.fov;
    lastAspect = cam.aspect;
  };
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, world, cam, ...rest) {
    before.call(this, renderer, world, cam, ...rest);
    clipHorizontalReflection(sheet, sheet.position.y, cam, camera);
  };
  scene.add(sheet);
  return sheet;
}
