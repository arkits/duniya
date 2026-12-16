import * as T from "three";

// Centres of the hot cooking surfaces in each vendor model's local frame.
// Offsets follow the cart's rotation and mirrored stock layout.
const griddle: Vec3 = [-0.375, 0.255, 0.019];
const sources: Record<string, Vec3> = {
  bhaji: griddle,
  dosa: griddle,
  ragda: griddle,
  chai: [0, 0.625, 0],
  vada: [0.5, 0.38, -0.11],
  corn: [-0.32, 0.32, 0.12],
  roaster: [0, 0.8, 0],
};

export function steamSource(model: T.Group, kind: string) {
  const local = sources[kind];
  if (!local) return null;
  model.updateMatrix();
  return new T.Vector3(...local).applyMatrix4(model.matrix);
}

// A single draw for all hot counters. Staggered wisps expand, then shear
// towards the promenade on the sea breeze before they reach the awnings.
export function cookingSteam(
  emitters: (T.Vector3 | null)[],
  time: { value: number },
  count = 7,
) {
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      varying vec2 st;
      varying float age, seed, visibility;
      void main(){
        seed = float(gl_InstanceID) * 2.39996;
        age = fract(time * (.55+.08*sin(seed)) + seed);
        vec4 centre = instanceMatrix[3];
        float d = length((modelMatrix*centre).xyz-cameraPosition);
        visibility = 1.-smoothstep(24.,48.,d);
        centre.xyz += vec3(.34*age*age+.09*sin(seed+age*4.),age*.94,.14*cos(seed+age*3.));
        vec4 mv = modelViewMatrix*centre;
        mv.xy += position.xy*vec2(.25+.64*age,.39+.62*age);
        gl_Position = projectionMatrix*mv;
        st = position.xy*2.;
      }`,
    fragmentShader: `
      varying vec2 st;
      varying float age, seed, visibility;
      void main(){
        vec2 p=st;
        p.x += .21*sin(4.*p.y+seed+age*4.);
        float puff = (1.-smoothstep(.01,.92,dot(p,p))) *
          (.7+.3*sin(9.*p.x+4.*sin(2.*p.y+seed)+age*3.));
        float fade = smoothstep(0.,.18,age)*(1.-smoothstep(.24,1.,age));
        gl_FragColor=vec4(.82,.73,.61,.24*puff*fade*visibility);
      }`,
  });
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    material,
    emitters.length * count,
  );
  const matrix = new T.Matrix4();
  emitters.forEach((p, i) => {
    matrix.makeTranslation(p!.x, p!.y, p!.z);
    for (let j = 0; j < count; j++) mesh.setMatrixAt(i * count + j, matrix);
  });
  mesh.name = "chowpatty-cooking-steam";
  mesh.userData.whole = true; // the shader seeds each puff by gl_InstanceID
  mesh.computeBoundingSphere();
  mesh.boundingSphere!.radius += 1.5;
  return mesh;
}
