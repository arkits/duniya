import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

// One planar reflection shared by all the shallow patches in the road.
export function wetAsphalt(scene) {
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
 float curb=abs(mod(p.x+36.,72.)-36.);
 float grain=noise(p*78.);
 float depth=.53*noise(p*vec2(.86,.48))+.24*noise(p*2.1)+.13*noise(p*6.2)+.06*noise(p*18.)+.04*grain;
 depth+=.071*smoothstep(4.,7.5,curb);
 float wet=smoothstep(.57,.674,depth);
 if(wet<.01) discard;
 vec2 uv=vUv.xy/vUv.w;
 uv.y+=(noise(p*18.)-.5)*.009+(grain-.5)*.004;
 vec3 reflected=texture2D(tDiffuse,uv).rgb;
 float fresnel=pow(1.-clamp(v.y/d,0.,1.),4.);
 float pool=smoothstep(.645,.674,depth);
 gl_FragColor=vec4(reflected*(.26+.64*pool)+.011,wet*(.32+.48*fresnel)*(1.-smoothstep(23.,46.,d)));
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
  scene.add(sheet);
  return sheet;
}
