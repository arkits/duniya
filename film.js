import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// Keep highlights in linear HDR until we combine the glare and contact shading.
export function createFilm(renderer, scene, camera) {
  const frame = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 2,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const glow = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
  });
  const size = new T.Vector2(),
    pixel = new T.Vector2();
  function pass(uniforms, fragmentShader) {
    return new FullScreenQuad(
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms,
        vertexShader:
          "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader:
          "varying vec2 v;uniform sampler2D source;uniform vec2 pixel;\n" +
          fragmentShader,
      }),
    );
  }
  const input = { source: { value: frame.texture }, pixel: { value: pixel } };
  const extract = pass(
    input,
    `
 void main(){
 vec3 c=vec3(0.);
 for(int i=0;i<4;i++)for(int j=0;j<4;j++){
 vec3 s=texture2D(source,v+pixel*(vec2(float(i),float(j))-1.5)).rgb;
 c+=min(s,vec3(8.))*smoothstep(.48,1.8,max(max(s.r,s.g),s.b));
 }
 gl_FragColor=vec4(c/16.,1.);
 }`,
  );
  const evening = { value: 0 };
  const finish = pass(
    {
      ...input,
      depth: { value: frame.depthTexture },
      bloom: { value: glow.texture },
      near: { value: camera.near },
      evening,
    },
    `
 uniform sampler2D depth,bloom;
 uniform float near,evening;
 float dist(vec2 uv){return near/max(.00001,1.-texture2D(depth,uv).r);}
 float sampleEdge(float z,vec2 d,float span){
 float a=z-dist(v+d),b=z-dist(v-d);
 float h=clamp((a+b)*.5/span-.05,0.,1.);
 return h*(1.-smoothstep(1.5,6.,max(abs(a),abs(b))/span));
 }
 void main(){
 float z=dist(v);
 vec3 c=texture2D(source,v).rgb;
 if(z<65.){
 float occ=0.;
 vec2 dir=vec2(.819,.574);
 for(int i=0;i<8;i++){
 float span=.028+.018*float(i*i);
 vec2 d=dir*pixel*clamp(span/(pixel.y*z),1.5,36.);
 occ+=sampleEdge(z,d,span);
 dir=mat2(.362,.932,-.932,.362)*dir;
 }
 c*=1.-min(.50,occ*.125)*(1.-smoothstep(30.,65.,z));
 }
 vec3 glare=vec3(0.);
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
 vec2 p=vec2(float(x),float(y));
 glare+=texture2D(bloom,v+p*pixel*5.).rgb*exp(-dot(p,p)*.48);
 }
 c+=glare*(.014+evening*.038);
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,.84+.07*evening);
 c+=vec3(.004,.0035,.003);
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  );
  return function render(dusk) {
    renderer.getDrawingBufferSize(size);
    pixel.set(1 / size.x, 1 / size.y);
    frame.setSize(size.x, size.y);
    glow.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4));
    evening.value = dusk;
    renderer.setRenderTarget(frame);
    renderer.render(scene, camera);
    renderer.setRenderTarget(glow);
    extract.render(renderer);
    renderer.setRenderTarget(null);
    finish.render(renderer);
  };
}
