import * as T from "three";
import { alloys } from "./blade.ts";
import { flowing, joint } from "./sculpt.ts";
import { arms } from "./arms.ts";
import { head } from "./head.ts";
import { bodice, skirt } from "./costume.ts";
import { RULES } from "./fight.ts";
import { patchShader } from "../../render/patch-shader.ts";
import type { createFight } from "./fight.ts";
import type { Materials } from "./blade.ts";

const { sin, cos, PI } = Math;
const ease = T.MathUtils.smootherstep;

// Bind-space veins stay pinned to the moving limbs. Fine capillaries and
// the grazing light both brighten as the spell charges.
function shadowSkin(clock: { value: T.Vector2 }) {
  const skin = new T.MeshStandardMaterial({ color: 0x807594, roughness: 0.54 });
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.motion = clock;
    shader.vertexShader =
      "varying vec3 bindPoint;\n" +
      patchShader(shader.vertexShader, [
        "#include <begin_vertex>",
        "#include <begin_vertex>\nbindPoint=position;",
      ]);
    shader.fragmentShader =
      `uniform vec2 motion; varying vec3 bindPoint;
      float speck(vec2 p){return fract(sin(dot(p,vec2(53.7,91.9)))*4367.45);}
      float noise2d(vec2 p){
        vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(speck(i),speck(i+vec2(1,0)),f.x),mix(speck(i+vec2(0,1)),speck(i+1.),f.x),f.y);
      }\n` +
      patchShader(shader.fragmentShader, [
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      vec2 skinUV=(bindPoint.xy+bindPoint.z*vec2(.47,.27))*.046;
      float n=noise2d(skinUV+.31*noise2d(2.3*skinUV))+.13*noise2d(skinUV*4.1);
      float line=1.-smoothstep(.002,.029,abs(n-.54));
      diffuseColor.rgb*=.75+.32*noise2d(skinUV*13.)+.1*n-.48*line;
      totalEmissiveRadiance+=vec3(.27,.095,.52)*line*motion.y*motion.y;
      totalEmissiveRadiance+=vec3(.14,.09,.25)*pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
    `,
      ]);
  };
  return skin;
}

export function createBoss(maps: Record<string, T.Texture<HTMLImageElement>>) {
  const clock = { value: new T.Vector2() };
  const m = alloys(maps.metal, clock) as Materials;
  m.skin = shadowSkin(clock);
  m.shadow = new T.MeshStandardMaterial({ color: 0x2b1f37 });
  m.velvet = new T.MeshStandardMaterial({
    map: maps.silk,
    side: T.DoubleSide,
    roughness: 0.57,
  });
  m.silk = flowing(m.velvet.clone(), clock);
  m.plum = flowing(m.velvet.clone(), clock);
  m.plum.color.setRGB(2.1, 0.63, 0.86);
  m.trim = flowing(m.bronze.clone(), clock);
  m.ornament = new T.MeshStandardMaterial({
    map: maps.regalia,
    bumpMap: maps.regalia,
    bumpScale: 1,
    emissiveMap: maps.regalia,
    emissive: 0x6e6467,
    roughness: 0.51,
    metalness: 0.18,
    side: T.DoubleSide,
    alphaTest: 0.44,
  });
  const root = new T.Group();
  root.name = "Asuri Simhika";
  root.scale.setScalar(0.00782);
  const torso = joint(root, "spine", 0, 505, 0);
  bodice(torso.parts, m);
  const face = head(torso.parts, m, maps, clock);
  const chains = arms(torso.parts, m);
  const legs = skirt(root, m);
  const palms = chains.filter((a) => a.socket).map((a) => a.socket);
  const blades = chains.filter((a) => a.blade).map((a) => a.blade);
  return {
    root,
    clock,
    palms,
    blades,
    update(dt: number, f: ReturnType<typeof createFight>, player: T.Vector3) {
      const t = f.elapsed,
        death = f.phase === "dead" ? -f.timer : 0;
      const fall = ease(death, 0.08, 1.9);
      const lift =
        f.phase === "charge"
          ? ease(RULES.charge - f.timer, 0, RULES.charge)
          : f.phase === "release"
            ? ease(f.timer, 0, RULES.release)
            : 0;
      const slam =
        f.phase === "release"
          ? ease(RULES.release - f.timer, 0.07, RULES.release)
          : f.phase === "recover"
            ? ease(f.timer, 0.06, RULES.recovery)
            : 0;
      const hit = sin((PI * f.hit) / 0.29);
      const power =
        (0.12 + lift + 0.36 * f.impact + (f.hp < 500 ? 0.19 : 0)) *
        (1 - ease(death, 0, 0.6));
      clock.value.set(t, power + slam);
      const yaw = Math.atan2(player.x, player.z);
      const delta = yaw - root.rotation.y;
      if (!death)
        root.rotation.y +=
          Math.atan2(sin(delta), cos(delta)) * (1 - Math.exp(-dt * 3.4));
      root.visible = death < 2.2;
      root.position.y =
        0.061 * sin(2.2 * t) +
        0.195 * lift -
        0.29 * slam +
        0.28 * ease(death, 0, 0.51) -
        7 * fall;
      torso.pivot.rotation.set(
        0.014 * sin(t * 2.2) -
          0.11 * lift +
          0.24 * slam -
          0.15 * hit +
          0.55 * fall,
        0.045 * sin(t * 1.7) + hit * 0.17,
        0.022 * sin(t * 1.9) + hit * 0.054,
      );
      face.pivot.rotation.set(
        0.082 + 0.14 * slam - 0.17 * lift - 0.2 * hit,
        0.066 * sin(t * 1.3),
        0.044 * sin(t * 2),
      );
      for (const eye of face.eyes) eye.material.opacity = 0.48 + power * 0.6;
      for (const [j, leg] of legs.entries()) {
        leg.rotation.x =
          (0.075 + 0.04 * lift) * sin(t * 1.95 + j * PI) - 0.18 * slam;
        leg.rotation.z = 0.024 * sin(t * 1.6 + j * 3);
      }
      for (const { i, side, shoulder, elbow, grip, blade } of chains) {
        const delay = i * 0.63 + side * 0.45;
        shoulder.rotation.z =
          0.045 * sin(t * 2 + delay) +
          [0.47, 0.33, 0.24][i] * lift -
          [0.72, 0.55, 0.31][i] * slam -
          0.64 * fall;
        shoulder.rotation.y =
          0.048 * cos(t * 1.82 + delay) + 0.24 * lift - 0.54 * slam;
        elbow.rotation.z =
          0.052 * sin(t * 2.1 + delay) + 0.22 * lift - 0.23 * slam;
        grip.rotation.z =
          0.048 * cos(t * 2.35 + delay) + 0.16 * lift - 0.25 * slam;
        if (blade) grip.rotation.x = 0.1 * sin(t * 2 + delay) + 0.28 * lift;
      }
      m.edge.emissiveIntensity = 0.52 + power * 1.9 + slam * 1.1;
      m.skin.emissive.setRGB(hit * 0.38, hit * 0.11, hit * 0.45);
      return { lift, slam, death, power };
    },
  };
}
