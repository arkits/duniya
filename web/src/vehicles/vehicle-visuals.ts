import * as T from "three";
import { animateBullocks } from "./bullocks.ts";
import { fitCoachwork } from "./coachwork.ts";
import { turnSignal } from "./turn-signal.ts";
import { patchShader } from "../render/patch-shader.ts";
import { onRestored } from "../render/restored.ts";
import { plainColors } from "../render/shared-shaders.ts";
import type { Model } from "../types/people.ts";
import type { Vehicle } from "../types/vehicles.ts";

// One shared street-level reflection probe. Render before adding dynamic actors.
export function finishVehicles(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  models: Model[],
  evening: T.IUniform<number>,
) {
  const reflect = (into?: T.WebGLCubeRenderTarget) => {
    const target = new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType });
    const probe = new T.CubeCamera(0.25, 950, target);
    probe.position.set(73, 1.45, 21);
    probe.update(renderer, scene);
    const pmrem = new T.PMREMGenerator(renderer);
    const out = pmrem.fromCubemap(target.texture, into);
    target.dispose();
    pmrem.dispose();
    return out;
  };
  const street = reflect(),
    reflection = street.texture;
  onRestored(renderer, () => reflect(street));
  fitCoachwork(models, reflection, evening);
  const lacquered = new Map();
  for (const model of models)
    model.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (CLEARCOAT[o.material.name]) {
        if (!lacquered.has(o.material))
          lacquered.set(o.material, lacquer(o.material, reflection));
        o.material = lacquered.get(o.material);
      }
      const m = o.material;
      if (o.name === "Enamel") {
        m.metalness = 0.38;
        m.roughness = 0.25;
      }
      if (
        m.name === "FleetPaint" ||
        o.name === "Body" ||
        m.name === "a73829" ||
        m.name === "e3d3b2" ||
        m.name === "43545a" ||
        m.name === "19181b" ||
        m.name === "24262a" ||
        m.name === "e6a21a" ||
        m.name === "PremierPaint" ||
        m.name === "OmniPaint"
      ) {
        m.userData.grime = 1;
      }
      plainColors(o);
      // The rest stays clean, but with the same shader.
      if (
        m.userData.grime ||
        (m.isMeshStandardMaterial &&
          m.onBeforeCompile === T.Material.prototype.onBeforeCompile &&
          !m.map &&
          !m.vertexColors)
      ) {
        m.onBeforeCompile = function (
          this: T.MeshStandardMaterial,
          shader: T.WebGLProgramParametersWithUniforms,
        ) {
          weather(shader, m.userData.grime ?? 0, evening, this);
        };
        m.customProgramCacheKey = () => "weathered";
      }
      if (m.name === "FleetSigns" || o.name === "WaterTank")
        m.map.anisotropy = 8;
      if (m.name === "FleetGlass") {
        m.depthWrite = false;
        m.forceSinglePass = true;
      }
      if (
        o.name === "Windows" ||
        m.name === "324859" ||
        m.name === "FleetGlass"
      ) {
        m.envMap = reflection;
        m.envMapIntensity = 1.4;
      }
      if (m.name === "a9aaab") {
        m.metalness = 0.86;
        m.roughness = 0.188;
      }
      if (m.name === "19181b") {
        m.color.set(0x292927);
        m.roughness = 0.85;
      }
      if (m.name === "43545a") m.color.set(0x485c69);
      if (m.name === "e6a21a") m.color.set(0xf1b938);
      if (m.name === "324859") {
        m.envMap = reflection;
        m.envMapIntensity = 2.15;
        m.metalness = 0.68;
        m.roughness = 0.12;
        m.color.set(0x4b5150);
      }
      if (m.name === "PremierPaint" || m.name === "OmniPaint") {
        m.envMap = reflection;
        m.envMapIntensity = 1.1;
        m.roughness = 0.36;
        m.metalness = 0.12;
        if (m.map) m.map.anisotropy = 8;
      }
      if (["43545a", "24262a", "e6a21a", "a9aaab"].includes(m.name)) {
        m.envMap = reflection;
        m.envMapIntensity = m.name === "43545a" ? 1.7 : 1.15;
        m.roughness = m.name === "43545a" ? 0.075 : 0.215;
      }
      if (m.name === "43545a") {
        m.metalness = 0.48;
        m.transparent = true;
        // The van has open frames with a pane on each side of the cabin.
        m.opacity = o.name === "Windows" ? 0.4 : 0.53;
        m.depthWrite = false;
        o.castShadow = false;
      }
      if (m.name === "24262a") m.metalness = 0.42;
    });
}
// Enamel paints get a clear lacquer layer: sharp street reflections over a
// softer, grimier base coat. [clearcoat, clearcoat roughness]
const CLEARCOAT: Record<string, [coat: number, roughness: number]> = {
  FleetPaint: [0.92, 0.086],
  Enamel: [1, 0.085],
  PremierPaint: [1, 0.07],
  OmniPaint: [0.9, 0.09],
  "24262a": [1, 0.06],
  e6a21a: [0.85, 0.1],
};
function lacquer(source: T.MeshStandardMaterial, reflection: T.Texture) {
  const m = new T.MeshPhysicalMaterial();
  T.MeshStandardMaterial.prototype.copy.call(m, source);
  m.defines = { STANDARD: "", PHYSICAL: "" };
  [m.clearcoat, m.clearcoatRoughness] = CLEARCOAT[source.name];
  m.envMap = reflection;
  return m;
}
// Lamps that come on by themselves, by the names scripts/bus.py gives them.
const AMBER = 0xff5200,
  signalLamps: Record<string, number> = {
    IndicatorLeft: 1,
    IndicatorRight: -1,
  };
const REVERSING = 0.2; // m/s backwards that the white lamp comes on at
const tailLamps = new Set(["a71512", "e83727", "ec2521"]);
// Object-space grime sticks to the shell while the car moves. Film on the
// lower sills and a finer mist higher up also break up specular highlights.
function weather(
  shader: T.WebGLProgramParametersWithUniforms,
  grime: number,
  evening: T.IUniform<number>,
  material: T.MeshStandardMaterial,
) {
  shader.uniforms.evening = evening;
  shader.uniforms.lamp = material.userData.headlamps ?? {
    value: tailLamps.has(material.name) ? -1 : 0,
  };
  shader.uniforms.grime = { value: grime };
  shader.vertexShader =
    "varying vec3 panelPos;\n" +
    patchShader(shader.vertexShader, [
      "#include <begin_vertex>",
      "#include <begin_vertex>\npanelPos=position;",
    ]);
  shader.fragmentShader =
    `varying vec3 panelPos;uniform float grime,evening,lamp;
 float speckle(vec3 p){
   p=fract(p*vec3(.1031,.11369,.13787));
   p+=dot(p,p.yzx+19.19);
   return fract((p.x+p.y)*p.z);
 }\n` +
    patchShader(
      shader.fragmentShader,
      [
        "#include <map_fragment>",
        `
 #include <map_fragment>
 float dirt=0.;
 if(grime>0.){
 vec3 p=panelPos;
 float grains=speckle(floor(p*344.));
 float spots=speckle(floor(p*109.));
 float track=speckle(floor(p*vec3(45.,1.9,42.)));
 float soil=.52*(1.-smoothstep(.2,.84,p.y))+.14*track;
 dirt=(.12+.5*grains+.29*spots)*(.07+soil);
 diffuseColor.rgb*=.93+.16*grains-.15*track*spots;
 float black=1.-smoothstep(.01,.11,diffuseColor.r);
 diffuseColor.rgb+=vec3(.012,.014,.016)*black;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.159,.123,.083),dirt*.58);
 }
 `,
      ],
      [
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        // Buses and autos share the pale lens with the reversing light.
        totalEmissiveRadiance+=max(lamp,0.)*evening*step(panelPos.z,-1.)*vec3(5.,4.2,2.8);
        // Keep crushed lamps dark and braking brighter than running lights.
        if(lamp<0.)totalEmissiveRadiance*=1.+7.*evening*(1.-smoothstep(.1,1.,emissive.r));`,
      ],
      [
        "#include <roughnessmap_fragment>",
        `
 #include <roughnessmap_fragment>
 if(grime>0.)roughnessFactor=clamp(roughnessFactor+.56*dirt,.1,.94);
 `,
      ],
    );
}
export const AUTO_BARS = 0.5; // of the wheel's lock, which is past the driver's reach
const DROOP = 0.045; // m a wheel hangs down when its side lifts
// From front axle to top yoke in motorbike.py, after glTF axis conversion.
export const BIKE_STEERING = [0, 0.678, 0.232] as const;
const forward = new T.Vector3(),
  delta = new T.Vector3(),
  steeringAxis = new T.Vector3(...BIKE_STEERING).normalize();
// Needles of the dials modelled on open vehicles: km/h at the end of the scale
// and how far either side of upright it runs. Cabins have their own gauges.
const needles: Record<string, [top: number, sweep: number]> = {
  CruiserNeedle: [160, 2.3],
  BikeNeedle: [160, 2.3],
  BulletNeedle: [160, 2.3],
  ScooterNeedle: [100, 2.3],
  AutoNeedle: [80, 2.2],
  TractorNeedle: [40, 2.275],
  LoaderNeedle: [60, 2.275],
};
function speedometerOf(root: Vehicle) {
  for (const [name, [top, sweep]] of Object.entries(needles)) {
    const needle = root.getObjectByName(name);
    if (!needle) continue;
    needle.userData.fine = 0.02; // drawn only close up, and casts no shadow
    const turn = (speed: number) => {
      const kmh = Math.abs(speed) * 3.6;
      needle.rotation.z = sweep * (1 - 2 * Math.min(1, kmh / top));
    };
    turn(0);
    return turn;
  }
}
/** Cloning a material leaves its shader patch behind. */
function ownCopy(material: T.MeshStandardMaterial) {
  const m = material.clone();
  m.onBeforeCompile = material.onBeforeCompile;
  m.customProgramCacheKey = material.customProgramCacheKey;
  return m;
}
export function animateVehicle(root: Vehicle) {
  const wheels: T.Object3D[] = [],
    lights: T.MeshStandardMaterial[] = [],
    headlights = { value: 0 };
  const indicators: [side: number, lamp: T.MeshStandardMaterial][] = [],
    reversing: T.MeshStandardMaterial[] = [],
    signal = turnSignal();
  const walk =
    root.userData.riderPose === "cart" ? animateBullocks(root) : null;
  const steering =
    root.userData.riderPose === "tractor" &&
    (root.getObjectByName("TractorSteering") ??
      root.getObjectByName("LoaderSteering"));
  const fork = root.getObjectByName("Fork");
  const handlebar = root.userData.auto && root.getObjectByName("AutoSteering");
  const cruiser = root.userData.riderPose === "cruiser";
  const speedometer = speedometerOf(root);
  const beacons: T.MeshStandardMaterial[] = [];
  let flashTime = 0;
  const crank = root.userData.bicycle && root.getObjectByName("Crank");
  const stand =
    (root.userData.scooter ||
      cruiser ||
      crank ||
      root.userData.model === "Bullet") &&
    root.getObjectByName("Stand");
  const wheelbase = fork
    ? -2 * fork.position.z
    : (root.userData.wheelbase ?? 2.4);
  const axis = crank
    ? new T.Vector3(0, 0.635, 0.2).normalize()
    : root.userData.scooter
      ? new T.Vector3(0, 0.755, 0.203).normalize()
      : cruiser
        ? new T.Vector3(0, 1, 0.625).normalize()
        : steeringAxis;
  if (fork) fork.rotation.order = "YZX";
  root.traverse((o) => {
    if (o.name.startsWith("Wheel")) {
      o.rotation.order = fork ? "YZX" : "YXZ";
      wheels.push(o);
    }
    if (o.isMesh && o.material.name === "AmbulanceBeacon") {
      o.material = ownCopy(o.material);
      beacons.push(o.material);
    }
    if (
      o.isMesh &&
      !o.name.startsWith("Wheel") &&
      (o.material.userData.headlamps || o.material.name === "fff2d5")
    ) {
      o.material = ownCopy(o.material);
      o.material.userData.headlamps = headlights;
    }
    if (o.isMesh && tailLamps.has(o.material.name)) {
      o.material = ownCopy(o.material);
      o.material.emissive.set(0xff2108);
      lights.push(o.material);
    }
    const side = o.isMesh && signalLamps[o.material.name];
    if (side) {
      o.material = ownCopy(o.material);
      o.material.emissive.set(AMBER);
      o.material.emissiveIntensity = 0;
      indicators.push([side, o.material]);
    }
    if (o.isMesh && o.material.name === "ReversingLamp") {
      o.material = ownCopy(o.material);
      o.material.emissive.set(0xfff1d8);
      o.material.emissiveIntensity = 0;
      reversing.push(o.material);
    }
  });
  const hubs = wheels.map((wheel) => wheel.position.y);
  // The contact shadow stays flat on the road.
  const contact = root.children.find(
    (o) => o.userData.groundShadow && !o.userData.shadowOnly,
  );
  const last = root.position.clone();
  let heading = root.rotation.y;
  /** @param resting whether its parts are not drawn, only a stand-in if any */
  return (dt: number, braking?: boolean, running = false, resting = false) => {
    const distance = delta
      .subVectors(root.position, last)
      .dot(forward.set(0, 0, -1).applyQuaternion(root.quaternion));
    const turn = root.rotation.y - heading;
    last.copy(root.position);
    heading = root.rotation.y;
    if (!root.visible) return;

    const angle =
      Math.abs(distance) > 0.001
        ? T.MathUtils.clamp(
            Math.atan((wheelbase * Math.sin(turn)) / distance),
            -0.55,
            0.55,
          )
        : 0;
    const steer = root.userData.physics?.steer ?? angle;
    const steered = T.MathUtils.damp(root.userData.steered ?? 0, steer, 13, dt);
    root.userData.steered = steered;
    if (!resting) turnParts(dt, distance, turn, steer, steered, braking);
    // Nightfall scales the lenses in the shader, including while previewing
    // the time on pause. Each driver switches their own set on and off.
    const { parts } = root.userData;
    headlights.value = running && (parts?.front ?? 0) < 0.6 ? 1 : 0;
    // Smashed tail-lamps stay dark.
    const lit = (parts?.rear ?? 0) < 0.6;
    for (const m of lights)
      m.emissiveIntensity = !lit ? 0 : braking ? 2.4 : running ? 0.085 : 0;
    if (indicators.length) {
      const { physics, signal: said } = root.userData,
        now = signal(
          dt,
          running ? { steer, signal: physics ? undefined : said } : null,
        );
      for (const [side, m] of indicators)
        m.emissiveIntensity = lit && now === side ? 1.9 : 0;
    }
    if (reversing.length) {
      const pace =
        root.userData.physics?.speed ?? distance / Math.max(dt, 0.001);
      for (const m of reversing)
        m.emissiveIntensity = lit && running && pace < -REVERSING ? 1.8 : 0;
    }
  };
  /** Wheels, steering and whatever else moves on it. */
  function turnParts(
    dt: number,
    distance: number,
    turn: number,
    steer: number,
    steered: number,
    braking?: boolean,
  ) {
    speedometer?.(
      root.userData.physics?.speed ?? distance / Math.max(dt, 0.001),
    );
    if (beacons.length) {
      flashTime = (flashTime + dt) % 0.92;
      // Two short pulses on each side, alternating while the van moves.
      const pulse = flashTime % 0.46;
      const lit =
        Math.abs(distance) > 0.18 * dt &&
        (pulse < 0.084 || (pulse > 0.144 && pulse < 0.228));
      for (const [i, m] of beacons.entries())
        m.emissiveIntensity =
          lit && i === Math.floor(flashTime / 0.46) ? 5 : 0.09;
    }
    walk?.(dt, distance, turn, steer);
    if (steering) steering.rotation.z = steer * 1.82;
    if (handlebar) {
      handlebar.rotation.y = steered * AUTO_BARS;
      root
        .getObjectByName("Rider")
        ?.userData.followFork?.(handlebar as T.Object3D);
    }
    if (fork) {
      fork.quaternion.setFromAxisAngle(axis, steered);
      const rider = root.getObjectByName("Rider");
      if (stand) stand.visible = !rider && Math.abs(distance) < 0.001;
      rider?.userData.followFork?.(fork);
      if (crank && rider) {
        // Single-speed freewheel. Only drive the cranks on a power stroke.
        if (root.userData.physics?.pedalling && !braking && distance > 0)
          crank.rotation.x -= distance / (fork.position.y * 2.5);
        for (const pedal of crank.children)
          pedal.rotation.x = -crank.rotation.x;
        rider.userData.pedal(crank);
      }
    }
    const parts = root.userData.parts,
      tilt = root.userData.sway;
    if (tilt && contact) contact.rotation.set(-tilt.pitch, 0, -tilt.roll);
    for (const [i, wheel] of wheels.entries()) {
      const { rotation } = wheel,
        spin = rotation.x - distance / hubs[i];
      let { y, z: lean } = rotation;
      // The springs take up the lean of the body. A wheel that would leave
      // the road only drops as far as its travel allows.
      if (tilt && !fork) {
        const { x, z } = wheel.position;
        wheel.position.y =
          hubs[i] + Math.max(-DROOP, tilt.pitch * z - tilt.roll * x);
      }
      // A bent wheel leans on its hub (Z before the spin in YXZ order), so
      // it visibly wobbles as it turns.
      if (!fork) {
        const key =
          (wheel.position.z < 0 ? "F" : "R") +
          (Math.abs(wheel.position.x) < 0.15
            ? ""
            : wheel.position.x < 0
              ? "L"
              : "R");
        const bent = parts?.wheels.find((w) => w.key === key)?.damage ?? 0;
        lean = bent > 0.2 ? (bent - 0.2) * 0.22 : 0;
      }
      if (wheel.position.z < 0) {
        if (fork) {
          // Share the angled axle but keep the independent wheel spin.
          y = fork.rotation.y;
          lean = fork.rotation.z;
        } else y = steered;
      }
      // All at once: each angle set on its own works out the turn again.
      if (spin !== rotation.x || y !== rotation.y || lean !== rotation.z)
        rotation.set(spin, y, lean);
    }
  }
}
