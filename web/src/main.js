import { noteStage, watchRenderer } from "./telemetry/sentry.js";
import { mountRider } from "./player/rider.js";
import { createSoleProbe, dressPlayer } from "./player/wardrobe.js";
import { frameRate } from "./render/frame-rate.js";
import { createWeaponWheel } from "./gameplay/weapon-wheel.js";
import { createCityMap } from "./gameplay/city-map.js";
import { createPauseMenu } from "./gameplay/pause-menu.js";
import { createTouchControls } from "./gameplay/touch.js";
import { createFilm } from "./render/film.js";
import {
  createAdaptiveResolution,
  fixedScale,
} from "./render/adaptive-resolution.js";
import { resolveQuality, deviceQuality } from "./render/post/pass.js";
import { resolveAAMode } from "./render/post/aa.js";
import { createGraphics } from "./render/graphics.js";
import { isHandheld, HANDHELD_TEXTURE } from "./render/device.js";
import { fitTextures, keepFullSize } from "./render/texture-budget.js";
import { cullGroup, splitBatches } from "./render/culling.js";
import { setAerialCity } from "./render/aerial.js";
import { upgradeGroundFiltering } from "./render/filtering.js";
import { shoreX, createChowpatty } from "./districts/chowpatty.js";
import { createSeaLink } from "./districts/sealink.js";
import { createGateway } from "./districts/gateway.js";
import { loadArenas, arenaAt } from "./arenas/registry.js";
import { retargetClip } from "./player/retarget.js";
import {
  placeCommuters,
  startCommute,
  stepCommute,
} from "./crowd/commuters.js";
import { populate } from "./crowd/crowd.js";
import { shoppingBag } from "./crowd/shopping.js";
import { dressCommuter } from "./crowd/commuter-wardrobe.js";
import { loadFaces } from "./crowd/faces.js";
import { wetAsphalt } from "./render/monsoon.js";
import { createGait } from "./player/gait.js";
import { createLocomotion, overlapsVehicle } from "./player/locomotion.js";
import { createJump } from "./player/jump.js";
import { planVault } from "./player/vault.js";
import { createChaseCamera } from "./player/camera.js";
import { createCabin } from "./vehicles/cabin.js";
import { createFirstPerson } from "./player/firstperson.js";
import {
  groundHeight,
  solidAt,
  furnitureHeight,
  ledgeTop,
  openExits,
} from "./world/grounding.js";
import { waterfront, locationAt } from "./world/coast.js";
import { createOpenWorld } from "./world/open/index.js";
import { BOUNDS, EXITS, FORT, SIGHTS, distanceOut } from "./world/open/geo.js";
import { createStreetParking } from "./vehicles/street-parking.js";
import { createStreetTraffic } from "./vehicles/street-traffic.js";
import { makeRoadClear } from "./vehicles/collisions.js";
import { dressFort } from "./world/fort-frontages.js";
import { fitJunctions, greenLight } from "./world/fort-junctions.js";
import { architecture } from "./world/architecture.js";
import { createFareMap } from "./gameplay/fare-map.js";
import { createFares, district, route as gridRoute } from "./gameplay/fares.js";
import {
  pickJack,
  doorSpot,
  local,
  createFugitive,
  stepFugitive,
} from "./gameplay/carjack.js";
import { createPursuitRoute } from "./gameplay/pursuit-route.js";
import {
  createWanted,
  createPursuit,
  pickSpawn,
  COPS_FOR,
  MAX_STARS,
  SEEN,
  LOSE_TIME,
  FINE,
} from "./gameplay/police.js";
import {
  ARREST,
  COOLDOWN,
  CORDON,
  createOfficer,
  grabbed,
  separate,
  shouldDeploy,
  shouldRecall,
  stepOfficer,
  surround,
} from "./gameplay/arrest.js";
import {
  createBrawler,
  createCombo,
  createGuard,
  pickTarget,
  LOCK,
  CONE,
  SWING,
} from "./gameplay/melee.js";
import { streetAudio } from "./gameplay/street-audio.js";
import { kukriPose } from "./player/kukri-pose.js";
import { createArmRig } from "./player/arm-rig.js";
import { dressOfficer } from "./crowd/officer.js";
import { createPatrolLights } from "./vehicles/patrol-lights.js";
import { dressBeacons, patrolTemplate } from "./vehicles/patrol-suv.js";
import { regionalFleet } from "./vehicles/fleet.js";
import { castAsOne, mergeContacts } from "./vehicles/shadow-proxy.js";
import { createTraffic } from "./vehicles/traffic.js";
import { createBridgeTraffic } from "./vehicles/bridge-traffic.js";
import { bicycleModel, bicyclePaint } from "./world/bicycle.js";
import { scooterModel, scooterPaint } from "./world/scooter.js";
import {
  parkedBikes,
  parkedScooters,
  parkedBicycles,
  BIKE_KERB,
} from "./world/street-layout.js";
import { repair } from "./vehicles/damage.js";
import { createImpactFx } from "./vehicles/impact-fx.js";
import { createDamageHud } from "./vehicles/damage-hud.js";
import { createInstruments } from "./vehicles/instruments.js";
import { righten } from "./physics/tipping.js";
import { drive, specFor } from "./vehicles/physics.js";
import { createPhysics } from "./physics/solver.js";
import { ready as rapierReady } from "./physics/rapier.js";
import { animateVehicle, finishVehicles } from "./vehicles/vehicle-visuals.js";
import { stage, track, finishLoading } from "./loading.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { clone } from "three/addons/utils/SkeletonUtils.js";
import {
  world,
  blocks,
  frontage,
  roads,
  canMove,
  shadow,
  posts,
  propHeight,
} from "./world/world.js";

// Includes dynamically selected models, textures and late-loaded arenas.
const assets = __PUBLIC_ASSETS__;
T.DefaultLoadingManager.setURLModifier((url) => assets[url] ?? url);

const $ = (id) => document.getElementById(id),
  V = T.Vector3,
  pi = Math.PI;
const renderer = new T.WebGLRenderer({
  antialias: false,
  // Reversed-Z (with the float depth target in film.js): far-field geometry
  // keeps its depth precision instead of z-fighting. Needs EXT_clip_control;
  // three falls back to a standard buffer without it.
  reversedDepthBuffer: true,
  powerPreference: "high-performance",
});
document.body.appendChild(renderer.domElement);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(50, 1, 0.08, 9000);
function resize() {
  // Full 2x on retina-class screens: below that, cables, window grids and
  // sign text crawl. ?quality=low keeps the cheaper 1.5x cap.
  renderer.setPixelRatio(
    Math.min(devicePixelRatio, resolveQuality() === "low" ? 1.5 : 2),
  );
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();
onresize = resize;
watchRenderer(renderer, resolveQuality());
// Phones run out of memory on full-size textures, also at high detail chosen
// in the menu. Only ?quality=high skips this.
const smallTextures =
  isHandheld() && !/[?&]quality=high\b/.test(location.search);
// What the player picked under Settings. URL switches win for this visit.
const pinnedScale = fixedScale(),
  pinnedAA = /[?&]aa=/.test(location.search);
const graphics = createGraphics({
  quality: resolveQuality(),
  device: deviceQuality(),
  forced: {
    ...(pinnedScale && { scale: pinnedScale }),
    ...(pinnedAA && { aa: resolveAAMode(undefined, resolveQuality()) }),
  },
});
const fitImages = (root) =>
  smallTextures ? fitTextures(root, HANDHELD_TEXTURE) : null;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const loader = new GLTFLoader();
stage("Hailing the kaali-peelis");
const [
  taxi,
  auto,
  person,
  motions,
  premier,
  omni,
  bus,
  hero,
  bike,
  tempo,
  fleet,
  grip,
  sun,
  faceAtlas,
  finishAtlas,
  { createSidearms },
] = await Promise.all(
  [
    "kaali",
    "auto",
    "commuter",
    "Xbot",
    "models/premier",
    "models/omni",
    "best",
    "kabir",
    "motorbike",
    "tempo",
    "models/fleet",
    "models/taxi-grip",
  ]
    .map((n) => track(loader.loadAsync(`/${n}.glb`)))
    .concat(
      track(
        world(scene, architecture(), {
          staticBikes: false,
          open: {
            bounds: FORT,
            exits: EXITS,
            ocean: [
              BOUNDS.x0 - 4000,
              BOUNDS.x1 + 3000,
              BOUNDS.z0 - 3000,
              BOUNDS.z1 + 3000,
            ],
          },
        }),
      ),
      track(loadFaces()),
      track(new T.TextureLoader().loadAsync("/period-finishes.png")),
      import("./gameplay/sidearms.js"),
      track(rapierReady),
    ),
);
openExits(EXITS);
keepFullSize(hero.scene);
sun.position.copy(sun.userData.offset);
const updateLights = fitJunctions(
  scene,
  posts,
  (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height }),
  true,
);
updateLights(0);
dressFort(scene);
// Before the vehicle probe, which puts the whole street on the GPU.
await fitImages(scene);
finishVehicles(renderer, scene, [
  taxi,
  auto,
  premier,
  omni,
  bus,
  tempo,
  bike,
  fleet,
]);
const regional = regionalFleet(fleet.scene);
tempo.scene.traverse((o) => {
  if (o.name === "Windows") {
    o.material.metalness = 0.5;
    o.material.roughness = 0.16;
    o.material.envMapIntensity = 1.4;
  }
});
const puddles = wetAsphalt(scene, camera);
stage("Raising the Sea Link");
const [sealink, chowpatty, gateway] = await Promise.all([
  track(createSeaLink(scene, { open: true })),
  track(createChowpatty(scene, sun.userData.dusk)),
  track(createGateway(scene)),
]);
const sites = { sealink, chowpatty, gateway };
const cityScenery = scene.children.slice();
// What can be put away once the player is far out on the streamed map.
const cityMeshes = cityScenery.filter(
  (o) =>
    (o.isMesh || o.isGroup) &&
    o !== sun.userData.sky &&
    o !== sun.userData.sea &&
    o !== puddles,
);
stage("Charting greater Mumbai");
const open = await track(
  createOpenWorld(scene, {
    seaMaterial: sun.userData.sea.material,
    quality: resolveQuality(),
    resolve: (url) => assets[url] ?? url,
  }),
);
const coast = waterfront(
  sites,
  {
    height: (x, z, r) => groundHeight(x, z, r),
    clear: (q, r) => canMove(q, r) && !solidAt(q.x, q.z, r, q.y),
  },
  open,
);
// Set-piece arenas sit far outside the city and bring their own ground.
stage("Clearing the arenas");
const arenas = await track(loadArenas());
// Past this the haze hides Fort, and its scenery is not drawn.
const CITY_SIGHT = 2200;
let currentArena = null;
const groundAt = (x, z, r) => {
  const a = arenaAt(arenas, x, z);
  return a ? a.instance.height(x, z) : coast.height(x, z, r);
};
// Convert the source skeleton's local rotations through both world-space rest poses.
function retarget(clip) {
  const tracks = [];
  for (const track of clip.tracks) {
    const [name, type] = track.name.split("."),
      a = motions.scene.getObjectByName(name),
      b = person.scene.getObjectByName(name.replace("mixamorig", ""));
    if (!a || !b) continue;
    const t = track.clone();
    t.name = b.name + "." + type;
    if (type === "quaternion") {
      const rot = (o) => o.getWorldQuaternion(new T.Quaternion());
      // The new skin binds in an A pose. Align upper arms with the motion rig's T pose.
      const bind = (bone) => {
        const q = rot(bone);
        if (/(Left|Right)(Arm|ForeArm|Hand)/.test(bone.name))
          q.premultiply(
            new T.Quaternion().setFromAxisAngle(
              new V(0, 0, 1),
              bone.name.startsWith("Left") ? 1.04 : -1.04,
            ),
          );
        if (
          clip.name === "idle" &&
          /(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(bone.name)
        )
          q.premultiply(
            new T.Quaternion().setFromAxisAngle(
              new V(0, 0, 1),
              bone.name.startsWith("Left") ? -0.13 : 0.13,
            ),
          );
        return q;
      };
      const left = bind(b.parent).invert().multiply(rot(a.parent)),
        right = rot(a).invert().multiply(bind(b));
      for (let i = 0; i < t.values.length; i += 4)
        new T.Quaternion()
          .fromArray(t.values, i)
          .premultiply(left)
          .multiply(right)
          .normalize()
          .toArray(t.values, i);
    } else if (type === "position" && name.endsWith("Hips")) {
      for (let i = 0; i < t.values.length; i += 3) {
        const v = new V(t.values[i], t.values[i + 1], a.position.z)
          .sub(a.position)
          .applyQuaternion(a.parent.getWorldQuaternion(new T.Quaternion()))
          .applyQuaternion(
            b.parent.getWorldQuaternion(new T.Quaternion()).invert(),
          );
        v.multiplyScalar(b.position.length() / a.position.length())
          .add(b.position)
          .toArray(t.values, i);
      }
    } else continue;
    tracks.push(t);
  }
  return new T.AnimationClip(clip.name, clip.duration, tracks);
}
const clips = ["idle", "walk", "run"].map((n) =>
  retarget(T.AnimationClip.findByName(motions.animations, n)),
);
// Trimmings of the commuter too small to throw a shadow or to see from
// across the street, with the size in metres that counts as visible.
const TRIMMINGS = {
  Wolf3D_Eye: 0.014,
  Wolf3D_Teeth: 0.02,
  Buckles: 0.02,
  Seams: 0.02,
};
function fineDetail(mesh) {
  const size = TRIMMINGS[mesh.material.name];
  if (!size) return;
  mesh.castShadow = false;
  mesh.userData.fine = size;
  mesh.frustumCulled = true;
}
function human(x, z, model = person) {
  const root = new T.Group(),
    body = clone(model.scene);
  body.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.receiveShadow = true;
      if (model === person) fineDetail(o);
    }
  });
  if (model !== person) root.name = dressPlayer(body);
  root.add(body, shadow(0.8, 0.65));
  scene.add(root);
  // Wide enough for someone knocked flat, with whatever they carry.
  if (model === person) cullGroup(root, 4);
  root.position.set(x, 0, z);
  const mixer = new T.AnimationMixer(body),
    actions = (
      model === person
        ? clips
        : ["idle", "walk", "run"].map((name) =>
            retargetClip(
              T.AnimationClip.findByName(motions.animations, name),
              motions.scene,
              model.scene,
            ),
          )
    ).map((c) => mixer.clipAction(c));
  if (model !== person) {
    return {
      root,
      model,
      sole: createSoleProbe(root),
      update: createGait(body, mixer, actions),
    };
  }
  let state = -1;
  const head = body.getObjectByName("Head");
  const headPose = head.quaternion.clone();
  const glance = new T.Quaternion();
  const angles = new T.Euler(0, 0, 0, "YXZ");
  let clock = 0;
  return {
    root,
    model,
    update(dt, next, pace = 1.4) {
      if (next !== state) {
        actions[state]?.fadeOut(0.2);
        actions[next].reset();
        if (next === 1)
          actions[next].timeScale =
            (pace * actions[next].getClip().duration) / 1.44;
        if (state >= 0) actions[next].fadeIn(0.2);
        actions[next].play();
        state = next;
      }
      // Keep the additive glance out of the mixer's next input, even when
      // two successive frames have identical head keys.
      head.quaternion.copy(headPose);
      mixer.update(dt);
      headPose.copy(head.quaternion);
      clock += dt;
      const look = Math.max(0, Math.sin(clock * 1.28)) ** 3;
      angles.y = Math.sin(clock * 0.68) * look * (next === 0 ? 0.34 : 0.16);
      angles.x =
        0.038 * Math.sin(clock * 2.32) + (next === 0 ? 0.068 * look : 0);
      head.quaternion.multiply(glance.setFromEuler(angles));
    },
  };
}
let player = human(76.74, 31, hero),
  p = player.root.position;
$("hud").dataset.character = player.root.name;
player.root.rotation.y = pi + 0.36;
let jump = createJump(player.root);
const locomotion = createLocomotion();
function resetMotion() {
  physics.knocks.reset(player.root);
  locomotion.reset();
  jump.reset();
}
let alternate;
async function changePlayer() {
  if (active || jump.airborne || physics.busy(player.root)) return;
  if (!alternate) {
    const model = await loader.loadAsync("/mira.glb");
    keepFullSize(model.scene);
    alternate = human(0, 0, model);
    alternate.root.visible = false;
  }
  if (active || jump.airborne || physics.busy(player.root)) return;
  resetMotion();
  alternate.root.position.copy(p);
  alternate.root.rotation.copy(player.root.rotation);
  player.root.visible = false;
  [player, alternate] = [alternate, player];
  render.resetHistory("character");
  p = player.root.position;
  $("hud").dataset.character = player.root.name;
  player.root.visible = true;
  jump = createJump(player.root);
}
let switching = false;
const walkers = Array.from({ length: 56 }, (_, i) => {
  const market = i >= 16,
    idle = i >= 40;
  const side = i % 2 ? 1 : -1;
  const h = market
    ? human(
        72 + side * (idle ? 10.88 : 9.8 + ((i >> 1) % 2) * 0.53),
        idle
          ? [15, 17.3, 24.8, 28.2, 30.3, 33.8, 36.8, 41.4][(i - 40) >> 1] +
              side * 0.38
          : 39 - (i - 16) * 4.36,
      )
    : human(i % 2 ? 9.8 : -10.8, 22 - i * 19);
  dressCommuter(h.root, i, faceAtlas);
  h.root.position.y = 0.12;
  h.dir = idle ? 0 : (i >> 1) % 2 ? 1 : -1;
  h.root.rotation.y = idle
    ? (-side * pi) / 2 + Math.sin(i)
    : h.dir === 1
      ? 0
      : pi;
  startCommute(h, i);
  h.update(i * 0.17, idle ? 0 : 1);
  if (market && i % 3 === 2 && i % 4 !== 0) {
    h.shopping = shoppingBag(h.root, i);
    h.shopping.update(0);
  }
  return h;
});
// The body uses its collision disc for support. The two boot probes can
// still read different heights at the edge of a crate or kerb.
function footSupport(x, z, r) {
  const floor = groundAt(x, z, r);
  if (p.y <= 0.3 || currentArena || locationAt(x, z)) return floor;
  const radius = r ?? 0.32;
  return Math.max(
    floor,
    furnitureHeight(x, z, radius, p.y),
    propHeight(x, z, radius, p.y),
  );
}
function clearFootpath(x, z, radius = 0.28) {
  return canMove({ x, z }, radius) && !solidAt(x, z, radius);
}
const visuals = new Map();
const bikeStart = { x: -240, z: 4.48, yaw: pi / 2 };
let fleetIndex = 0,
  smallIndex = 0,
  bikeIndex = 0;
function vehicle(x, z, angle, small = false, override, isPlayerBike = false) {
  const motorcycle = override === bike;
  const source =
    override ??
    (small ? auto : [premier, omni, taxi, taxi, omni, taxi][fleetIndex++ % 6]);
  const root = source.scene.clone();
  if (motorcycle) {
    Object.assign(root.userData, { bike: true, halfWidth: 0.39, height: 1.81 });
    const paint = root.getObjectByName("Enamel");
    paint.material = paint.material.clone();
    paint.material.color.set(
      isPlayerBike
        ? 0x495961
        : [0x77302d, 0x234a67, 0x29292c, 0xc7c0a8, 0x355650][bikeIndex++ % 5],
    );
  }
  if (source === taxi && ((x === 0 && z === 0) || x < -7)) {
    root.getObjectByName("RoofRack").visible = false;
    const paint = [0xb9bec0, 0x345570, 0x943835, 0x596364, 0xd8d1bb][
      fleetIndex % 5
    ];
    root.userData.bodyColor = paint;
    root.traverse((o) => {
      if (!o.isMesh || !["24262a", "e6a21a"].includes(o.material.name)) return;
      const finish = o.material;
      o.material = finish.clone();
      o.material.onBeforeCompile = finish.onBeforeCompile;
      o.material.customProgramCacheKey = finish.customProgramCacheKey;
      o.material.color.set(paint);
      o.material.roughness = 0.32;
    });
  }
  if (motorcycle && isPlayerBike) {
    const panel = document.createElement("canvas");
    panel.width = 384;
    panel.height = 175;
    const ctx = panel.getContext("2d");
    ctx.fillStyle = "#eae6d5";
    ctx.fillRect(0, 0, 384, 175);
    ctx.fillStyle = "#171715";
    ctx.strokeStyle = "#373633";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 376, 167);
    ctx.font = "bold 79px Arial";
    ctx.textAlign = "center";
    ctx.fillText("MH 02", 192, 76);
    ctx.fillText("FC 5263", 192, 153);
    const id = new T.CanvasTexture(panel);
    id.colorSpace = T.SRGBColorSpace;
    const plate = new T.Mesh(
      new T.PlaneGeometry(0.245, 0.112),
      new T.MeshStandardMaterial({ map: id, roughness: 0.51 }),
    );
    plate.position.set(0, 0.585, 0.933);
    plate.rotation.x = -0.27;
    root.add(plate);
  }
  if (source === auto) root.userData.auto = true;
  if (source === premier || source === taxi) root.userData.cabin = "Taxi";
  if (source === omni) root.userData.cabin = "Omni";
  if (source === tempo) root.userData.cabin = "Tempo";
  if (source === taxi) root.userData.sedan = true;
  if (source === tempo) root.userData.height = 2.7;
  if (source === omni) root.userData.height = 1.91;
  if (source === premier) root.userData.height = 1.76;

  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.transparent;
      o.receiveShadow = true;
    }
  });
  root.add(
    root.userData.model
      ? shadow(
          root.userData.halfWidth * 3.25,
          (root.userData.half + root.userData.halfWidth) * 2.93,
        )
      : root.userData.scooter || root.userData.bicycle
        ? shadow(1.05, 2.38)
        : shadow(
            motorcycle ? 1.28 : 2.93,
            motorcycle ? 3.38 : small ? 4.45 : 6.35,
          ),
  );
  for (const wheel of root.children.filter((o) => o.name.startsWith("Wheel"))) {
    const contact = shadow(0.58, 0.85);
    contact.position.x = wheel.position.x;
    contact.position.z = wheel.position.z;
    root.add(contact);
  }
  mergeContacts(root);
  root.userData.half ??= small ? 0.65 : 1.19;
  const updateCaster = castAsOne(root, source);
  root.position.set(x, 0.015, z);
  root.rotation.y = angle;
  scene.add(root);
  cullGroup(
    root,
    root.userData.half + (root.userData.halfWidth ?? 1) + 2.2,
    (root.userData.height ?? 1.8) / 2,
  );
  const animate = animateVehicle(root);
  visuals.set(root, (dt, braking) => {
    updateCaster();
    animate(dt, braking);
  });
  return root;
}
const cars = [
  vehicle(78.55, 27.32, 0),
  vehicle(6.5, -9, pi, true),
  vehicle(-6.3, -65, 0, true),
  vehicle(6.4, 39, pi),
  vehicle(65.7, -35, 0),
  vehicle(-6.55, 27.65, 0),
  vehicle(78.45, 40, pi, true),
  vehicle(65.54, 26, 0, true),
  vehicle(65.7, -18, 0, true),
  vehicle(65.5, 35, 0),
  vehicle(78.5, -84, pi),
  vehicle(65.6, 9, 0),
  vehicle(78.55, 36, 0, true, bike),
  vehicle(65.65, 30.5, Math.PI, true, bike),
  vehicle(78.45, 58.5, 0, true, bike),
  vehicle(6.48, 33, Math.PI, true, bike),
  vehicle(-6.45, -43, 0, true, bike),
  vehicle(78.48, 46, Math.PI, true),
  vehicle(6.48, 24, Math.PI, true),
  vehicle(-6.45, -50, 0, true),
  vehicle(65.62, 43, 0, false, regional.parked.Ambassador),
  vehicle(78.45, 51.5, pi, false, regional.parked.Maruti800),
  vehicle(65.62, -25, 0, false, regional.parked.Nano),
  vehicle(78.45, -66, pi, false, regional.parked.Swift),
  vehicle(65.62, -46, 0, false, regional.parked.Bolero),
  vehicle(65.9, 66, 0, false, regional.parked.Punjab),
  vehicle(137.9, -42, 0, false, regional.parked.Konkan),
];
// Replace the decorative kerb bikes with usable ones on the road side
// of each kerb. Leave pull-out clearance at both ends and around parked cars.
for (const spot of parkedBikes([72, 144], [-252, -168, -84, 0, 84, 168])) {
  const sign = spot.x % 72 < 36 ? 1 : -1;
  const x = spot.x - sign * (BIKE_KERB - 6.73);
  // Keep the departure lane free for the starting taxi.
  if (Math.abs(x - 78.55) < 1 && spot.z < 28 && spot.z > -60) continue;
  if (
    cars.some(
      (car) =>
        Math.abs(car.position.x - x) < 2 &&
        Math.abs(car.position.z - spot.z) < 5,
    )
  )
    continue;
  const car = vehicle(x, spot.z, sign > 0 ? 0 : pi, true, bike);
  car.getObjectByName("Enamel").material.color.setHex(spot.tint);
  cars.push(car);
}
const motorcycle = vehicle(
  bikeStart.x,
  bikeStart.z,
  bikeStart.yaw,
  true,
  bike,
  true,
);
cars.push(motorcycle);
const riders = new Map();
function attachRider(car) {
  const pose = car.userData.bicycle
    ? "bicycle"
    : car.userData.scooter
      ? "scooter"
      : car.userData.auto
        ? "auto"
        : "bike";
  const key = player.root.name + pose;
  if (!riders.has(key)) riders.set(key, mountRider(player.model, pose));
  car.add(riders.get(key));
}
// Crashing a bike: it goes over and the rider is thrown off along the way
// they were travelling.
const BIKE_CRASH = 6; // m/s lost in one hit
const BIKE_SHOVE = 2.2; // m/s knocked sideways
let rideTime = 0,
  scrapeTime = 0,
  scrapeSpeed = 0;
function crashBike(impact, shove = null) {
  // Bikes barely reverse, so a rider who hits something goes over the
  // front; one struck from the side is thrown the way they were shoved,
  // carried forward by their own speed.
  const bike = active,
    lean = bike.rotation.z,
    y = bike.rotation.y,
    ahead = Math.max(0, bike.userData.physics?.speed ?? 0);
  let tx = -Math.sin(y),
    tz = -Math.cos(y);
  if (shove) {
    tx = shove.x + tx * 0.3 * ahead;
    tz = shove.z + tz * 0.3 * ahead;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
  }
  // Land the rider beside the bike, toward the throw, wherever there is room.
  const spot =
    [
      [0, -1.1],
      [0.9, -0.6],
      [-0.9, -0.6],
      [0.9, 0.4],
      [-0.9, 0.4],
      [0, 1.4],
      [0, 0],
    ]
      .map(([x, z]) =>
        new V(x, 0, z).applyQuaternion(bike.quaternion).add(bike.position),
      )
      .sort((a, b) =>
        shove
          ? (b.x - bike.position.x) * tx +
            (b.z - bike.position.z) * tz -
            ((a.x - bike.position.x) * tx + (a.z - bike.position.z) * tz)
          : 0,
      )
      .find((q) => clearOnFoot(q)) ?? bike.position.clone();
  dismount();
  active = null;
  speed = 0;
  // Knocked over the way it was shoved; otherwise the way it was leaning
  // (or either way when upright).
  const pushed = shove ? shove.x * Math.cos(y) - shove.z * Math.sin(y) : 0;
  const side = shove
    ? Math.sign(pushed)
    : Math.abs(lean) > 0.05
      ? -Math.sign(lean)
      : 0;
  if (
    physics.topple(bike, side, Math.max(impact, Math.abs(pushed))) &&
    bike.userData.tip &&
    -Math.sign(lean) === bike.userData.tip.side
  )
    bike.userData.tip.angle = Math.max(0.02, Math.abs(lean));
  bike.rotation.z = bike.userData.tip
    ? -bike.userData.tip.side * bike.userData.tip.angle
    : lean;
  p.set(spot.x, coast.height(spot.x, spot.z), spot.z);
  resetMotion();
  player.root.visible = true;
  player.root.rotation.y = y + pi;
  physics.knocks.hit(
    player.root,
    tx,
    tz,
    Math.min(12, 4.8 + 0.6 * impact + 0.3 * ahead),
  );
}
function dismount() {
  for (const rider of riders.values()) rider.removeFromParent();
  if (active?.userData.bike) active.rotation.z = 0;
}
const coach = bus.scene;
coach.position.set(65.66, 0.015, 17);
Object.assign(coach.userData, {
  half: 4.1,
  halfWidth: 1.32,
  height: 3.14,
  parkedBus: true,
});
coach.traverse((o) => {
  if (o.isMesh) o.castShadow = o.receiveShadow = true;
});
coach.add(shadow(3.94, 13));
scene.add(coach);
cars.push(coach);
// Reserve kerb spaces in order. Subsequent vehicles see the earlier ones.
const reflection = bike.scene.getObjectByName("Enamel").material.envMap;
function parkCycles(model, slots, palette, body, steering) {
  const finishes = palette.map((tint) => {
    const paint = model.scene.getObjectByName(body).material.clone();
    paint.color.setHex(tint);
    return paint;
  });
  for (const { x, z, yaw, seed } of slots) {
    const cycle = vehicle(x, z, yaw, true, model);
    const finish = finishes[seed % finishes.length];
    cycle.getObjectByName(body).material = finish;
    cycle.getObjectByName(steering).material = finish;
    cars.push(cycle);
  }
}
parkCycles(
  scooterModel(reflection),
  parkedScooters(frontage, cars),
  scooterPaint,
  "Scooter body",
  "Steering paint",
);
parkCycles(
  bicycleModel(reflection),
  parkedBicycles(frontage, cars),
  bicyclePaint,
  "Frame",
  "Fork blades",
);
function throughVehicle(x, z, angle, small) {
  if (small && (x < -7 || smallIndex++ % 3 !== 1))
    return vehicle(x, z, angle, true, bike);
  return vehicle(
    x,
    z,
    angle,
    small,
    small ? undefined : regional.trafficModel(tempo),
  );
}
const {
  traffic,
  update: updateTraffic,
  reset: resetTraffic,
  takeover: takeoverTraffic,
  lanes: trafficLanes,
} = createTraffic(throughVehicle, {
  avenues: roads,
  greenLight,
  updateLights,
  stuckTime: 32,
  count: 52,
  nearSpawn: [4.3, 40],
  nearCount: 15,
  spacing: 5.1,
  parkClearance: 3.9,
  spawnAttempts: 160,
  firstSpawn: [7, 95],
  cruise: [5, 9],
});
const bridge = sites.sealink
  ? createBridgeTraffic(sites.sealink, throughVehicle, { perLane: 17 })
  : { traffic: [], update() {}, takeover() {} };
const streetTraffic = createStreetTraffic(open, throughVehicle, {
  count: resolveQuality() === "low" ? 12 : 26,
});
// Everything that drives itself: the Fort grid, the Sea Link and the streets
// of the streamed map.
const movers = traffic.concat(bridge.traffic, streetTraffic.traffic);
// Patrol SUVs that hunt the player after a crime (gameplay/police.js): the
// Bolero from Apollo Bunder with spinning wheels and a flashing light bar.
// They join the movers so the contact solver, collisions, the camera and
// the crowd treat them like any other moving vehicle. Each carries a crew
// of two constables who get out to make the arrest (gameplay/arrest.js).
const patrol = await track(patrolTemplate());
const cops = Array.from({ length: COPS_FOR[MAX_STARS] }, () => {
  const root = vehicle(0, 0, 0, false, patrol);
  return {
    root,
    livery: dressBeacons(root),
    police: true,
    live: false,
    v: 0,
    half: root.userData.half,
    crew: [],
  };
});
movers.push(...cops);
const patrolLights = createPatrolLights(scene, cops, {
  lights: resolveQuality() === "low" ? 1 : 2,
});
// How an SUV's siren reaches the player. Crews switch it off when they park.
function heard(c) {
  const dx = c.root.position.x - camera.position.x,
    dz = c.root.position.z - camera.position.z,
    distance = Math.hypot(dx, dz),
    right = camera.matrixWorld.elements;
  return {
    on: c.live && !c.parked && !c.root.userData.fire,
    distance,
    pan: (dx * right[0] + dz * right[2]) / Math.max(6, distance),
  };
}
// Two constables per SUV, driver on the right. Hidden until they get out.
const officers = cops.flatMap((cop, i) =>
  [1, -1].map((side, k) => {
    const h = human(0, -1000);
    dressOfficer(h.root, 2 * i + k + 1, faceAtlas);
    h.root.visible = false;
    h.officer = true;
    // anger: seconds left of hitting back after being struck.
    const m = {
      h,
      cop,
      side,
      o: null,
      anger: 0,
      brawl: createBrawler(0.2 + 0.23 * ((2 * i + k) % 4)),
    };
    h.constable = m;
    cop.crew.push(m);
    return m;
  }),
);
// Everyone drawn as their own skinned figure that can be knocked about.
const people = walkers.concat(officers.map((m) => m.h));
// Procedural arms (player/arm-rig.js) for the player and the constables.
const rigs = new Map();
function rigFor(root) {
  if (!rigs.has(root)) rigs.set(root, createArmRig(root));
  return rigs.get(root);
}
// Melee attacks on LMB, kicks on F, guard on RMB (gameplay/melee.js).
const combo = createCombo();
const shield = createGuard();
const ANGER = 6; // s constables fight after one is struck, before the cuffs
const SETTLE = 2; // s off that for each clean hit on the player
let blockHeld = false, // RMB is down
  cover = 0, // 0..1 from the fighting guard to forearms up
  jolt = 0; // a blow pushing the forearms back
const audio = streetAudio();
let guard = 0,
  sinceFight = Infinity,
  heatCool = 0,
  lastPunch = null,
  punchAim = null;
// People within a few metres who can be punched: skinned walkers and
// constables, and crowd residents. Officers' punches bring the heat.
function fightTargets() {
  const out = [];
  for (const h of people) {
    const q = h.root.position;
    if (!h.root.visible || Math.abs(q.x - p.x) > 4 || Math.abs(q.z - p.z) > 4)
      continue;
    if (Math.abs(q.y - p.y) > 1 || physics.knocks.state(h.root)?.down) continue;
    out.push({
      x: q.x,
      z: q.z,
      root: h.root,
      officer: !!h.officer,
      constable: h.constable,
    });
  }
  for (const a of updateCrowd.agents ?? []) {
    if (Math.abs(a.x - p.x) > 4 || Math.abs(a.z - p.z) > 4) continue;
    if (a.mode === "fallen" || (a.y != null && Math.abs(a.y - p.y) > 1))
      continue;
    out.push({ x: a.x, z: a.z, agent: a, officer: a.role === "police" });
  }
  return out;
}
// Hitting someone in front of the police, or hitting the police, is a crime.
function assault(target) {
  if (heatCool > 0) return;
  const pos = p;
  const watched =
    target.officer ||
    cops.some(
      (c) => c.live && c.root.position.distanceToSquared(pos) < 60 ** 2,
    ) ||
    (updateCrowd.agents ?? []).some(
      (a) =>
        a.role === "police" &&
        (a.x - pos.x) ** 2 + (a.z - pos.z) ** 2 < 35 ** 2,
    );
  if (!watched) return;
  wanted.raise();
  heatCool = 4;
}
// Resolve melee hits and update the guard before posing the player.
function melee(dt) {
  heatCool = Math.max(0, heatCool - dt);
  const hit = combo.step(dt);
  if (hit) {
    const target = pickTarget(
      { x: p.x, z: p.z, yaw: player.root.rotation.y },
      fightTargets(),
      hit.reach + 0.3,
      CONE,
    );
    if (sidearms.knife && !hit.foot) audio.slash();
    else if (!target) audio.whiff();
    if (target) {
      const dx = target.x - p.x,
        dz = target.z - p.z,
        l = Math.hypot(dx, dz) || 1;
      if (target.agent)
        updateCrowd.impact?.(target.agent, dx / l, dz / l, hit.force);
      else physics.knocks.hit(target.root, dx / l, dz / l, hit.force, true);
      audio.punch(Math.min(1, hit.force / 5.6));
      if (target.constable) {
        target.constable.brawl.cancel();
        // Colleagues close by join the fight rather than going for the cuffs.
        for (const m of officers)
          if (m.o && Math.hypot(m.o.x - p.x, m.o.z - p.z) < 8) m.anger = ANGER;
      }
      assault(target);
    }
  }
  shield.step(dt, blockHeld && !combo.busy && canMelee());
  sinceFight = combo.busy || shield.up ? 0 : sinceFight + dt;
  cover = T.MathUtils.damp(cover, shield.up ? 1 : 0, 20, dt);
  jolt = T.MathUtils.damp(jolt, 0, 9, dt);
  guard = T.MathUtils.damp(
    guard,
    sinceFight < 0.8 && !sidearms.equipped ? 1 : 0,
    combo.busy || shield.up ? 22 : 7,
    dt,
  );
  // The kukri pose needs the finished eye camera, like the other props.
  if (sidearms.knife || guard < 0.01) return;
  const rig = rigFor(player.root);
  rig.begin();
  fightPose(rig, combo.current, combo.progress, cover, jolt);
  rig.end(guard);
}
// Guard, block, punch or kick, on a rig between begin() and end().
function fightPose(rig, blow, t, block = 0, recoil = 0) {
  const { smoothstep, lerp } = T.MathUtils;
  const k = blow ? blow.strike / blow.time : 0;
  // Out to full reach at contact, then back to the guard.
  const e = blow ? smoothstep(t, 0, k) * (1 - smoothstep(t, k + 0.08, 1)) : 0;
  if (blow?.hand)
    rig.twist(
      (blow.hand === "Right" ? 1 : -1) * (blow.name === "hook" ? 0.5 : 0.3) * e,
    );
  if (blow?.foot) kickPose(rig, blow, t, k);
  // Hunch behind the forearms; a blow rocks the trunk back.
  rig.lean(-0.14 * block + 0.2 * recoil);
  for (const side of ["Right", "Left"]) {
    const s = side === "Right" ? 1 : -1,
      shoulder = rig.shoulder(side),
      guardAt = shoulder
        .clone()
        .add(
          rig.local(
            -s * lerp(0.12, 0.09, block),
            lerp(0.05, 0.17, block),
            lerp(0.22, 0.27, block) - 0.1 * recoil,
          ),
        );
    let target = guardAt,
      bend = rig.local(s * lerp(0.55, 0.25, block), -1, -0.15 + 0.5 * block),
      palm = rig.local(-s * (1 - block), -0.4 * (1 - block), -block);
    if (blow?.hand === side) {
      const hook = blow.name === "hook",
        reach = rig.length(side);
      target = guardAt.lerp(
        shoulder.add(
          hook
            ? rig.local(-s * 0.3, 0.06, 0.62 * reach)
            : rig.local(-s * 0.06, 0.05, 0.98 * reach),
        ),
        e,
      );
      if (hook) bend.lerp(rig.local(s, -0.2, -0.25), e);
      palm.lerp(rig.local(0, -1, 0), e);
    }
    rig.reach(side, target, bend, { fist: true, palm });
  }
}
// The knee comes up first, then the shin snaps out at the moment of contact,
// and the foot returns to where the gait left it.
function kickPose(rig, blow, t, k) {
  const { smoothstep, lerp } = T.MathUtils;
  const side = blow.foot,
    s = side === "Right" ? 1 : -1,
    L = rig.legLength(side),
    raise = smoothstep(t, 0, 0.6 * k) * (1 - smoothstep(t, k + 0.22, 1)),
    snap = smoothstep(t, 0.45 * k, k) * (1 - smoothstep(t, k + 0.07, k + 0.35)),
    rest = rig.foot(side);
  if (blow.name === "front") {
    rig.lean(0.26 * snap + 0.08 * raise);
    rig.kick(
      side,
      () =>
        rest.lerp(
          rig
            .hip(side)
            .add(
              rig.local(
                -s * 0.05,
                lerp(-0.42, 0.02, snap) * L,
                lerp(0.3, 0.97, snap) * L,
              ),
            ),
          raise,
        ),
      rig.local(0, 0.6, 1),
      { turn: 0.12 * s * snap },
    );
    return;
  }
  // Roundhouse: the pelvis swings the leg from the side across the front.
  const swing = lerp(1.5, -0.2, smoothstep(t, 0.25 * k, 1.1 * k)),
    out = lerp(0.6, 0.97, snap) * L;
  rig.lean(0.22 * raise);
  rig.kick(
    side,
    () =>
      rest.lerp(
        rig
          .hip(side)
          .add(
            rig.local(
              s * Math.sin(swing) * out,
              lerp(-0.25, 0.18, snap) * L,
              Math.cos(swing) * out,
            ),
          ),
        raise,
      ),
    rig.local(s, 0.35, 0.6),
    {
      turn: 0.75 * s * raise * smoothstep(t, 0.2 * k, k),
      toes:
        raise > 0.3
          ? rig.local(s * Math.sin(swing) - s * 0.5, -0.1, Math.cos(swing))
          : null,
    },
  );
}
// A constable's blow reaches the player: soaked up by the guard, or felt.
function struck(m) {
  const dx = p.x - m.o.x,
    dz = p.z - m.o.z,
    l = Math.hypot(dx, dz) || 1;
  if (active || arrest || l > SWING.reach) return audio.whiff();
  const result = shield.take(
    { x: p.x, z: p.z, yaw: player.root.rotation.y },
    m.o,
  );
  jolt = 1;
  if (result === "blocked") {
    audio.block();
    physics.knocks.hit(player.root, dx / l, dz / l, 0.5);
    return;
  }
  // Each clean hit brings them closer to going back to the cuffs.
  for (const c of officers) c.anger = Math.max(0, c.anger - SETTLE);
  audio.punch(0.6);
  combo.cancel();
  physics.knocks.hit(
    player.root,
    dx / l,
    dz / l,
    SWING.force * (result === "broken" ? 1.35 : 1),
  );
}
// Road points the vans can appear at, every 8 m along the city's lanes.
const copSpawns = [];
for (const seg of trafficLanes)
  for (let s = 6; s < seg.len - 6; s += 8) {
    const q = seg.curve.at(s, {});
    copSpawns.push({ x: q.x, z: q.z, yaw: Math.atan2(-q.dx, -q.dz) });
  }
const pursuitRoute = createPursuitRoute(open);
const wanted = createWanted();
let copNear = Infinity;
const fareMap = createFareMap({
  streets: open.streets,
  covers: open.covers,
  places: open.map.places,
  grid: gridRoute,
  // A tile that has not arrived yet has nothing to say against a stop.
  free: ({ x, z }) =>
    !open.streamer.tileAt(x, z)?.ready || open.clear({ x, z }, 1.1, true),
  dry: open.dry,
});
const fares = createFares(scene, { city: fareMap });
const parkedModels = [
  regional.parked.Swift,
  premier,
  regional.parked.Nano,
  regional.parked.Ambassador,
  auto,
  regional.parked.Bolero,
  omni,
  regional.parked.Maruti800,
  bike,
  taxi,
];
const parking = createStreetParking(
  open,
  fareMap.stops,
  cars,
  (i) => {
    const model = parkedModels[i % parkedModels.length];
    return vehicle(0, 0, 0, model === auto || model === bike, model);
  },
  resolveQuality() === "low",
);
const chase = createChaseCamera(camera, {
  blocks: blocks.concat(gateway.blocks ?? []),
  ground: coast.height,
  cars,
  traffic: movers,
  posts,
  walls: open.ray,
  walking: { height: 1.445, dist: 3.51 },
});
const firstPerson = createFirstPerson(camera);
let cabin;
function faceRoad() {
  yaw = active.rotation.y;
  if (firstPerson.inCabin(active)) pitch = 0.16;
  lookTime = 0;
}
// Chase-camera pitch limits; first person may look further up and down.
const clampPitch = (v) =>
  firstPerson.on
    ? T.MathUtils.clamp(v, -1.2, 1.25)
    : T.MathUtils.clamp(v, -0.065, 0.85);
const roadClear = makeRoadClear({
  cars,
  traffic: movers,
  canMove: (q, r) => coast.clear(q, r, true),
  canStand: (q, r) => coast.clear(q, r),
});
const pursuit = createPursuit(cops, {
  drive,
  roadClear,
  settle,
  aim: pursuitRoute.aim,
});
for (const c of cops) hideCop(c);
let yaw = 0.518,
  pitch = 0.099,
  active = null,
  speed = 0,
  drag = false,
  lookTime = 0,
  nearest = null,
  jack = null; // traffic entry whose vehicle is `nearest`, when it is one
const keys = new Set();
function clearOnFoot(next) {
  if (currentArena) return currentArena.instance.clear(next, 0.32);
  return (
    coast.clear(next, 0.32) &&
    !cars.some((car) => overlapsVehicle(next, car)) &&
    !movers.some(
      ({ root, live }) => live !== false && overlapsVehicle(next, root),
    )
  );
}
function interact() {
  if (arrest) return;
  if (active) {
    const door = active.userData.doorZ ?? 0;
    const end = active.userData.half + 1.73;
    for (const [x, z] of [
      [1.62, door],
      [-1.62, door],
      [0, end],
      [0, -end],
    ]) {
      const dest = new V(x, 0, z)
        .applyQuaternion(active.quaternion)
        .add(active.position);
      if (
        !clearOnFoot(dest) ||
        physics.people.some(
          (q) => (q.x - dest.x) ** 2 + (q.z - dest.z) ** 2 < 0.6 ** 2,
        )
      )
        continue;
      p.set(dest.x, coast.height(dest.x, dest.z), dest.z);
      resetMotion();
      player.root.visible = true;
      dismount();
      active = null;
      speed = 0;
      break;
    }
  } else if (nearest && !jump.airborne && !jump.vaulting) {
    if (jack?.root === nearest) {
      nearest = carjack(jack);
      speed = 0;
    }
    jack = null;
    resetMotion();
    sidearms.holster();
    active = nearest;
    // Pick a toppled bike back up.
    if (active.userData.tip) righten(active);
    rideTime = scrapeTime = 0;
    if (active.userData.bike || active.userData.auto) attachRider(active);
    delete active.userData.physics;
    faceRoad();
    player.root.visible = false;
  }
}
// Parkour (player/vault.js): Space while running at a low wall, bench or
// crate vaults it instead of jumping into it.
function tryVault() {
  if (
    active ||
    currentArena ||
    jump.airborne ||
    jump.vaulting ||
    physics.busy(player.root)
  )
    return false;
  const v = locomotion.velocity,
    speed = Math.hypot(v.x, v.z);
  player.hip ??=
    player.root.getObjectByName("Hips").getWorldPosition(new V()).y - p.y;
  const plan = planVault(
    { x: p.x, z: p.z, y: p.y, dx: v.x, dz: v.z, speed, hip: player.hip },
    {
      ledge: ledgeTop,
      clear: (x, z, y) => clearOnFoot({ x, y, z }),
      ground: (x, z) => groundAt(x, z),
    },
  );
  if (!plan) return false;
  jump.vault(plan);
  return true;
}
// Carjacking (gameplay/carjack.js): the vehicle leaves its traffic pool for
// the parked list, the pool respawns a fresh one out of sight, and the driver
// is pulled out and runs off.
const STOLEN_KEPT = 6; // stolen vehicles left lying around before old ones go
function carjack(entry) {
  const stolen = (
    traffic.includes(entry)
      ? takeoverTraffic
      : streetTraffic.traffic.includes(entry)
        ? streetTraffic.takeover
        : bridge.takeover
  )(entry);
  stolen.userData.stolen = true;
  wanted.raise();
  stolen.visible = true;
  delete stolen.userData.physics;
  cars.push(stolen);
  const standing = (x, z) => clearOnFoot({ x, y: coast.height(x, z), z });
  spawnFugitive(doorSpot(stolen, standing) ?? local(stolen, 1.6, 0), stolen);
  // Clear away the oldest abandoned ones, but never in view.
  const abandoned = cars.filter(
    (c) => c.userData.stolen && c !== stolen && c !== active,
  );
  for (const old of abandoned) {
    if (abandoned.length <= STOLEN_KEPT) break;
    if (old.position.distanceToSquared(stolen.position) < 90 ** 2) continue;
    cars.splice(cars.indexOf(old), 1);
    abandoned.splice(abandoned.indexOf(old), 1);
    scene.remove(old);
    visuals.delete(old);
  }
  return stolen;
}
// Stolen cars, vans and tempos are not taxis: only taxis and autos take fares.
function forHire() {
  const u = active?.userData;
  if (!u || u.bike || u.model) return null;
  return u.stolen && !u.sedan && !u.auto ? null : active;
}
const fugitives = [];
let fugitiveSeed = 0;
function spawnFugitive(at, from) {
  let f = fugitives.find((f) => !f.root.visible);
  if (!f && fugitives.length < 4) {
    f = human(at.x, at.z);
    dressCommuter(f.root, walkers.length + fugitives.length, faceAtlas);
    fugitives.push(f);
  }
  f ??= fugitives.reduce((a, b) => (a.state.t > b.state.t ? a : b));
  f.state = createFugitive(at.x, at.z, from.position, fugitiveSeed++);
  f.from = from;
  f.root.visible = true;
}
const fugitivePeople = [];
function stepFugitives(dt, pos) {
  fugitivePeople.length = 0;
  for (const f of fugitives) {
    if (!f.root.visible) continue;
    const s = stepFugitive(
      f.state,
      dt,
      (x, z) => clearOnFoot({ x, y: coast.height(x, z), z }),
      f.from.position,
    );
    if (s.done || (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2 > 110 ** 2) {
      f.root.visible = false;
      continue;
    }
    f.root.position.set(s.x, groundAt(s.x, s.z), s.z);
    f.root.rotation.y = s.yaw;
    f.update(dt, s.gait, s.speed);
    fugitivePeople.push({ x: s.x, z: s.z, r: 0.3 });
  }
  return fugitivePeople.length
    ? physics.people.concat(fugitivePeople)
    : physics.people;
}
function hideCop(c) {
  c.live = false;
  c.knocked = c.rejoin = c.parked = false;
  c.v = c.speed = c.cool = 0;
  delete c.root.userData.physics;
  c.root.visible = false;
  c.root.position.set(0, -1000, 0);
  for (const m of c.crew) stowOfficer(m);
}
// Back in the SUV, out of sight.
function stowOfficer(m) {
  m.o = null;
  m.anger = 0;
  m.brawl.cancel();
  m.h.root.visible = false;
  m.h.root.position.set(0, -1000, 0);
}
const copView = { x: 0, z: 0 };
function spawnCop(c, pos) {
  copView.x = -Math.sin(yaw);
  copView.z = -Math.cos(yaw);
  const ready = (x, z) => !!open.streamer.tileAt(x, z)?.ready;
  const at = pickSpawn(
    // Off the Fort grid they come along the streets; near its edge, either.
    distanceOut(pos.x, pos.z) > 0
      ? copSpawns.concat(pursuitRoute.spawns(pos, ready))
      : copSpawns,
    pos,
    copView,
    (x, z) =>
      !cars.some(
        (o) => (o.position.x - x) ** 2 + (o.position.z - z) ** 2 < 49,
      ) &&
      !movers.some(
        (t) =>
          t.live !== false &&
          (t.root.position.x - x) ** 2 + (t.root.position.z - z) ** 2 < 49,
      ),
    SEEN - 25,
    SEEN + 45,
  );
  if (!at) return;
  repair(c.root);
  delete c.root.userData.physics;
  c.root.position.set(at.x, 0.015, at.z);
  c.root.rotation.set(0, at.yaw, 0);
  settle(c.root);
  Object.assign(c, {
    live: true,
    parked: false,
    v: 0,
    speed: 0,
    stuck: 0,
    back: 0,
    cool: 0,
    route: null,
  });
  c.root.visible = true;
}
function clearWanted() {
  wanted.clear();
  for (const c of cops) hideCop(c);
}
const onFootAt = (x, z) => clearOnFoot({ x, y: groundAt(x, z), z });
// Half width at the driver's side, and where a constable stands to open
// the door (or take hold of a rider).
const doorSide = (u) =>
  u.bike ? 0.6 : u.model ? u.halfWidth : (u.half ?? 1.19) < 1 ? 0.69 : 0.935;
const pullSpot = (car, out = 0.42) =>
  local(car, doorSide(car.userData) + out, car.userData.doorZ ?? 0);
// The SUV has stopped by a slow or walking player: both constables get out.
function deploy(c, pos) {
  c.parked = true;
  const { doorZ, half, halfWidth } = c.root.userData;
  for (const m of c.crew) {
    // Their own door; if that side is blocked, the rear door on the other
    // side, clear of their partner; else the tailgate.
    let at = local(c.root, m.side * (halfWidth + 0.42), doorZ);
    if (!onFootAt(at.x, at.z))
      at = local(c.root, -m.side * (halfWidth + 0.42), doorZ + 0.9);
    if (!onFootAt(at.x, at.z))
      at = local(c.root, m.side * 0.5, half + halfWidth + 0.5);
    const face = Math.atan2(pos.x - at.x, pos.z - at.z);
    m.o = createOfficer(at.x, at.z, face);
    physics.knocks.reset(m.h.root);
    m.h.root.position.set(at.x, groundAt(at.x, at.z), at.z);
    m.h.root.rotation.set(0, face, 0);
    m.h.root.visible = true;
  }
}
// Where each constable on foot should stand, across all the crews: round the
// player, or behind whoever is nearest the door of the player's vehicle.
const stations = new Map();
function takeStations(pos) {
  stations.clear();
  let crew = officers.filter(
    (m) => m.cop.live && m.o && /exit|chase/.test(m.o.state),
  );
  let centre = pos;
  const options = { clear: onFootAt };
  if (arrest) {
    // The one with the cuffs stands behind the player.
    options.radius = CORDON;
    options.taken = [player.root.rotation.y + pi];
  } else if (active) {
    centre = pullSpot(active);
    const away = (m) => Math.hypot(m.o.x - centre.x, m.o.z - centre.z);
    const first = crew.reduce(
      (a, m) => (a && away(a) <= away(m) ? a : m),
      null,
    );
    crew = crew.filter((m) => m !== first);
    options.radius = CORDON;
  }
  const places = surround(
    crew.map((m) => m.o),
    centre,
    options,
  );
  for (const [i, m] of crew.entries())
    stations.set(
      m,
      places[i]
        ? { goal: places[i], stop: 0.1, look: pos }
        : { goal: centre, stop: CORDON, look: pos },
    );
}
// Two constables never stand in the same spot, whatever brought them there.
function spreadOut(dt) {
  const out = officers.filter((m) => m.o && m.o.state !== "aboard");
  for (const { o, h } of out) {
    o.x = h.root.position.x;
    o.z = h.root.position.z;
    o.fixed = o.state === "hold" || physics.busy(h.root);
  }
  separate(
    out.map((m) => m.o),
    dt,
    onFootAt,
  );
  for (const { o, h } of out)
    if (!o.fixed) h.root.position.set(o.x, groundAt(o.x, o.z), o.z);
}
const footSpeed = () =>
  Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
// The crew on foot: chase, grab, or run back to the SUV and drive on.
function crewStep(c, dt, pos) {
  const fromSuv = Math.hypot(
    c.root.position.x - pos.x,
    c.root.position.z - pos.z,
  );
  const running = active ? Math.abs(speed) : footSpeed();
  const recall =
    !arrest && shouldRecall({ inCar: !!active, targetSpeed: running, fromSuv });
  const goal = active ? pullSpot(active) : pos;
  let aboard = 0;
  for (const m of c.crew) {
    const o = m.o,
      root = m.h.root;
    if (!o || o.state === "aboard") {
      aboard++;
      continue;
    }
    if (o.state === "hold") continue;
    o.x = root.position.x;
    o.z = root.position.z;
    // Floored by a punch or a bumper: lie there until the knockdown is done.
    if (physics.busy(root)) {
      o.speed = 0;
      m.brawl.cancel();
      if (!physics.knocks.state(root)?.rig) m.h.update(dt, 0);
      continue;
    }
    stepOfficer(o, dt, {
      ...(stations.get(m) ?? { goal }),
      door: local(
        c.root,
        m.side * (c.root.userData.halfWidth + 0.42),
        c.root.userData.doorZ,
      ),
      recall,
      clear: onFootAt,
    });
    if (o.state === "aboard") {
      stowOfficer(m);
      m.o = o;
      aboard++;
      continue;
    }
    root.position.set(o.x, groundAt(o.x, o.z), o.z);
    root.rotation.y = o.yaw;
    m.h.update(dt, o.gait, Math.max(1, o.speed) / root.scale.y);
    const reach = active ? goal : pos,
      distance = Math.hypot(o.x - reach.x, o.z - reach.z);
    // Struck, or faced with a raised guard: trade blows before the cuffs.
    m.anger = Math.max(0, m.anger - dt);
    const resisting = !active && !arrest && (shield.up || m.anger > 0);
    const willing =
      resisting && o.state === "chase" && distance < SWING.reach - 0.2;
    if (m.brawl.step(dt, willing)) struck(m);
    if (m.brawl.current) {
      const arms = rigFor(root);
      arms.begin();
      fightPose(arms, m.brawl.current, m.brawl.progress);
      arms.end(T.MathUtils.smoothstep(m.brawl.progress, 0, 0.2));
    }
    if (resisting || m.brawl.current) o.hold = 0;
    else if (
      !arrest &&
      grabbed(o, dt, {
        distance,
        onFoot: !active,
        speed: running,
      })
    )
      startArrest(m);
  }
  if (aboard === c.crew.length) {
    c.parked = false;
    c.cool = COOLDOWN;
    for (const m of c.crew) stowOfficer(m);
  }
}
// Spawn, drive and judge the chase; returns what happened this frame.
function policeStep(dt, pos, now) {
  if (currentArena && wanted.level) clearWanted();
  if (!wanted.level) {
    copNear = Infinity;
    return null;
  }
  let live = 0;
  for (const c of cops) {
    if (!c.live) continue;
    // Left far behind: bring it round again closer in.
    if (!c.parked && c.root.position.distanceToSquared(pos) > 260 ** 2)
      hideCop(c);
    else live++;
  }
  const spare = cops.find((c) => !c.live);
  if (live < COPS_FOR[wanted.level] && spare) spawnCop(spare, pos);
  pursuit.update(dt, pos);
  takeStations(pos);
  copNear = Infinity;
  for (const c of cops) {
    if (!c.live) continue;
    c.livery?.update(now);
    const d = Math.hypot(c.root.position.x - pos.x, c.root.position.z - pos.z);
    copNear = Math.min(copNear, d);
    c.cool = Math.max(0, (c.cool ?? 0) - dt);
    if (
      !c.parked &&
      !c.cool &&
      !arrest &&
      !c.knocked &&
      !c.root.userData.roll &&
      !c.root.userData.fire &&
      shouldDeploy({
        distance: d,
        copSpeed: c.v,
        onFoot: !active,
        targetSpeed: Math.abs(speed),
      })
    )
      deploy(c, pos);
    if (!c.parked) continue;
    crewStep(c, dt, pos);
    for (const m of c.crew)
      if (m.o && m.o.state !== "aboard")
        copNear = Math.min(copNear, Math.hypot(m.o.x - pos.x, m.o.z - pos.z));
  }
  spreadOut(dt);
  const event = wanted.update(dt, { near: copNear });
  if (event) for (const c of cops) hideCop(c);
  return event;
}
// GTA-style arrest: the constable who reaches the player turns them round,
// hands go up, then behind the back for the cuffs; then "Busted".
let arrest = null,
  bust = null;
function startArrest(m) {
  if (active) {
    // Pulled out of the driver's seat onto the road by the door, with the
    // constable stepping back to make room.
    const car = active,
      out = pullSpot(car, 0.36),
      back = pullSpot(car, 1.05);
    p.set(out.x, groundAt(out.x, out.z), out.z);
    m.o.x = back.x;
    m.o.z = back.z;
    player.root.visible = true;
    dismount();
    delete car.userData.physics;
    active = null;
    speed = 0;
  }
  resetMotion();
  sidearms.holster();
  combo.cancel();
  for (const c of officers) c.brawl.cancel();
  m.o.state = "hold";
  m.o.speed = 0;
  player.root.rotation.y = Math.atan2(p.x - m.o.x, p.z - m.o.z);
  wheel.hide(false);
  chase.zoomBy(-1);
  // Ease to the nearer side so the constable and player read separately.
  const facing = player.root.rotation.y;
  const side = Math.sin(yaw - facing) < 0 ? -1 : 1;
  const turn = facing + side * 1.28 - yaw;
  arrest = {
    m,
    t: 0,
    yaw,
    pitch,
    turn: Math.atan2(Math.sin(turn), Math.cos(turn)),
  };
}
function arrestStep(dt) {
  const { m } = arrest,
    o = m.o,
    root = m.h.root;
  arrest.t += dt;
  const t = arrest.t,
    facing = player.root.rotation.y;
  // Step in behind the player.
  const bx = p.x - Math.sin(facing) * 0.5,
    bz = p.z - Math.cos(facing) * 0.5;
  const k = 1 - Math.exp(-6 * dt);
  o.x += (bx - o.x) * k;
  o.z += (bz - o.z) * k;
  o.yaw = facing;
  root.position.set(o.x, groundAt(o.x, o.z), o.z);
  root.rotation.set(0, facing, 0);
  m.h.update(dt, Math.hypot(bx - o.x, bz - o.z) > 0.08 ? 1 : 0, 1.2);
  // Player: hands up, then behind the back.
  const rig = rigFor(player.root);
  rig.begin();
  const back = T.MathUtils.smoothstep(t, 0.9, 1.5);
  for (const side of ["Right", "Left"]) {
    const s = side === "Right" ? 1 : -1,
      shoulder = rig.shoulder(side);
    const up = shoulder.clone().add(rig.local(s * 0.24, 0.4, 0.06)),
      behind = shoulder.clone().add(rig.local(-s * 0.09, -0.46, -0.2));
    rig.reach(
      side,
      up.lerp(behind, back),
      rig.local(s, -0.5, -0.2).lerp(rig.local(s * 0.6, -0.2, -1), back),
    );
  }
  rig.end(T.MathUtils.smoothstep(t, 0, 0.35));
  // Officer: a hand on the shoulder, then both on the wrists.
  const cop = rigFor(root);
  cop.begin();
  const wrists = T.MathUtils.smoothstep(t, 1.1, 1.6);
  for (const side of ["Right", "Left"]) {
    const s = side === "Right" ? 1 : -1,
      wrist = player.root
        .getObjectByName(side + "Hand")
        .getWorldPosition(new V());
    const start =
      side === "Right"
        ? rig.shoulder("Right")
        : cop.shoulder(side).add(cop.local(-s * 0.05, -0.2, 0.42));
    cop.reach(side, start.lerp(wrist, wrists), cop.local(s * 0.5, -1, -0.3));
  }
  cop.end(T.MathUtils.smoothstep(t, 0.2, 0.7));
  if (t < ARREST) return null;
  arrest = null;
  return "busted";
}
// Hold the last cuffed pose before restart clears the crew and moves the player.
function showBusted(now) {
  bust = {
    start: now,
    fine: fares.charge(FINE),
    still: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
  keys.clear();
  drag = blockHeld = false;
  alertTimer = 0;
  $("alert").className = "";
  document.body.classList.add("busted");
  $("busted").style.setProperty("--blackout", 0);
  render.busted(0);
}

function holdBusted(now) {
  const seconds = (now - bust.start) / 1000;
  if (seconds < 3.2) {
    render.busted(bust.still ? 0 : seconds);
    $("busted").style.setProperty(
      "--blackout",
      T.MathUtils.smoothstep(seconds, 2.55, 3.1),
    );
    return true;
  }
  const { fine } = bust;
  bust = null;
  restart(false);
  if (fine) alertBanner("₹" + fine.toLocaleString("en-IN") + " fine", "fine");
  document.body.classList.remove("busted");
  return false;
}
let alertTimer = 0;
function alertBanner(text, kind) {
  const el = $("alert");
  el.textContent = text;
  el.className = "on " + kind;
  alertTimer = 3.2;
}
// Follow ramps, the bridge deck and kerbs a car was knocked over: height from
// the waterfront, pitch from the slope.
function settle(car) {
  const { x, z } = car.position;
  car.rotation.order = "YXZ";
  const wheelbase = car.userData.wheelbase ?? 2.6;
  const dx = (-Math.sin(car.rotation.y) * wheelbase) / 2,
    dz = (-Math.cos(car.rotation.y) * wheelbase) / 2,
    front = coast.height(x + dx, z + dz, 0),
    back = coast.height(x - dx, z - dz, 0);
  car.position.y = (front + back) / 2 + 0.015;
  car.rotation.x = Math.atan2(front - back, wheelbase);
}
settle(motorcycle);
// Momentum between the player's car, parked cars, traffic and people.
const physics = createPhysics({
  cars,
  movers,
  roadClear,
  settle,
  ground: (x, z) => coast.height(x, z, 0),
  crowd: () => updateCrowd, // .agents / .impact from crowd.js populate()
  walkers: () => people,
  pedClear: (x, z) => coast.clear({ x, z }, 0.25),
  footClear: clearOnFoot,
});
// Sparks, debris, body jolts and engine smoke; the damage diagram.
// Fallen bumpers and doors tumble in the same world as the cars.
const crashFx = createImpactFx(scene, physics.space);
const drawDamage = createDamageHud($("damage"));
const drawInstruments = createInstruments($("speed"));
stage("Waking the commuters");
const fort = {
  coach,
  height: groundHeight,
  clear: clearFootpath,
  spawn: { x: 76.74, z: 31 },
};
// Where a motorcyclist knocked into the road can slide and walk.
const road = {
  height: (x, z) => coast.height(x, z),
  clear: (x, z, r) => coast.clear({ x, z }, r),
};
// The footpaths of the streamed map (crowd/street-crowd.js).
const street = {
  live: true,
  open: {
    streets: open.streets,
    covers: open.covers,
    coverAt: open.coverAt,
    ready: (x, z) => !!open.streamer.tileAt(x, z)?.ready,
    clear: (x, z, r) => street.clear(x, z, r),
  },
  count: resolveQuality() === "low" ? 40 : 84,
  height: (x, z) => (open.covers(x, z) ? open.height(x, z) : 0),
  // Off the asphalt: they walk round corners rather than across the traffic.
  clear(x, z, r) {
    const on = open.streets.surfaceAt(x, z);
    return (!on || on.kerb) && open.clear({ x, z }, r);
  },
};
const updateCrowd = await track(
  populate(scene, { ...sites, fort, road, street }, shadow, movers, walkers),
);
placeCommuters(walkers, updateCrowd.agents, clearFootpath);
const sidearms = createSidearms({
  scene,
  camera,
  atlas: finishAtlas,
  onChange() {
    combo.cancel();
    lastPunch = punchAim = null;
    guard = 0;
    sinceFight = Infinity;
  },
  poseKukri(model, eyeBlend) {
    const rig = rigFor(player.root);
    const blow = combo.current;
    rig.begin();
    if (blow?.foot)
      kickPose(rig, blow, combo.progress, blow.strike / blow.time);
    kukriPose(rig, model, blow, combo.progress, cover, jolt, camera, eyeBlend);
    rig.end();
  },
  objects: cityScenery,
  ground: coast.height,
  walls: open.ray,
  cars,
  movers,
  walkers: people,
  crowd: updateCrowd,
  physics,
  wanted,
  hud: $("hud"),
  targets: () => chowpatty.targets(),
  pop: (b) => chowpatty.pop(b),
});
const wheel = createWeaponWheel({ hud: $("hud"), sidearms });
// The wheel is for picking a weapon on foot, out in the city.
const wheelReady = () =>
  !arrest &&
  !active &&
  !currentArena &&
  !physics.busy(player.root) &&
  !jump.vaulting;
stage("Switching on the street lights");
const places = {
  Digit2: { name: "Chowpatty", key: "chowpatty" },
  Digit3: { name: "Sea Link", key: "sealink", drive: true },
  Digit4: { name: "Gateway", key: "gateway" },
};
for (const arena of arenas)
  places["Digit" + arena.digit] = { name: arena.name, key: arena.key, arena };
for (const [i, { name, x, z }] of SIGHTS.entries())
  places["Sight" + i] = { name, sight: open.kerbside(x, z) };
for (const { id, name, sight } of open.landmarks) places[id] = { name, sight };
let mapHadMouse = false,
  mapFromPause = false;
const cityMap = createCityMap({
  hud: $("hud"),
  paintCity: (c, view) => paintCity(c, view),
  // The Fort and the bay have landmarks of their own to name them.
  places: open.map.places.filter((q) => distanceOut(q.x, q.z) > 200),
  paintBlips: (c, unit) => paintBlips(c, unit),
  player: () => {
    const at = active?.position ?? p;
    return { x: at.x, z: at.z, heading: active?.rotation.y ?? yaw };
  },
  // Travel points in the city; the digit keys still work with the map up.
  pins: () => [
    { code: "Digit1", digit: 1, name: "Fort", x: 76.74, z: 31 },
    ...Object.entries(places).flatMap(([code, place]) => {
      const s = place.arena
        ? null
        : (place.sight ?? (place.drive ? bikeStart : sites[place.key]?.spawn));
      const digit = place.sight ? null : code.slice(5);
      return s ? [{ code, digit, name: place.name, ...s }] : [];
    }),
  ],
  where: () => $("place").querySelector("strong")?.textContent,
  onTravel: (code) => (code === "Digit1" ? restart(true) : travel(code)),
  onOpen() {
    mapHadMouse = mouseLocked();
    document.exitPointerLock?.();
    wheel.hide(false);
    sidearms.cancel();
    keys.clear();
    drag = false;
  },
  onClose({ travelling }) {
    // Opened from the pause menu: step back to it, unless a pin sent us off.
    if (mapFromPause && !travelling) {
      mapFromPause = false;
      return pause.show();
    }
    mapFromPause = false;
    if (mapHadMouse || travelling) captureMouse();
  },
});
const pause = createPauseMenu({
  hud: $("hud"),
  graphics,
  onReload() {
    // A ?quality= in the address would overrule the choice just made.
    const url = new URL(location.href);
    url.searchParams.delete("quality");
    if (url.href === location.href) location.reload();
    else location.replace(url);
  },
  where: () => $("place").querySelector("strong")?.textContent,
  earned: () => "₹" + fares.state.earned.toLocaleString("en-IN"),
  canRestart: () => !currentArena,
  onResume: () => captureMouse(),
  onMap() {
    mapFromPause = true;
    cityMap.show();
  },
  onRestart: () => restart(true),
  onSettings: (s) => ($("fps").hidden = !s.showFps),
});
// The arrest freeze, the map, the pause menu and a phone held upright.
const paused = () =>
  !!bust || cityMap.open || pause.open || !!(touch?.waiting && loaded());
function openPause() {
  if (paused() || !loaded()) return;
  wheel.hide(false);
  sidearms.cancel();
  blockHeld = false;
  keys.clear();
  drag = false;
  pause.show();
}
const loaded = () => !$("load") || $("load").classList.contains("done");
const arenaContext = { scene, renderer, camera, sun, loader, THREE: T };
async function travel(code) {
  const arena = places[code].arena;
  if (arena && !arena.instance) {
    arena.loading ??= arena.create(arenaContext).then(async (i) => {
      await fitImages(scene);
      arena.instance = i;
    });
    await arena.loading;
  }
  // The ground and buildings must be there before the player is.
  const { sight } = places[code];
  if (sight) await open.prime(sight.x, sight.z);
  teleport(code);
  noteStage(places[code].key ?? code);
}
function teleport(code) {
  sidearms.clear();
  const place = places[code],
    s = place.sight
      ? place.sight
      : place.arena
        ? place.arena.instance?.spawn
        : place.drive
          ? bikeStart
          : sites[place.key]?.spawn;
  if (!s) return;
  clearWanted();
  arrest = null;
  dismount();
  fares.reset();
  lookTime = 0;
  nearest = null;
  if (active) {
    active = null;
    player.root.visible = true;
  }
  speed = 0;
  yaw = s.yaw - (place.key === "gateway" ? 0.08 : 0);
  pitch =
    s.pitch ??
    (place.key === "chowpatty"
      ? 0.146
      : place.key === "gateway"
        ? -0.012
        : place.drive
          ? 0.12
          : 0.079);
  if (place.drive) {
    const car = motorcycle;
    delete car.userData.physics;
    car.position.set(s.x, 0, s.z);
    repair(car);
    righten(car);
    rideTime = scrapeTime = 0;
    car.visible = true;
    attachRider(car);
    car.rotation.set(0, s.yaw, 0);
    settle(car);
    active = car;
    player.root.visible = false;
  } else {
    p.set(s.x, groundAt(s.x, s.z), s.z);
  }
  resetMotion();
  if (!place.drive) player.root.rotation.y = s.yaw + pi;
  chase.reset();
  render.resetHistory("teleport");
}
onkeydown = (e) => {
  if (bust) return;
  if (cityMap.open) {
    e.preventDefault();
    if (!e.repeat) cityMap.key(e);
    return;
  }
  if (pause.open) return pause.key(e);
  if (e.code === "Escape") {
    e.preventDefault();
    if (wheel.open) wheel.hide(false);
    else openPause();
    return;
  }
  if (e.code === "KeyM" && !e.repeat && !currentArena) {
    cityMap.show();
    return;
  }
  if (e.code === "Tab") {
    e.preventDefault();
    if (!e.repeat && wheelReady()) wheel.show();
    return;
  }
  audio.unlock();
  // In cuffs: nothing but the menus until the arrest plays out.
  if (arrest) return;
  if (!e.repeat && places[e.code]) travel(e.code);
  keys.add(e.code);
  if (e.repeat) return;
  if (
    physics.busy(player.root) &&
    ["Space", "KeyG", "KeyE", "KeyC"].includes(e.code)
  )
    return;
  // In a taxi F is the fare meter; on foot it kicks.
  if (e.code === "KeyF" && canMelee()) combo.press("kick");
  if (e.code === "KeyC" && !switching) {
    switching = true;
    changePlayer().finally(() => (switching = false));
  }
  if (!active && !currentArena) {
    if (e.code === "KeyQ" && !physics.busy(player.root) && !jump.vaulting)
      sidearms.switch();
    if (e.code === "KeyH") sidearms.holster();
    if (e.code === "KeyJ") attack();
    if (e.code === "KeyR" && sidearms.equipped) {
      if (sidearms.firearm) sidearms.reload();
      return;
    }
    if (e.code === "KeyG" && !sidearms.equipped) jump.wave();
  }
  if (e.code === "KeyV" && !currentArena) {
    firstPerson.toggle(active);
    if (firstPerson.inCabin(active)) faceRoad();
    render.resetHistory("view");
    pitch = clampPitch(pitch);
  }
  if (e.code === "Space" && !active) {
    e.preventDefault();
    if (!tryVault()) jump.request();
  }
  if (e.code === "KeyE") {
    interact();
    // Let an immediate F keypress request a fare before the next animation frame.
    fares.update(0, forHire(), speed);
  }
  if (e.code === "KeyR" || e.code === "Digit1") restart(e.code === "Digit1");
};
// Back to the starting taxi in Fort (R, 1, or after being busted).
function restart(full) {
  render.resetHistory("restart");
  sidearms.reset();
  arrest = null;
  combo.cancel();
  shield.reset();
  guard = cover = jolt = 0;
  clearWanted();
  lookTime = 0;
  fares.reset();
  const current = active?.position ?? p;
  if (Math.hypot(current.x - 76.74, current.z - 31) > 65 || full)
    resetTraffic();
  dismount();
  active = null;
  player.root.visible = true;

  physics.reset();
  p.set(76.74, 0, 31);
  resetMotion();
  chase.reset();
  player.root.rotation.y = pi + 0.36;
  nearest = cars[0];
  for (const car of cars) repair(car);
  delete cars[0].userData.physics;
  cars[0].position.set(78.55, 0.015, 27.32);
  cars[0].rotation.set(0, 0, 0);
  speed = 0;
  yaw = 0.518;
  pitch = 0.099;
}
onkeyup = (e) => {
  keys.delete(e.code);
  if (e.code === "Tab") wheel.hide(true);
  if (e.code === "KeyJ") sidearms.release();
};
onblur = () => {
  wheel.hide(false);
  sidearms.cancel();
  blockHeld = false;
  keys.clear();
  drag = false;
};
renderer.domElement.addEventListener("wheel", (e) => {
  if (arrest || bust || e.ctrlKey || !e.deltaY) return;
  const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
  if (firstPerson.on) firstPerson.zoomBy((-e.deltaY * unit) / 500);
  else if (!active) chase.zoomBy((-e.deltaY * unit) / 500);
});
// Shooter controls: the first click captures the mouse (pointer lock), then
// moving it looks around, LMB fires and RMB raises the iron sights. Esc frees
// the cursor. Without pointer lock, dragging looks and clicks fire as before.
const canvas = renderer.domElement;
const mouseLocked = () => document.pointerLockElement === canvas;
function captureMouse() {
  if (touch || !canvas.requestPointerLock) return;
  // Raw input where the platform offers it; plain lock otherwise.
  const plain = () => canvas.requestPointerLock()?.catch?.(() => {});
  try {
    const raw = canvas.requestPointerLock({ unadjustedMovement: true });
    raw?.catch?.(plain);
  } catch {
    plain();
  }
}
onpointerdown = () => (drag = !mouseLocked() && !paused());
onpointerup = () => (drag = false);
// Mouse button changes still arrive while the other button is held.
canvas.addEventListener("mousedown", (e) => {
  if (arrest || bust) return;
  if (wheel.open) {
    if (e.button === 0) wheel.hide(true);
    return;
  }
  if (!mouseLocked() && canvas.requestPointerLock) {
    captureMouse();
    return;
  }
  audio.unlock();
  if (e.button === 2) {
    blockHeld = true; // with a gun drawn it raises the sights instead
    sidearms.focus(true);
  }
  if (e.button === 0) attack();
});
function attack() {
  if (wheel.open) return;
  if (canMelee()) combo.press(sidearms.knife ? "kukri" : "punch");
  else sidearms.press();
}
// Fists or kukri on foot in the city.
const canMelee = () =>
  !active &&
  !currentArena &&
  !arrest &&
  !sidearms.firearm &&
  !jump.airborne &&
  !jump.vaulting &&
  !physics.busy(player.root);
addEventListener("mouseup", (e) => {
  if (e.button === 2) {
    blockHeld = false;
    sidearms.focus(false);
  }
  if (e.button === 0) sidearms.release();
});
document.addEventListener("pointerlockchange", () => {
  if (mouseLocked()) return;
  blockHeld = false;
  sidearms.focus(false);
  sidearms.release();
  // Esc while the mouse is captured only reaches us as a lost lock.
  openPause();
});
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
onpointercancel = () => {
  drag = false;
  sidearms.cancel();
};
onpointermove = (e) => {
  if (paused()) return;
  if (wheel.open) return wheel.move(e, mouseLocked());
  if (mouseLocked() || drag) lookBy(e.movementX, e.movementY);
};
function lookBy(dx, dy) {
  if (arrest || bust) return;
  const scale = firstPerson.lookScale * (sidearms.focusing ? 0.46 : 1);
  const look = pause.settings,
    turn = scale * look.sensitivity;
  yaw -= dx * 0.005 * turn;
  pitch = clampPitch(pitch + dy * 0.004 * turn * (look.invertY ? -1 : 1));
  lookTime = 1.2;
}
// Phones and tablets: buttons and a stick in place of the keyboard and mouse.
const touch = isHandheld()
  ? createTouchControls({
      hud: $("hud"),
      arenas: arenas.map((a) => ({ code: "Digit" + a.digit, name: a.name })),
      actions: {
        // A thumb covers less ground than a mouse.
        look: (dx, dy) => lookBy(dx * 1.5, dy * 1.5),
        punch: attack,
        block: (on) => (blockHeld = on),
        aim: () => sidearms.focus(!sidearms.focusing),
        weapons: () => !arrest && wheelReady() && wheel.show(),
        pick(e) {
          wheel.move(e, false);
          wheel.hide(true);
        },
        gesture: () => audio.unlock(),
      },
    })
  : null;
const touchState = () => ({
  map: cityMap.open,
  paused: pause.open,
  wheel: wheel.open,
  driving: !!active,
  arena: !!currentArena,
  armed: sidearms.equipped,
  knife: sidearms.knife,
  aiming: sidearms.focusing,
  near: !active && !!nearest && !jump.airborne && !sidearms.equipped,
  fare: !!forHire(),
});
const axis = (a, b) =>
  Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
const map = $("map").getContext("2d");
let lastHint = "";
// Pin the interaction chip just above the vehicle's roof (or handlebars) in
// screen space, so it reads as attached to that vehicle in the world.
const promptBox = new T.Box3(),
  promptMesh = new T.Box3(),
  promptAt = new T.Vector3();
function pinPrompt(el, car) {
  if (car.userData.promptHeight === undefined) {
    // Visible solid meshes only: skips hidden roof racks and shadow decals.
    promptBox.makeEmpty();
    car.updateMatrixWorld(true);
    car.traverseVisible((o) => {
      if (!o.isMesh || o.material.transparent) return;
      o.geometry.computeBoundingBox();
      promptBox.union(
        promptMesh.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld),
      );
    });
    car.userData.promptHeight = promptBox.max.y - car.position.y;
  }
  camera.updateMatrixWorld();
  promptAt
    .copy(car.position)
    .setY(car.position.y + car.userData.promptHeight + 0.15)
    .project(camera);
  // Roof above the top of the frame (vehicle right beside the camera): fall
  // back to its body centre so the chip stays over the visible part.
  // NDC z leaves [0, 1] (reversed depth) or [-1, 1] behind the camera.
  const behindCamera = (p) => (camera.reversedDepth ? p.z < 0 : p.z > 1);
  if (promptAt.y > 0.92 && !behindCamera(promptAt))
    promptAt
      .copy(car.position)
      .setY(car.position.y + car.userData.promptHeight * 0.5)
      .project(camera);
  const behind = behindCamera(promptAt);
  el.classList.toggle("off", behind);
  if (behind) return;
  const w = el.offsetWidth,
    h = el.offsetHeight,
    x = T.MathUtils.clamp(
      ((promptAt.x + 1) / 2) * innerWidth,
      w / 2 + 12,
      innerWidth - w / 2 - 12,
    ),
    y = T.MathUtils.clamp(
      ((1 - promptAt.y) / 2) * innerHeight,
      h + 18,
      innerHeight - 60,
    );
  el.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h - 8)}px)`;
}
function hud(pos) {
  const nextView = firstPerson.nextView(active);
  const hint =
    (active ? "Exit" : nearest ? "Drive" : "") +
    nextView +
    (sidearms.slot ?? (currentArena ? "arena" : "")) +
    (mouseLocked() ? "locked" : "");
  if (lastHint !== hint || !$("keys").innerHTML) {
    lastHint = hint;
    $("keys").innerHTML = (
      sidearms.equipped
        ? [
            ["Tab", "Weapons"],
            ...(sidearms.knife
              ? [
                  ["LMB", "Slash"],
                  ["RMB", "Block"],
                  ["F", "Kick"],
                ]
              : [
                  ["RMB", "Iron sights"],
                  ["LMB", "Fire"],
                  ["R", "Reload"],
                ]),
            ["H", "Holster"],
            ["V", nextView],
          ]
        : [
            ["WASD", active ? "Drive" : "Move"],
            active ? ["Space", "Brake"] : ["Shift", "Sprint"],
            ...(!active
              ? [
                  ["Space", "Jump"],
                  ["C", "Character"],
                  ...(!currentArena ? [["M", "Map"]] : []),
                  ...(!currentArena
                    ? [
                        ["LMB", "Punch"],
                        ["F", "Kick"],
                        ["RMB", "Block"],
                        ["Tab", "Weapons"],
                      ]
                    : [["J", "Attack"]]),
                ]
              : []),
            [mouseLocked() ? "Mouse" : "Click", "Look"],
            ...(!active || firstPerson.on ? [["Wheel", "Zoom"]] : []),
            ...(!currentArena ? [["V", nextView]] : []),
            ...(active ? [["E", "Exit"]] : []),
            ["1–" + Math.max(4, ...arenas.map((a) => a.digit)), "Travel"],
          ]
    )
      .map(([k, v]) => "<div><kbd>" + k + "</kbd>" + v + "</div>")
      .join("");
  }
  drawInstruments(active, speed);
  const streetLabel =
    {
      sealink: "Bandra–Worli Sea Link",
      chowpatty: "Girgaum Chowpatty",
      gateway: "Apollo Bunder",
    }[locationAt(pos.x, pos.z)] ??
    currentArena?.name ??
    (open.covers(pos.x, pos.z)
      ? open.street(pos.x, pos.z) || open.place(pos.x, pos.z)
      : district(pos.x));
  if ($("street").textContent !== streetLabel)
    $("street").textContent = streetLabel;
  $("hud").classList.toggle(
    "crossing",
    locationAt(pos.x, pos.z) === "sealink" && fares.state.stage === "idle",
  );
  const objective =
    {
      chowpatty: "Explore the Chowpatty night market",
      gateway: "Visit the Gateway of India",
      sealink: "Cross the Sea Link to Bandra",
    }[locationAt(pos.x, pos.z)] ??
    currentArena?.instance.objective ??
    (arrest ? "Under arrest" : null) ??
    (wanted.level
      ? copNear < SEEN || wanted.lost < 0
        ? "Lose the police"
        : "Stay out of sight · " +
          Math.max(1, Math.ceil(LOSE_TIME[wanted.level] - wanted.lost)) +
          "s"
      : null) ??
    (active
      ? (active.userData.bike ? "Ride through " : "Drive through ") +
        streetLabel
      : (nearest ? "Enter the vehicle" : "Find a vehicle") +
        " · " +
        streetLabel);
  if ($("objective").textContent !== objective)
    $("objective").textContent = objective;
  const stars = wanted.level
    ? "★".repeat(wanted.level) + "☆".repeat(MAX_STARS - wanted.level)
    : "";
  if ($("wanted").textContent !== stars) $("wanted").textContent = stars;
  $("wanted").classList.toggle("seen", copNear < SEEN);
  const prompt =
    !active && nearest && !jump.airborne && !sidearms.equipped
      ? "<kbd>E</kbd> " +
        (jack?.root === nearest
          ? nearest.userData.bike
            ? "Pull off the rider"
            : "Steal vehicle"
          : nearest.userData.bike
            ? nearest.userData.bicycle
              ? "Ride bicycle"
              : nearest.userData.scooter
                ? "Ride scooter"
                : "Ride motorcycle"
            : nearest.userData.auto
              ? "Drive auto-rickshaw"
              : "Enter vehicle")
      : "";
  if ($("enter").innerHTML !== prompt) $("enter").innerHTML = prompt;
  if (prompt) pinPrompt($("enter"), nearest);
  const cash = "₹" + fares.state.earned.toLocaleString("en-IN");
  if ($("cash").textContent !== cash) $("cash").textContent = cash;
  const c = map;
  if (currentArena) {
    // Arenas are not on the city map: let them draw their own or show none.
    c.clearRect(0, 0, 400, 400);
    currentArena.instance.drawMap?.(c, { pos, yaw });
    return;
  }
  c.save();
  c.translate(200, 200);
  c.rotate(yaw);
  c.scale(1.88, 1.88);
  c.translate(-pos.x, -pos.z);
  const span = 160;
  paintCity(c, {
    x0: pos.x - span,
    x1: pos.x + span,
    z0: pos.z - span,
    z1: pos.z + span,
    unit: 0,
  });
  paintBlips(c);
  c.restore();
  c.save();
  c.translate(200, 200);
  c.rotate(yaw - (active?.rotation.y ?? yaw));
  c.fillStyle = "#fff";
  c.strokeStyle = "#183443";
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, -24);
  c.lineTo(17, 18);
  c.lineTo(0, 11);
  c.lineTo(-17, 18);
  c.closePath();
  c.stroke();
  c.fill();
  c.restore();
  c.fillStyle = "#111c";
  c.beginPath();
  const x = 200 + 165 * Math.sin(yaw),
    y = 200 - 165 * Math.cos(yaw);
  c.arc(x, y, 22, 0, pi * 2);
  c.fill();
  c.fillStyle = "white";
  c.font = '700 30px "Rajdhani", sans-serif';
  c.textAlign = "center";
  c.fillText("N", x, y + 10);
}
// City geography in world units (x east, z south), shared by the minimap and
// the full-screen map.
function paintCity(c, { x0, x1, z0, z1, unit }) {
  open.paint(c, x0, x1, z0, z1, unit);
  c.fillStyle = "#276279";
  c.fillRect(-1300, -590, 1287, 1200);
  c.fillStyle = "#7d817d";
  c.fillRect(-100, -178, 87, 154);
  c.fillRect(-60, -245, 47, 67);
  c.fillRect(-83, -215, 6, 37);
  c.fillStyle = "#343838";
  c.fillRect(-96, -169, 32, 18);
  c.fillRect(-48, -242, 32, 58);
  c.fillRect(-37.6, -184, 21.1, 34.5);
  c.fillStyle = "#908672";
  c.beginPath();
  c.moveTo(-13, 12);
  for (let z = 12; z <= 239; z += 3) c.lineTo(shoreX(z), z);
  c.lineTo(-13, 239);
  c.fill();
  c.fillStyle = "#353b40";
  c.fillRect(-21, 12, 8, 227);
  c.fillRect(-849, -11, 842, 22);
  c.fillStyle = "#848b91";
  c.fillRect(-848, -9, 841, 8);
  c.fillRect(-848, 1, 841, 8);
  c.fillRect(-847, -9, 32, 18);
  // The sea link's far shore, left off the whole-city view.
  if (unit < 4) {
    c.fillStyle = "#323a39";
    c.fillRect(-1130, -410, 279, 820);
  }
  c.fillStyle = "#22282b";
  c.fillRect(FORT.x0, FORT.z0, FORT.x1 - FORT.x0, FORT.z1 - FORT.z0);
  c.fillStyle = "#818a8f";
  for (const [a, b, e, f] of EXITS)
    if (b === FORT.x1) c.fillRect(216, (e + f) / 2 - 7, b - 216, 14);
    else
      c.fillRect((a + b) / 2 - 7, Math.min(e, 252), 14, f - Math.min(e, 252));
  for (const x of roads) c.fillRect(x - 7, -259, 14, 518);
  for (let z = -252; z <= 252; z += 84) c.fillRect(-7, z - 7, 230, 14);
  c.fillStyle = "#293134";
  for (const [x, z, w, d] of blocks) {
    c.fillStyle = "#353e43";
    c.fillRect(x, z, w, d);
    c.fillStyle = "#495358";
    for (let i = 1; i < w; i += 12)
      for (let j = 1; j < d; j += 15) c.fillRect(x + i, z + j, 10, 13);
  }
}
// Traffic, police and the fare route. The full map passes `unit` (world units
// per screen pixel) so blips stay a fixed screen size at any zoom.
function paintBlips(c, unit) {
  for (const car of cars)
    if (car !== active && !car.userData.parkedBus) {
      c.fillStyle = "#ffcb50";
      c.beginPath();
      c.arc(car.position.x, car.position.z, unit ? 2.6 * unit : 3.1, 0, pi * 2);
      c.fill();
    }
  for (const cop of cops)
    if (cop.live) {
      c.fillStyle = performance.now() % 500 < 250 ? "#ff3b30" : "#2f6bff";
      c.beginPath();
      c.arc(
        cop.root.position.x,
        cop.root.position.z,
        unit ? 4 * unit : 4.2,
        0,
        pi * 2,
      );
      c.fill();
    }
  fares.drawMap(c, unit);
}
const render = createFilm(renderer, scene, camera, {
  ...graphics.values,
  mirror: puddles,
});
splitBatches([scene, ...Object.values(sites).map((s) => s.group ?? s.root)]);
await fitImages(scene);
upgradeGroundFiltering(renderer, scene);
await render.prepare();
const countFrame = frameRate($("fps"));
const adapt = createAdaptiveResolution();
document.addEventListener("visibilitychange", () => {
  countFrame(null);
  adapt(null);
});
let last = performance.now();
let preparing = false; // shaders for a new set of lights are compiling
let relit = false; // an arena or a setting swapped the lights this frame
function pinScale() {
  const { scale } = graphics.values;
  adapt(null);
  render.setScale(scale === "auto" ? 1 : scale);
}
pinScale();
graphics.onChange((values, keys) => {
  const picture = keys.filter((k) =>
    ["aa", "shadows", "ao", "bloom"].includes(k),
  );
  if (picture.length)
    render.configure(Object.fromEntries(picture.map((k) => [k, values[k]])));
  if (keys.includes("shadows")) relit = true;
  if (keys.includes("scale")) pinScale();
});
function frame(now) {
  if (preparing) {
    adapt(null);
    last = now;
    requestAnimationFrame(frame);
    return;
  }
  if (bust && holdBusted(now)) {
    adapt(null);
    last = now;
    requestAnimationFrame(frame);
    return;
  }
  touch?.update(touchState());
  // The city holds still under the map and the pause menu.
  if (paused()) {
    if (cityMap.open) cityMap.draw(now);
    adapt(null);
    last = now;
    requestAnimationFrame(frame);
    return;
  }
  sidearms.restore();
  for (const rig of rigs.values()) rig.restore();
  const real = Math.min(0.05, (now - last) / 1000);
  const dt = real * wheel.timeScale(real);
  last = now;
  if (wheel.open && !wheelReady()) wheel.hide(false);
  let busted = false;
  if (active || currentArena || jump.vaulting || physics.busy(player.root))
    combo.cancel();
  // The stick gives any direction on foot; pedals and steering are keys.
  const stick = touch?.stick.active && !active ? touch.stick : null;
  const a = stick ? -stick.x : axis("A", "D"),
    f = stick ? stick.y : axis("W", "S"),
    pos = active?.position ?? p;
  const heading = active?.rotation.y;
  if (active) {
    // Rolling over (or lying on its side or roof) the car is out of the
    // driver's hands; the contact solver moves it.
    if (active.userData.roll) speed = 0;
    else {
      speed = drive(active, speed, dt, keys, roadClear);
      settle(active);
    }
    if (active?.userData.bike) {
      const lateral =
        (speed * speed * Math.tan(active.userData.physics.steer)) /
        specFor(active).wheelbase;
      active.rotation.z = T.MathUtils.damp(
        active.rotation.z,
        Math.atan(lateral / 9.81) * 0.47,
        6,
        dt,
      );
    }
    lookTime -= dt;
    if (!drag && lookTime < 0) {
      // While seated, recenter relative to the car. Add its full turn after
      // contacts, so a steering input never makes the dashboard lag behind.
      const target = firstPerson.inCabin(active) ? heading : active.rotation.y;
      yaw +=
        Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)) *
        (1 - Math.exp(-5 * dt));
    }
  } else {
    yaw +=
      (Number(keys.has("ArrowLeft")) - Number(keys.has("ArrowRight"))) *
      1.9 *
      dt;
    // A blow or a raised guard slows you to a shuffle; the cuffs stop you dead.
    const punching = combo.busy,
      blocking = shield.up;
    const run =
      !punching &&
      !blocking &&
      (keys.has("ShiftLeft") || keys.has("ShiftRight"));
    const v = new V(-a, 0, -f)
      .normalize()
      .applyAxisAngle(new V(0, 1, 0), yaw)
      .multiplyScalar(punching ? 0.35 : blocking ? 0.5 : 1);
    let distance = 0;
    const vault = jump.vaulting ? jump.lastVault : null;
    if (physics.busy(player.root) || arrest) locomotion.reset();
    // The vault plan moves the body (in jump.update) until it lands.
    else if (vault) distance = (jump.airborne ? vault.vx : vault.run) * dt;
    else
      distance = locomotion.step(
        player.root,
        v,
        dt,
        run,
        jump.airborne,
        clearOnFoot,
        !!currentArena,
      );
    if ((punching || blocking) && !arrest && !physics.busy(player.root)) {
      // Square up to whoever the blow is aimed at, or to the nearest
      // constable when blocking, else where you look.
      if (!punching) {
        lastPunch = null;
        punchAim = pickTarget(
          { x: p.x, z: p.z, yaw: 0 },
          fightTargets().filter((q) => q.constable),
          LOCK,
        );
      } else if (combo.current !== lastPunch) {
        lastPunch = combo.current;
        punchAim = pickTarget(
          { x: p.x, z: p.z, yaw: yaw + pi },
          fightTargets(),
          LOCK,
          pi * 0.6,
        );
      }
      const aim = punchAim
        ? (punchAim.agent ?? punchAim.root.position)
        : { x: p.x - Math.sin(yaw), z: p.z - Math.cos(yaw) };
      const want = Math.atan2(aim.x - p.x, aim.z - p.z);
      player.root.rotation.y +=
        Math.atan2(
          Math.sin(want - player.root.rotation.y),
          Math.cos(want - player.root.rotation.y),
        ) *
        (1 - Math.exp(-18 * dt));
    } else if (!punching) lastPunch = null;
    if (
      !arrest &&
      (firstPerson.on || (sidearms.equipped && !punching && !blocking)) &&
      !vault &&
      !physics.busy(player.root)
    )
      player.root.rotation.y +=
        Math.atan2(
          Math.sin(yaw + pi - player.root.rotation.y),
          Math.cos(yaw + pi - player.root.rotation.y),
        ) *
        (1 - Math.exp(-12 * dt));
    player.update(
      dt,
      distance,
      jump.airborne,
      firstPerson.on || sidearms.equipped || !!currentArena,
    );
    if (arrest) {
      if (arrestStep(dt) === "busted") busted = true;
    } else melee(dt);
    // Someone knocked flat is drawn lifted off the ground, which is not a
    // drop to fall from, and their boots are not standing on anything.
    physics.knocks.ground(player.root);
    const sole = physics.knocks.state(player.root)?.down ? null : player.sole;
    jump.update(dt, footSupport(p.x, p.z), sole, distance, footSupport);
    // Run on out of a vault with the speed it carried.
    if (vault && !jump.vaulting)
      locomotion.carry(vault.dx * vault.vx * 0.85, vault.dz * vault.vx * 0.85);
    nearest = null;
    let best = 4.7 ** 2;
    for (const car of cars) {
      const d = car.position.distanceToSquared(p);
      if (!car.userData.parkedBus && !car.userData.roll && d < best) {
        nearest = car;
        best = d;
      }
    }
    // A slow or waiting car in traffic can be taken from its driver.
    jack = currentArena ? null : pickJack(movers, p, Math.sqrt(best));
    if (jack) nearest = jack.root;
  }
  // Gravity along the grade: slower up Malabar Hill, quicker down it.
  if (active && Math.abs(speed) > 0.5 && open.covers(pos.x, pos.z)) {
    speed -= 9.81 * Math.sin(active.rotation.x) * 0.7 * dt;
    if (active.userData.physics) active.userData.physics.speed = speed;
  }
  for (const h of walkers) {
    const q = h.root.position;
    h.root.visible = q.distanceToSquared(pos) < 109 ** 2;
    if (!h.root.visible) continue;
    const walking =
      !physics.busy(h.root) &&
      stepCommute(h, dt, pos, walkers, updateCrowd.agents, clearFootpath);
    q.y = groundHeight(q.x, q.z) + 0.02 * h.root.scale.y;
    const posed = !physics.knocks.state(h.root)?.rig;
    if (h.shopping) h.shopping.bag.visible = posed;
    if (posed) {
      h.shopping?.restore();
      h.update(dt, walking ? 1 : 0, h.pace / h.root.scale.y);
      h.shopping?.update(dt);
    }
  }
  // The reflector draws the city a second time. Skip it when none of the
  // patches within the shader's 46 m fade range can be visible.
  const arena = arenaAt(arenas, pos.x, pos.z) ?? null;
  if (arena !== currentArena) {
    currentArena?.instance.exit?.();
    currentArena = arena;
    if (arena) sidearms.clear();
    currentArena?.instance.enter?.();
    setAerialCity(!arena);
    relit = true;
  }
  // How far out of the hand-built city the player is.
  const out = arena ? 0 : distanceOut(pos.x, pos.z);
  puddles.visible =
    graphics.values.puddles && !arena && pos.x > -62 && out < 60;
  open.root.visible = !arena;
  if (!arena) {
    const pace = active ? speed : 0,
      course = active?.rotation.y ?? 0;
    open.update(
      pos.x,
      pos.z,
      -Math.sin(course) * pace,
      -Math.cos(course) * pace,
    );
    parking.update(pos, active, movers);
    for (const o of cityMeshes) o.visible = out < CITY_SIGHT;
  }
  if (arena)
    arena.instance.update?.(dt, now / 1000, { pos, keys, camera, player });
  else
    sun.userData.lightAt(
      pos,
      sites.chowpatty,
      T.MathUtils.smoothstep(out, 0, 280),
    );
  for (const site of Object.values(sites)) site.update?.(dt, now / 1000, pos);

  // The Fort grid and the bridge rest while nobody is near enough to see.
  const onFoot = stepFugitives(dt, pos);
  if (out < 500)
    updateTraffic(
      dt,
      pos,
      // Traffic pulls over for the police vans rather than driving through them.
      wanted.level
        ? cars.concat(cops.filter((c) => c.live).map((c) => c.root))
        : cars,
      active,
      onFoot,
    );
  if (out < 900) bridge.update(dt, pos, active);
  streetTraffic.update(
    dt,
    pos,
    cars.concat(
      cops.filter((c) => c.live).map((c) => c.root),
      officers.filter((m) => m.o).map((m) => m.h.root),
    ),
    { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    cops.filter((c) => c.live && !c.parked).map((c) => c.root),
  );
  const pursuitEvent = busted ? "busted" : policeStep(dt, pos, now / 1000);
  audio.sirens(cops.map(heard));
  if (pursuitEvent === "busted") {
    showBusted(now);
    requestAnimationFrame(frame);
    return;
  }
  if (pursuitEvent === "escaped") alertBanner("Lost the police", "escaped");
  if (alertTimer > 0 && (alertTimer -= dt) <= 0) $("alert").className = "";
  speed = physics.step(dt, {
    active,
    speed,
    foot: active ? null : { root: player.root },
  });
  if (firstPerson.inCabin(active)) yaw += active.rotation.y - heading;
  if (active?.userData.bike || active?.userData.auto)
    active
      .getObjectByName("Rider")
      ?.userData.updateFace?.(dt, speed, active.userData.physics?.steer ?? 0);
  if (active?.userData.bike) {
    rideTime += dt;
    const st = active.userData.physics ?? {};
    // Grinding along a wall at speed pulls the bike down too.
    // (Contact flickers frame to frame, so the grind time decays slowly.)
    if (st.scrape?.speed > 7) {
      scrapeTime += dt;
      scrapeSpeed = st.scrape.speed;
    } else scrapeTime = Math.max(0, scrapeTime - 0.5 * dt);
    const impact = Math.max(
      st.impact ?? 0,
      scrapeTime > 0.25 ? scrapeSpeed : 0,
    );
    // Struck from the side (traffic, a police van): a two-wheeler can't
    // take much of a sideways shove before it goes over.
    const y = active.rotation.y,
      sideways = st.shove
        ? st.shove.x * Math.cos(y) - st.shove.z * Math.sin(y)
        : 0;
    if (rideTime > 0.5) {
      if (Math.abs(sideways) > BIKE_SHOVE) crashBike(impact, st.shove);
      else if (impact > BIKE_CRASH) crashBike(impact);
    }
  }
  for (const npc of movers) {
    const braking = npc.v < 0.3 || npc.v < npc.lastSpeed - 0.5 * dt;
    visuals.get(npc.root)(dt, braking);
    npc.lastSpeed = npc.v;
  }
  // Rise and widen during the cuffing, leaving room above the pair for the title.
  const reveal = arrest ? T.MathUtils.smoothstep(arrest.t, 0.35, ARREST) : 0;
  if (arrest) {
    yaw = arrest.yaw + arrest.turn * reveal;
    pitch = T.MathUtils.lerp(arrest.pitch, 0.5, reveal);
  }
  const offset = T.MathUtils.damp(
    camera.view?.offsetX ?? innerWidth * 0.072,
    active || firstPerson.on || sidearms.focusing
      ? 0
      : innerWidth * (sidearms.equipped ? 0.145 : 0.072) * (1 - reveal),
    sidearms.focusing ? 24 : 6,
    dt,
  );
  camera.setViewOffset(
    innerWidth,
    innerHeight,
    offset,
    -innerHeight * 0.14 * reveal,
    innerWidth,
    innerHeight,
  );
  const boom = chase.update({
    dt,
    pos,
    active,
    yaw,
    pitch,
    speed,
    pullBack: reveal * 1.85,
    armed: sidearms.equipped && !firstPerson.on,
  });
  arena?.instance.frameCamera?.(camera, pos, boom);
  const eyeBlend = firstPerson.update({
    dt,
    yaw,
    pitch,
    active,
    root: player.root,
    enabled: !currentArena && !arrest,
    sight: sidearms.focusing && !active,
  });
  sidearms.update(
    dt,
    player.root,
    !!active || !!currentArena || jump.vaulting || physics.busy(player.root),
    eyeBlend,
  );
  updateCrowd(dt, pos, camera.position, camera, !!active);
  if (!active && !currentArena && !jump.airborne)
    chowpatty.playerFootfalls(player.root);
  sun.position.copy(pos).add(sun.userData.offset);
  sun.target.position.copy(pos);
  for (const car of cars) {
    if (car.userData.bike)
      car.visible = car.position.distanceToSquared(pos) < 155 ** 2;
    visuals.get(car)?.(
      dt,
      car === active && (keys.has("Space") || f * speed < 0),
    );
  }
  crashFx.update(dt, { camera, active, speed });
  patrolLights.update(pos, camera.position);
  crashFx.shakeCamera(camera);
  $("damage").hidden = !active;
  drawDamage(active, dt);
  // Warn once when the player's engine starts to burn.
  const fire = active?.userData.fire;
  if (fire && !fire.warned) {
    fire.warned = true;
    alertBanner("Engine fire", "fire");
  }
  fares.update(dt, forHire(), speed);
  hud(pos);
  const evening = currentArena?.instance.evening ?? sun.userData.evening.value;
  if (relit) {
    // Hold the last picture while the shaders for the new lights compile.
    relit = false;
    preparing = true;
    render.prepare().finally(() => (preparing = false));
  } else if (!currentArena && firstPerson.inCabin(active)) {
    // One shared interior, outside the deformable body and traffic pools.
    cabin ??= createCabin(scene, reflection, grip.scene);
    cabin.update(active, dt, speed, fares.state, player.root.name);
    active.visible = false;
    try {
      cabin.mirrors(renderer, puddles, now);
      cabin.root.visible = true;
      render(evening);
    } finally {
      cabin.root.visible = false;
      active.visible = true;
    }
  } else render(evening);
  countFrame(now);
  const { scale } = graphics.values;
  if (scale === "auto") {
    const { width, height } = renderer.domElement;
    render.setScale(adapt(now, width, height));
  }
  finishLoading();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
