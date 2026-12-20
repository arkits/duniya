import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { FORT } from "../world/fort-plan.ts";
import { windTime } from "./breeze.ts";
import {
  clipHorizontalReflection,
  reflectionCache,
  reflectionParallax,
} from "./reflection.ts";
import { patchShader } from "./patch-shader.ts";
import { strained } from "./strain.ts";
import type { MirrorPart } from "./culling.ts";

// Puddles fade out completely at this distance from the eye, in metres.
const REACH = 46;

// One planar reflection shared by all the shallow patches in the road.
export function wetAsphalt(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  { maxAge = 66, wetness = { value: 0 } } = {}, // ms a reflection may be shown for
) {
  const shader = (Reflector as any).ReflectorShader;
  // Stop at the seawall so puddles cannot float above the harbour.
  // The film drives it through the extra methods added below.
  const sheet: Reflector & Record<string, any> = new Reflector(
    new T.PlaneGeometry(FORT.x1 - FORT.x0, FORT.z1 - FORT.z0),
    {
      textureWidth: 640,
      textureHeight: 360,
      multisample: 0,
      clipBias: 0.00012,
      shader: {
        ...shader,
        vertexShader:
          "varying vec3 worldPoint;\n" +
          patchShader(shader.vertexShader, [
            "vUv =",
            "worldPoint=(modelMatrix*vec4(position,1.)).xyz; vUv =",
          ]),
        fragmentShader: `
 varying vec3 worldPoint;
 varying vec4 vUv;
 uniform sampler2D tDiffuse;
 uniform sampler2D mirrorDepth;
 uniform vec4 inverseDepth;
 uniform vec4 mirrorOrigin;
 uniform float windTime, wetness;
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
 if(d>${REACH}.)discard;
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
 // Drier towards the ends of Fort's streets. Past them nothing is wet.
 float brink=min(${FORT.x1.toFixed(1)}-p.x,${FORT.z1.toFixed(1)}-abs(p.y));
 depth-=.34*(1.-smoothstep(1.,34.,brink));
 depth+=wetness*.087;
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
 gl_FragColor=vec4(reflected*(.12+.77*pool)+.008,wet*sheen*(1.-smoothstep(23.,${REACH}.,d)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
      },
    },
  );
  sheet.rotation.x = -Math.PI / 2;
  sheet.position.set((FORT.x0 + FORT.x1) / 2, 0.023, 0);
  const material = sheet.material as import("three").ShaderMaterial;
  material.transparent = true;
  material.depthWrite = false;
  sheet.renderOrder = -2;
  // Depth reprojection handles small translations between traffic updates.
  // Limit reuse across large disocclusions and turns at the image edges.
  // There are two, so that the next one can be drawn over two frames while the
  // last one shows: with the puddles in view a frame in two had half as much
  // again to draw, and those were the ones that came late.
  const spare = new Reflector(sheet.geometry as T.PlaneGeometry, {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
    clipBias: 0.00012,
  });
  spare.position.copy(sheet.position);
  spare.rotation.copy(sheet.rotation);
  spare.updateMatrixWorld();
  const images = [sheet as Reflector, spare].map((mirror) => {
    const target = mirror.getRenderTarget();
    target.depthTexture = new T.DepthTexture(
      target.width,
      target.height,
      T.FloatType,
    );
    return {
      mirror,
      target,
      draw: mirror.onBeforeRender as Function,
      matrix: (mirror.material as T.ShaderMaterial).uniforms.textureMatrix
        .value as T.Matrix4,
      offset: reflectionParallax(),
    };
  });
  let [shown, next] = images;
  let begun = false; // the next one, of which the rest is to follow
  // The formats of film.ts, so that both can be drawn with the same pipelines.
  // Browsers keep some hundred of them (shared-shaders.ts). With a set of its
  // own for the puddles a street took 170, and every one of them was built
  // anew in every frame: a third of all the work of handing over the drawing.
  sheet.matchSamples = (samples: number) => {
    if (shown.target.samples === samples) return;
    for (const { target } of images) {
      target.samples = samples;
      target.dispose(); // allocated again with the new count
    }
    sheet.invalidate();
  };
  Object.assign(material.uniforms, {
    windTime,
    wetness,
    mirrorDepth: { value: null },
    inverseDepth: { value: null },
    mirrorOrigin: { value: null },
  });
  function show(image: (typeof images)[number]) {
    if (image !== shown) [shown, next] = [next, shown];
    const { uniforms } = material,
      { target, matrix, offset } = shown;
    uniforms.tDiffuse.value = target.texture;
    uniforms.textureMatrix.value = matrix;
    uniforms.mirrorDepth.value = target.depthTexture;
    uniforms.inverseDepth.value = offset.inverseDepth;
    uniforms.mirrorOrigin.value = offset.origin;
  }
  show(shown);
  const cache = reflectionCache({
    height: 360,
    translationBudget: 9,
    maxAge,
  });
  const frustum = new T.Frustum(),
    near = new T.Box3(),
    projection = new T.Matrix4();
  // Rendered by the film before the main pass, never from inside it: a nested
  // render gives three.js a second light state, and every lit material then
  // has its program looked up again twice a frame.
  sheet.onBeforeRender = () => {};
  sheet.reach = REACH;
  sheet.mirrorHeight = shown.target.height;
  /** Whether any road close enough to show a puddle is in view. */
  sheet.inView = (cam: T.PerspectiveCamera) => {
    if (!sheet.visible) return false;
    const { x, y, z } = cam.position,
      { width, height } = (sheet.geometry as import("three").PlaneGeometry)
        .parameters;
    near.min.set(
      Math.max(x - REACH, sheet.position.x - width / 2),
      sheet.position.y,
      Math.max(z - REACH, sheet.position.z - height / 2),
    );
    near.max.set(
      Math.min(x + REACH, sheet.position.x + width / 2),
      sheet.position.y,
      Math.min(z + REACH, sheet.position.z + height / 2),
    );
    if (near.isEmpty() || near.distanceToPoint(cam.position) > REACH)
      return false;
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
      cam.coordinateSystem,
      cam.reversedDepth,
    );
    return y > sheet.position.y && frustum.intersectsBox(near);
  };
  sheet.invalidate = () => {
    begun = false;
    cache.invalidate();
  };
  /**
   * What to draw of it this frame, if anything. Ask once a frame.
   * @param busy whether this frame already has more to draw than others
   */
  sheet.due = (
    cam: T.PerspectiveCamera,
    now: number,
    busy?: boolean,
  ): MirrorPart | null => {
    const due = cache.stale(cam, now, busy, strained());
    if (cache.lost(cam)) return "all";
    if (begun) return busy ? null : "moving";
    return due ? "still" : null;
  };
  sheet.reflect = (
    renderer: T.WebGLRenderer,
    world: T.Scene,
    cam: T.PerspectiveCamera,
    now: number,
    part: MirrorPart,
  ) => {
    const { mirror, target, draw, offset } = next,
      gl = renderer.getContext() as WebGL2RenderingContext,
      { invalidateFramebuffer } = gl;
    sheet.visible = false;
    try {
      if (part !== "moving") {
        // three would let go of the samples that the rest is drawn onto.
        if (part === "still") gl.invalidateFramebuffer = () => {};
        draw.call(mirror, renderer, world, cam);
        offset.store(mirror.getReflectionCamera(cam) as T.Camera);
        cache.store(cam, now);
      } else {
        const { autoClear, shadowMap } = renderer,
          { autoUpdate } = shadowMap,
          last = renderer.getRenderTarget();
        renderer.autoClear = shadowMap.autoUpdate = false;
        renderer.setRenderTarget(target);
        renderer.render(world, mirror.getReflectionCamera(cam) as T.Camera);
        renderer.autoClear = autoClear;
        shadowMap.autoUpdate = autoUpdate;
        renderer.setRenderTarget(last);
      }
    } finally {
      gl.invalidateFramebuffer = invalidateFramebuffer;
      sheet.visible = true;
    }
    begun = part === "still";
    if (!begun) show(next);
  };
  sheet.reproject = (cam: T.PerspectiveCamera) =>
    shown.offset.update(
      shown.mirror.getReflectionCamera(cam) as T.Camera,
      cam,
      sheet.position.y,
    );
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, world, cam, ...rest) {
    before.call(this, renderer, world, cam, ...rest);
    for (const { mirror } of images)
      clipHorizontalReflection(
        mirror,
        sheet.position.y,
        cam as T.PerspectiveCamera,
        camera,
      );
  };
  scene.add(sheet);
  return sheet;
}
