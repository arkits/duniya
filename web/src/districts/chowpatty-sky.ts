import * as T from "three";

/**
 * Chowpatty-local dusk grade for the shared sky: a dome that multiplies what
 * the atmosphere drew, deepening the zenith to blue-violet and warming the band
 * above the horizon, more so towards the afterglow over the sea (-x). Only sky
 * pixels are touched (depth test against the scene), and it fades out with
 * the night factor, so other locations keep the global sky untouched.
 */
export function createSkyGrade(uniforms: {
  time: { value: number };
  night: { value: number };
  poolPos: { value: T.Vector4[] };
  poolCol: { value: T.Vector3[] };
}) {
  const mat = new T.ShaderMaterial({
    uniforms: { night: uniforms.night },
    side: T.BackSide,
    depthWrite: false,
    transparent: true,
    blending: T.CustomBlending,
    blendEquation: T.AddEquation,
    blendSrc: T.DstColorFactor,
    blendDst: T.ZeroFactor,
    vertexShader:
      "varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float night;varying vec3 vD;
      void main(){
        vec3 d=normalize(vD);
        float y=max(d.y,0.);
        float west=.5+.5*dot(normalize(d.xz+1e-4),vec2(-.8,-.6));
        vec3 zen=vec3(.48,.65,.77);
        vec3 mid=vec3(.76,.98,.85);
        vec3 hor=mix(vec3(1.1,1.06,.8),vec3(1.28,1.23,.66),west);
        vec3 m=mix(hor,mid,smoothstep(.0,.14,y));
        m=mix(m,zen,smoothstep(.12,.6,y));
        m=mix(vec3(1.),m,night*smoothstep(-.02,.01,d.y));
        gl_FragColor=vec4(m,1.);
      }`,
  });
  const dome = new T.Mesh(new T.SphereGeometry(2300, 32, 16), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -900;
  dome.onBeforeRender = (_r, _s, cam) => {
    dome.parent!.worldToLocal(dome.position.copy(cam.position));
    dome.updateMatrixWorld();
  };
  return dome;
}
