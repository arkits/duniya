// Draws the potholes and speed breakers of world/road-bumps.ts.
//
//   const mesh = createBumpMeshes(scene, bumps, { level, low })
//   mesh.update(pos)     every frame. Looks round again once the player has
//                        moved on, a street has arrived or a kind is switched
//
// One instanced mesh of each covers whatever is near the player. A pothole is a
// flat patch on the road: its shader follows the view down into the hole, so
// that nothing has to be cut out of the asphalt. A breaker is a real hump.

import * as T from "three";
import { hump } from "../world/road-bumps.ts";
import { NOISE } from "../world/open/mesh.ts";
import { patchShader } from "./patch-shader.ts";
import type { Bump, RoadBumps } from "../world/road-bumps.ts";
import type { XZ } from "../types/vehicles.ts";

const REACH = 170, // m that they are drawn within
  STRIDE = 16, // m to move before looking round again
  RETRY = 20; // frames between looks for streets still on their way
const PIT = 1.7; // of a pothole's radius that its patch covers, for the rim
const LAYER = 0.004; // m between the streets of road-mesh.ts

/** A unit hump: x across the road, z along it, up to y = 1. */
function humpShape() {
  const ROWS = 14,
    // It slopes down to the gutter at either end.
    columns = [
      [-1, 0],
      [-0.95, 1],
      [0.95, 1],
      [1, 0],
    ],
    position: number[] = [],
    normal: number[] = [],
    index: number[] = [];
  for (let r = -1; r <= ROWS + 1; r++) {
    // The first and the last row go down into the road.
    const skirt = r < 0 || r > ROWS,
      z = Math.max(-1, Math.min(1, (2 * r) / ROWS - 1)),
      slope = -0.5 * Math.PI * Math.sin(Math.PI * z);
    for (const [x, full] of columns) {
      position.push(x, skirt ? -0.5 : hump(z) * full, z);
      normal.push(0, 1, -slope * full);
    }
  }
  const wide = columns.length;
  for (let r = 0; r < ROWS + 2; r++)
    for (let c = 0; c + 1 < wide; c++) {
      const a = r * wide + c,
        b = a + wide;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  shape.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  shape.setIndex(index);
  return shape;
}

function breakerMaterial() {
  const material = new T.MeshStandardMaterial({
    roughness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute vec4 look;varying vec4 vLook;varying vec2 vOn;\n" +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vLook=look;
        vOn=position.xz*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));`,
      ]);
    s.fragmentShader =
      `varying vec4 vLook;varying vec2 vOn;${NOISE}\n` +
      patchShader(
        s.fragmentShader,
        [
          "#include <color_fragment>",
          `float coat;{
          vec2 at=vOn+vLook.x*191.;
          float fp=fwidth(vOn.x)+fwidth(vOn.y);
          float fine=mix(oNoise(at*61.),.5,smoothstep(.006,.03,fp));
          float worn=.6*oNoise(at*vec2(1.7,2.9))+.4*oNoise(at*9.);
          vec3 base=vec3(.078,.074,.07)*(.55+.9*fine)*(.8+.4*worn);
          // Slanting bands, yellow on black or white on bare tar. The tyres of
          // whoever braked too late take them off the crown first.
          float band=(vOn.x+.45*abs(vOn.y))/1.1,
            soft=fwidth(band)+.012,
            on=abs(fract(band)-.5);
          float stripe=smoothstep(.25-soft,.25+soft,on);
          stripe=mix(stripe,.5,smoothstep(.35,.9,fwidth(band)));
          float edge=smoothstep(.98,.9,abs(vOn.y)/vLook.y);
          coat=vLook.z*edge*smoothstep(vLook.w-.16,vLook.w+.16,worn+.35*(fine-.5));
          vec3 paint=vLook.x<.5?mix(vec3(.026),vec3(.74,.47,.1),stripe):vec3(.68,.65,.57);
          if(vLook.x>=.5)coat*=stripe;
          coat*=.88;
          diffuseColor.rgb=mix(base,paint*(.8+.35*fine),coat);}`,
        ],
        [
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor-=.2*coat;",
        ],
      );
  };
  material.customProgramCacheKey = () => "speed-breaker";
  return material;
}

function potholeMaterial(low: boolean) {
  const material = new T.MeshStandardMaterial({
    roughness: 0.95,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -3,
  });
  material.onBeforeCompile = (s) => {
    s.vertexShader =
      `attribute vec4 look;varying vec4 vLook;varying vec2 vOn,vSpan;
      varying vec3 vEye,vRight,vAhead;\n` +
      patchShader(s.vertexShader, [
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec2 size=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
        mat3 turn=mat3(instanceMatrix[0].xyz/size.x,instanceMatrix[1].xyz,instanceMatrix[2].xyz/size.y);
        vLook=look;vSpan=size/${PIT.toFixed(2)};vOn=position.xz*size;
        vEye=(cameraPosition-instanceMatrix[3].xyz)*turn;
        vRight=mat3(viewMatrix)*turn[0];vAhead=mat3(viewMatrix)*turn[2];`,
      ]);
    s.fragmentShader =
      `varying vec4 vLook;varying vec2 vOn,vSpan;varying vec3 vEye,vRight,vAhead;
      float pitRough;vec3 pitNormal;${NOISE}
      // 0 in the middle of the hole, about 1 along its ragged edge.
      float rim(vec2 p){vec2 q=p/vSpan;
        float bite=oNoise(p*6.5+vLook.y*53.);
        return length(q)+.42*(oNoise(q*1.7+vLook.y*97.)-.5)+.2*(bite*bite-.3)+.07*(oNoise(p*23.)-.5);}
      float depthAt(vec2 p){
        return (1.-smoothstep(.6,.96,rim(p)))*(.84+.16*oNoise(p*8.+11.));}\n` +
      patchShader(
        s.fragmentShader,
        [
          "#include <color_fragment>",
          `{
          // Down along the view until it meets the side or the bottom.
          vec3 ray=normalize(vec3(vOn.x,0.,vOn.y)-vEye);
          vec2 run=ray.xz/max(-ray.y,.07)*vLook.x;
          const float STEPS=${low ? "5." : "10."};
          float deep=0.,before=depthAt(vOn),gap=before;
          if(before>.01)for(float i=1.;i<=STEPS;i++){
            float k=i/STEPS,now=depthAt(vOn+run*k)-k;
            if(now<=0.){deep=(i-1.+gap/max(gap-now,.0001))/STEPS;break;}
            gap=now;deep=k;
          }
          bool wet=deep>vLook.z;
          deep=min(deep,vLook.z);
          vec2 at=vOn+run*deep;
          float fp=length(fwidth(vOn)),near=1.-smoothstep(.008,.04,fp),
            r=rim(at),out_=rim(vOn);
          float stone=mix(.5,oNoise(at*34.+vLook.y*31.),near),
            grit=mix(.5,oNoise(at*88.),near);
          // The cut edge of the tar, then the rubble of the bed below it.
          vec3 tar=vec3(.034,.032,.03)*(.6+.9*stone);
          vec3 bed=mix(vec3(.1,.077,.055),vec3(.2,.172,.14),stone)*(.5+.85*grit);
          vec3 base=mix(tar,bed,smoothstep(.3,.75,deep));
          base*=1.-.5*smoothstep(.1,.6,deep)*smoothstep(.3,.85,r);
          pitRough=.97;
          vec2 e=vec2(.018,0.);
          pitNormal=vec3(depthAt(at+e)-depthAt(at-e),0.,depthAt(at+e.yx)-depthAt(at-e.yx))*vLook.x/.036;
          pitNormal+=.5*near*vec3(stone-.5,0.,grit-.5);
          pitNormal.y=1.;
          if(wet){
            // Last night's rain, brown with silt, and the sky on it.
            float graze=pow(1.-clamp(-ray.y,0.,1.),4.);
            base=mix(vec3(.044,.033,.022),vec3(.15,.165,.175),.1+.7*graze);
            pitRough=.07;
            pitNormal=vec3(.03*(oNoise(at*6.)-.5),1.,.03*(oNoise(at*6.+9.)-.5));
          }
          float inside=smoothstep(.0,.05,before);
          // Round it the surface is cracked and strewn with what came out.
          float halo=1.-smoothstep(.95,1.5,out_);
          float crack=(1.-smoothstep(.0,.035+fp,abs(oNoise(vOn*5.+vLook.y*71.)-.5)))*halo*near;
          float loose=halo*smoothstep(.35,.8,oNoise(vOn*13.+5.)*.6+.4*grit);
          float lip=smoothstep(1.06,.97,out_);
          vec3 round_=mix(vec3(.15,.128,.102)*(.6+.8*stone),vec3(.028),crack);
          round_=mix(round_,vec3(.125,.115,.103)*(.5+.9*grit),lip);
          diffuseColor.rgb=mix(round_,base,inside);
          diffuseColor.a=max(inside,max(.75*crack,max(.6*loose,lip*(.25+.6*grit))));
          pitRough=mix(.95,pitRough,inside);
          pitNormal=mix(vec3(0.,1.,0.),pitNormal,inside);}`,
        ],
        [
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor=pitRough;",
        ],
        [
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          pitNormal=normalize(pitNormal);
          normal=normalize(vRight*pitNormal.x+cross(vAhead,vRight)*pitNormal.y+vAhead*pitNormal.z);`,
        ],
      );
  };
  material.customProgramCacheKey = () => "pothole-" + low;
  return material;
}

export function createBumpMeshes(
  scene: T.Object3D,
  bumps: RoadBumps,
  {
    level,
    low = false,
  }: {
    /** The road as drawn at a point, or null until the street is there. */
    level: (x: number, z: number) => number | null;
    low?: boolean;
  },
) {
  const flat = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const layer = (
    name: string,
    shape: T.BufferGeometry,
    material: T.Material,
    room: number,
  ) => {
    const mesh = new T.InstancedMesh(shape, material, room),
      look = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4);
    look.setUsage(T.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    shape.setAttribute("look", look);
    mesh.name = name;
    mesh.count = 0;
    mesh.frustumCulled = false; // always round the player
    mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, look, room };
  };
  const pits = layer("Potholes", flat, potholeMaterial(low), 1200),
    humps = layer("Speed breakers", humpShape(), breakerMaterial(), 120);
  pits.mesh.renderOrder = 1;
  pits.mesh.userData.underfoot = true;

  const matrix = new T.Matrix4(),
    right = new T.Vector3(),
    up = new T.Vector3(),
    ahead = new T.Vector3();
  /** @returns whether the road under it is there yet */
  function put(b: Bump) {
    const pit = b.kind === "pothole",
      { mesh, look, room } = pit ? pits : humps;
    if (mesh.count >= room) return true;
    const y = level(b.x, b.z);
    if (y === null) return false;
    const before = level(b.x - b.dx, b.z - b.dz) ?? y,
      after = level(b.x + b.dx, b.z + b.dz) ?? y;
    ahead.set(b.dx, (after - before) / 2, b.dz).normalize();
    right.set(b.dz, 0, -b.dx);
    up.crossVectors(ahead, right);
    const i = mesh.count++,
      grow = pit ? PIT : 1;
    matrix.makeBasis(
      right.multiplyScalar(b.wide * grow),
      up.multiplyScalar(pit ? 1 : b.size),
      ahead.multiplyScalar(b.long * grow),
    );
    matrix.setPosition(
      b.x,
      y + (b.street?.layer ?? 0) * LAYER + (pit ? 0.008 : 0.004),
      b.z,
    );
    mesh.setMatrixAt(i, matrix);
    const other = (b.seed * 7.31) % 1;
    if (pit)
      // How deep, which one, and how far down the water stands, if it does.
      look.setXYZW(i, b.size, b.seed, other < 0.3 ? 0.3 + other : 2, 0);
    // Some were never painted, and some not since the last election.
    else
      look.setXYZW(i, b.seed, b.long, other < 0.22 ? 0 : 1, 0.2 + 0.3 * other);
    return true;
  }

  let x = Infinity,
    z = Infinity,
    shown = "",
    waiting = 0; // frames until the next look for what had no street yet
  return {
    update(pos: XZ) {
      const now = `${bumps.show.potholes} ${bumps.show.breakers}`;
      if (
        Math.hypot(pos.x - x, pos.z - z) < STRIDE &&
        now === shown &&
        !(waiting && !--waiting)
      )
        return;
      ({ x, z } = pos);
      shown = now;
      waiting = 0;
      pits.mesh.count = humps.mesh.count = 0;
      for (const b of bumps.all)
        if (
          Math.abs(b.x - x) < REACH &&
          Math.abs(b.z - z) < REACH &&
          bumps.shown(b) &&
          !put(b)
        )
          waiting = RETRY;
      for (const { mesh, look } of [pits, humps]) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = look.needsUpdate = true;
      }
    },
  };
}
