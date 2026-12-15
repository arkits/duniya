// Builds the dusk far shore (see chowpatty-far.ts) as three draw calls:
// instanced building blocks with procedural lit windows, a dark land ribbon
// with its sea wall, and additive glow points for the street lamps (with
// their stretched reflections on the water). Everything is unlit and does its
// own thin haze, so the lights read through the coastal fog like they do in
// the concept art, and the whole group is hidden away from Chowpatty.
import { bufferSize } from "../render/buffer-size.ts";
import * as T from "three";
import {
  QUAY,
  SHORES,
  farShore,
  shoreAt,
  shoreLength,
} from "./chowpatty-far.ts";
import type { FogExp2 } from "three";

const HASH = `
float fh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}`;

/**
 * @param uniforms shared with chowpatty
 * @param seaY still-water height
 */
export function createFarShore(
  uniforms: { night: { value: number }; time: { value: number } },
  seaY: number,
): { group: T.Group; update(fog: T.Fog | T.FogExp2 | null): void } {
  const { buildings, lights, lamps, trees } = farShore();
  const group = new T.Group();
  group.name = "chowpatty-far-shore";
  const fogColor = { value: new T.Color(0x715d70) },
    fogDensity = { value: 0.0032 };
  const shared = {
    night: uniforms.night,
    time: uniforms.time,
    fogColor,
    fogDensity,
  };

  // ---- buildings: unit box with its base at y = 0
  const box = new T.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0);
  const n = buildings.length;
  const geo = box;
  const tint = new Float32Array(n * 3),
    par = new Float32Array(n * 4);
  const mesh = new T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>(
    geo,
    null!,
    n,
  );
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0);
  buildings.forEach((b, i) => {
    q.setFromAxisAngle(up, b.yaw);
    m4.compose(
      new T.Vector3(b.x, seaY + QUAY, b.z),
      q,
      new T.Vector3(b.w, b.h, b.d),
    );
    mesh.setMatrixAt(i, m4);
    tint.set(b.tint, i * 3);
    par.set([b.lit, b.warm, (b.seed % 997) / 997, b.h], i * 4);
  });
  geo.setAttribute("tint", new T.InstancedBufferAttribute(tint, 3));
  geo.setAttribute("par", new T.InstancedBufferAttribute(par, 4));
  mesh.material = new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: `attribute vec3 tint;attribute vec4 par;
      varying vec3 vW,vN,vTint;varying vec4 vPar;
      void main(){
        vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
        vW=w.xyz;vN=normalize(mat3(modelMatrix*instanceMatrix)*normal);
        vTint=tint;vPar=par;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader:
      `uniform float night,time,fogDensity;uniform vec3 fogColor;
      varying vec3 vW,vN,vTint;varying vec4 vPar;` +
      HASH +
      `
      void main(){
        vec3 n=normalize(vN);
        float d=length(vW-cameraPosition);
        float haze=1.-exp(-pow(d*fogDensity*.42,2.));
        float through=exp(-pow(d*fogDensity*.36,2.));
        vec3 base=vTint*(.75+.5*clamp(n.y,0.,1.));
        // dusk sky picked up on faces turned towards the afterglow (-x)
        base+=vec3(.05,.035,.06)*max(-n.x,0.)*.6;
        vec3 glow=vec3(0.);
        if(abs(n.y)<.5){
          vec2 t=normalize(vec2(-n.z,n.x));
          float u=dot(vW.xz,t), v=vW.y-(${(seaY + QUAY).toFixed(2)})-.6;
          // Vary storey height and bay widths per building. Some are long
          // horizontal office strips, others have narrow apartment windows.
          float style=fract(vPar.z*71.19);
          vec2 c=vec2(u/(2.55+style*1.43),v/(3.05+.58*vPar.z));
          vec2 id=floor(c), f=fract(c);
          vec2 fw=fwidth(c);
          vec2 margin=mix(vec2(.065,.27),vec2(.26,.17),style);
          vec2 lo=smoothstep(margin-fw,margin+fw,f);
          vec2 hi=1.-smoothstep(1.-margin-fw,1.-margin+fw,f);
          float pane=lo.x*lo.y*hi.x*hi.y;
          float r=fh(vec3(id,vPar.z*311.+floor(dot(n.xz,vec2(1.,2.))*3.)));
          float r2=fh(vec3(id.yx*1.37,vPar.z*97.));
          // floors light up in runs, not salt-and-pepper
          float run=fh(vec3(floor(id.x/3.),id.y,vPar.z*53.));
          float occupied=fh(vec3(id.y,vPar.z*123.,4.));
          float lit=step(r,vPar.x*(.22+1.14*run)*(.53+.9*occupied));
          lit*=step(.5,v)*step(v,vPar.w-1.5);
          vec3 warm=mix(vec3(1.,.55,.22),vec3(1.,.74,.42),r2);
          vec3 cool=mix(vec3(.7,.8,1.),vec3(.95,.95,.8),r2)*.8;
          vec3 col=mix(cool,warm,step(r2,vPar.y));
          float b=.24+1.04*fh(vec3(id*1.7,vPar.z));
          // far away the grid is below a pixel: use its average instead
          float fine=smoothstep(.35,.9,max(fw.x,fw.y));
          float avg=vPar.x*.6*.3;
          glow=mix(col*b*lit*pane,vec3(.89,.73,.56)*avg,fine)*.76;
          base=mix(base,base*.6+vec3(.012,.016,.03),pane*(1.-fine));
          // street-level shopfronts
          float shop=(1.-step(4.2,v+.6))*step(.4,fh(vec3(floor(u/6.),vPar.z,7.)));
          glow+=vec3(1.,.62,.3)*shop*.55;
        } else if(n.y>.5){
          // roof clutter: water tanks catch a little sky
          base*=.8;
        }
        vec3 col=mix(base,fogColor,haze)+glow*through*night;
        gl_FragColor=vec4(col,1.);
      }`,
  });
  mesh.frustumCulled = false;
  mesh.name = "chowpatty-far-buildings";
  group.add(mesh);

  // ---- land ribbons from the water's edge inland, with a sea wall lip
  {
    const pos = [],
      idx = [];
    for (const pts of SHORES) {
      const L = shoreLength(pts),
        segs = Math.ceil(L / 15),
        b0 = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const p = shoreAt(pts, (i / segs) * L)!;
        for (const [off, y] of [
          [-1.5, seaY - 0.3],
          [0, seaY + QUAY],
          [0.4, seaY + QUAY],
          [220, seaY + QUAY],
        ])
          pos.push(p.x + p.nx * off, y, p.z + p.nz * off);
      }
      for (let i = 0; i < segs; i++)
        for (let j = 0; j < 3; j++) {
          const a = b0 + i * 4 + j,
            b = a + 4;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const land = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: shared,
        side: T.DoubleSide,
        vertexShader:
          "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
        fragmentShader: `uniform float fogDensity;uniform vec3 fogColor;varying vec3 vW;
          void main(){float d=length(vW-cameraPosition);
          float haze=1.-exp(-pow(d*fogDensity*.62,2.));
          gl_FragColor=vec4(mix(vec3(.03,.028,.03),fogColor,haze),1.);}`,
      }),
    );
    land.frustumCulled = false;
    group.add(land);
  }

  // ---- promenade trees: dark lumpy crowns between the lamps
  {
    const crown = new T.IcosahedronGeometry(1, 1);
    const p = crown.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = 1 + 0.18 * Math.sin(x * 7 + z * 5) * Math.cos(y * 6);
      p.setXYZ(i, x * k, y * k * 0.75, z * k);
    }
    crown.computeVertexNormals();
    const tm = new T.InstancedMesh(
      crown,
      new T.ShaderMaterial({
        uniforms: shared,
        vertexShader:
          "varying vec3 vW,vN;void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*w;}",
        fragmentShader: `uniform float fogDensity,night;uniform vec3 fogColor;varying vec3 vW,vN;
          void main(){float d=length(vW-cameraPosition);
          float haze=1.-exp(-pow(d*fogDensity*.62,2.));
          // lamp light catches the underside of the canopy
          vec3 c=vec3(.018,.026,.016)+vec3(.09,.05,.018)*max(-vN.y,0.)*night;
          gl_FragColor=vec4(mix(c,fogColor,haze),1.);}`,
      }),
      trees.length,
    );
    const m4 = new T.Matrix4();
    trees.forEach((t, i) => {
      m4.makeScale(t.r, t.r, t.r).setPosition(
        t.x,
        seaY + QUAY + t.h - t.r * 0.4,
        t.z,
      );
      tm.setMatrixAt(i, m4);
    });
    tm.frustumCulled = false;
    group.add(tm);
  }

  // ---- lamps, beacons and their reflections
  {
    const pos = [],
      tint = [],
      size = [],
      kind = [];
    for (const [x, y, z, s, r, g, b] of lights) {
      pos.push(x, seaY + QUAY + y, z);
      tint.push(r, g, b);
      size.push(s);
      kind.push(0);
    }
    // the sea-wall lamps leave long wobbling streaks on the water
    for (const [x, z, sx, sz] of lamps) {
      pos.push(x + sx * 19, seaY + 0.05, z + sz * 19);
      tint.push(1, 0.6, 0.26);
      size.push(22);
      kind.push(1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("tint", new T.Float32BufferAttribute(tint, 3));
    g.setAttribute("size", new T.Float32BufferAttribute(size, 1));
    g.setAttribute("kind", new T.Float32BufferAttribute(kind, 1));
    const scale = { value: 800 };
    const pts = new T.Points(
      g,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { ...shared, scale },
        vertexShader: `attribute vec3 tint;attribute float size,kind;uniform float scale,time,fogDensity;
          varying vec3 vT;varying float vK,vPh;
          void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
          float d=-mv.z;float px=size*scale/d;
          float through=exp(-pow(d*fogDensity*.36,2.));
          vK=kind;vPh=position.x*.7+position.z*.3;
          vT=tint*through*min(1.,px/1.5)*(kind>.5?.33:1.);
          gl_PointSize=clamp(px,1.5,kind>.5?90.:40.);}`,
        fragmentShader: `uniform float night,time;varying vec3 vT;varying float vK,vPh;
          void main(){vec2 c=gl_PointCoord-.5;float g;
            if(vK>.5){
              // vertical streak, broken into ripples
              float w=.06+.04*sin(c.y*40.+time*2.+vPh);
              g=exp(-pow(c.x/w,2.))*smoothstep(.5,.0,abs(c.y))*(.55+.45*sin(c.y*55.-time*3.+vPh));
            } else {float d=length(c)*2.;g=exp(-d*d*9.)*.7+exp(-d*d*60.)*.9;}
            gl_FragColor=vec4(vT*g*night*1.6,1.);}`,
      }),
    );
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    const tmp = new T.Vector2();
    pts.onBeforeRender = (r, _s, cam) => {
      scale.value =
        bufferSize(r, tmp).y /
        (2 *
          Math.tan((((cam as T.PerspectiveCamera).fov || 50) * Math.PI) / 360));
    };
    group.add(pts);
  }

  function update(fog: FogExp2) {
    if (fog) {
      fogColor.value.copy(fog.color);
      if (fog.density !== undefined) fogDensity.value = fog.density;
    }
    group.visible = uniforms.night.value > 0.3;
  }
  return { group, update };
}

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
    dome.position.copy(cam.position);
    dome.updateMatrixWorld();
  };
  return dome;
}
