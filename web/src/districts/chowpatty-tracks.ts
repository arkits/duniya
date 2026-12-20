import * as T from "three";
import { CHOWPATTY, toSiteX, toSiteZ } from "../world/sites.ts";

// A short ring of contacts for the near shore. Use the same motion for the
// wet sand, the edge of the moving water and the moment a step makes a wake.
const rings = 12;
const capacity = 192;
const visitors = 8;

// At grazing angles even a shallow film mirrors the people standing in it.
// Intersect the reflected sight line with a soft silhouette in metres, so
// the shape foreshortens and breaks apart across moving wave normals.
export const SHORE_REFLECTIONS = `
uniform vec4 visitors[${visitors}];
uniform int visitorCount;
float silhouettes(vec3 p,vec3 ray,float chop){
  float strength=0.;
  float span=max(length(ray.xz),.001);
  vec2 dir=ray.xz/span;
  for(int i=0;i<${visitors};i++){
    if(i>=visitorCount)break;
    vec4 person=visitors[i];
    vec2 delta=person.xz-p.xz;
    float ahead=dot(dir,delta);
    if(ahead<0.)continue;
    vec2 uv=vec2(dot(vec2(-dir.y,dir.x),delta),p.y-person.y+ahead*ray.y/span)/person.w;
    float width=mix(.099,.152,smoothstep(.34,.66,uv.y));
    width=mix(width,.059,smoothstep(.8,.91,uv.y));
    float blur=.047+.021*ahead;
    float body=1.-smoothstep(width*.57,width+blur,abs(uv.x+chop*.17));
    float mask=smoothstep(-.06,.025,uv.y)*(1.-smoothstep(.87,1.07,uv.y));
    strength=max(strength,body*mask*exp(-.36*ahead));
  }
  return 1.-.62*strength;
}`;

export const SWASH = `
float washHeight(float z,float t){
  return .05+max(0.,.087+.102*sin(t*.91+z*.13+sin(z*.259))+.033*sin(t*1.1+z*1.12))+.012*sin(2.4*z+.57*t);
}`;

/** The same wash for JavaScript. */
export const washHeight = (z: number, t: number) =>
  0.05 +
  0.012 * Math.sin(2.4 * z + 0.57 * t) +
  Math.max(
    0,
    0.087 +
      0.102 * Math.sin(t * 0.91 + z * 0.13 + Math.sin(z * 0.259)) +
      0.033 * Math.sin(t * 1.1 + z * 1.12),
  );

export const WAKES = `
uniform vec4 steps[${rings}];
vec3 stepWaves(vec2 p,float t){
  vec3 wave=vec3(0.);
  for(int i=0;i<${rings};i++){
    vec4 contact=steps[i];
    float age=t-contact.z;
    if(age<0. || age>1.45 || contact.w==0.)continue;
    vec2 delta=p-contact.xy;
    if(dot(delta,delta)>2.56)continue;
    float r=length(delta);
    float band=r-.085-age*.84;
    float envelope=exp(-band*band*44.)*(1.-smoothstep(.08,1.45,age))*contact.w;
    float phase=band*46.;
    wave.xy+=delta/max(r,.025)*cos(phase)*envelope;
    wave.z+=max(0.,sin(phase))*envelope;
  }
  return wave;
}`;

export function beachTracks({
  time,
  sea,
  kerb,
  sandY,
}: {
  time: { value: number };
  sea: number;
  kerb: number;
  sandY: (x: number, z: number) => number;
}) {
  const reflections = {
    visitors: {
      value: Array.from({ length: visitors }, () => new T.Vector4()),
    },
    visitorCount: { value: 0 },
  };
  function reflectVisitor(x: number, y: number, z: number, height: number) {
    const count = reflections.visitorCount;
    if (y > sea + 0.73 || count.value >= visitors) return;
    reflections.visitors.value[count.value++].set(x, y, z, height);
  }
  const steps = {
    value: Array.from({ length: rings }, () => new T.Vector4(0, 0, 0, 0)),
  };
  function waterLevel(z: number) {
    return sea + washHeight(z, time.value);
  }
  // The same contacts drive the rings and the airborne spray. Keep the
  // point of release at the waterline even while the swash is receding.
  const levels = new Float32Array(rings);
  const spray = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshBasicMaterial({
      color: 0xc8d5e3,
      transparent: true,
      opacity: 0.69,
      depthWrite: false,
    }),
    rings * 10,
  );
  spray.name = "Shore spray";
  spray.count = 0;
  spray.visible = false;
  spray.frustumCulled = false;
  spray.userData.always = true;
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage);
  spray.renderOrder = 3;
  const drop = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    velocity = new T.Vector3();
  function splash(x: number, z: number, scale: number) {
    const level = waterLevel(z);
    if (sandY(x, z) >= level) return false;
    levels[ring] = level;
    steps.value[ring].set(x, z, time.value, scale);
    ring = (ring + 1) % rings;
    return true;
  }
  function updateSpray() {
    spray.count = 0;
    for (let i = 0; i < rings; i++) {
      const contact = steps.value[i];
      const age = time.value - contact.z;
      if (!contact.w || age < 0 || age > 0.51) continue;
      for (let j = 0; j < 10; j++) {
        const angle = i * 4.72 + j * 2.4;
        const speed = (0.61 + 0.24 * Math.sin(j * 7.7)) * contact.w;
        const lift = (1.68 + 0.62 * Math.cos(angle * 3)) * Math.sqrt(contact.w);
        const y = age * (lift - 4.905 * age);
        if (y <= 0) continue;
        const dx = Math.cos(angle),
          dz = Math.sin(angle);
        const reach = 0.052 + age * speed;
        drop.position.set(
          contact.x + dx * reach,
          levels[i] + y,
          contact.y + dz * reach,
        );
        const r = (0.009 + 0.004 * Math.sin(angle)) * contact.w;
        drop.scale.set(r, r * (1 + Math.abs(lift - 9.81 * age) * 0.81), r);
        velocity.set(dx * speed, lift - 9.81 * age, dz * speed).normalize();
        drop.quaternion.setFromUnitVectors(up, velocity);
        drop.updateMatrix();
        spray.setMatrixAt(spray.count++, drop.matrix);
      }
    }
    spray.visible = spray.count > 0;
    if (spray.visible) spray.instanceMatrix.needsUpdate = true;
  }
  const geometry = new T.PlaneGeometry(0.23, 0.405);
  const stamps = new T.InstancedBufferAttribute(
    new Float32Array(capacity * 3),
    3,
  );
  geometry.setAttribute("stamp", stamps);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time },
    vertexShader: `
      attribute vec3 stamp;
      uniform float time;
      varying vec2 sole;
      varying float fade;
      void main(){
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.);
        sole=(uv-.5)*vec2(1.85*stamp.y,-1.63);
        float age=(time-stamp.x)/stamp.z;
        fade=(1.-smoothstep(.54,1.,age))*smoothstep(0.,.075,time-stamp.x);
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec2 sole;
      varying float fade;
      float printField(vec2 p){
        float arch=.13*exp(-95.*(p.y+.074)*(p.y+.074));
        p.x+=arch;
        float toe=length(vec2(p.x*(1.+arch),p.y-.235)*vec2(2.24,2.68));
        float heel=length((p-vec2(-.035,-.355))*vec2(2.96,3.74));
        return min(toe,heel);
      }
      void main(){
        vec2 p=sole;
        float d=printField(p)+.042*sin(p.x*31.+p.y*12.)*sin(p.y*44.);
        float rim=1.-smoothstep(.04,.29,abs(d-1.));
        float pit=1.-smoothstep(.68,1.07,d);
        float tread=sin(47.*(p.y-.19*abs(p.x)));
        float detail=1.-smoothstep(.018,.084,fwidth(p.y));
        float shade=pit*(.51+.095*tread*detail);
        float lip=rim*max(0.,.125-.17*p.x);
        float strength=mix(shade,lip,smoothstep(.88,1.02,d));
        vec3 color=mix(vec3(.032,.016,.011),vec3(.23,.128,.064),smoothstep(.86,1.01,d));
        gl_FragColor=vec4(color,strength*fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const prints = new T.InstancedMesh(geometry, material, capacity);
  prints.name = "Chowpatty footfalls";
  prints.count = 0;
  prints.frustumCulled = false;
  prints.userData.underfoot = true;
  prints.renderOrder = 1;
  const last = new WeakMap<T.Object3D, T.Vector3[]>();
  let mark = 0,
    ring = 0;
  const M = new T.Matrix4(),
    across = new T.Vector3(),
    back = new T.Vector3(),
    normal = new T.Vector3();
  function step(
    walker: T.Object3D,
    side: number,
    x: number,
    z: number,
    yaw: number,
    scale: number,
  ) {
    if (x >= kerb - 0.12 || x < -79 || z < 14 || z > 237) return;
    let feet = last.get(walker);
    if (!feet)
      last.set(
        walker,
        (feet = [new T.Vector3(Infinity, 0, 0), new T.Vector3(Infinity, 0, 0)]),
      );
    const prev = feet[side],
      t = time.value;
    // Planted shoes can slide a few centimetres while the ankle rolls.
    if (
      (prev.x - x) ** 2 + (prev.z - z) ** 2 < (0.46 * scale) ** 2 ||
      (t - prev.y < 0.28 && Number.isFinite(prev.x))
    )
      return;
    prev.set(x, t, z);
    const y = sandY(x, z);
    if (splash(x, z, scale)) return;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    // Fit the sole to the local slope. The thin lip clears the triangulated sand.
    const slope = (dx: number, dz: number) =>
      (sandY(x + 0.14 * dx, z + 0.14 * dz) -
        sandY(x - 0.14 * dx, z - 0.14 * dz)) /
      0.28;
    across.set(c, slope(c, -s), -s).multiplyScalar(scale);
    back.set(-s, slope(-s, -c), -c).multiplyScalar(scale);
    normal.crossVectors(across, back).normalize();
    M.makeBasis(across, back, normal).setPosition(x, y + 0.009, z);
    prints.setMatrixAt(mark, M);
    stamps.setXYZ(
      mark,
      t,
      side ? 1 : -1,
      2 + 14 * T.MathUtils.smoothstep(y - sea, 0.16, 0.7),
    );
    stamps.needsUpdate = prints.instanceMatrix.needsUpdate = true;
    mark = (mark + 1) % capacity;
    prints.count = Math.min(prints.count + 1, capacity);
  }

  let root: T.Object3D | undefined, toes: (T.Object3D | undefined)[];
  const point = new T.Vector3();
  /** The player stands on the map, not on the beach's axes. */
  function playerFootfalls(player: T.Object3D) {
    const at = player.position,
      x = toSiteX(CHOWPATTY, at.x, at.z),
      z = toSiteZ(CHOWPATTY, at.x, at.z);
    if (x > kerb + 0.4 || x < -79 || z < 14 || z > 237) return;
    reflectVisitor(x, player.position.y, z, 1.78);
    if (root !== player) {
      root = player;
      toes = ["RightToeBase", "LeftToeBase"].map((name) =>
        root!.getObjectByName(name),
      );
    }
    for (let side = 0; side < 2; side++) {
      if (!toes[side]) continue;
      toes[side]!.getWorldPosition(point);
      const yaw = root.rotation.y - CHOWPATTY.yaw;
      const px = toSiteX(CHOWPATTY, point.x, point.z) - Math.sin(yaw) * 0.084,
        pz = toSiteZ(CHOWPATTY, point.x, point.z) - Math.cos(yaw) * 0.084;
      if (point.y - sandY(px, pz) < 0.083) step(root, side, px, pz, yaw, 1);
    }
  }
  return {
    prints,
    steps,
    step,
    spray,
    splash,
    waterLevel,
    updateSpray,
    playerFootfalls,
    reflectVisitor,
    reflections,
  };
}
