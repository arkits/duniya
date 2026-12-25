import { BERTH, createWading } from "./world/open/wading.ts";
import { noteStage, watchRenderer } from "./telemetry/sentry.ts";
import { riderJoints } from "./player/rider-fall.ts";
import { mountRider } from "./player/rider.ts";
import { createMounting } from "./player/mounting.ts";
import { seatDriver } from "./player/driver.ts";
import { createHornPress } from "./player/horn-press.ts";
import { cabinFor } from "./vehicles/cabin-layout.ts";
import { createSoleProbe, dressPlayer } from "./player/wardrobe.ts";
import { frameRate } from "./render/frame-rate.ts";
import { createWeaponWheel } from "./gameplay/weapon-wheel.ts";
import { createGunShop } from "./gameplay/gun-shop.ts";
import { arsenalModels } from "./player/arsenal-models.ts";
import { nearestSpot, roomyHeading } from "./gameplay/arrival.ts";
import { createCityMap } from "./gameplay/city-map.ts";
import { cityPainter } from "./gameplay/city-ground.ts";
import { pinAt, pinPrompt } from "./gameplay/prompt-chip.ts";
import { cuffPose, fightPose } from "./player/fight-pose.ts";
import {
  START_TIME,
  advanceTime,
  clockText,
  describeSky,
  skyAt,
} from "./gameplay/city-time.ts";
import { createWeather, type Weather } from "./gameplay/weather.ts";
import { createRain } from "./render/rain.ts";
import { underwater } from "./render/underwater.ts";
import { createPauseMenu, isSoundKey } from "./gameplay/pause-menu.ts";
import { createGallery } from "./gameplay/gallery.ts";
import {
  createPhotoNotice,
  createPhotoStore,
  takePhoto,
} from "./gameplay/photos.ts";
import type { PhotoDetails } from "./gameplay/photos.ts";
import { createTouchControls } from "./gameplay/touch.ts";
import { createFilm } from "./render/film.ts";
import {
  SMOOTH,
  createAdaptiveResolution,
  keepScale,
  lastScale,
  fixedScale,
} from "./render/adaptive-resolution.ts";
import { resolveQuality, deviceQuality } from "./render/post/pass.ts";
import { resolveAAMode } from "./render/post/aa.ts";
import { createGraphics } from "./render/graphics.ts";
import { isHandheld, HANDHELD_TEXTURE } from "./render/device.ts";
import {
  fitTextures,
  keepFullSize,
  releaseCanvas,
} from "./render/texture-budget.ts";
import {
  cullGroup,
  poseDue,
  setDetail,
  splitBatches,
  standInFor,
  cullRow,
  wasHidden,
} from "./render/culling.ts";
import { forgetPixels } from "./render/stand-in.ts";
import type { Row } from "./render/culling.ts";
import type { StandIn } from "./render/stand-in.ts";
import { mergeCasters } from "./render/static-casters.ts";
import { setAerialCity } from "./render/aerial.ts";
import { upgradeGroundFiltering } from "./render/filtering.ts";
import {
  createChowpatty,
  surfCover,
  surfLevel,
} from "./districts/chowpatty.ts";
import { createSeaLink } from "./districts/sealink.ts";
import { createGateway } from "./districts/gateway.ts";
import { loadArenas, arenaAt } from "./arenas/registry.ts";
import { retargetClip } from "./player/retarget.ts";
import { cadence, commuterClips } from "./player/commuter-clips.ts";
import {
  placeCommuters,
  provokeCommuter,
  rememberCommutes,
  startCommute,
  stepCommute,
  stepUpset,
  upset,
} from "./crowd/commuters.ts";
import { calm, MOB, scare, swingOf, witness } from "./crowd/mood.ts";
import { createStrays } from "./crowd/strays.ts";
import { populate } from "./crowd/crowd.ts";
import { shoppingBag } from "./crowd/shopping.ts";
import { dressCommuter } from "./crowd/commuter-wardrobe.ts";
import { loadFaces } from "./crowd/faces.ts";
import { wetAsphalt } from "./render/monsoon.ts";
import { noteWork } from "./render/strain.ts";
import { cloneFigure } from "./player/clone-figure.ts";
import { createGait } from "./player/gait.ts";
import { createLocomotion, overlapsVehicle } from "./player/locomotion.ts";
import { createJump } from "./player/jump.ts";
import { planVault } from "./player/vault.ts";
import { createChaseCamera } from "./player/camera.ts";
import { keepInSight } from "./render/see-through.ts";
import { createCabin } from "./vehicles/cabin.ts";
import { createFirstPerson } from "./player/firstperson.ts";
import {
  groundHeight,
  solidAt,
  furnitureHeight,
  ledgeTop,
  openExits,
} from "./world/grounding.ts";
import { waterfront, locationAt } from "./world/coast.ts";
import {
  CHOWPATTY,
  GATEWAY,
  SEA_LINK,
  onMap,
  toMapX,
  toMapZ,
  toSiteX,
  toSiteZ,
} from "./world/sites.ts";
import { createSeawall } from "./districts/seawall.ts";
import { createOpenWorld } from "./world/open/index.ts";
import { STORE_NAME, fromStore, gunStores } from "./world/open/gun-stores.ts";
import { BOUNDS, EXITS, FORT, SIGHTS, distanceOut } from "./world/open/geo.ts";
import { moodAt } from "./world/open/moods.ts";
import {
  autoRank,
  buses,
  station,
  yardLevel,
} from "./world/open/station-layout.ts";
import { ekta } from "./world/open/ekta-layout.ts";
import { antilia } from "./world/open/landmarks.ts";
import { createStreetParking } from "./vehicles/street-parking.ts";
import {
  flightCamera,
  flightReadout,
  fly,
  heading as flightHeading,
  performanceByType,
  type Airspace,
  stopped,
} from "./vehicles/flight.ts";
import {
  aircraft,
  trainers,
  helipad,
  airportBays,
} from "./world/open/airport-layout.ts";
import { taxiRank } from "./world/open/csmt-layout.ts";
import { bandraRank } from "./world/open/bandra-autos.ts";
import {
  createStreetTraffic,
  trafficCount,
} from "./vehicles/street-traffic.ts";
import { makeRoadClear } from "./vehicles/collisions.ts";
import { dressFort } from "./world/fort-frontages.ts";
import { fitJunctions } from "./world/fort-junctions.ts";
import { ROWS } from "./world/fort-plan.ts";
import { roadWear } from "./world/road-wear.ts";
import { architecture } from "./world/architecture.ts";
import { createFareMap } from "./gameplay/fare-map.ts";
import { createGps } from "./gameplay/gps.ts";
import { createFares } from "./gameplay/fares.ts";
import {
  boardingDistance,
  pickJack,
  doorSpot,
  local,
  createFugitive,
  stepFugitive,
} from "./gameplay/carjack.ts";
import { createPursuitRoute } from "./gameplay/pursuit-route.ts";
import {
  MAX_STARS,
  LOSE_TIME,
  FINE,
  STARS_AT,
  steerKeys,
} from "./gameplay/police.ts";
import { benching } from "./bench/seed.ts";
import { createPoliceForce, policeFleet } from "./gameplay/police-force.ts";
import { createFootPolice } from "./gameplay/foot-police.ts";
import { ARREST } from "./gameplay/arrest.ts";
import {
  createCombo,
  createGuard,
  pickTarget,
  LOCK,
  CONE,
  LATHI,
  SWING,
  wound,
} from "./gameplay/melee.ts";
import { hipsOf } from "./physics/knockdown.ts";
import type { Move } from "./gameplay/melee.ts";
import type { BladeModel } from "./gameplay/sidearms.ts";
import type { Blade } from "./types/shooting.ts";
import {
  BILL,
  GUARD_BREAK,
  LOW,
  PUNCH,
  blastHarm,
  crashHarm,
  createHealth,
  fallHarm,
  knockHarm,
} from "./gameplay/health.ts";
import { createFoodStalls, distanceTo } from "./gameplay/food-stalls.ts";
import { createStreetFood } from "./gameplay/street-food.ts";
import type { FoodStall } from "./gameplay/food-stalls.ts";
import { createWater } from "./gameplay/water.ts";
import { createFlotation, stalled } from "./physics/flotation.ts";
import { wade } from "./vehicles/wading.ts";
import { createSwim, DRAFT, OUT_OF_DEPTH } from "./player/swim.ts";
import { streetAudio } from "./gameplay/street-audio.ts";
import { cityAudio } from "./gameplay/city-audio.ts";
import { createSurroundings } from "./world/surroundings.ts";
import { kukriPose } from "./player/kukri-pose.ts";
import { createArmRig } from "./player/arm-rig.ts";
import {
  constableModel,
  dressConstable,
  matchResident,
} from "./crowd/constable.ts";
import { holdRifle } from "./player/rifle-pose.ts";
import { createHeadlights, vehicleRunning } from "./vehicles/headlights.ts";
import { createPatrolLights } from "./vehicles/patrol-lights.ts";
import type { Beacon } from "./vehicles/patrol-lights.ts";
import { dressBeacons, patrolTemplate } from "./vehicles/patrol-suv.ts";
import { regionalFleet } from "./vehicles/fleet.ts";
import { castAsOne, mergeContacts } from "./vehicles/shadow-proxy.ts";
import { farVehicle, unharmed, vehicleFine } from "./vehicles/far-vehicle.ts";
import { farFigure } from "./crowd/far-figure.ts";
import { bicycleModel, bicyclePaint } from "./world/bicycle.ts";
import { scooterModel, scooterPaint } from "./world/scooter.ts";
import {
  parkedBikes,
  parkedScooters,
  parkedBicycles,
  BIKE_KERB,
} from "./world/street-layout.ts";
import { onImpact, repair, wreck } from "./vehicles/damage.ts";
import { ignite, onExplosion } from "./vehicles/fire.ts";
import { createImpactFx } from "./vehicles/impact-fx.ts";
import { jolted, settleOn } from "./vehicles/suspension.ts";
import { createLitter } from "./render/litter.ts";
import { createBumpMeshes } from "./render/road-bumps.ts";
import { createDamageHud } from "./vehicles/damage-hud.ts";
import { createInstruments } from "./vehicles/instruments.ts";
import { createVehicleName } from "./gameplay/vehicle-name.ts";
import { righten } from "./physics/tipping.ts";
import { drive } from "./vehicles/physics.ts";
import { rushOf, specFor } from "./vehicles/handling.ts";
import { createSkidMarks } from "./render/skid-marks.ts";
import { createRailway } from "./gameplay/railway.ts";
import { sitPose } from "./player/sit-pose.ts";
import { createTrainMeshes, loadTrainModels } from "./world/open/train-mesh.ts";
import { createPhysics } from "./physics/solver.ts";
import { createBreakables } from "./physics/breakables.ts";
import { isPole, isTree } from "./physics/props.ts";
import { shelvesIn } from "./physics/shelves.ts";
import { createMasonry } from "./gameplay/masonry.ts";
import { createCityCast } from "./gameplay/shot-world.ts";
import { ready as rapierReady } from "./physics/rapier.ts";
import { stepsFor } from "./physics/timestep.ts";
import { animateVehicle, finishVehicles } from "./vehicles/vehicle-visuals.ts";
import { stage, track, finishLoading } from "./loading.ts";
import { keepOffline } from "./offline.ts";
import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";

import {
  world,
  blocks,
  frontage,
  roads,
  canMove,
  shadow,
  posts,
  propHeight,
  yard,
  fronts,
  fortRoofs,
} from "./world/world.ts";
import type { StreetCar } from "./types/traffic.ts";
import type { Arena } from "./types/arenas.ts";
import type { Regard } from "./types/crowd.ts";
import type { Viewpoint } from "./types/open-world.ts";
import type {
  Commuter,
  Constable,
  Cop,
  Evicted,
  Force,
  Human,
  Model,
  Stance,
  Suspect,
  Target,
} from "./types/people.ts";
import type {
  DriveState,
  TrafficEntry,
  Vehicle,
  VehicleData,
  XZ,
} from "./types/vehicles.ts";
import type { Slot } from "./world/street-layout.ts";
import type { GraphicsOptions } from "./render/graphics.ts";

/** Somewhere the travel keys and the map's pins lead to. */
interface Place {
  name: string;
  key?: string;
  drive?: boolean;
  arena?: Arena;
  sight?: Viewpoint | null;
}
/** Set-piece scenery in the city, as far as the loop cares. */
interface Site {
  group?: T.Object3D;
  root?: T.Object3D;
  update?(dt: number, time: number, pos: XZ): void;
}
/** What the street needs before anything can be placed, in loading order. */
type StreetAssets = [
  taxi: GLTF,
  auto: GLTF,
  person: GLTF,
  motions: GLTF,
  premier: GLTF,
  omni: GLTF,
  bus: GLTF,
  hero: GLTF,
  bike: GLTF,
  tempo: GLTF,
  fleet: GLTF,
  grip: GLTF,
  cat: GLTF,
  dog: GLTF,
  arsenal: GLTF,
  sun: Awaited<ReturnType<typeof world>>,
  faceAtlas: T.Texture,
  finishAtlas: T.Texture,
  sidearms: typeof import("./gameplay/sidearms.ts"),
  physics: unknown,
];

// Includes dynamically selected models, textures and late-loaded arenas.
const assets = __PUBLIC_ASSETS__;
T.DefaultLoadingManager.setURLModifier((url) => assets[url] ?? url);

const $ = (id: string) => document.getElementById(id)!,
  V = T.Vector3,
  pi = Math.PI;
const renderer = new T.WebGLRenderer({
  antialias: false,
  // Reversed-Z (with the float depth target in film.ts): far-field geometry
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
setDetail(resolveQuality());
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
const fitImages = (root: T.Scene) =>
  smallTextures ? fitTextures(root, HANDHELD_TEXTURE) : null;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.03;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const loader = new GLTFLoader();
// A parser holds on to the whole file, 25 MB between them.
loader.register(() => ({
  name: "forget",
  async afterRoot(gltf) {
    gltf.parser = null!;
  },
}));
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
  cat,
  dog,
  arsenalModel,
  sun,
  faceAtlas,
  finishAtlas,
  { createSidearms },
] = (await Promise.all(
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
    "models/cat",
    "models/dog",
    "models/arsenal",
  ]
    .map((n): Promise<unknown> => track(loader.loadAsync(`/${n}.glb`)))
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
      track(new T.TextureLoader().loadAsync("/period-finishes.webp")),
      import("./gameplay/sidearms.ts"),
      track(rapierReady),
    ),
)) as StreetAssets;
openExits(EXITS);
keepFullSize(hero.scene);
sun.position.copy(sun.userData.offset);
const updateLights = fitJunctions(
  scene,
  posts,
  (width, height) =>
    Object.assign(document.createElement("canvas"), { width, height }),
  true,
  yard,
) as (seconds: number) => void;
updateLights(0);
dressFort(scene);
// Before the vehicle probe, which puts the whole street on the GPU.
await fitImages(scene);
finishVehicles(
  renderer,
  scene,
  [taxi, auto, premier, omni, bus, tempo, bike, fleet],
  sun.userData.evening,
);
const regional = regionalFleet(fleet.scene);
const puddles = wetAsphalt(
  scene,
  camera,
  // Only what stands still is reflected on low.
  { maxAge: resolveQuality() === "low" ? 250 : 66, wetness: sun.userData.wet },
);
stage("Raising the Sea Link");
const [sealink, chowpatty, gateway] = await Promise.all([
  track(createSeaLink(scene)),
  track(createChowpatty(scene, sun.userData.dusk)).then((site) =>
    onMap(CHOWPATTY, site),
  ),
  track(createGateway(scene)).then((site) => onMap(GATEWAY, site)),
]);
const seawall = createSeawall(scene, {
  concrete: sealink.materials.rock.map,
});
const sites = { chowpatty, gateway };
// Each of them with where it is and how far off the haze still shows it.
const landmarks: (Site & { at: XZ; sight: number })[] = [
  { ...chowpatty, at: CHOWPATTY, sight: 1600 },
  { ...gateway, at: GATEWAY, sight: 1600 },
  {
    ...sealink,
    at: { x: toMapX(SEA_LINK, -400, 0), z: toMapZ(SEA_LINK, -400, 0) },
    sight: 2700,
  },
];
const cityScenery = scene.children.slice();
// What can be put away once the player is far out on the streamed map.
const cityMeshes = cityScenery.filter(
  (o) =>
    !landmarks.some((l) => o === (l.group ?? l.root)) &&
    (o.isMesh || o instanceof T.Group) &&
    o !== sun.userData.sky &&
    o !== sun.userData.sea &&
    o !== puddles,
);
const rain = createRain(resolveQuality() === "low" ? 8500 : 15000, {
  time: { value: 0 },
  rainAmount: { value: 0 },
  camLocal: { value: camera.position },
  wind: { value: new T.Vector2(3.8, 1.6) },
});
rain.visible = false;
scene.add(rain);
stage("Charting greater Mumbai");
const [open, trainModels] = await Promise.all([
  track(
    createOpenWorld(scene, {
      seaMaterial: sun.userData.sea.material,
      wear: roadWear(),
      quality: resolveQuality(),
      resolve: (url) => assets[url] ?? url,
    }),
  ),
  track(loadTrainModels()),
]);
// The trains that run, and what they mean to the player (gameplay/railway.ts).
const railway = createRailway({
  streets: open.streets,
  vehicles: () => cars.concat(movers.map((m) => m.root)),
  charge: (amount) => fares.charge(amount),
  pay: (amount) => fares.pay(amount),
  say: (text, kind) => alertBanner(text, kind),
});
const railwayView = createTrainMeshes(open.root, trainModels, {
  trains: railway.trains,
  crossings: railway.crossings,
  fittings: railway.furniture,
  signals: railway.signals,
  evening: sun.userData.evening,
  low(x, z) {
    // The Veer Savarkar flyover is all that comes down that far.
    const deck = open.streets.deckAt(x, z);
    return !!deck;
  },
});
const coast = waterfront(
  sites,
  {
    height: (x: number, z: number, r: number, feet?: number) =>
      fortRoofs.walked(x, z, feet)?.y ??
      groundHeight(x, z, r) + open.bumps.at(x, z),
    clear: (q: { x: number; z: number; y?: number }, r: number) =>
      fortRoofs.walked(q.x, q.z, q.y)
        ? !fortRoofs.blocked(q.x, q.z, r, q.y!)
        : canMove(q, r) && !solidAt(q.x, q.z, r, q.y),
  },
  open,
);
// What aircraft fly over, land on and hit.
const airspace: Airspace = {
  height: (x, z) => Math.max(coast.height(x, z), coast.plane(x, z) ?? -8),
  clear: (q, r, drive) =>
    open.covers(q.x, q.z) ? open.clear(q, r, drive) : coast.clear(q, r),
  ray: (o, d, reach, pad) =>
    Math.min(open.ray(o, d, reach, pad), fortRoofs.ray(o, d, reach, pad)),
  roof(x, z, feet) {
    const a = open.roof(x, z, feet),
      b = fortRoofs.under(x, z, feet);
    return a && b ? (a.y > b.y ? a : b) : (a ?? b);
  },
};
// Set-piece arenas sit far outside the city and bring their own ground.
stage("Clearing the arenas");
const arenas = await track(loadArenas());
// Past this the haze hides Fort, and its scenery is not drawn.
const CITY_SIGHT = 2200;
let currentArena: Arena | null = null;
const groundAt = (x: number, z: number, feet?: number) => {
  const a = arenaAt(arenas, x, z);
  return a ? a.instance!.height(x, z) : coast.height(x, z, undefined, feet);
};
const clips = commuterClips(person.scene, motions);
// Trimmings of the commuter too small to throw a shadow or to see from
// across the street, with the size in metres that counts as visible.
const TRIMMINGS: Record<string, number> = {
  Wolf3D_Eye: 0.009,
  Wolf3D_Teeth: 0.006, // behind closed lips
  Buckles: 0.02,
  Seams: 0.02,
};
function fineDetail(mesh: T.Object3D) {
  const size = TRIMMINGS[mesh.material.name];
  if (!size) return;
  mesh.castShadow = false;
  mesh.userData.fine = size;
  mesh.frustumCulled = true;
}
// Everyone and everything that is drawn as one light mesh from afar
// (render/stand-in.ts). Baked once they are painted and dressed.
const bakes: (() => Promise<unknown>)[] = [];
const standIns: T.Object3D[] = [];
let baking = false, // the first ones are on their way
  posed = false, // they are there
  baked = false; // and can be drawn
function bakeFor(
  group: ReturnType<typeof cullGroup>,
  bake: () => Promise<StandIn | null>,
  options: Parameters<typeof standInFor>[2],
) {
  const run = async () => {
    const standIn = await bake();
    const { whole = () => true } = options;
    if (!standIn) return;
    standInFor(group, standIn, {
      ...options,
      whole: () => baked && whole(),
    });
    if (!baked) standIns.push(standIn.mesh);
  };
  if (baking) void run();
  else bakes.push(run);
}
// What the player stands on, down to the bed of the sea.
const footingAt = (x: number, z: number, r?: number, feet?: number) => {
  const a = arenaAt(arenas, x, z);
  return a ? a.instance!.height(x, z) : coast.footing(x, z, r, feet);
};
// Anyone but the player, `model` being on the commuter's skeleton.
function human(
  x: number,
  z: number,
  model: Model = person,
  extra = model === person,
): Human {
  const root = new T.Group(),
    body = cloneFigure(model.scene);
  body.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.receiveShadow = true;
      if (model === person) fineDetail(o);
    }
  });
  if (!extra) root.name = dressPlayer(body);
  root.add(body, shadow(0.8, 0.65));
  scene.add(root);
  let bag: T.Object3D | undefined; // themselves, if they carry none
  // Wide enough for someone knocked flat, with whatever they carry.
  const group = extra && cullGroup(root, 4);
  if (group && model === person)
    bakeFor(group, () => farFigure(root), {
      fine: 80,
      // The bag is baked in, and they let go of it when they fall or fight.
      whole: () =>
        (bag ??= root.getObjectByName("Market shopping") ?? root) === root ||
        bag.visible,
    });
  root.position.set(x, 0, z);
  const mixer = new T.AnimationMixer(body),
    actions = (
      extra
        ? clips
        : ["idle", "walk", "run"].map((name) =>
            retargetClip(
              T.AnimationClip.findByName(motions.animations, name),
              motions.scene,
              model.scene,
            ),
          )
    ).map((c) => mixer.clipAction(c));
  if (!extra) {
    return {
      root,
      model,
      sole: createSoleProbe(root),
      update: createGait(body, mixer, actions),
    };
  }
  let state = -1;
  const head = body.getObjectByName("Head")!;
  const headPose = head.quaternion.clone();
  const glance = new T.Quaternion();
  const angles = new T.Euler(0, 0, 0, "YXZ");
  let clock = 0,
    heed = 0,
    gazeYaw = 0,
    gazePitch = 0;
  return {
    root,
    model,
    due: (must) => !group || poseDue(group, must),
    update(dt, next, pace = 1.4, regard: Regard | null = null) {
      if (next !== state) {
        const last = actions[state];
        last?.fadeOut(0.2);
        actions[next].reset();
        // Break into a run, or out of one, on the same foot.
        if (last && state && next)
          actions[next].time =
            (last.time / last.getClip().duration) *
            actions[next].getClip().duration;
        if (last) actions[next].fadeIn(0.2);
        actions[next].play();
        state = next;
      }
      if (next)
        actions[next].timeScale = cadence(
          next === 2,
          pace,
          actions[next].getClip().duration,
        );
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
      // Or at the player, who is staring at them (crowd/stare.ts).
      heed = T.MathUtils.damp(heed, +!!regard, 6, dt);
      if (regard) {
        const { head, chest, pitch } = regard;
        gazeYaw = T.MathUtils.damp(gazeYaw, head + chest, 7, dt);
        gazePitch = pitch;
      }
      angles.y = T.MathUtils.lerp(angles.y, gazeYaw, heed);
      angles.x = T.MathUtils.lerp(angles.x, gazePitch, heed);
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
  swimmer().leave();
  physics.knocks.reset(player.root);
  locomotion.reset();
  jump.reset();
}
let alternate: Human | undefined;
async function changePlayer() {
  const engaged = () =>
    pilot ||
    active ||
    settled() ||
    arrest ||
    dying ||
    jump.airborne ||
    jump.vaulting ||
    swimmer().on ||
    physics.busy(player.root);
  if (engaged()) return;
  if (!alternate) {
    const model = await loader.loadAsync("/mira.glb").catch(() => null);
    if (!model) return alertBanner("Could not load the character", "failed");
    keepFullSize(model.scene);
    alternate = human(0, 0, model);
    alternate.root.visible = false;
  }
  if (engaged()) return;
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
  const h = (
    market
      ? human(
          72 + side * (idle ? 10.88 : 9.8 + ((i >> 1) % 2) * 0.53),
          idle
            ? [15, 17.3, 24.8, 28.2, 30.3, 33.8, 36.8, 41.4][(i - 40) >> 1] +
                side * 0.38
            : 39 - (i - 16) * 4.36,
        )
      : human(i % 2 ? 9.8 : -10.8, 22 - i * 12)
  ) as Commuter;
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
function footSupport(x: number, z: number, r?: number) {
  const floor = footingAt(x, z, r, p.y),
    coach = currentArena ? null : railway.floor(x, z, p.y);
  if (coach !== null) return Math.max(coach, floor);
  if (p.y <= 0.3 || currentArena || locationAt(x, z)) return floor;
  const radius = r ?? 0.32;
  return Math.max(
    floor,
    furnitureHeight(x, z, radius, p.y),
    propHeight(x, z, radius, p.y),
  );
}
function clearFootpath(x: number, z: number, radius = 0.28) {
  return canMove({ x, z }, radius) && !solidAt(x, z, radius);
}
const visuals: Map<T.Object3D, ReturnType<typeof animateVehicle>> = new Map();
// On the sea link, on the way to Bandra.
const bikeStart = {
  x: toMapX(SEA_LINK, -170, 4.48),
  z: toMapZ(SEA_LINK, -170, 4.48),
  yaw: pi / 2 + SEA_LINK.yaw,
};
/** Measured from scripts/bus.py. */
const BEST_BUS: VehicleData = {
  model: "BESTBus",
  bus: true,
  truck: true,
  half: 3.87,
  halfWidth: 1.24,
  height: 3.15,
  wheelbase: 6.13,
  mass: 11500,
  doorZ: -4.3,
};
const SEDAN_COATS = [0xb9bec0, 0x345570, 0x943835, 0x596364, 0xd8d1bb];
const BIKE_COATS = [0x77302d, 0x234a67, 0x29292c, 0xc7c0a8, 0x355650];
let fleetIndex = 0,
  scooterIndex = 0,
  bikeIndex = 0;
function vehicle(
  x: number,
  z: number,
  angle: number,
  small = false,
  override?: Model,
  isPlayerBike = false,
  coat?: number,
): Vehicle {
  const motorcycle = override === bike;
  const source =
    override ??
    (small ? auto : [premier, omni, taxi, taxi, omni, taxi][fleetIndex++ % 6]);
  const root = source.scene.clone();
  if (motorcycle) {
    Object.assign(root.userData, { bike: true, halfWidth: 0.39, height: 1.81 });
    const paint = root.getObjectByName("Enamel")!;
    paint.material = paint.material.clone();
    paint.material.color.set(
      isPlayerBike
        ? 0x495961
        : BIKE_COATS[(coat ?? bikeIndex++) % BIKE_COATS.length],
    );
  }
  if (source === taxi && ((x === 0 && z === 0) || x < -7)) {
    root.getObjectByName("RoofRack")!.visible = false;
    const paint = SEDAN_COATS[(coat ?? fleetIndex) % SEDAN_COATS.length];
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
    const ctx = panel.getContext("2d")!;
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
  if (source === bus) Object.assign(root.userData, BEST_BUS);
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
  const group = cullGroup(
    root,
    root.userData.half + (root.userData.halfWidth ?? 1) + 2.2,
    (root.userData.height ?? 1.8) / 2,
  );
  bakeFor(group, () => farVehicle(root, source), {
    fine: vehicleFine(root),
    // Whoever sits in a bus is not in its stand-in.
    whole: () => unharmed(root) && !root.userData.passengers?.visible,
  });
  const animate = animateVehicle(root);
  visuals.set(root, (dt, braking, driven) => {
    updateCaster();
    animate(dt, braking, driven, group.asleep);
  });
  return root;
}
/** What the prompt says for vehicles that are not simply "a vehicle". */
const DRIVES: Record<string, string> = {
  Tractor: "Drive tractor",
  Loader: "Drive backhoe loader",
  BullockCart: "Drive bullock cart",
  MarutiOmni: "Drive Maruti Omni",
  Padmini: "Drive Premier Padmini",
  Ambulance: "Drive ambulance",
  Traveller: "Drive minibus",
  FireEngine: "Drive fire engine",
  Ace: "Drive mini-truck",
  BESTBus: "Drive BEST bus",
};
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
  vehicle(78.5, -131, pi),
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
  vehicle(65.62, -56, 0, false, regional.parked.WagonR),
  vehicle(65.62, -65, 0, false, regional.parked.Esteem),
  vehicle(65.62, -101, 0, false, regional.parked.MarutiOmni),
  vehicle(65.62, -111, 0, false, regional.parked.Tractor),
  vehicle(65.62, -121, 0, false, regional.parked.BullockCart),
  vehicle(78.53, -101, pi, true, regional.parked.Avenger),
  vehicle(78.5, 32.4, 0, true, regional.parked.Bullet),
  vehicle(78.38, -111, pi, false, regional.parked.Ambulance),
  vehicle(78.45, -121, pi, false, regional.parked.Padmini),
  vehicle(78.45, 66, pi, false, regional.parked.Thar),
  vehicle(65.62, 54, 0, false, regional.parked.Scorpio),
  vehicle(65.9, 66, 0, false, regional.parked.Punjab),
  vehicle(65.9, -134, 0, false, regional.parked.WaterTanker),
  vehicle(137.9, -42, 0, false, regional.parked.Konkan),
  vehicle(137.62, -20, 0, false, regional.parked.Santro),
  vehicle(137.62, -29, 0, false, regional.parked.Indica),
  vehicle(137.62, -55, 0, false, regional.parked.Octavia),
  vehicle(137.62, -65, 0, false, regional.parked.Corolla),
  vehicle(150.45, -42, pi, false, regional.parked.EvoIX),
  vehicle(150.45, -20, pi, false, regional.parked.Innova),
  vehicle(150.45, -29, pi, false, regional.parked.City),
  vehicle(150.45, -55, pi, false, regional.parked.Creta),
  vehicle(150.45, -65, pi, false, regional.parked.Ace),
  vehicle(137.8, 22, 0, false, regional.parked.Traveller),
  vehicle(137.9, 33, 0, false, regional.parked.FireEngine),
  vehicle(137.9, 48, 0, false, regional.parked.Loader),
];
// Replace the decorative kerb bikes with usable ones on the road side
// of each kerb. Leave pull-out clearance at both ends and around parked cars.
for (const spot of parkedBikes(
  roads.slice(1),
  ROWS.map((j) => 84 * j),
)) {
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
  car.getObjectByName("Enamel")!.material.color.setHex(spot.tint);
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
const riders = new Map<string, T.Group>();
const mounting = createMounting();
const hornPress = createHornPress();
function attachRider(car: Vehicle) {
  const cabin = cabinFor(car);
  if (cabin) {
    const key = player.root.name + "driver";
    if (!riders.has(key)) riders.set(key, seatDriver(player.model));
    const driver = riders.get(key)!;
    driver.userData.fit(cabin);
    car.add(driver);
    return;
  }
  if (!car.userData.bike && !car.userData.auto && !car.userData.riderPose)
    return;
  const pose =
    car.userData.riderPose ??
    (car.userData.bicycle
      ? "bicycle"
      : car.userData.scooter
        ? "scooter"
        : car.userData.auto
          ? "auto"
          : "bike");
  const key = player.root.name + pose;
  if (!riders.has(key)) riders.set(key, mountRider(player.model, pose));
  car.add(riders.get(key)!);
}
// Crashing a bike: it goes over and the rider is thrown off along the way
// they were travelling.
const BIKE_CRASH = 6; // m/s lost in one hit
const BIKE_SHOVE = 2.2; // m/s knocked sideways
let rideTime = 0,
  scrapeTime = 0,
  scrapeSpeed = 0;
function crashBike(impact: number, shove: XZ | null = null) {
  // Bikes barely reverse, so a rider who hits something goes over the
  // front; one struck from the side is thrown the way they were shoved,
  // carried forward by their own speed.
  const bike = active,
    lean = bike!.rotation.z,
    y = bike!.rotation.y,
    ahead = Math.max(0, bike!.userData.physics?.speed ?? 0);
  let tx = -Math.sin(y),
    tz = -Math.cos(y);
  if (shove) {
    tx = shove.x + tx * 0.3 * ahead;
    tz = shove.z + tz * 0.3 * ahead;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
  }
  const rider = bike!.getObjectByName("Rider");
  const launch = rider && riderJoints(rider);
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
        new V(x, 0, z).applyQuaternion(bike!.quaternion).add(bike!.position),
      )
      .sort((a, b) =>
        shove
          ? (b.x - bike!.position.x) * tx +
            (b.z - bike!.position.z) * tz -
            ((a.x - bike!.position.x) * tx + (a.z - bike!.position.z) * tz)
          : 0,
      )
      .find((q) => clearOnFoot(q)) ?? bike!.position.clone();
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
    physics.topple(bike!, side, Math.max(impact, Math.abs(pushed))) &&
    bike!.userData.tip &&
    -Math.sign(lean) === bike!.userData.tip.side
  )
    bike!.userData.tip.angle = Math.max(0.02, Math.abs(lean));
  bike!.rotation.z = bike!.userData.tip
    ? -bike!.userData.tip.side * bike!.userData.tip.angle
    : lean;
  p.set(spot.x, groundAt(spot.x, spot.z, bike!.position.y), spot.z);
  resetMotion();
  player.root.visible = true;
  player.root.rotation.y = y + pi;
  physics.knocks.hit(
    player.root,
    tx,
    tz,
    Math.min(12, 4.8 + 0.6 * impact + 0.3 * ahead),
    launch && { start: launch, bind: player.model.scene },
  );
}
// Out of a car as its tank goes up, whichever side has room.
function blownClear() {
  const car = active,
    side = (car!.userData.halfWidth ?? 0.85) + 1.1,
    end = (car!.userData.half ?? 1.19) + 2;
  const spot =
    [
      [side, 0],
      [-side, 0],
      [0, end],
      [0, -end],
    ]
      .map(([x, z]) =>
        new V(x, 0, z)
          .applyAxisAngle(new V(0, 1, 0), car!.rotation.y)
          .add(car!.position),
      )
      .find((q) => clearOnFoot(q)) ?? car!.position.clone();
  dismount();
  active = null;
  speed = 0;
  p.set(spot.x, groundAt(spot.x, spot.z, car!.position.y), spot.z);
  resetMotion();
  player.root.visible = true;
  // The blast does the rest (physics.blast).
  player.root.rotation.y = Math.atan2(
    car!.position.x - p.x,
    car!.position.z - p.z,
  );
}
function dismount() {
  mounting.stop();
  for (const rider of riders.values()) rider.removeFromParent();
  if (active?.userData.bike) active.rotation.z = 0;
}
// The 124 waits for its passengers in the Fort.
const coach = vehicle(65.66, 17, 0, false, bus);
cars.push(coach);
// Two more lay over beside the Borivali market.
for (const { u, v } of buses) {
  const layover = vehicle(station.x + u, station.z + v, pi, false, bus);
  layover.position.y = station.y + yardLevel(v) + 0.015;
  cars.push(layover);
}
// Reserve kerb spaces in order. Subsequent vehicles see the earlier ones.
const reflection = bike.scene.getObjectByName("Enamel")!.material.envMap;
function parkCycles(
  model: { scene: T.Group },
  slots: Slot[],
  palette: number[],
  body: string,
  steering: string,
) {
  const finishes = palette.map((tint) => {
    const paint = model.scene.getObjectByName(body)!.material.clone();
    paint.color.setHex(tint);
    return paint;
  });
  for (const { x, z, yaw, seed } of slots) {
    const cycle = vehicle(x, z, yaw, true, model);
    const finish = finishes[seed % finishes.length];
    cycle.getObjectByName(body)!.material = finish;
    cycle.getObjectByName(steering)!.material = finish;
    cars.push(cycle);
  }
  return finishes;
}
const scooter = scooterModel(reflection);
const scooterCoats = parkCycles(
  scooter,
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
function throughVehicle(x: number, z: number, angle: number, small?: boolean) {
  if (!small)
    return vehicle(x, z, angle, false, regional.trafficModel(tempo, bus));
  const model = regional.lightModel();
  if (model === "auto") return vehicle(x, z, angle, true);
  if (model === "bike") return vehicle(x, z, angle, true, bike);
  if (model !== "scooter") return vehicle(x, z, angle, true, model);
  const root = vehicle(x, z, angle, true, scooter),
    finish = scooterCoats[scooterIndex++ % scooterCoats.length];
  for (const name of ["Scooter body", "Steering paint"])
    root.getObjectByName(name)!.material = finish;
  return root;
}
// The police Bolero from Apollo Bunder with spinning wheels and a flashing
// light bar. Some are out on patrol in the traffic with the bar off.
const patrol = await track(patrolTemplate());
function patrolCar() {
  const root = vehicle(0, 0, 0, false, patrol),
    livery = dressBeacons(root);
  livery.update(0, false);
  root.userData.livery = livery;
  return root;
}
const unseen = new T.Sphere(new T.Vector3(), 4);
/** Whether buildings hid a vehicle there in the last frame. */
function outOfSight(x: number, y: number, z: number) {
  unseen.center.set(x, y + 1, z);
  return wasHidden(unseen, camera.position);
}
const streetTraffic = createStreetTraffic(
  { ...open, height: groundAt },
  throughVehicle,
  {
    count: trafficCount(graphics.values.traffic),
    patrols: 3,
    patrol: patrolCar,
    hidden: outOfSight,
    gates: railway.crossings,
  },
);
// Everything that drives itself.
const movers: TrafficEntry[] = [...streetTraffic.traffic];
// What the police come in after a crime (gameplay/police-force.ts). They join
// the movers so the contact solver, collisions, the camera and the crowd treat
// them like any other moving vehicle.
const cops = policeFleet(patrolCar);
// The CID's and the army's have no model yet.
for (const { root } of cops)
  if (!visuals.has(root)) visuals.set(root, () => {});
movers.push(...cops);
// The police vehicle the player last used the siren of. `live` while it is on.
// Getting out stops the noise but leaves the lights flashing.
const cruiser: Beacon = { root: cops[0].root, live: false };
const headlights = createHeadlights(
  scene,
  // Those of the trains too.
  trafficCount("high") + cops.length + 1 + railway.trains.trains.length,
  resolveQuality() === "low" ? 4 : 6,
);
const patrolLights = createPatrolLights(scene, [...cops, cruiser], {
  lights: resolveQuality() === "low" ? 1 : 2,
});
const blaring = () => cruiser.live && cruiser.root === active;
function toggleSiren(car: Vehicle) {
  const { livery } = car.userData;
  if (!livery) return;
  if (cruiser.root !== car) {
    cruiser.livery?.update(0, false);
    Object.assign(cruiser, { root: car, live: false, livery });
  }
  cruiser.live = !cruiser.live;
}
function flashCruiser(now: number) {
  const { root, livery } = cruiser,
    u = root.userData;
  if (u.fire || stalled(u) || !cars.includes(root)) cruiser.live = false;
  livery?.update(now, cruiser.live);
  cruiser.parked = root !== active;
  cruiser.inside = root === active && firstPerson.inCabin(active);
}
// The police or the CID after the player, and knowing where they are.
const pursuing = (c: Cop) =>
  c.live &&
  force.spotted &&
  c.kind !== "army" &&
  !c.leaving &&
  !c.lost &&
  !c.root.userData.fire;
// The nearest of those, who have the loudspeaker. They use it parked as well.
function hailer() {
  if (arrest || dying || currentArena) return null;
  let nearest: T.Vector3 | null = null,
    reach = 110; // m
  for (const c of cops) {
    const d = c.root.position.distanceTo(camera.position);
    if (d > reach || !pursuing(c)) continue;
    nearest = c.root.position;
    reach = d;
  }
  return nearest;
}
// How a siren reaches the player. Crews switch it off when they park, or when
// they no longer know where to hurry to. The army has none.
function heard(c: Cop) {
  const dx = c.root.position.x - camera.position.x,
    dz = c.root.position.z - camera.position.z,
    distance = Math.hypot(dx, dz),
    right = camera.matrixWorld.elements;
  return {
    on: pursuing(c) && !c.parked,
    distance,
    pan: (dx * right[0] + dz * right[2]) / Math.max(6, distance),
  };
}
// Everyone drawn as their own skinned figure that can be knocked about. The
// police join as they are needed (policeFigure).
const people: Human[] = (walkers as Human[]).slice();
// Procedural arms (player/arm-rig.ts) for the player and the constables.
const rigs: Map<T.Object3D, ReturnType<typeof createArmRig>> = new Map();
function rigFor(root: T.Object3D): ReturnType<typeof createArmRig> {
  if (!rigs.has(root)) rigs.set(root, createArmRig(root));
  return rigs.get(root)!;
}
// Melee attacks on LMB, kicks on F, guard on RMB (gameplay/melee.ts).
const combo = createCombo();
const shield = createGuard();
let blockHeld = false, // RMB is down
  cover = 0, // 0..1 from the fighting guard to forearms up
  jolt = 0; // a blow pushing the forearms back
const audio = cityAudio(streetAudio());
const surroundings = createSurroundings(open);
let guard = 0,
  sinceFight = Infinity,
  heatCool = 0,
  lastPunch: ReturnType<typeof createCombo>["current"] = null,
  punchAim: Target | null = null;
// People within a few metres who can be punched: skinned walkers and
// constables, and crowd residents. Officers' punches bring the heat.
function fightTargets(): Target[] {
  const out: Target[] = [];
  for (const h of people) {
    const q = h.root.position;
    if (!h.root.visible || Math.abs(q.x - p.x) > 4 || Math.abs(q.z - p.z) > 4)
      continue;
    if (Math.abs(q.y - p.y) > 1 || physics.knocks.dead(h.root)) continue;
    const down = !!physics.knocks.state(h.root)?.down,
      at = down ? hipsOf(h.root) : q;
    const commuter = (h as Commuter).mood ? (h as Commuter) : undefined;
    out.push({
      x: at.x,
      z: at.z,
      root: h.root,
      down,
      officer: !!h.officer,
      constable: h.constable,
      commuter,
      hostile: !!h.constable || commuter?.mood.state === "angry",
    });
  }
  for (const a of updateCrowd.agents ?? []) {
    if (Math.abs(a.x - p.x) > 4 || Math.abs(a.z - p.z) > 4) continue;
    if (a.dead || (a.y != null && Math.abs(a.y - p.y) > 1)) continue;
    const down = a.mode === "fallen",
      at: XZ = (down && updateCrowd.bodyOf(a)) || a;
    out.push({
      x: at.x,
      z: at.z,
      agent: a,
      down,
      officer: a.role === "police",
      hostile: a.mood.state === "angry",
    });
  }
  return out;
}
// Whoever `move` would land on: somebody on their feet before anyone on the
// ground, whom only kicks and blades reach.
function aimBlow(move: Move, from: Stance, reach: number, cone: number) {
  const all = fightTargets(),
    pick = (down: boolean) =>
      pickTarget(
        from,
        all.filter((q) => !!q.down === down),
        reach,
        cone,
      );
  return pick(false) ?? (move.low ? pick(true) : null);
}
// Hitting someone in front of the police, or hitting the police, is a crime.
function assault(target: Target) {
  if (heatCool > 0) return;
  if (!target.officer && !force.watching(p)) return;
  force.crime();
  heatCool = 4;
}
// Commuters near a blow at (x, z) take sides, as the crowd does for itself.
function alarmWalkers(x: number, z: number, victim?: Commuter) {
  let angry = [...walkers, ...updateCrowd.agents].filter(
    (h) => h.mood.state === "angry",
  ).length;
  for (const h of walkers) {
    const q = h.root.position,
      distance = Math.hypot(q.x - x, q.z - z);
    if (h === victim || distance > 9 || physics.knocks.state(h.root)?.down)
      continue;
    if (!witness(h.mood, { distance, room: angry < MOB })) continue;
    if (h.mood.state === "angry") angry++;
    upset(h);
  }
}
// The last blow, at `at` along `dir`: they stay down, and whoever was up for
// a fight thinks better of it.
function kill(target: Target, at: T.Vector3, dir: T.Vector3, blow: number) {
  const power = Math.min(5, blow);
  if (target.agent) updateCrowd.shoot(target.agent, at, dir, power);
  else {
    const shot = { point: at, power };
    physics.knocks.hit(target.root!, dir.x, dir.z, 1.2, true, shot);
    updateCrowd.horrify(target.x, target.z);
  }
  mourn(target);
  // Murder is a crime whoever saw it.
  force.crime();
  heatCool = 4;
}
// Someone was killed there: their own quarrel ends, and so does everybody's
// who saw it.
function mourn({ x, z, root }: XZ & { root?: T.Object3D }) {
  for (const h of walkers) {
    const q = h.root.position;
    if (h.root === root) calm(h.mood);
    else if (
      h.mood.state === "angry" &&
      !physics.knocks.dead(h.root) &&
      Math.hypot(q.x - x, q.z - z) < 9
    )
      scare(h.mood);
  }
}
// A constable on their beat who is hit steps out of the crowd to hit back.
function enlisted(target: Target | null): Target | null {
  if (target?.agent?.role !== "police" || target.down) return target;
  const m = force.strike(target.agent);
  if (!m) return target;
  const { x, z } = target;
  return { x, z, root: m.h.root, officer: true, constable: m, hostile: true };
}
function settleTempers() {
  updateCrowd.settle();
  for (const h of walkers) calm(h.mood);
}
// Resolve melee hits and update the guard before posing the player.
function melee(dt: number) {
  heatCool = Math.max(0, heatCool - dt);
  const hit = combo.step(dt);
  if (hit) {
    const target = enlisted(
      aimBlow(
        hit,
        { x: p.x, z: p.z, yaw: player.root.rotation.y },
        hit.reach + 0.3,
        CONE,
      ),
    );
    const blade = hit.foot ? null : sidearms.blade;
    if (blade) audio.swing(blade);
    else if (!target) audio.whiff();
    if (target) {
      const dx = target.x - p.x,
        dz = target.z - p.z,
        l = Math.hypot(dx, dz) || 1,
        dir = new V(dx / l, 0, dz / l),
        { agent, root, commuter, constable } = target;
      // The near side of them, at the height of the blow.
      const at = new V(
        target.x,
        (agent ? agent.y : root!.position.y) + (target.down ? 0.2 : hit.height),
        target.z,
      ).addScaledVector(dir, -0.14);
      const body = (agent ?? commuter)?.mood ?? constable;
      const fatal = !!body && wound(body, hit.harm);
      if (fatal) kill(target, at, dir, hit.force);
      else {
        if (agent) updateCrowd.strike(agent, dir.x, dir.z, hit.force);
        else {
          // Somebody lying there is not sent sliding down the road.
          const force = hit.force * (target.down ? 0.35 : 1);
          physics.knocks.hit(root!, dir.x, dir.z, force, true);
          if (commuter) provokeCommuter(commuter, hit.force);
          updateCrowd.alarm(target.x, target.z);
        }
        alarmWalkers(target.x, target.z, commuter);
      }
      if (blade)
        sidearms.cut(
          at,
          dir,
          fatal
            ? () =>
                agent
                  ? (updateCrowd.bodyOf(agent) ??
                    new V(agent.x, agent.y, agent.z))
                  : hipsOf(root!)
            : null,
        );
      const heavy = Math.min(1, hit.force / 5.6);
      if (blade) audio.cut(blade, heavy);
      else audio.punch(heavy);
      if (target.constable) {
        target.constable.brawl.cancel();
        force.foot.provoke(p);
      }
      if (!fatal) assault(target);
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
  // A blade's pose needs the finished eye camera, like the other props.
  if (sidearms.blade || guard < 0.01) return;
  const rig = rigFor(player.root);
  rig.begin();
  fightPose(rig, combo.current, combo.progress, cover, jolt, combo.variation);
  rig.end(guard);
}
// A blow reaches the player: soaked up by the guard, or felt. Returns true
// for a clean hit. `power` is how hard they hit, 1 being an ordinary punch.
function struck(
  from: XZ,
  power = 1,
  move: Pick<Move, "force" | "reach"> = SWING,
) {
  const dx = p.x - from.x,
    dz = p.z - from.z,
    l = Math.hypot(dx, dz) || 1;
  if (pilot || active || arrest || dying || l > move.reach) {
    audio.whiff();
    return false;
  }
  const result = shield.take(
    { x: p.x, z: p.z, yaw: player.root.rotation.y },
    from,
  );
  jolt = 1;
  if (result === "blocked") {
    audio.block();
    physics.knocks.hit(player.root, dx / l, dz / l, 0.5);
    return false;
  }
  audio.punch(0.6);
  combo.cancel();
  physics.knocks.hit(
    player.root,
    dx / l,
    dz / l,
    // Short of what hurts by itself (knockHarm): the punch is counted below.
    Math.min(3, move.force * power * (result === "broken" ? 1.35 : 1)),
  );
  hurt(power * (result === "broken" ? GUARD_BREAK : PUNCH));
  return true;
}
// What the player can take before they wake up with a hospital bill.
const health = createHealth();
// Everybody who sells food, and what eating it does (gameplay/street-food.ts).
const foodStalls = createFoodStalls([yard, open.yard]);
let nearStall: FoodStall | null = null;
const meal = createStreetFood({
  scene,
  health,
  audio,
  spew: (from, dir, colour, count) => sidearms.spew(from, dir, colour, count),
  puddle: (at, size, colour) => sidearms.puddle(at, size, colour),
  gawp: (x, z) => updateCrowd.horrify(x, z),
  calm: () => stillness.matches,
});
let dying = 0, // s until the screen says so
  crashRest = 0; // s in which the same crash does no more harm
function hurt(amount: number) {
  // The arenas count their own blows.
  if (currentArena || arrest || bust || dying || !health.hurt(amount)) return;
  dying = active ? 0.8 : 1.5;
  meal.reset();
  wheel.hide(false);
  sidearms.cancel();
  combo.cancel();
  blockHeld = false;
  settleTempers();
  const facing = player.root.rotation.y;
  if (!active && !physics.knocks.state(player.root)?.down)
    physics.knocks.hit(player.root, -Math.sin(facing), -Math.cos(facing), 5);
}
const pursuitRoute = createPursuitRoute(open);
const fareMap = createFareMap({
  streets: open.streets,
  covers: open.covers,
  // The map's own point for it is out in the streets east of it.
  places: [...open.map.places, { name: "Fort", x: 72, z: 0 }],
  // A tile that has not arrived yet has nothing to say against a stop.
  free: ({ x, z }) =>
    (open.covers(x, z) && !open.streamer.tileAt(x, z)?.ready) ||
    coast.clear({ x, z }, 1.1, true),
  dry: open.dry,
});
const fares = createFares(scene, {
  city: fareMap,
  blocked: () => paused() || !!arrest || !!dying,
});
// The hand-built waterfronts, which have no street of their own to name.
const SITE_NAMES = {
  sealink: "Bandra–Worli Sea Link",
  chowpatty: "Girgaum Chowpatty",
  gateway: "Apollo Bunder",
};
const gps = createGps({
  scene,
  hud: $("hud"),
  streets: open.streets,
  city: fareMap,
  ground: (x, z, feet) => coast.height(x, z, undefined, feet),
  label(at, stop) {
    const site = locationAt(at.x, at.z),
      area = fareMap.area(at);
    if (site) return { name: SITE_NAMES[site], area };
    // Far from any street it is the neighbourhood that says where it is.
    const street =
      Math.hypot(at.x - stop.x, at.z - stop.z) < 120 && stop.street?.name;
    return street
      ? { name: street, area }
      : { name: area, area: "Off the road" };
  },
});
// The autos outside Bandra station share one coat of paint.
let green: T.Material | null = null;
function paintGreen(car: Vehicle) {
  car.userData.bodyColor = 0x197852;
  car.traverse((o) => {
    if (!o.isMesh || o.material.name !== "24262a") return;
    if (!green) {
      const finish = o.material,
        coat = finish.clone();
      coat.onBeforeCompile = finish.onBeforeCompile;
      coat.customProgramCacheKey = finish.customProgramCacheKey;
      coat.color.set(0x197852);
      green = coat;
    }
    o.material = green;
  });
}
const parkedModels: { model: Model; share?: number; coat?: number }[] = [
  regional.parked.Swift,
  regional.parked.WagonR,
  premier,
  regional.parked.Nano,
  regional.parked.Ambassador,
  regional.parked.Thar,
  auto,
  regional.parked.Bolero,
  regional.parked.Esteem,
  omni,
  regional.parked.Scorpio,
  regional.parked.Maruti800,
  regional.parked.MarutiOmni,
  regional.parked.EvoIX,
  regional.parked.Santro,
  regional.parked.Indica,
  regional.parked.Octavia,
  regional.parked.Corolla,
  regional.parked.Padmini,
  regional.parked.Avenger,
  regional.parked.Bullet,
  regional.parked.Innova,
  regional.parked.City,
  regional.parked.Creta,
  regional.parked.Ace,
].map((model) => ({ model }));
// One of these for each coat of paint, which all of a kind have in common.
for (const [model, { length }] of [
  [taxi, SEDAN_COATS],
  [bike, BIKE_COATS],
] as const)
  for (let coat = 0; coat < length; coat++)
    parkedModels.push({ model, share: 1 / length, coat });
const shares = parkedModels.map(({ share = 1 }) => share);
// The queues outside the stations: black, and green.
parkedModels.push({ model: auto }, { model: auto });
function makeParked(kind: number) {
  const { model, coat } = parkedModels[kind];
  const car = vehicle(
    0,
    0,
    0,
    model === auto || !!model.scene.userData.bike || model === bike,
    model,
    false,
    coat,
  );
  if (kind === parkedModels.length - 1) paintGreen(car);
  return car;
}
// One of each from the start. With them everything that cars at the kerb are
// drawn with is loaded, and the ones down the street are copies of these.
const samples: (Vehicle | null)[] = parkedModels.map((_, kind) => {
  const car = makeParked(kind);
  car.visible = false;
  car.position.y = -1000;
  return car;
});
const parkedRows: (Row | undefined)[] = [];
const parkedPlaces: T.Matrix4[][] = [];
samples.forEach((car, kind) =>
  bakes.push(async () => {
    const standIn = await farVehicle(car!, parkedModels[kind].model);
    if (!standIn) return;
    const { half, halfWidth, height } = car!.userData,
      row = cullRow(
        car!,
        standIn,
        half! + (halfWidth ?? 1) + 2.2,
        (height ?? 1.8) / 2,
      );
    parkedRows[kind] = row;
    standIns.push(row.mesh);
  }),
);
const parking = createStreetParking(
  open,
  fareMap.stops,
  cars,
  (kind) => {
    const car = samples[kind] ?? makeParked(kind);
    samples[kind] = null;
    return car;
  },
  {
    low: resolveQuality() === "low",
    ranks: [...autoRank, ...bandraRank],
    reserved: [...taxiRank, ...airportBays.filter((b) => b.occupied)].map(
      (b) => ({
        ...b,
        kind: parkedModels.findIndex((p) => p.model === premier),
      }),
    ),
    shares,
    far(kind, places) {
      parkedPlaces[kind] = places;
      const row = parkedRows[kind];
      if (row && baked) row.places = places;
    },
  },
);
const chase = createChaseCamera(camera, {
  blocks: blocks.concat(
    // Its frame is half a turn from the map's, so the far corner leads.
    gateway.blocks.map(([x, z, w, d]) => [
      toMapX(GATEWAY, x + w, 0),
      toMapZ(GATEWAY, 0, z + d),
      w,
      d,
    ]),
  ),
  ground: coast.footing,
  cars,
  traffic: movers,
  posts,
  walls: (o, d, reach, pad) =>
    Math.min(airspace.ray(o, d, reach, pad), railway.ray(o, d, reach, pad)),
  walking: { height: 1.445, dist: 3.51 },
});
const firstPerson = createFirstPerson(camera);
let cabin;
function faceRoad() {
  yaw = active!.rotation.y;
  if (firstPerson.inCabin(active)) pitch = 0.16;
  lookTime = 0;
}
// Chase-camera pitch limits; first person may look further up and down.
const clampPitch = (v: number) =>
  firstPerson.on
    ? T.MathUtils.clamp(v, -1.2, 1.25)
    : swimmer().under || carUnder()
      ? T.MathUtils.clamp(v, -0.75, 0.95)
      : T.MathUtils.clamp(v, -0.065, 0.85);
const offTrains = (q: XZ & { y?: number }, r: number) =>
  railway.clear({ x: q.x, y: q.y ?? coast.height(q.x, q.z), z: q.z }, r) !==
  false;
const roadClear = makeRoadClear({
  cars,
  traffic: movers,
  canMove: (q, r) => coast.clear(q, r, true) && offTrains(q, r),
  canStand: (q, r) => coast.clear(q, r) && offTrains(q, r),
  // Lamp posts, stalls and bins give way to a hard enough hit.
  smash: (car, next, v) => breakables.strike(car, next, v),
});
// The player alone may drive into the water, or be pushed there. Bullocks won't.
/** A place, with its height only if that puts it on a flyover. */
const aloft = ({ x, y, z }: XZ & { y?: number }) =>
  y !== undefined && open.streets.deckAt(x, z, y) ? { x, y, z } : { x, z };
const carClear = makeRoadClear({
  cars,
  traffic: movers,
  canMove: (q, r) =>
    offTrains(q, r) &&
    (coast.clear(aloft(q), r, true) ||
      (active?.userData.riderPose !== "cart" && coast.ford(q, r))),
  canStand: (q, r) => coast.clear(q, r) || coast.swim(q, r),
  smash: roadClear.smash,
});
let yaw = 0.518,
  pitch = 0.099,
  active: Vehicle | null = null,
  speed = 0,
  drag = false,
  lookTime = 0,
  nearest: Vehicle | null = null,
  jack: TrafficEntry | null = null; // traffic entry whose vehicle is `nearest`, when it is one
const keys = new Set<string>(),
  HANDS_OFF = new Set<string>();
function clearOnFoot(next: XZ & { y?: number }) {
  if (currentArena) return currentArena.instance!.clear(next, 0.32);
  return clearInCity(next);
}
function clearInCity(next: XZ & { y?: number }) {
  const { x, y = p.y, z } = next,
    aboard = railway.clear({ x, y, z }, 0.32);
  if (aboard !== null) return aboard;
  return (
    coast.clear(next, 0.32) &&
    !cars.some((car) => overlapsVehicle(next, car)) &&
    !movers.some(
      ({ root, live }) => live !== false && overlapsVehicle(next, root),
    )
  );
}
// The player alone can also go where it takes swimming.
function clearForPlayer(next: XZ & { y?: number }) {
  if (clearOnFoot(next)) return true;
  const { x, y = p.y, z } = next;
  return (
    !currentArena &&
    railway.clear({ x, y, z }, 0.32) === null &&
    coast.swim(next, 0.32) &&
    !cars.some((car) => overlapsVehicle(next, car))
  );
}
type Airplane = (typeof open.airplanes)[number];
let pilot: Airplane | null = null,
  nearPlane: Airplane | null = null;
const course = () =>
  pilot ? flightHeading(pilot.f) : (active?.rotation.y ?? yaw);
// ---- Trains (gameplay/railway.ts) ----
/** In the cab, seen from outside rather than through the windscreen. */
let trainOutside = false;
const inTrainCab = () => !!railway.ride?.cab;
/** Sat down or at the handles: the player does not walk about. */
const settled = () => !!(railway.ride?.seat || railway.ride?.cab);
function leaveTrain() {
  railway.leave();
  trainOutside = false;
  player.root.visible = true;
}
/** E on a train or by a ticket machine. False when it is for something else. */
function useRailway() {
  if (currentArena || swimmer().on || jump.airborne || jump.vaulting)
    return false;
  const before = inTrainCab(),
    done = railway.interact(p);
  if (!done) return false;
  resetMotion();
  combo.cancel();
  if (done === "sit" || done === "drive") {
    sidearms.holster();
    yaw = railway.settle(p) ?? yaw;
    pitch = 0.06;
    player.root.rotation.y = yaw + pi;
  }
  trainOutside = false;
  player.root.visible = !inTrainCab();
  if (before !== inTrainCab()) render.resetHistory("view");
  return true;
}
let seatedHip = 0;
/** In a seat, or in the driver's. */
function rideTrain(dt: number, input: { x: number; y: number }) {
  const ride = railway.ride!;
  yaw +=
    (Number(keys.has("ArrowLeft")) - Number(keys.has("ArrowRight"))) * 1.9 * dt;
  const facing = railway.settle(p)!;
  player.root.rotation.y = facing + pi;
  locomotion.reset();
  if (ride.cab) {
    ride.train.lever = keys.has("Space") ? -1 : input.y;
    return;
  }
  player.update(dt, 0, false);
  seatedHip ||=
    player.root.getObjectByName("Hips")!.getWorldPosition(new V()).y - p.y;
  sitPose(
    rigFor(player.root),
    railway.seat,
    seatedHip,
    performance.now() / 1e3,
  );
}
/** After a step on foot: aboard, off again, or under it. */
function meetTrains() {
  if (currentArena || arrest || swimmer().on) return;
  const v = { ...locomotion.velocity },
    event = railway.follow(p, v);
  if (event) {
    locomotion.carry(v.x, v.z);
    const pace = Math.hypot(v.x, v.z);
    // Too fast to keep one's feet, either way.
    if (event === "thrown" || (event === "on" && pace > 4.6))
      physics.knocks.hit(player.root, v.x, v.z, Math.min(12, pace));
    return;
  }
  const hit = railway.strikes(p, 0.3);
  if (!hit) return;
  const free = { x: p.x + hit.push.x, y: p.y, z: p.z + hit.push.z };
  if (clearInCity(free)) p.set(free.x, free.y, free.z);
  if (physics.knocks.state(player.root)?.down) return;
  physics.knocks.hit(
    player.root,
    hit.x,
    hit.z,
    Math.min(14, Math.max(1.6, hit.v)),
  );
  audio.smash("metal", Math.min(1, hit.v / 12), earshot(p, 14));
  if (hit.v > 9) hurt(6 * hit.v);
}
const struckAt = new WeakMap<Vehicle, number>();
/** Cars that did not get off the crossing in time. */
function meetCars(now: number) {
  const near = active?.position ?? p;
  for (const car of cars.concat(movers.map((m) => m.root))) {
    const at = car.position;
    if (
      !car.visible ||
      Math.abs(at.x - near.x) > 140 ||
      Math.abs(at.z - near.z) > 140
    )
      continue;
    const hit = railway.strikes(at, (car.userData.halfWidth ?? 0.9) + 0.25);
    if (!hit || hit.v < 1.2) continue;
    at.x += Math.max(-0.12, Math.min(0.12, hit.push.x));
    at.z += Math.max(-0.12, Math.min(0.12, hit.push.z));
    if (now - (struckAt.get(car) ?? -1e9) < 450) continue;
    struckAt.set(car, now);
    // From low down on the side the train is on.
    physics.blast({
      x: at.x - hit.x * 1.9,
      y: at.y + 0.3,
      z: at.z - hit.z * 1.9,
      reach: 4.2,
      power: Math.min(11000, 900 * hit.v),
      source: null,
    });
    audio.smash("metal", Math.min(1, hit.v / 10), earshot(at, 22));
    if (car === active) hurt(crashHarm(1.4 * hit.v));
  }
}
/** Through a boom with a car: it snaps off. */
function breakBooms() {
  if (!active || Math.abs(speed) < 1.5) return;
  const c = railway.crossings.nearest(active.position.x, active.position.z, 60);
  if (!c || c.boom < 0.55) return;
  for (const g of c.gates) {
    if (g.broken) continue;
    const dx = active.position.x - g.x,
      dz = active.position.z - g.z,
      // Along the road, and across it from the post.
      along = dx * g.dx + dz * g.dz,
      over = dx * -g.dz + dz * g.dx;
    if (
      Math.abs(along) > (active.userData.half ?? 1.2) + 0.9 ||
      over < -0.3 ||
      over > g.reach + 0.7
    )
      continue;
    g.broken = 25;
    speed *= 0.86;
    audio.smash("wood", 0.8, earshot(active.position, 14));
    audio.smash("metal", 0.35, earshot(active.position, 14));
  }
}
function boardPlane(plane: Airplane) {
  resetMotion();
  sidearms.holster();
  combo.cancel();
  player.root.visible = false;
  pilot = plane;
  nearPlane = null;
  nearest = jack = null;
  plane.board();
  yaw = course();
  pitch = 0.29;
  lookTime = 0;
  p.copy(plane.root.position);
  render.resetHistory("view");
}
function leavePlane(plane: Airplane) {
  const { f } = plane;
  if (!stopped(f)) return alertBanner("Land and stop to exit", "failed");
  const { radius, length } = aircraft[f.id];
  for (const along of [0.22, 0.32, -0.24, -0.4]) {
    for (const side of [-1, 1]) {
      const point = new V(side * (radius + 1.75), 0, length * along)
        .applyAxisAngle(new V(0, 1, 0), f.yaw)
        .add(plane.root.position);
      point.y = groundAt(point.x, point.z, f.y);
      // Not over the edge of a roof.
      if (Math.abs(point.y - f.y) > 1.5 || !clearInCity(point)) continue;
      plane.park();
      pilot = null;
      p.copy(point);
      yaw = flightHeading(f);
      pitch = 0.1;
      player.root.rotation.y = yaw + pi;
      player.root.visible = true;
      resetMotion();
      chase.reset();
      render.resetHistory("view");
      return;
    }
  }
  alertBanner(
    f.id === "helicopter"
      ? "No room to get out here"
      : "Taxi to a clear spot to exit",
    "failed",
  );
}
function stepFlight(plane: Airplane, dt: number) {
  const f = plane.f;
  const result = fly(f, dt, keys, airspace);
  if (result === "crash") {
    audio.boom([0, 0.7]);
    plane.park(true);
    plane.board();
    keys.clear();
    yaw = course();
    pitch = 0.29;
    render.resetHistory("teleport");
    alertBanner("Aircraft reset after impact", "failed");
  } else if (result === "turn")
    alertBanner("Map edge · turned back", "escaped");
  else if (result === "held") {
    if (keys.has("KeyX") || keys.has("ArrowUp"))
      alertBanner("Can't land here", "failed");
  } else if (result === "landed") {
    alertBanner(
      f.id === "helicopter" ? "Touchdown" : "Touchdown · brake to stop",
      "escaped",
    );
    alertTimer = 1.2;
  }
  plane.pose(dt);
  p.copy(plane.root.position);
  lookTime -= dt;
  if (!drag && lookTime < 0) {
    const delta = course() - yaw;
    yaw +=
      Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-6 * dt));
    pitch = T.MathUtils.damp(
      pitch,
      f.airborne ? 0.22 - 0.3 * f.pitch : 0.29,
      3,
      dt,
    );
  }
}
// The nearest stall to eat at, unless a vehicle is nearer.
function findFood() {
  nearStall = null;
  if (active || pilot || currentArena || swimmer().on || meal.busy) return;
  if (railway.ride) return;
  // Not through the wall of a shop.
  if (gunShop.offer) return;
  const stall = foodStalls.near(p);
  const door = nearest
    ? Math.hypot(nearest.position.x - p.x, nearest.position.z - p.z) - 1.1
    : Infinity;
  if (stall && distanceTo(stall, p) <= door) nearStall = stall;
}
function eatAt(stall: FoodStall) {
  if (!meal.order(stall)) return;
  sidearms.holster();
  combo.cancel();
}
function interact() {
  if (arrest || meal.sick) return;
  if (!active && !pilot && gunShop.interact()) return meal.drop();
  if (pilot) return leavePlane(pilot);
  if (!active && useRailway()) return;
  if (railway.ride) return;
  if (active) {
    const door = active.userData.doorZ ?? 0;
    const end = active.userData.half! + 1.73;
    for (const [x, z] of [
      [1.62, door],
      [-1.62, door],
      [0, end],
      [0, -end],
      [0, 0], // up through the roof, in the water only
    ]) {
      if (!x && !z && !active.userData.flood) continue;
      const dest = new V(x, 0, z)
        .applyAxisAngle(new V(0, 1, 0), active.rotation.y)
        .add(active.position);
      // Out of one's depth: through the window, at the depth the car is at.
      const top = water.height(dest.x, dest.z),
        bed = coast.footing(dest.x, dest.z, undefined, dest.y),
        deep = top !== null && top - bed > OUT_OF_DEPTH - 0.1;
      if (top !== null) dest.y = bed;
      if (deep)
        dest.y = Math.max(
          bed,
          Math.min(
            top - DRAFT,
            active.position.y + Math.max(0.3, z === 0 && x === 0 ? 2.3 : 0),
          ),
        );
      if (
        !(top === null ? clearOnFoot(dest) : clearForPlayer(dest)) ||
        physics.people.some(
          (q) => (q.x - dest.x) ** 2 + (q.z - dest.z) ** 2 < 0.6 ** 2,
        )
      )
        continue;
      const air = swimmer().breath;
      p.set(
        dest.x,
        top === null ? groundAt(dest.x, dest.z, dest.y) : dest.y,
        dest.z,
      );
      resetMotion();
      player.root.visible = true;
      player.root.rotation.y = active.rotation.y + pi;
      const rider = active.userData.bike && active.getObjectByName("Rider"),
        seat = rider && mounting.seat(rider, active);
      if (deep) swimmer().enter(0, 0, 0, air, top - dest.y > DRAFT + 0.4);
      dismount();
      active = null;
      speed = 0;
      if (seat && !deep && !firstPerson.on) mounting.off(player.root, seat);
      break;
    }
  } else if (!jump.airborne && !jump.vaulting) {
    // Since the last frame a patrol car may have joined the chase.
    findVehicle();
    findFood();
    if (nearStall) return eatAt(nearStall);
    if (nearPlane) return boardPlane(nearPlane);
    if (!nearest) return;
    if (jack?.root === nearest) {
      nearest = carjack(jack);
      speed = 0;
    }
    jack = null;
    resetMotion();
    sidearms.holster();
    active = nearest;
    // With somebody at the wheel its beacons go with the siren, no longer by
    // themselves as in traffic (vehicles/vehicle-visuals.ts).
    if (active.userData.model === "FireEngine" && !active.userData.livery)
      active.userData.livery = dressBeacons(active);
    // Pick a toppled bike back up.
    if (active.userData.tip) righten(active);
    rideTime = scrapeTime = 0;
    attachRider(active);
    delete active.userData.physics;
    faceRoad();
    player.root.visible = false;
    const rider = active.userData.bike && active.getObjectByName("Rider");
    if (rider && !firstPerson.on) mounting.on(player.root, rider, active);
  }
}
// Parkour (player/vault.ts): Space while running at a low wall, bench or
// crate vaults it instead of jumping into it.
function tryVault() {
  if (
    swimmer().on ||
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
    player.root.getObjectByName("Hips")!.getWorldPosition(new V()).y - p.y;
  const plan = planVault(
    { x: p.x, z: p.z, y: p.y, dx: v.x, dz: v.z, speed, hip: player.hip },
    {
      ledge: ledgeTop,
      clear: (x, z, y) => clearOnFoot({ x, y, z }),
      ground: (x: number, z: number) => footingAt(x, z, undefined, p.y),
    },
  );
  if (!plan) return false;
  jump.vault(plan);
  return true;
}
// Carjacking (gameplay/carjack.ts): the vehicle leaves its traffic pool for
// the parked list, the pool respawns a fresh one out of sight, and the driver
// is pulled out and runs off.
const STOLEN_KEPT = 6; // stolen vehicles left lying around before old ones go
/** New vehicles for the police, for each force whose model is here. */
const rides: Partial<Record<Force, () => Vehicle>> = { police: patrolCar };
function carjack(entry: TrafficEntry): Vehicle {
  const { police } = entry;
  const stolen = police
    ? force.seize(entry, rides[(entry as Cop).kind ?? "police"]!())
    : streetTraffic.takeover(entry as StreetCar);
  stolen.userData.stolen = true;
  force.crime(police ? 2 : 1);
  stolen.visible = true;
  delete stolen.userData.physics;
  cars.push(stolen);
  const standing = (x: number, z: number) =>
    clearOnFoot({ x, y: groundAt(x, z, stolen.position.y), z });
  // The police have come out already, and do not run away.
  if (!police)
    spawnFugitive(doorSpot(stolen, standing) ?? local(stolen, 1.6, 0), stolen);
  // Clear away the oldest abandoned ones, but never in view.
  const abandoned = cars.filter(
    (c) => c.userData.stolen && c !== stolen && c !== active,
  );
  for (const old of abandoned) {
    if (abandoned.length <= STOLEN_KEPT) break;
    if (old.position.distanceToSquared(stolen.position) < 90 ** 2) continue;
    abandoned.splice(abandoned.indexOf(old), 1);
    scrap(old);
  }
  return stolen;
}
function scrap(car: Vehicle) {
  cars.splice(cars.indexOf(car), 1);
  scene.remove(car);
  visuals.delete(car);
  repair(car); // frees the copies that damage made
}
// Stolen cars, vans and tempos are not taxis: only taxis and autos take fares.
function forHire() {
  const u = active?.userData;
  if (!u || u.bike || u.model || u.afloat || stalled(u)) return null;
  return u.stolen && !u.sedan && !u.auto ? null : active;
}
const fugitives: Evicted[] = [];
let fugitiveSeed = 0;
function spawnFugitive(at: XZ, from: Vehicle) {
  let f: Evicted | undefined = fugitives.find((f) => !f.root.visible);
  if (!f && fugitives.length < 4) {
    f = human(at.x, at.z) as Evicted;
    dressCommuter(f.root, walkers.length + fugitives.length, faceAtlas);
    fugitives.push(f);
  }
  f ??= fugitives.reduce((a, b) => (a.state.t > b.state.t ? a : b));
  f.state = createFugitive(at.x, at.z, from.position, fugitiveSeed++);
  f.from = from;
  f.root.position.y = from.position.y;
  f.root.visible = true;
}
const fugitivePeople: (XZ & { r: number })[] = [];
function stepFugitives(dt: number, pos: XZ) {
  fugitivePeople.length = 0;
  for (const f of fugitives) {
    if (!f.root.visible) continue;
    const s = stepFugitive(
      f.state,
      dt,
      (x, z) => clearOnFoot({ x, y: groundAt(x, z, f.root.position.y), z }),
      f.from.position,
    );
    if (s.done || (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2 > 110 ** 2) {
      f.root.visible = false;
      continue;
    }
    f.root.position.set(s.x, groundAt(s.x, s.z, f.root.position.y), s.z);
    f.root.rotation.y = s.yaw;
    f.update(dt, s.gait, s.speed);
    fugitivePeople.push({ x: s.x, z: s.z, r: 0.3 });
  }
  return fugitivePeople.length
    ? physics.people.concat(fugitivePeople)
    : physics.people;
}
// Nobody is after the player any more, and everyone is back on their beat.
function clearWanted() {
  force.reset();
  for (const m of force.foot.members) showLathi(m, true);
}
const onFootAt = (x: number, z: number, feet?: number) =>
  clearOnFoot({ x, y: groundAt(x, z, feet), z });
// Half width at the driver's side, and where a constable stands to open
// the door (or take hold of a rider).
const doorSide = (u: VehicleData) =>
  u.bike ? 0.6 : u.model ? u.halfWidth : (u.half ?? 1.19) < 1 ? 0.69 : 0.935;
const pullSpot = (car: Vehicle, out = 0.42) =>
  local(car, doorSide(car.userData)! + out, car.userData.doorZ ?? 0);
const footSpeed = () =>
  Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
/** The player as the police see them this step. */
function suspect(): Suspect {
  return {
    pos: active?.position ?? p,
    car: active,
    speed: active ? Math.abs(speed) : footSpeed(),
    door: active ? pullSpot(active) : p,
    facing: player.root.rotation.y,
    view: { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    guarding: shield.up,
    cuffed: !!arrest,
    down: !!dying,
    hidden: !!swimmer().submerged || !!carUnder(),
    indoors: !!currentArena || !!pilot || !!railway.ride?.train.v,
  };
}
// It takes both hands to put the cuffs on.
function showLathi(m: Constable, on: boolean) {
  const lathi = m.h.root.getObjectByName("Constable lathi");
  if (lathi) lathi.visible = on;
}
// GTA-style arrest: the constable who reaches the player turns them round,
// hands go up, then behind the back for the cuffs; then "Busted".
let arrest: {
    m: Constable;
    t: number;
    yaw: number;
    pitch: number;
    turn: number;
  } | null = null,
  bust: {
    start: number;
    fine: number;
    still: boolean;
    wasted: boolean;
  } | null = null;
function startArrest(m: Constable) {
  // Two of them may get there in the same step.
  if (arrest || bust) return;
  if (active) {
    // Pulled out of the driver's seat onto the road by the door, with the
    // constable stepping back to make room.
    const car = active,
      out = pullSpot(car, 0.36),
      back = pullSpot(car, 1.05);
    p.set(out.x, groundAt(out.x, out.z, car.position.y), out.z);
    m.o!.x = back.x;
    m.o!.z = back.z;
    player.root.visible = true;
    dismount();
    delete car.userData.physics;
    active = null;
    speed = 0;
  }
  resetMotion();
  settleTempers();
  sidearms.holster();
  combo.cancel();
  for (const c of force.foot.members) c.brawl.cancel();
  showLathi(m, false);
  m.o!.state = "hold";
  m.o!.speed = 0;
  player.root.rotation.y = Math.atan2(p.x - m.o!.x, p.z - m.o!.z);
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
function arrestStep(dt: number) {
  const { m } = arrest!,
    { o } = m,
    root = m.h.root;
  // Shot or blown off their feet with the cuffs out: the player is free again.
  if (!o) {
    arrest = null;
    return null;
  }
  arrest!.t += dt;
  const t = arrest!.t,
    facing = player.root.rotation.y;
  // Step in behind the player.
  const bx = p.x - Math.sin(facing) * 0.5,
    bz = p.z - Math.cos(facing) * 0.5;
  const k = 1 - Math.exp(-6 * dt);
  o.x += (bx - o.x) * k;
  o.z += (bz - o.z) * k;
  o.yaw = facing;
  root.position.set(o.x, groundAt(o.x, o.z, p.y), o.z);
  root.rotation.set(0, facing, 0);
  m.h.update(dt, Math.hypot(bx - o.x, bz - o.z) > 0.08 ? 1 : 0, 1.2);
  cuffPose(rigFor(player.root), rigFor(root), player.root, t);
  if (t < ARREST) return null;
  arrest = null;
  return "busted";
}
// Hold the last pose, cuffed or flat out, before restart clears the crew and
// moves the player.
function showBusted(now: number, wasted = false) {
  bust = {
    start: now,
    fine: fares.charge(wasted ? BILL : FINE),
    wasted,
    still: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
  keys.clear();
  drag = blockHeld = false;
  alertTimer = 0;
  $("alert").className = "";
  document.body.classList.toggle("wasted", wasted);
  document.body.classList.add("busted");
  $("busted").style.setProperty("--blackout", "0");
  render.busted(0, wasted);
}

function holdBusted(now: number) {
  const seconds = (now - bust!.start) / 1000;
  if (seconds < 3.2) {
    render.busted(bust!.still ? 0 : seconds, bust!.wasted);
    $("busted").style.setProperty(
      "--blackout",
      String(T.MathUtils.smoothstep(seconds, 2.55, 3.1)),
    );
    return true;
  }
  const { fine, wasted } = bust!;
  bust = null;
  restart();
  if (fine)
    alertBanner(
      "₹" +
        fine.toLocaleString("en-IN") +
        (wasted ? " hospital bill" : " fine"),
      "fine",
    );
  document.body.classList.remove("busted");
  audio.whoosh();
  return false;
}
let alertTimer = 0;
function alertBanner(text: string, kind: string) {
  const el = $("alert");
  el.textContent = text;
  el.className = "on " + kind;
  alertTimer = 3.2;
}
// Follow ramps, the bridge deck and kerbs a car was knocked over: height from
// the waterfront, pitch from the slope.
const settle = (car: Vehicle, dt?: number) =>
  settleOn(car, (x, z, y) => coast.footing(x, z, 0, y), open.bumps, dt);
settle(motorcycle);
// Where everything is parked when the game begins.
const parked = cars.map((car) => ({
  car,
  position: car.position.clone(),
  rotation: car.rotation.clone(),
}));
// Momentum between the player's car, parked cars, traffic and people.
const physics = createPhysics({
  cars,
  movers,
  roadClear: carClear,
  clear: roadClear.point,
  settle,
  ground: (x: number, z: number, feet?: number) => coast.footing(x, z, 0, feet),
  blocks: open.blocks,
  wet: (x: number, z: number, r: number) => coast.swim({ x, z }, r),
  crowd: () => updateCrowd, // .agents / .impact from crowd.ts populate()
  walkers: () => people,
  pedClear: (x: number, z: number, root) =>
    coast.clear(aloft({ x, y: root?.position.y, z }), 0.25),
  footClear: clearOnFoot,
  struck: (at, speed) => audio.struck(speed, earshot(at, 12)),
});
// Sparks, debris, body jolts and engine smoke; the damage diagram.
// Fallen bumpers and doors tumble in the same world as the cars.
const crashFx = createImpactFx(scene, physics.space);
const skidMarks = createSkidMarks(scene, (x, z) =>
  coast.footing(x, z, 0, (active ?? player.root).position.y),
);
const updateLitter = createLitter(
  open.root,
  open,
  coast.height,
  shadow(1, 1),
  resolveQuality() === "low",
);
const bumpMeshes = createBumpMeshes(scene, open.bumps, {
  level: (x, z) => (open.covers(x, z) ? open.asphaltAt(x, z) : 0),
  low: resolveQuality() === "low",
});
const stillness = matchMedia("(prefers-reduced-motion: reduce)");
let rush = 0; // 0..1, how fast it feels
// Where a sound is relative to the camera: [pan, gain], with the gain halved
// `reach` metres away.
const earAt = new V();
function earshot(
  { x, y, z }: { x: number; y: number; z: number },
  reach: number,
) {
  earAt.set(x, y, z).sub(camera.position);
  const d = earAt.length() || 1,
    e = camera.matrixWorld.elements;
  return [
    (0.8 * (earAt.x * e[0] + earAt.y * e[1] + earAt.z * e[2])) / d,
    1 / (1 + (d / reach) ** 2),
  ];
}
// The sea and the lakes: ripples, splashes and what floats on them.
const water = createWater({
  scene,
  sea: sun.userData.sea.material,
  coast,
  beach: {
    cover: (x, z) =>
      surfCover(toSiteX(CHOWPATTY, x, z), toSiteZ(CHOWPATTY, x, z)),
    level: (x, z, t) =>
      surfLevel(toSiteX(CHOWPATTY, x, z), toSiteZ(CHOWPATTY, x, z), t),
  },
  space: physics.space,
  low: resolveQuality() === "low",
  heard: (strength, at) => audio.splash(strength, earshot(at, 12)),
});
physics.immerse(createFlotation(water));
// Swimming (player/swim.ts), one set of limbs for each character.
const swims: Map<T.Object3D, ReturnType<typeof createSwim>> = new Map();
function swimmer() {
  const { root } = player;
  if (!swims.has(root))
    swims.set(
      root,
      createSwim(root, water, {
        footing: footingAt,
        clear: clearForPlayer,
        stand: clearOnFoot,
      }),
    );
  return swims.get(root)!;
}
// Street furniture that breaks, in the Fort and on the streamed map.
const breakables: ReturnType<typeof createBreakables> = createBreakables({
  space: physics.space,
  yards: [yard, open.yard],
  scene,
  onGive: (prop, push) => sidearms.spill(prop, push),
  onSmash(smash) {
    const { prop, spec, speed } = smash;
    crashFx.smash(smash);
    audio.smash(
      isTree(prop) ? "tree" : isPole(spec) ? "pole" : spec.stuff,
      0.25 + spec.mass / 400 + speed / 30,
      earshot(smash, 14),
    );
  },
  onMend: (prop) => sidearms.restock(prop),
  onCrack(crack) {
    crashFx.crack(crack);
    audio.smash(
      crack.tree ? "tree-fall" : crack.pole ? "pole-fall" : crack.stuff,
      Math.min(0.8, crack.speed / 22 + crack.mass / 500),
      earshot(crack, 10),
    );
  },
  // A gas cylinder: smaller than a car's tank, but it may reach one.
  onBurst: (at) => explode(at, GAS, 0.6),
});
// Walls keep the marks of what is driven into them.
const masonry = createMasonry({
  scene,
  cast: createCityCast({
    objects: cityScenery,
    ground: coast.height,
    walls: (from, dir, reach) => open.ray(from, dir, reach, 0, true),
    cars: [],
    movers: [],
    walkers: [],
    agents: [],
    fixed: true,
  }),
  ground: coast.height,
  breakables,
  frontAt: (point) =>
    open.covers(point.x, point.z) ? open.frontAt(point) : fronts.at(point),
  onHit(point, normal, force, stuff) {
    crashFx.crumble(point, normal, force, stuff);
    audio.smash(stuff, 0.3 + 0.7 * force, earshot(point, 16));
  },
});
onImpact((e) => {
  if (!open.pumpFire.crash(e)) masonry.knock(e);
});
physics.furnish(breakables);
let crunch = 0; // ms, when the last crash was heard
onImpact((e) => {
  if (e.loss < 2.5 || performance.now() - crunch < 90) return;
  crunch = performance.now();
  audio.smash("metal", e.loss / 14, earshot(e, 14));
});
// A burning tank goes up and takes what is around it along.
interface Charge {
  reach: number; // m
  power: number; // N·s on a square metre close by
}
const BLAST: Charge = { reach: 9, power: 9000 },
  GAS: Charge = { reach: 6.5, power: 4200 },
  ROCKET: Charge = { reach: 8, power: 7600 };
function explode(
  at: { x: number; y: number; z: number },
  charge: Charge,
  size: number,
  source: Vehicle | null = null,
) {
  const { x, y, z } = at;
  const drowned = water.blast(at, size);
  if (!drowned) crashFx.explode(x, y, z, size);
  audio.boom(earshot(at, 45 * size));
  if (!active)
    hurt(blastHarm(p.distanceTo(at as T.Vector3), charge.reach, size));
  physics.blast({ x, y: y + 0.4, z, ...charge, source });
  breakables.blast(x, y, z, charge.reach, 0.5 * charge.power);
  if (!drowned) masonry.blast(x, y, z, charge.reach);
  // Burning fuel: the vehicle next to it may well catch fire too.
  for (const other of cars.concat(movers.map((m) => m.root))) {
    const d = other.position.distanceTo(at as T.Vector3);
    if (other !== source && d < 0.5 * charge.reach && Math.random() < 0.4)
      ignite(other);
  }
}
onExplosion((root) => {
  if (root === active) blownClear();
  wreck(root);
  explode(root.position, BLAST, 1, root);
});
physics.knocks.onHit((root, speed) => {
  if (root === player.root) hurt(knockHarm(speed));
});
const drawDamage = createDamageHud($("damage") as HTMLCanvasElement);
const drawInstruments = createInstruments($("speed"));
const announceRide = createVehicleName($("ride"));
stage("Waking the commuters");
const fort = {
  coach,
  stands: yard.props.filter((prop) => prop.kind === "vadapav"),
  height: groundHeight,
  clear: clearFootpath,
  spawn: { x: 76.74, z: 31 },
};
// Where a motorcyclist knocked into the road can slide and walk.
const road = {
  height: (x: number, z: number) => coast.height(x, z),
  clear: (x: number, z: number, r: number) => coast.clear({ x, z }, r),
};
const inFort = (x: number, z: number) =>
  !distanceOut(x, z) && !open.covers(x, z);
// The footpaths of the streamed map and of Fort (crowd/street-crowd.ts).
const street = {
  live: true,
  open: {
    streets: open.streets,
    yard: open.yard,
    covers: open.covers,
    coverAt: open.coverAt,
    ready: (x: number, z: number) =>
      inFort(x, z) || !!open.streamer.tileAt(x, z)?.ready,
    clear: (x: number, z: number, r: number) => street.clear(x, z, r),
    fort: inFort,
  },
  count: resolveQuality() === "low" ? 48 : 104,
  height: (x: number, z: number) =>
    open.covers(x, z)
      ? open.height(x, z)
      : inFort(x, z)
        ? groundHeight(x, z)
        : 0,
  // Off the asphalt: they walk round corners rather than across the traffic.
  clear(x: number, z: number, r: number) {
    if (inFort(x, z))
      return groundHeight(x, z) > 0.05 && clearFootpath(x, z, r);
    const on = open.streets.surfaceAt(x, z);
    return (
      (!on || on.kerb) &&
      open.clear({ x, z }, r) &&
      railway.free(x, z, r, open.height)
    );
  },
};
const commuterFeet = walkers.map((h) => h.root.position);
const strays = createStrays(
  scene,
  street,
  cat.scene,
  dog.scene,
  shadow,
  (sound, at) => audio.stray(sound, earshot(at, sound === "meow" ? 5 : 8)),
);
const updateCrowd = await track(
  populate(
    scene,
    {
      ...sites,
      fort,
      road,
      street,
      trains: {
        evening: sun.userData.evening,
        near: (eye) => (currentArena ? [] : railwayView.riders(eye)),
      },
    },
    shadow,
    movers,
    walkers,
    trafficCount("high") + cops.length,
  ),
);
placeCommuters(walkers, updateCrowd.agents, clearFootpath);
const resetCommuters = rememberCommutes(walkers);
// ---- The police (gameplay/police-force.ts) ----
// The constables of the crowd as figures who can run, fight and arrest.
const constable = constableModel(updateCrowd.officer!, person.scene);
/** What the CID and the army wear and carry, once it has been fetched. */
const kits: Partial<Record<Force, { wear: Model; rifle: T.Object3D }>> = {};
function policeFigure(kind: Force) {
  const wear = kind === "police" ? constable : kits[kind]?.wear;
  if (!wear) return null;
  const h = human(0, -1000, wear, true),
    { root } = h;
  root.visible = false;
  if (kind === "police") {
    dressConstable(root, updateCrowd.officer!);
    root.userData.lathi = root.children[0].userData.lathi;
  }
  people.push(h);
  return {
    h,
    rifle: kind === "police" ? null : holdRifle(root, kits[kind]!.rifle),
  };
}
const sent = new Set<Force>();
async function callUp(kind: Force) {
  if (kind === "police" || sent.has(kind)) return;
  sent.add(kind);
  const cid = kind === "cid",
    load = (name: string) => loader.loadAsync(`/models/${name}.glb`);
  try {
    const [wear, rifles, ride] = await Promise.all([
      load(cid ? "cid-commando" : "army-soldier"),
      load("rifles"),
      load(cid ? "cid-suv" : "army-truck"),
    ]);
    const body = {
      scene: ride.scene.getObjectByName(cid ? "CIDSUV" : "ArmyALSV"),
    } as Model;
    const make = (rides[kind] = () => {
      const root = vehicle(0, 0, 0, false, body);
      if (cid) root.userData.livery = dressBeacons(root);
      return root;
    });
    for (const c of cops) {
      if (c.kind !== kind) continue;
      const root = make();
      root.visible = false;
      root.position.y = -1000;
      c.livery = root.userData.livery;
      visuals.delete(c.root);
      c.root = root;
      c.half = root.userData.half!;
      c.ready = true;
    }
    kits[kind] = {
      wear,
      rifle: rifles.scene.getObjectByName(cid ? "RifleCID" : "RifleArmy")!,
    };
    await fitImages(scene);
  } catch (error) {
    console.warn(`The ${kind} could not be fetched`, error);
    setTimeout(() => sent.delete(kind), 20000);
  }
}
const solid = createCityCast({
  objects: cityScenery,
  ground: coast.height,
  walls: open.ray,
  cars: [],
  movers: [],
  walkers: [],
  agents: [],
  fixed: true,
});
const sight = (from: T.Vector3, to: T.Vector3) => !solid(from, to);
const force: ReturnType<typeof createPoliceForce> = createPoliceForce({
  cops,
  foot: createFootPolice({
    figure: policeFigure,
    rigFor,
    ground: groundAt,
    clear: onFootAt,
    sight,
    knocks: { ...physics.knocks, busy: physics.busy },
    struck: (from, power) => struck(from, power, LATHI),
    hurt,
    fire: (from, to, met) => sidearms.incoming(from, to, met, active),
    arrest: startArrest,
  }),
  drive,
  roadClear,
  settle,
  aim: pursuitRoute.aim,
  roads: (pos) =>
    pursuitRoute.spawns(pos, (x, z) => !!open.streamer.tileAt(x, z)?.ready),
  cars,
  movers,
  repair,
  sight,
  clear: onFootAt,
  patrols: movers.filter((t) => t.police && !cops.includes(t as Cop)),
  callIn(car, body) {
    repair(body);
    const root = streetTraffic.takeover(car as StreetCar, body);
    for (const { userData } of [root, body]) delete userData.physics;
    body.userData.livery.update(0, false);
    return root;
  },
  beats: () =>
    updateCrowd.agents.filter((a) => a.role === "police" && !a.onCall),
  leaveCrowd: updateCrowd.leave,
  joinCrowd: updateCrowd.rejoin,
  match: matchResident,
  prepare: callUp,
});
const { wanted } = force;
// The first crew, so that nothing has to be compiled in the middle of a chase.
for (const m of [0, 1, 2, 3].map(() => force.foot.enlist("police")))
  if (m) force.foot.stow(m);
// The stalls that are always there. The streamed map has its own.
const standing = shelvesIn(scene);
/** The whip follows the hand, and goes for whoever the blow is meant for. */
function lashOut({ root, tip, lash }: BladeModel, dt: number) {
  root.updateMatrixWorld(true);
  const blow = combo.current as Move | null,
    way = new V(0, 1, 0).applyQuaternion(root.quaternion),
    facing = player.root.rotation.y;
  const target = punchAim
    ? new V(punchAim.x, p.y + (punchAim.down ? 0.2 : 1.3), punchAim.z)
    : new V(
        p.x + 2.9 * Math.sin(facing),
        p.y + 1.1,
        p.z + 2.9 * Math.cos(facing),
      );
  lash!.update(
    dt,
    tip!.getWorldPosition(new V()),
    way,
    blow && !blow.foot ? { blow, t: combo.progress, target } : null,
  );
}
// Nobody beside a rocket lives. Further off they are only thrown about.
const LETHAL = 3.6; // m
function rocketed(at: T.Vector3) {
  const caught: Target[] = [];
  for (const { root } of people)
    if (
      root.visible &&
      root.position.distanceTo(at) < LETHAL &&
      !physics.knocks.dead(root)
    )
      caught.push({ x: root.position.x, z: root.position.z, root });
  for (const agent of updateCrowd.agents ?? [])
    if (
      !agent.dead &&
      !agent.mood.young &&
      Math.hypot(agent.x - at.x, (agent.y ?? 0) - at.y, agent.z - at.z) < LETHAL
    )
      caught.push({ x: agent.x, z: agent.z, agent });
  for (const target of caught) {
    const y = target.agent?.y ?? target.root!.position.y,
      chest = new V(target.x, y + 1.2, target.z),
      dir = chest.clone().sub(at).setY(0);
    kill(
      target,
      chest,
      dir.lengthSq() < 1e-4 ? new V(0, 0, 1) : dir.normalize(),
      5,
    );
  }
  // A vehicle it lands on goes up with it.
  for (const root of cars.concat(movers.map((m) => m.root)))
    if (root.position.distanceTo(at) < 0.9 + (root.userData.half ?? 1.2)) {
      ignite(root);
      const { fire } = root.userData;
      if (fire && !fire.blown) {
        fire.t = Math.max(fire.t, 6);
        fire.fuse = Math.min(fire.fuse, fire.t + 0.15 + 0.3 * Math.random());
      }
    }
  explode(at, ROCKET, 0.8);
}
const arms = arsenalModels(arsenalModel.scene);
const sidearms = createSidearms({
  scene,
  camera,
  atlas: finishAtlas,
  arms,
  onChange() {
    combo.cancel();
    lastPunch = punchAim = null;
    guard = 0;
    sinceFight = Infinity;
    if (sidearms.blade) audio.draw(sidearms.blade);
  },
  onBlast: rocketed,
  smoke: crashFx.puff,
  poseBlade(kind, model, eyeBlend, dt) {
    const rig = rigFor(player.root);
    const blow = combo.current;
    rig.begin();
    if (kind === "claws") {
      fightPose(rig, blow, combo.progress, cover, jolt, combo.variation, 1);
      rig.knuckles("Right", model.root, 0.012);
      rig.knuckles("Left", model.left!, 0.012);
    } else
      kukriPose(
        rig,
        model.root,
        blow,
        combo.progress,
        cover,
        jolt,
        camera,
        eyeBlend,
        combo.variation,
      );
    rig.end();
    if (model.lash) lashOut(model, dt);
  },
  objects: cityScenery,
  ground: coast.footing,
  water,
  walls: open.shot,
  onWallHit: open.pumpFire.shot,
  shelves: () => [...open.shelves, ...standing],
  cars,
  movers,
  walkers: people,
  crowd: updateCrowd,
  physics,
  breakables,
  wanted: { raise: () => force.crime() },
  onKill(at, root) {
    if (root) updateCrowd.horrify(at.x, at.z);
    mourn({ x: at.x, z: at.z, root });
  },
  hud: $("hud"),
  targets: () => chowpatty.targets(),
  pop: (b) => chowpatty.pop(b),
});
const wheel = createWeaponWheel({ hud: $("hud"), sidearms });
const gunShop = createGunShop({
  scene,
  arms,
  atlas: finishAtlas,
  fan: open.shopFan,
  hud: $("hud"),
  purse: {
    get earned() {
      return fares.state.earned;
    },
    charge: (amount) => fares.charge(amount),
  },
  gear: sidearms,
  sound(what) {
    const { store } = gunShop;
    audio.shop(
      what,
      store
        ? earshot(
            what === "bell"
              ? fromStore(store, 0, 2.6, 4)
              : fromStore(store, -3, 1.2, -2),
            6,
          )
        : undefined,
    );
  },
});
// The wheel is for picking a weapon on foot, out in the city.
const wheelReady = () =>
  !pilot &&
  !arrest &&
  !active &&
  !currentArena &&
  !swimmer().on &&
  !physics.busy(player.root) &&
  !jump.vaulting;
stage("Switching on the street lights");
// The first sound holds everything up for a quarter of a second. The click on
// Play allows it in most browsers, so get it over with while loading. Where it
// doesn't, the next key or click starts it.
audio.unlock();
sidearms.unlock();
const places: Record<string, Place> = {
  Digit2: { name: "Chowpatty", key: "chowpatty" },
  Digit3: { name: "Sea Link", key: "sealink", drive: true },
  Digit4: { name: "Gateway", key: "gateway" },
  Digit0: {
    name: "Mumbai Airport · Sagar Air helicopter",
    sight: { x: helipad.x - 4, z: helipad.z + 4, yaw: -pi / 4, pitch: 0.06 },
  },
  Digit9: {
    name: "Mumbai Airport · Fly a Cessna",
    sight: {
      x: trainers[0].x - 3,
      z: trainers[0].z + 4.8,
      yaw: Math.atan2(-3, 4.8),
      pitch: 0.09,
    },
  },
};
for (const arena of arenas)
  places["Digit" + arena.digit] = { name: arena.name, key: arena.key, arena };
for (const [i, site] of SIGHTS.entries())
  places["Sight" + i] = { name: site.name, sight: open.arrival(site) };
{
  // The gun store nearest the Fort; the map shows the others.
  const [store] = gunStores.values(),
    { x, z } = fromStore(store, 0, 0, 6.2);
  places.gunStore = {
    name: "Gun Store · " + STORE_NAME,
    sight: { x, z, yaw: store.yaw, pitch: 0.02 },
  };
}
for (const { id, name, sight } of open.landmarks) places[id] = { name, sight };
// The two made by hand are among the landmarks.
for (const { name, sight } of railway.stations)
  if (name !== "CSMT" && name !== "Bandra")
    places["Station " + name] = { name: name + " station", sight };
const paintCity = cityPainter({ open });
let mapHadMouse = false,
  mapFromPause = false;
const cityMap = createCityMap({
  hud: $("hud"),
  paintCity,
  // The Fort and the bay have landmarks of their own to name them.
  places: open.map.places.filter((q: XZ) => distanceOut(q.x, q.z) > 200),
  paintBlips: (c: CanvasRenderingContext2D, unit: number) =>
    paintBlips(c, unit),
  player: () => {
    const at = active?.position ?? p;
    return { x: at.x, z: at.z, heading: course() };
  },
  // Travel points in the city; the digit keys still work with the map up.
  pins: () => [
    { code: "Digit1", digit: 1, name: "Fort", x: 76.74, z: 31 },
    ...Object.entries(places).flatMap(([code, place]) => {
      const s = place.arena ? null : arrival(place);
      const digit = code.startsWith("Digit") ? code.slice(5) : null;
      return s ? [{ code, digit, name: place.name, ...s }] : [];
    }),
  ],
  where: () => $("place").querySelector("strong")?.textContent,
  onTravel: (code) => (code === "Digit1" ? restart() : travel(code)),
  onVisit: visit,
  gps: {
    get target() {
      return gps.target;
    },
    get left() {
      return gps.left;
    },
    aim: (at) => gps.aim(at, active?.position ?? p, !!active),
    clear: gps.clear,
    driving: () => !!active,
  },
  onOpen() {
    audio.swish("map-open");
    mapHadMouse = mouseLocked();
    document.exitPointerLock?.();
    wheel.hide(false);
    sidearms.cancel();
    keys.clear();
    drag = false;
  },
  onClose({ travelling }: { travelling: boolean }) {
    audio.swish("map-close");
    // Opened from the pause menu: step back to it, unless a pin sent us off.
    if (mapFromPause && !travelling) {
      mapFromPause = false;
      return pause.show();
    }
    mapFromPause = false;
    if (mapHadMouse || travelling) captureMouse();
  },
});
const photos = createPhotoStore();
const photoNotice = createPhotoNotice($("hud"));
const gallery = createGallery({
  hud: $("hud"),
  store: photos,
  onClose: () => pause.show(),
});
let cityMinutes = START_TIME;
const cityWeather = createWeather();
let weather = skyAt(cityMinutes, cityWeather.air);
let previewTime = false;
addEventListener("resize", () => {
  if (pause.open) previewTime = true;
});
/** The hour or the weather jumped: nothing drawn before resembles it. */
function relight() {
  previewTime = true;
  render.resetHistory("time of day");
  puddles.invalidate();
}
const pause = createPauseMenu({
  cityTime: () => (currentArena ? null : cityMinutes),
  cityWeather,
  onTime(minutes) {
    cityMinutes = minutes;
    relight();
  },
  onWeather(choice) {
    cityWeather.choose(choice);
    relight();
  },
  logo: assets["/loading/duniya.svg"],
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
  canRestart: () => !currentArena && !seized(),
  canTravel: () => !seized(),
  onResume() {
    audio.swish("menu-close");
    captureMouse();
  },
  onMap() {
    mapFromPause = true;
    cityMap.show();
  },
  onPhotos: () => void gallery.show(),
  onRestart: restart,
  onSettings(s) {
    $("fps").hidden = !s.showFps;
    audio.mute(!s.sound);
    open.bumps.show.potholes = s.potholes;
    open.bumps.show.breakers = s.breakers;
  },
});
// Under arrest or on the way to hospital: there is no getting out of that.
const seized = () => !!(arrest || dying || bust);
// The arrest freeze, the map, the pause menu, the gallery and a phone held
// upright.
const paused = () =>
  !!bust ||
  cityMap.open ||
  pause.open ||
  gallery.open ||
  !!(touch?.waiting && loaded());
function openPause() {
  if (paused() || !loaded()) return;
  wheel.hide(false);
  sidearms.cancel();
  blockHeld = false;
  keys.clear();
  drag = false;
  audio.swish("menu-open");
  pause.show();
}
const loaded = () => !$("load") || $("load").classList.contains("done");
const arenaContext = {
  scene,
  renderer,
  camera,
  sun,
  loader,
  THREE: T,
  paused: () => paused() || preparing,
};
/** Where a trip to a place ends, facing `yaw`. */
const arrival = (
  place: Place,
): (XZ & { yaw: number; pitch?: number }) | undefined =>
  place.sight ??
  (place.arena
    ? place.arena.instance?.spawn
    : place.drive
      ? bikeStart
      : sites[place.key as keyof typeof sites]?.spawn);
let trips = 0; // a later choice overrules one still loading
/** Fetch the ground and buildings there. False when they would not come. */
async function reach(at: XZ, trip: number) {
  await open.prime(at.x, at.z);
  if (trip !== trips) return false;
  const { streamer } = open;
  if (
    !open.covers(at.x, at.z) ||
    !streamer.has(at.x, at.z) ||
    streamer.tileAt(at.x, at.z)
  )
    return true;
  alertBanner("Could not load the map there", "failed");
  return false;
}
async function travel(code: string) {
  const trip = ++trips;
  const arena = places[code].arena;
  if (arena && !arena.instance) {
    arena.loading ??= arena.create(arenaContext).then(async (i) => {
      await fitImages(scene);
      arena.instance = i;
    });
    try {
      await arena.loading;
    } catch (error) {
      console.error(error);
      arena.loading = undefined; // the next try starts afresh
      if (trip === trips) alertBanner("Could not load " + arena.name, "failed");
      return;
    }
  }
  // The ground and buildings must be there before the player is.
  const spot = arena ? null : arrival(places[code]);
  if (spot && !(await reach(spot, trip))) return;
  if (trip !== trips || seized()) return;
  teleport(code);
  noteStage(places[code].key ?? code);
}
/** Where the feet of a swimmer at a point are, or null if it is not for one. */
function afloatAt(x: number, z: number) {
  const top = coast.plane(x, z),
    bed = coast.footing(x, z);
  return top !== null && top - bed > OUT_OF_DEPTH && coast.swim({ x, z }, 0.32)
    ? top - DRAFT
    : null;
}
// To wherever the map was clicked: on foot, or swimming if that is water. A
// building or anywhere else out of reach gives the nearest place that is not.
async function visit(at: XZ) {
  const trip = ++trips;
  if (!(await reach(at, trip)) || seized()) return;
  // Stands the buildings of the tile underneath up, so they can be avoided.
  open.update(at.x, at.z, 0, 0);
  const stands = (x: number, z: number) =>
    clearInCity({ x, y: coast.height(x, z), z });
  const fits = (x: number, z: number) =>
    stands(x, z) || afloatAt(x, z) !== null;
  const spot = nearestSpot(at, fits, VISIT_REACH) ?? open.kerbside(at.x, at.z);
  if (!spot) return;
  const { x, z } = spot,
    afloat = stands(x, z) ? null : afloatAt(x, z);
  yaw = roomyHeading(spot, yaw, fits);
  pitch = 0.079;
  setOut();
  p.set(x, afloat ?? coast.height(x, z), z);
  resetMotion();
  if (afloat !== null) swimmer().enter();
  player.root.rotation.y = yaw + pi;
  chase.reset();
  render.resetHistory("teleport");
  noteStage("map");
}
const VISIT_REACH = 2500; // m: from out at sea to its swimmers
// On foot and done with whatever was going on, ready to be put somewhere else.
function setOut() {
  strays.reset();
  leaveTrain();
  pilot?.park(true);
  pilot = nearPlane = null;
  sidearms.clear();
  clearWanted();
  arrest = null;
  dying = 0;
  health.reset();
  meal.reset();
  settleTempers();
  dismount();
  fares.reset();
  lookTime = 0;
  nearest = null;
  active = null;
  player.root.visible = true;
  speed = 0;
}
function teleport(code: string) {
  const place = places[code],
    s = arrival(place);
  if (!s) return;
  setOut();
  if (code === "Digit0")
    open.airplanes.find((a) => a.f.origin === helipad)!.park(true);
  if (code === "Digit9") open.airplanes[0].park(true);
  // Already there: the fight starts over. Otherwise followPlayer() enters.
  if (place.arena && place.arena === currentArena) {
    currentArena.instance!.exit?.();
    currentArena.instance!.enter?.();
  }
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
  // Any key at all: the recordings take a moment to load.
  audio.unlock();
  if (bust) return;
  if (cityMap.open) {
    e.preventDefault();
    if (!e.repeat) cityMap.key(e);
    return;
  }
  if (pause.open) return pause.key(e);
  if (gallery.open) return gallery.key(e);
  if (isSoundKey(e)) {
    const on = pause.toggleSound();
    photoNotice.show(
      on ? "Sound on" : "Sound off",
      `Press N to turn it ${on ? "off" : "on"}`,
    );
    return;
  }
  if (e.code === "Escape") {
    e.preventDefault();
    if (wheel.open) wheel.hide(false);
    else openPause();
    return;
  }
  // Ctrl+P and Cmd+P print.
  if (e.code === "KeyP" && !e.ctrlKey && !e.metaKey) {
    if (!e.repeat && loaded()) photoDue = true;
    return;
  }
  if (e.code === "KeyM" && !e.repeat && !currentArena) {
    if (!seized()) cityMap.show();
    return;
  }
  if (e.code === "Tab") {
    e.preventDefault();
    if (!e.repeat && wheelReady()) wheel.show();
    return;
  }
  // In cuffs: nothing but the menus until the arrest plays out.
  if (arrest || dying) return;
  if (!e.repeat && places[e.code]) travel(e.code);
  keys.add(e.code);
  if (
    pilot &&
    ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
      e.code,
    )
  )
    e.preventDefault();
  if (e.repeat) return;
  if (pilot) {
    if (e.code === "KeyE") interact();
    if (e.code === "KeyR" || e.code === "Digit1") restart();
    return;
  }
  if (settled()) {
    if (e.code === "Space") e.preventDefault();
    if (e.code === "KeyE") interact();
    if (e.code === "KeyH" && inTrainCab()) railway.ride!.train.horn = 1.4;
    if (e.code === "KeyV") {
      if (inTrainCab()) trainOutside = !trainOutside;
      else firstPerson.toggle(null);
      render.resetHistory("view");
    }
    if (e.code === "KeyR" || e.code === "Digit1") restart();
    return;
  }
  if (
    (physics.busy(player.root) || meal.sick) &&
    ["Space", "KeyG", "KeyE", "KeyC"].includes(e.code)
  )
    return;
  if (e.code === "KeyH" && active) {
    const seconds = audio.horn(active, firstPerson.inCabin(active));
    if (seconds) hornPress.press(seconds);
  }
  // In a taxi F is the fare meter, in a police car the siren; on foot it kicks.
  if (e.code === "KeyF" && active) toggleSiren(active);
  if (e.code === "KeyF" && canMelee()) combo.press("kick");
  if (e.code === "KeyC" && !switching) {
    switching = true;
    changePlayer().finally(() => (switching = false));
  }
  if (!active && !currentArena && !swimmer().on) {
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
  if (e.code === "Space" && swimmer().on) e.preventDefault();
  else if (e.code === "Space" && !active) {
    e.preventDefault();
    if (!tryVault()) jump.request();
  }
  if (e.code === "KeyE") {
    interact();
    // Let an immediate F keypress request a fare before the next animation frame.
    fares.update(0, forHire(), speed);
  }
  if (e.code === "KeyR" || e.code === "Digit1") restart();
};
// The city as it was when the game began: everything mended and back in its
// place, the dead included. Earnings are the player's to keep. Nobody may be
// driving: dismount first.
function resetWorld() {
  physics.reset();
  water.reset();
  breakables.reset();
  open.pumpFire.reset();
  masonry.clear();
  crashFx.clear();
  skidMarks.clear();
  // Stolen cars go. The others are where they were parked.
  for (const car of cars.filter((c) => c.userData.stolen)) scrap(car);
  parking.reset();
  for (const { car, position, rotation } of parked) {
    repair(car);
    delete car.userData.physics;
    car.position.copy(position);
    car.rotation.copy(rotation);
  }
  for (const { root, ready } of movers) {
    if (ready === false) continue;
    repair(root);
    delete root.userData.physics;
  }
  streetTraffic.reset();
  for (const f of fugitives) f.root.visible = false;
  updateCrowd.reset();
  strays.reset();
  resetCommuters();
}
// Back to the starting taxi in Fort (R, 1, or after being busted or wasted).
function restart() {
  trips++;
  leaveTrain();
  pilot = nearPlane = null;
  for (const plane of open.airplanes) plane.park(true);
  render.resetHistory("restart");
  sidearms.reset();
  arrest = null;
  dying = 0;
  health.reset();
  meal.reset();
  settleTempers();
  combo.cancel();
  shield.reset();
  guard = cover = jolt = 0;
  clearWanted();
  lookTime = 0;
  fares.reset();
  dismount();
  active = null;
  player.root.visible = true;

  resetWorld();
  p.set(76.74, 0, 31);
  resetMotion();
  chase.reset();
  player.root.rotation.y = pi + 0.36;
  nearest = cars[0];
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
  if (pilot || arrest || bust || e.ctrlKey || !e.deltaY) return;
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
  audio.unlock();
  if (arrest || bust) return;
  if (wheel.open) {
    if (e.button === 0) wheel.hide(true);
    return;
  }
  if (!mouseLocked() && (canvas as Partial<HTMLElement>).requestPointerLock) {
    captureMouse();
    return;
  }
  if (e.button === 2) {
    blockHeld = true; // with a gun drawn it raises the sights instead
    sidearms.focus(true);
  }
  if (e.button === 0) attack();
});
function attack() {
  if (wheel.open || dying || meal.sick) return;
  meal.drop();
  if (canMelee()) combo.press(sidearms.blade ?? "punch");
  else sidearms.press();
}
// Fists or a blade on foot in the city.
const canMelee = () =>
  !pilot &&
  !active &&
  !settled() &&
  !currentArena &&
  !swimmer().on &&
  !arrest &&
  !sidearms.firearm &&
  !jump.airborne &&
  !jump.vaulting &&
  !meal.sick &&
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
function lookBy(dx: number, dy: number) {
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
        block: (on: boolean) => (blockHeld = on),
        aim: () => sidearms.focus(!sidearms.focusing),
        weapons: () => !arrest && wheelReady() && wheel.show(),
        pick(e) {
          wheel.move(e, false);
          wheel.hide(true);
        },
        travel(code) {
          cityMap.hide(true);
          travel(code);
        },
        gesture: () => audio.unlock(),
      },
    })
  : null;
/** E sits down, takes the handles or buys a ticket. */
let boarding = false;
const touchState = () => ({
  map: cityMap.open,
  paused: pause.open || gallery.open,
  wheel: wheel.open,
  driving: !!active || !!pilot,
  flying: !!pilot,
  helicopter: pilot?.f.id === "helicopter",
  arena: !!currentArena,
  armed: sidearms.equipped,
  knife: !!sidearms.blade,
  aiming: sidearms.focusing,
  food: !!nearStall && !jump.airborne && !sidearms.focusing,
  train: inTrainCab()
    ? ("cab" as const)
    : railway.ride?.seat
      ? ("seat" as const)
      : null,
  near:
    !!gunShop.offer ||
    boarding ||
    (!active &&
      (!!nearest || !!nearPlane) &&
      !jump.airborne &&
      !sidearms.equipped),
  fare: !!forHire(),
  siren: !!active?.userData.livery,
  swimming: swimmer().on,
});
const axis = (a: string, b: string) =>
  Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
const map = ($("map") as HTMLCanvasElement).getContext("2d")!;
// Seconds of play before the key hints fade. The pause menu lists every key.
let hintsLeft = 8;
let chartDue = false,
  lastHint = "",
  lastHealth = "";
function drawHealth() {
  const ring = $("health"),
    left = (health.left * 100).toFixed(1);
  ring.hidden = $("hurt").hidden = !!currentArena;
  $("hurt").style.setProperty("--sting", health.sting.toFixed(2));
  if (left === lastHealth) return;
  lastHealth = left;
  ring.style.setProperty("--health", String(health.left));
  ring.ariaValueNow = String(Math.ceil(health.left * 100));
  ring.classList.toggle("low", health.left < LOW);
}
const stallAt = new V();
const SWIPES: Record<Blade, string> = {
  kukri: "Slash",
  talwar: "Slash",
  whip: "Crack",
  claws: "Claw",
};
const POLICE_RIDES: Record<string, string> = {
  PatrolSUV: "police jeep",
  CIDSUV: "CID car",
  ArmyALSV: "army truck",
};
function hud(pos: XZ) {
  drawHealth();
  const nextView = firstPerson.nextView(active);
  const aboard = railway.ride,
    trainWork = currentArena || active || pilot ? null : railway.offer(p);
  boarding = !!trainWork && trainWork !== "stand" && !jump.airborne;
  const hint =
    (pilot?.f.id ?? "") +
    (aboard ? (aboard.cab ? "cab" : aboard.seat ? "seat" : "train") : "") +
    (active ? "Exit" : nearest ? "Drive" : "") +
    (active?.userData.livery ? "siren" : "") +
    nextView +
    (sidearms.slot ?? (currentArena ? "arena" : "")) +
    (swimmer().on ? "swim" : "") +
    (mouseLocked() ? "locked" : "");
  if (lastHint !== hint || !$("keys").innerHTML) {
    lastHint = hint;
    $("keys").innerHTML = (
      pilot
        ? [
            ["W", pilot.f.id === "helicopter" ? "Forward" : "Throttle"],
            ["S", pilot.f.id === "helicopter" ? "Back" : "Brake / reverse"],
            ["A D", "Turn"],
            ["Space", "Climb"],
            ["X", "Descend"],
            ["E", "Exit"],
            ["M", "Map"],
          ]
        : settled()
          ? [
              ...(aboard!.cab
                ? [
                    ["W", "Power"],
                    ["S", "Brake"],
                    ["H", "Horn"],
                  ]
                : []),
              [mouseLocked() ? "Mouse" : "Click", "Look"],
              ["V", "View"],
              ["E", aboard!.cab ? "Leave the cab" : "Stand up"],
              ["M", "Map"],
            ]
          : swimmer().on
            ? [
                ["WASD", "Swim"],
                ["Shift", "Faster"],
                ["X", "Dive"],
                ["Space", "Surface"],
                [mouseLocked() ? "Mouse" : "Click", "Look"],
                ["V", nextView],
                ["M", "Map"],
              ]
            : sidearms.equipped
              ? [
                  ["Tab", "Weapons"],
                  ...(sidearms.blade
                    ? [
                        ["LMB", SWIPES[sidearms.blade]],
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
                  ...(active ? [["H", "Horn"]] : []),
                  ...(active && !currentArena ? [["M", "Map"]] : []),
                  ...(active?.userData.livery ? [["F", "Siren"]] : []),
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
                  ["0–" + Math.max(9, ...arenas.map((a) => a.digit)), "Travel"],
                ]
    )
      .map(([k, v]) => "<div><kbd>" + k + "</kbd>" + v + "</div>")
      .join("");
  }
  // Sideways, the needle shows the speed over the ground.
  const st = active?.userData.physics;
  drawInstruments(
    active,
    st?.drift ? Math.hypot(speed, st.lat) * (st.way ?? 1) : speed,
    pilot?.f,
  );
  const streetLabel =
    SITE_NAMES[locationAt(pos.x, pos.z)!] ??
    currentArena?.name ??
    (open.covers(pos.x, pos.z)
      ? open.street(pos.x, pos.z, (active?.position ?? p).y) ||
        open.place(pos.x, pos.z)
      : pos.x < 23
        ? "Marine Drive"
        : pos.x < 114
          ? "Fort District"
          : "Mill Road");
  if ($("street").textContent !== streetLabel)
    $("street").textContent = streetLabel;
  $("hud").classList.toggle(
    "crossing",
    locationAt(pos.x, pos.z) === "sealink" && fares.state.stage === "idle",
  );
  const air = swimmer().on || active ? swimmer().breath : 1;
  $("breath").hidden = air > 0.98;
  $("breath").style.setProperty("--air", air.toFixed(3));
  $("breath").classList.toggle("low", air < 0.25);
  const objective =
    (pilot ? flightReadout(pilot.f) : null) ??
    (currentArena || arrest ? null : railway.status()) ??
    (nearPlane
      ? "Board the " + performanceByType[nearPlane.f.id].name
      : null) ??
    (swimmer().on
      ? swimmer().submerged
        ? "Under water"
        : "Swimming"
      : null) ??
    (active?.userData.afloat || carUnder()
      ? (carUnder() ? "Under water" : "Sinking") + " · get out and swim"
      : active && stalled(active.userData)
        ? "The engine has drowned"
        : null) ??
    {
      chowpatty: "Explore the Chowpatty night market",
      gateway: "Visit the Gateway of India",
      sealink: "Cross the Sea Link to Bandra",
    }[locationAt(pos.x, pos.z)!] ??
    currentArena?.instance!.objective ??
    (arrest ? "Under arrest" : null) ??
    (wanted.level
      ? force.spotted
        ? "Lose the police"
        : "Police on the look-out · " +
          Math.max(1, Math.ceil(LOSE_TIME[wanted.level] - wanted.lost)) +
          "s"
      : null) ??
    (active
      ? (active.userData.bike ? "Ride through " : "Drive through ") +
        streetLabel
      : (health.left < LOW
          ? "Eat something at a food stall"
          : nearest
            ? "Enter the vehicle"
            : "Find a vehicle") +
        " · " +
        streetLabel);
  if ($("objective").textContent !== objective)
    $("objective").textContent = objective;
  const stars = wanted.level
    ? "★".repeat(wanted.level) + "☆".repeat(MAX_STARS - wanted.level)
    : "";
  if ($("wanted").textContent !== stars) $("wanted").textContent = stars;
  $("wanted").classList.toggle("seen", force.spotted);
  const policeRide = POLICE_RIDES[nearest?.userData.model ?? ""];
  const hungry = !!nearStall && !jump.airborne && !sidearms.focusing;
  // Hands full, or bent over the kerb.
  const occupied = meal.phase === "eating" || meal.sick;
  const prompt = occupied
    ? ""
    : trainWork && !jump.airborne
      ? "<kbd>E</kbd> " +
        {
          sit: "Take a seat",
          stand: "",
          drive: "Drive the train",
          ticket: "Buy a ticket · ₹10",
        }[trainWork]
      : hungry
        ? `<kbd>E</kbd> ${nearStall!.dish.drink ? "Drink" : "Eat"} ${nearStall!.dish.name}`
        : nearPlane && !jump.airborne && !sidearms.equipped
          ? "<kbd>E</kbd> Fly " + performanceByType[nearPlane.f.id].name
          : !active && nearest && !jump.airborne && !sidearms.equipped
            ? "<kbd>E</kbd> " +
              (jack?.root === nearest
                ? nearest.userData.bike
                  ? "Pull off the rider"
                  : "Steal " + (policeRide ?? "vehicle")
                : nearest.userData.bike
                  ? nearest.userData.bicycle
                    ? "Ride bicycle"
                    : nearest.userData.scooter
                      ? "Ride scooter"
                      : nearest.userData.riderPose === "cruiser"
                        ? "Ride cruiser"
                        : "Ride motorcycle"
                  : nearest.userData.auto
                    ? "Drive auto-rickshaw"
                    : (DRIVES[nearest.userData.model ?? ""] ??
                      (policeRide ? "Drive " + policeRide : "Enter vehicle")))
            : "";
  const shown = trainWork === "stand" ? "" : prompt;
  if ($("enter").innerHTML !== shown) $("enter").innerHTML = shown;
  if (trainWork) {
    if (shown) pinAt($("enter"), p, 1.75, camera);
  } else if (hungry) {
    const { x, z, h, prop } = nearStall!;
    pinAt($("enter"), stallAt.set(x, prop?.y ?? p.y, z), h, camera);
  } else if (prompt && nearPlane) {
    const f = nearPlane.f;
    pinAt(
      $("enter"),
      nearPlane.root.position,
      aircraft[f.id].axis + aircraft[f.id].radius,
      camera,
    );
  } else if (prompt) pinPrompt($("enter"), nearest!, camera);
  const cash = "₹" + fares.state.earned.toLocaleString("en-IN");
  if ($("cash").textContent !== cash) $("cash").textContent = cash;
  // Every other frame: the browser paints it anew each time, and at this size
  // 30 a second look the same.
  chartDue = !chartDue;
  if (!chartDue) return;
  const c = map;
  if (currentArena) {
    // Arenas are not on the city map: let them draw their own or show none.
    c.clearRect(0, 0, 400, 400);
    currentArena.instance!.drawMap?.(c, { pos, yaw });
    return;
  }
  c.save();
  c.translate(200, 200);
  c.rotate(yaw);
  const chartScale = pilot?.f.airborne ? 0.4 : 1.88;
  c.scale(chartScale, chartScale);
  c.translate(-pos.x, -pos.z);
  const span = 300 / chartScale;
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
  c.rotate(yaw - course());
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
// Police, the GPS and the fare route. The full map passes `unit` (world units
// per screen pixel) so blips stay a fixed screen size at any zoom.
function paintBlips(c: CanvasRenderingContext2D, unit?: number) {
  gps.drawMap(c, unit);
  for (const cop of cops)
    if (cop.live && !cop.lost) {
      const flash = performance.now() % 500 < 250;
      c.fillStyle =
        cop.kind === "army" ? "#7d8f3c" : flash ? "#ff3b30" : "#2f6bff";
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
  railway.drawMap(c, unit);
  fares.drawMap(c, unit);
}
const render = createFilm(renderer, scene, camera, {
  ...graphics.values,
  mirror: puddles,
});
splitBatches(
  [scene, ...landmarks.map((s) => s.group ?? s.root!)],
  // Fewer, larger batches: a phone minds each draw more than its triangles.
  resolveQuality() === "low" ? { triangles: 20000, spread: 70 } : {},
);
yard.gather(scene);
// Takes some 40 MB, which phones don't have. Their single map draws far less.
if (!isHandheld()) await mergeCasters(scene);
await fitImages(scene);
baking = true;
// They take over a few seconds into the game, once their shaders are ready.
void Promise.all(bakes.splice(0).map((bake) => bake())).then(
  () => (posed = true),
);
function dressFar() {
  if (baked || !posed || !render.admit(...standIns)) return;
  baked = true;
  parkedRows.forEach((row, kind) => {
    if (row) row.places = parkedPlaces[kind] ?? [];
  });
  standIns.length = 0;
  forgetPixels();
}
upgradeGroundFiltering(renderer, scene);
// The map around the start, for as long as that doesn't keep anyone waiting.
for (const end = performance.now() + 2500; performance.now() < end;) {
  if (!open.update(p.x, p.z, 0, 0, 40)) break;
  // oxlint-disable-next-line no-await-in-loop
  await new Promise((resolve) => setTimeout(resolve));
}
await render.rehearse(open.textures, open.samples);
open.admitBy(render.admit);
// One at a time, and those elsewhere once the player has been there.
if (smallTextures) setInterval(() => void releaseCanvas(renderer), 2000);
const countFrame = frameRate($("fps"));
const adapt = createAdaptiveResolution(
  isHandheld() ? SMOOTH : undefined,
  lastScale(),
);
document.addEventListener("visibilitychange", () => {
  countFrame(null!);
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
  const picture = keys.filter((k: string) =>
    ["aa", "shadows", "ao", "bloom"].includes(k),
  );
  if (picture.length)
    render.configure(
      Object.fromEntries(
        picture.map((k) => [k, values[k as keyof GraphicsOptions]]),
      ),
    );
  if (keys.includes("shadows")) relit = true;
  if (keys.includes("scale")) pinScale();
  if (keys.includes("traffic"))
    movers.push(...streetTraffic.resize(trafficCount(values.traffic)));
});
// The stick gives any direction on foot; pedals and steering are keys.
function readInput() {
  const stick = touch?.stick.active && !active ? touch.stick : null;
  return stick
    ? { x: -stick.x, y: stick.y }
    : { x: axis("A", "D"), y: axis("W", "S") };
}
const bedAt = (x: number, z: number) =>
  coast.footing(x, z, 0, active?.position.y);
// Water over the roof of the player's car.
function carUnder() {
  if (!active) return false;
  const { x, y, z } = active.position,
    top = water.height(x, z);
  return top !== null && top - y > (active.userData.height ?? 1.55) + 0.1;
}
// Wake, bubbles and what is left to breathe in a car that has gone adrift.
function sitInWater(dt: number, car: Vehicle) {
  const { afloat, flood = 0 } = car.userData,
    { x, y, z } = car.position,
    under = carUnder();
  if (afloat && !under)
    water.plough(dt, car.position, car.rotation.y, speed, {
      depth: afloat.depth,
      half: car.userData.half ?? 1.19,
      wide: car.userData.halfWidth ?? 0.9,
    });
  if (afloat && flood > 0.1 && flood < 1 && Math.random() < 9 * dt)
    water.spray.bubbles(
      x + Math.random() - 0.5,
      y + 1,
      z + 2 * Math.random() - 1,
      12,
      0.5,
    );
  const swim = swimmer();
  swim.sit(dt, under && flood > 0.5);
  if (swim.breath === 0) interact();
}
// Off a bike and into the water, with the speed it had.
function spillRider() {
  const bike = active!,
    y = bike.rotation.y,
    v = { x: -Math.sin(y) * speed, z: -Math.cos(y) * speed };
  dismount();
  active = null;
  bike.userData.physics && (bike.userData.physics.speed = speed);
  physics.topple(bike, 0, 1.5);
  p.copy(bike.position);
  resetMotion();
  player.root.visible = true;
  player.root.rotation.y = y + pi;
  speed = 0;
  locomotion.carry(0.8 * v.x, 0.8 * v.z);
}
// Potholes and speed breakers taken too fast: a bang and a shake, and the car is
// slower and thrown off its line.
let joltRest = 0; // m to go before the next bang
function feelRoad(car: Vehicle) {
  const jolt = car.userData.ride?.jolt ?? 0;
  joltRest -= Math.abs(speed) / 60;
  if (!jolt) return;
  speed = jolted(car, speed);
  if (!stillness.matches)
    crashFx.shake = Math.max(crashFx.shake, Math.min(0.75, 0.28 * jolt));
  if (jolt < 0.3 || joltRest > 0) return;
  joltRest = 0.8;
  audio.jolt(jolt / 2.2);
}
function drivePlayer(dt: number) {
  const heading = active!.rotation.y;
  // Rolling over (or lying on its side or roof) the car is out of the
  // driver's hands; the contact solver moves it.
  const car = active!,
    { afloat, roll, physics: felt } = car.userData;
  // drive() forgets the last crash before each step. Nothing else would.
  if ((afloat || roll) && felt) {
    felt.impact = felt.skid = 0;
    felt.scrape = felt.shove = felt.hitV = null;
  }
  if (afloat) sitInWater(dt, car);
  else if (roll) speed = 0;
  else {
    speed = drive(
      car,
      speed,
      dt,
      mounting.boarding ? HANDS_OFF : keys,
      carClear,
    );
    const ford = wade(car, speed, dt, water, bedAt);
    speed = ford.speed;
    if (car.userData.physics) car.userData.physics.speed = speed;
    if (ford.adrift || (car.userData.bike && ford.depth > 0.8)) {
      // Nothing holds a rider on a bike that goes under.
      if (car.userData.bike) return spillRider();
      car.userData.afloat = {
        lift: 0,
        depth: ford.depth,
        vy: speed * Math.sin(car.rotation.x),
      };
    } else {
      settle(car, dt);
      feelRoad(car);
      water.plough(dt, car.position, car.rotation.y, speed, {
        depth: ford.depth,
        half: car.userData.half ?? 1.19,
        wide: car.userData.halfWidth ?? 0.9,
      });
    }
    sitInWater(dt, car);
  }
  // Out of breath, out of the car.
  if (!active) return;
  if (active?.userData.bike) {
    const { lean, turnIn } = specFor(active);
    active.rotation.z = T.MathUtils.damp(
      active.rotation.z,
      Math.atan((active.userData.physics!.sway ?? 0) / 9.81) * lean,
      0.8 * turnIn,
      dt,
    );
  }
  lookTime -= dt;
  if (!drag && lookTime < 0) {
    // While seated, recenter relative to the car. Add its full turn after
    // contacts, so a steering input never makes the dashboard lag behind.
    // From outside, look round the corner the car is turning into.
    const target = firstPerson.inCabin(active)
      ? heading
      : active!.rotation.y +
        T.MathUtils.clamp(
          (speed > 1 ? 0.34 : 0) * (active!.userData.physics?.yaw ?? 0),
          -0.5,
          0.5,
        );
    yaw +=
      Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)) *
      (1 - Math.exp(-5 * dt));
  }
}
// Returns true at the moment an arrest ends in "Busted".
function walkPlayer(dt: number, input: { x: number; y: number }) {
  let busted = false;
  const swim = swimmer();
  swim.restore();
  yaw +=
    (Number(keys.has("ArrowLeft")) - Number(keys.has("ArrowRight"))) * 1.9 * dt;
  if (swim.on) {
    swimPlayer(dt, input);
    return false;
  }
  // A blow or a raised guard slows you to a shuffle; the cuffs stop you dead.
  const punching = combo.busy,
    blocking = shield.up;
  const run =
    !punching &&
    !blocking &&
    !meal.busy &&
    (keys.has("ShiftLeft") || keys.has("ShiftRight"));
  const v = new V(-input.x, 0, -input.y)
    .normalize()
    .applyAxisAngle(new V(0, 1, 0), yaw)
    .multiplyScalar(punching ? 0.35 : blocking ? 0.5 : 1);
  meal.steer(v);
  // Water to the knees is hard going, to the waist harder.
  const tide = currentArena ? null : water.height(p.x, p.z),
    deep = tide === null ? 0 : tide - p.y;
  if (deep > 0.2)
    v.multiplyScalar(1 - 0.58 * T.MathUtils.smoothstep(deep, 0.2, 1.25));
  const from = { x: p.x, y: p.y, z: p.z };
  let distance = 0;
  if (jump.vaulting && physics.busy(player.root)) {
    const { dx, dz } = jump.lastVault!;
    jump.cancel();
    // Hit right over the wall: come down on the nearer side, not inside it.
    for (let d = 0.1; d < 2 && !clearForPlayer(p); d += 0.1)
      for (const s of [-d, d]) {
        const at = { x: from.x + dx * s, y: p.y, z: from.z + dz * s };
        if (!clearForPlayer(at)) continue;
        p.x = at.x;
        p.z = at.z;
        break;
      }
  }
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
      clearForPlayer,
      !!currentArena,
    );
  if ((punching || blocking) && !arrest && !physics.busy(player.root)) {
    // Square up to whoever the blow is aimed at, or to the nearest
    // attacker when blocking, else where you look.
    if (!punching) {
      lastPunch = null;
      punchAim = pickTarget(
        { x: p.x, z: p.z, yaw: 0 },
        fightTargets().filter((q) => q.hostile && !q.down),
        LOCK,
      );
    } else if (combo.current !== lastPunch) {
      lastPunch = combo.current;
      punchAim = aimBlow(
        combo.current!,
        { x: p.x, z: p.z, yaw: yaw + pi },
        Math.max(LOCK, combo.current!.reach + 0.2),
        pi * 0.6,
      );
    }
    const aim = punchAim
      ? punchAim.down
        ? punchAim
        : (punchAim.agent ?? punchAim.root!.position)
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
  if (arrest) busted = arrestStep(dt) === "busted";
  else {
    melee(dt);
    if (
      (guard < 0.01 || meal.sick) &&
      !sidearms.equipped &&
      !physics.busy(player.root)
    )
      meal.pose(rigFor(player.root), player.root, dt);
  }
  // Someone knocked flat is drawn lifted off the ground, which is not a drop
  // to fall from, and their boots are not standing on anything.
  physics.knocks.ground(player.root);
  const sole = physics.knocks.state(player.root)?.down ? null : player.sole;
  const drop = jump.airborne ? -jump.velocity : 0;
  jump.update(dt, footSupport(p.x, p.z), sole, distance, footSupport);
  if (!jump.airborne) hurt(fallHarm(drop));
  // Run on out of a vault with the speed it carried.
  if (vault && !jump.vaulting)
    locomotion.carry(vault.dx * vault.vx * 0.85, vault.dz * vault.vx * 0.85);
  if (!arrest && !currentArena) {
    meetWater(dt, from);
    // Waist-deep against a quay: haul yourself out as a swimmer would.
    if (deep > 0.45 && !swim.on && (input.x || input.y) && distance < 0.3 * dt)
      swim.enter();
  }
  return busted;
}
const PLAYER_MASS = 74; // kg
let wasWet = false; // the feet were in the water a step ago
// Wading in, falling in, and the moment the bottom is out of reach.
function meetWater(dt: number, from: { x: number; y: number; z: number }) {
  const top = water.height(p.x, p.z),
    depth = top === null ? 0 : top - p.y;
  const vx = (p.x - from.x) / dt,
    vy = (p.y - from.y) / dt,
    vz = (p.z - from.z) / dt;
  if (depth > 0 && !wasWet && vy < -1.6)
    water.enter(p.x, p.z, PLAYER_MASS, -vy, 0.5);
  wasWet = depth > 0;
  if (depth <= 0 || physics.busy(player.root) || jump.vaulting) return;
  const bed = footingAt(p.x, p.z, undefined, p.y);
  if (depth > OUT_OF_DEPTH - 0.1 && top! - bed > OUT_OF_DEPTH) {
    const { x, z } = locomotion.velocity;
    resetMotion();
    sidearms.holster();
    combo.cancel();
    shield.reset();
    guard = cover = 0;
    nearest = null;
    chase.zoomBy(-1);
    swimmer().enter(vy, x, z);
  } else if (!jump.airborne) water.wade(dt, p, { x: vx, z: vz }, { depth });
}
function swimPlayer(dt: number, input: { x: number; y: number }) {
  const swim = swimmer();
  // Nothing knocks a swimmer over; the blast has thrown the water instead.
  if (physics.busy(player.root)) physics.knocks.reset(player.root);
  const { x, z } = p;
  const event = swim.step(
    dt,
    {
      ...input,
      sprint: keys.has("ShiftLeft") || keys.has("ShiftRight"),
      rise: keys.has("Space"),
      dive: keys.has("KeyX"),
    },
    { yaw, pitch },
  );
  if (event === "stand") {
    const { x: vx, z: vz } = swim.velocity;
    swim.leave();
    jump.reset();
    locomotion.reset();
    locomotion.carry(0.7 * vx, 0.7 * vz);
    wasWet = true;
    pitch = clampPitch(pitch);
    player.update(dt, 0, false);
    return;
  }
  // Breathe while the mixer idles below the strokes.
  player.update(dt, 0, false);
  swim.pose();
  const top = water.height(p.x, p.z);
  if (top === null) return;
  const v = { x: (p.x - x) / dt, z: (p.z - z) / dt };
  if (!swim.submerged) water.wade(dt, p, v, { depth: 0.6, swimming: true });
  if (event === "gasp") {
    water.spray.flick(p.x, top, p.z, 0, 2.2, 0, 26);
    audio.splash(0.3);
    pitch = clampPitch(pitch);
  }
  if (event === "dive") {
    water.enter(p.x, p.z, PLAYER_MASS, 1.1, 0.4);
    water.spray.bubbles(p.x, p.y + 1.2, p.z, 40, 0.35);
  }
  // Breath let go a little at a time.
  if (swim.submerged && Math.random() < 1.6 * dt) {
    const mouth = swim.head!.getWorldPosition(new V());
    water.spray.bubbles(mouth.x, mouth.y + 0.1, mouth.z, 7, 0.05);
  }
}
// The vehicle E would get into.
function findVehicle() {
  nearPlane = null;
  if (active || pilot) return;
  nearest = jack = null;
  if (swimmer().on || railway.ride) return;
  let best = 4.7 ** 2;
  for (const car of cars) {
    const d = boardingDistance(car, p) + (car.position.y - p.y) ** 2;
    const { roll, fire } = car.userData;
    if (!roll && !fire?.blown && d < best) {
      nearest = car;
      best = d;
    }
  }
  // A slow or waiting car in traffic can be taken from its driver.
  jack = currentArena ? null : pickJack(movers, p, Math.sqrt(best));
  if (jack) nearest = jack.root;
  if (currentArena || nearest) return;
  for (const a of open.airplanes) {
    const { x, y, z, yaw, id } = a.f;
    if (
      Math.abs(p.y - y) > 3 ||
      Math.abs(p.x - x) > 40 ||
      Math.abs(p.z - z) > 40
    )
      continue;
    const dx = p.x - x,
      dz = p.z - z;
    const side = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
    const along = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw));
    if (
      side < aircraft[id].radius + 5 &&
      along < aircraft[id].length * 0.5 + 2
    ) {
      nearPlane = a;
      break;
    }
  }
}
function stepTraffic(dt: number, pos: T.Vector3) {
  const onFoot = stepFugitives(dt, pos),
    units = force.live.map((c) => c.root);
  open.signals.tick(dt);
  updateLights(open.signals.clock.value);
  streetTraffic.update(
    dt,
    pos,
    cars.concat(
      units,
      force.foot.members.filter(force.foot.out).map((m) => m.h.root),
    ),
    { x: -Math.sin(yaw), z: -Math.cos(yaw) },
    force.sirens.map((c) => c.root).concat(blaring() ? cruiser.root : []),
    onFoot,
    !!arrest || !!dying || physics.busy(player.root),
  );
}
// A hard enough hit, shove or long scrape throws the rider off.
function stepRide(dt: number) {
  if (!active?.userData.bike) return;
  rideTime += dt;
  const st: Partial<DriveState> = active.userData.physics ?? {};
  // Grinding along a wall at speed pulls the bike down too.
  // (Contact flickers frame to frame, so the grind time decays slowly.)
  if (st.scrape?.speed! > 7) {
    scrapeTime += dt;
    scrapeSpeed = st.scrape!.speed;
  } else scrapeTime = Math.max(0, scrapeTime - 0.5 * dt);
  const impact = Math.max(st.impact ?? 0, scrapeTime > 0.25 ? scrapeSpeed : 0);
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

// One step of everything that can touch: the player, traffic, the police and
// the contacts between them. A long frame runs several (physics/timestep.ts),
// so nothing here may draw or assume it runs once per frame. Returns "busted",
// "wasted", "escaped" or null.
function simulate(dt: number, now: number, input: { x: number; y: number }) {
  // Each step poses the limbs afresh on top of the animation.
  physics.knocks.state(player.root)?.rig?.restore();
  mounting.restore();
  for (const rig of rigs.values()) rig.restore();
  health.step(dt);
  const unsteady =
    !!active ||
    !!pilot ||
    !!currentArena ||
    !!arrest ||
    swimmer().on ||
    jump.vaulting ||
    physics.busy(player.root);
  if (unsteady) meal.drop();
  if (meal.sick && sidearms.equipped) sidearms.holster();
  meal.step(dt, unsteady || jump.airborne);
  if (dying) {
    keys.clear();
    dying = Math.max(0, dying - dt);
    if (!dying) return "wasted";
  }
  if (active || currentArena || jump.vaulting || physics.busy(player.root))
    combo.cancel();
  const heading = active?.rotation.y!;
  let busted = false;
  // Whoever is on a train goes with it, and turns with it.
  const turn = railway.step(
    dt,
    p,
    !active && !pilot && !currentArena && !dying,
    active,
  );
  if (railway.ride) {
    yaw += turn;
    player.root.rotation.y += turn;
  }
  if (pilot) stepFlight(pilot, dt);
  else if (active) {
    drivePlayer(dt);
    breakBooms();
  } else if (settled() && !arrest) rideTrain(dt, input);
  else {
    busted = walkPlayer(dt, input);
    meetTrains();
  }
  if (!currentArena) meetCars(now);
  const pos = active?.position ?? p;
  // Gravity along the grade: slower up Malabar Hill, quicker down it.
  if (
    active &&
    !active.userData.afloat &&
    Math.abs(speed) > 0.5 &&
    open.covers(pos.x, pos.z)
  ) {
    speed -= 9.81 * Math.sin(active.rotation.x) * 0.7 * dt;
    if (active.userData.physics) active.userData.physics.speed = speed;
  }
  stepTraffic(dt, pos);
  const event = busted ? "busted" : force.step(dt, suspect(), now / 1000);
  // Hold the cuffed pose as it is.
  if (event === "busted") return event;
  speed = physics.step(dt, {
    active,
    speed,
    foot: active || pilot || railway.ride ? null : { root: player.root },
    focus: pos,
    gas: active ? input.y : 0,
  });
  if (active && firstPerson.inCabin(active)) yaw += active.rotation.y - heading;
  stepRide(dt);
  return event;
}
// Where an upset commuter can go without stepping into somebody. Moving away
// from someone already too close is always allowed.
function elbowRoom(h: Commuter) {
  const q = h.root.position,
    others = walkers
      .filter((o) => o !== h && o.root.visible)
      .map((o): XZ => o.root.position)
      .concat(updateCrowd.sim.active)
      .filter((o) => Math.abs(o.x - q.x) < 1.5 && Math.abs(o.z - q.z) < 1.5);
  return (x: number, z: number) =>
    clearFootpath(x, z) &&
    others.every((o) => {
      const d = Math.hypot(o.x - x, o.z - z);
      return d > 0.6 || d >= Math.hypot(o.x - q.x, o.z - q.z);
    });
}
// People on the Fort's footpaths, nearby ones only.
function stepWalkers(dt: number, pos: T.Vector3) {
  const far = (h: Commuter) => h.root.position.distanceToSquared(pos);
  const fighters = walkers
    .filter((h) => h.mood.state === "angry")
    .sort((a, b) => far(a) - far(b));
  const open = !pilot && !active && !arrest && !physics.busy(player.root);
  for (const h of walkers) {
    const q = h.root.position;
    h.root.visible = q.distanceToSquared(pos) < 109 ** 2;
    if (!h.root.visible) continue;
    rigs.get(h.root)?.restore();
    const reeling = !!physics.knocks.state(h.root);
    if (reeling) h.mood.brawl.cancel();
    const quarrel =
      h.left && !reeling
        ? stepUpset(
            h,
            dt,
            pos,
            { rank: fighters.indexOf(h), open, gone: !!active || !!pilot },
            elbowRoom(h),
          )
        : null;
    if (quarrel?.blow && Math.abs(q.y - p.y) < 1) struck(q, h.mood.power);
    const walking =
      !quarrel &&
      !h.left &&
      !physics.busy(h.root) &&
      stepCommute(h, dt, pos, walkers, updateCrowd.sim.active, clearFootpath);
    q.y = groundHeight(q.x, q.z) + 0.02 * h.root.scale.y;
    const posed = !physics.knocks.state(h.root)?.rig;
    if (h.shopping) h.shopping.bag.visible = posed && !h.left;
    h.missed = (posed ? (h.missed ?? 0) : 0) + dt;
    // Something else moves the limbs of those who fight or fall, every frame.
    const due = h.due!(!posed || !!quarrel || h.guard > 0);
    if (posed && due) {
      h.shopping?.restore();
      const pace = quarrel ? quarrel.pace : walking ? h.pace : 0;
      h.update(
        h.missed,
        pace > 2.2 ? 2 : pace ? 1 : 0,
        (pace || h.pace) / h.root.scale.y,
        h.regard,
      );
      if (!h.left) h.shopping?.update(h.missed);
      h.missed = 0;
    }
  }
}
// Fists up and punches, once nothing else will move the limbs this frame.
function poseBrawlers() {
  for (const h of walkers) {
    if (h.guard < 0.02 || !h.root.visible || physics.knocks.state(h.root)?.rig)
      continue;
    const rig = rigFor(h.root);
    rig.begin();
    fightPose(rig, swingOf(h.mood), h.mood.brawl.progress);
    rig.end(h.guard);
  }
}
// Ferns part round people's legs, and further round a car.
const wading = createWading((x, z) => !!open.streets.surfaceAt(x, z));
function partFerns(pos: T.Vector3) {
  const { person, car } = BERTH;
  wading.begin(pos, active ? car : person);
  for (const a of updateCrowd.sim.active) wading.add(a, person);
  for (const m of force.foot.members)
    if (force.foot.out(m)) wading.add(m.h.root.position, person);
  for (const f of fugitives)
    if (f.root.visible) wading.add(f.root.position, person);
  for (const c of cars)
    if (c.visible && c !== active) wading.add(c.position, car);
}
// Switch arenas and stream the map around the player.
function followPlayer(pos: T.Vector3) {
  // The reflector draws the city a second time. Skip it when none of the
  // patches within the shader's 46 m fade range can be visible.
  const arena = arenaAt(arenas, pos.x, pos.z) ?? null;
  if (arena !== currentArena) {
    currentArena?.instance!.exit?.();
    currentArena = arena;
    if (arena) sidearms.clear();
    currentArena?.instance!.enter?.();
    setAerialCity(!arena);
    relit = true;
  }
  // How far out of the hand-built city the player is.
  const out = arena ? 0 : distanceOut(pos.x, pos.z);
  puddles.visible =
    graphics.values.puddles && !arena && pos.x > -62 && out < 60;
  open.root.visible = !arena;
  if (arena) {
    for (const o of cityMeshes) o.visible = false;
    for (const l of landmarks) (l.group ?? l.root)!.visible = false;
  } else {
    const pace = pilot?.f.speed ?? (active ? speed : 0),
      heading = course(),
      train = railway.velocity();
    open.update(
      pos.x,
      pos.z,
      train.x - Math.sin(heading) * pace,
      train.z - Math.cos(heading) * pace,
    );
    updateLitter(pos);
    partFerns(pos);
    parking.update(pos, active, movers);
    for (const o of cityMeshes) o.visible = out < CITY_SIGHT;
    for (const l of landmarks)
      (l.group ?? l.root)!.visible =
        Math.hypot(pos.x - l.at.x, pos.z - l.at.z) < l.sight;
  }
}
/** The helicopter in use, or one just left, until its rotor stands still. */
function helicopterHeard() {
  const isOne = (a: Airplane | null) => a?.f.id === "helicopter",
    flown = isOne(pilot),
    heard = flown
      ? pilot
      : open.airplanes.find((a) => isOne(a) && a.f.power > 0);
  return (
    heard && { f: heard.f, flown, place: flown ? [0, 1] : earshot(heard.f, 25) }
  );
}
// Engines, horns, footsteps and the sound of the place (gameplay/city-audio.ts).
function listen(dt: number, input: { y: number }, pos: T.Vector3) {
  const { agents } = updateCrowd;
  audio.city({
    dt,
    ear: earshot,
    pos,
    active,
    speed,
    gas: active ? input.y : 0,
    brake: keys.has("Space") || input.y * speed < 0,
    inside: firstPerson.inCabin(active),
    movers,
    walker: active || pilot ? null : player.root,
    flight: pilot?.f,
    heli: helicopterHeard(),
    sand: surroundings.sand(pos.x, pos.z),
    around: currentArena
      ? {
          street: 0,
          beach: 0,
          rain: currentArena.key === "tempest" ? 1 : 0,
        }
      : { ...surroundings.around(dt, pos), rain: weather.rain },
    shop: gunShop.store && {
      radio: earshot(fromStore(gunShop.store, 2.6, 1.2, -2.4), 3.5),
      inside: gunShop.inside,
    },
    rail: currentArena ? null : railway.heard(pos),
    hailer: hailer(),
    earned: fares.state.earned,
  });
  for (const h of [player, ...people])
    audio.fell(
      h,
      !!physics.knocks.state(h.root)?.down,
      h.root.position,
      earshot,
    );
  for (const a of agents) audio.fell(a, a.mode === "fallen", a, earshot);
}
const chaseAt = new V();
const viewpoints = [ekta.sight, antilia.sight];
// The boom follows a covered stair, below its roof on the way up and above its
// steps on the way down. This is the angle it leans by.
let lean = 0;
function leanBoom(dt: number) {
  const reach = 3.5;
  const here = currentArena || active ? null : open.footbridge(p.x, p.z);
  let behind = here;
  if (here !== null && Math.abs(here - p.y) < 1.2 && !sidearms.equipped)
    for (let d = 0.25; d <= reach; d += 0.25) {
      const floor = open.footbridge(
        p.x + d * Math.sin(yaw),
        p.z + d * Math.cos(yaw),
      );
      if (floor === null) break;
      behind = floor;
    }
  const want = here === null ? 0 : Math.atan2(behind! - here, reach);
  lean = T.MathUtils.damp(lean, want, 5, dt);
  if (Math.abs(lean) < 0.001) lean = 0;
}
// The chase camera stays on the side of the surface that the player's head is
// on, so waves never wash back and forth over the lens.
function floatCamera(focus: XZ & { y: number }) {
  const top = water.height(camera.position.x, camera.position.z);
  if (top === null) return;
  const swim = swimmer(),
    { position } = camera,
    // With the car, once it is well under.
    down = active ? focus.y < top - 0.5 : swim.under && swim.submerged;
  if (down) {
    const bed = coast.floor(position.x, position.z);
    if (position.y <= top - 0.3) return;
    position.y = Math.max(bed + 0.25, top - 0.3);
  } else if ((!active && swim.under) || position.y >= top + 0.2) return;
  else position.y = top + 0.2;
  camera.lookAt(focus.x, focus.y, focus.z);
}
const cabEye = new V();
/** Through the windscreen, or from above and behind the front coach. */
function trainCamera() {
  const { train, coach } = railway.ride!;
  camera.zoom = 1;
  camera.updateProjectionMatrix();
  if (!trainOutside) {
    railway.eye(cabEye);
    camera.position.copy(cabEye);
    camera.rotation.set(-pitch, yaw, 0, "YXZ");
    camera.zoom = 0.74;
    camera.updateProjectionMatrix();
    return;
  }
  const c = train.coaches[coach],
    up = T.MathUtils.clamp(pitch + 0.12, 0.05, 1.2);
  cabEye.set(c.x, c.y + 3.6, c.z);
  camera.position.set(
    Math.sin(yaw) * Math.cos(up),
    Math.sin(up),
    Math.cos(yaw) * Math.cos(up),
  );
  const free = airspace.ray(cabEye, camera.position, 24, 0.3);
  camera.position.multiplyScalar(Math.min(24, Math.max(6, free))).add(cabEye);
  camera.lookAt(cabEye);
}
function lightCity(pos: T.Vector3) {
  weather = skyAt(cityMinutes, cityWeather.air);
  sun.userData.lightAt(
    pos,
    sites.chowpatty,
    T.MathUtils.smoothstep(distanceOut(pos.x, pos.z), 0, 280),
    { ...moodAt(pos.x, pos.y, pos.z), indoors: gunShop.inside },
    weather,
  );
}
function present(dt: number, now: number, input: { x: number; y: number }) {
  const pos = active?.position ?? p;
  findVehicle();
  findFood();
  water.update(dt, now / 1000, pos, !!currentArena);
  const swim = swimmer();
  water.body(swim.on ? swim.head! : null, swim.foot);
  if (currentArena)
    currentArena.instance!.update?.(dt, now / 1000, {
      pos,
      keys,
      camera,
      player,
    });
  else {
    if (loaded()) {
      cityMinutes = advanceTime(cityMinutes, dt);
      cityWeather.advance(dt);
    }
    lightCity(pos);
  }
  for (const site of landmarks)
    if ((site.group ?? site.root)!.visible) site.update?.(dt, now / 1000, pos);
  seawall.update(dt, now / 1000, pos);

  flashCruiser(now / 1000);
  audio.sirens([
    ...cops.map(heard),
    // From under its own roof it is as if from further away.
    {
      on: blaring(),
      distance: firstPerson.inCabin(active) ? 45 : 10,
      pan: 0,
    },
  ]);
  listen(dt, input, pos);
  if (alertTimer > 0 && (alertTimer -= dt) <= 0) $("alert").className = "";
  if (active) hornPress.update(dt);
  else hornPress.reset();
  active
    ?.getObjectByName("Rider")
    ?.userData.updateFace?.(
      dt,
      speed,
      active.userData.physics?.steer ?? 0,
      hornPress.amount,
    );
  for (const npc of movers) {
    const braking = npc.v! < 0.3 || npc.v! < npc.lastSpeed - 0.5 * dt;
    const driven = vehicleRunning(npc.root, npc);
    visuals.get(npc.root)!(dt, driven && braking, driven);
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
    pilot || active || firstPerson.on || sidearms.focusing
      ? 0
      : innerWidth * (sidearms.equipped ? 0.145 : 0.072) * (1 - reveal),
    sidearms.focusing ? 24 : 6,
    dt,
  );
  // Frame tall landmarks over the player's shoulder. Ease out when
  // walking away, turning or raising a weapon.
  let vista = 0,
    vistaYaw = 0;
  if (
    !active &&
    !firstPerson.on &&
    !sidearms.equipped &&
    !swim.on &&
    !currentArena
  ) {
    for (const sight of viewpoints) {
      const distance = Math.hypot(pos.x - sight.x, pos.z - sight.z);
      if (distance >= 18) continue;
      vistaYaw = sight.yaw;
      vista =
        (1 - T.MathUtils.smoothstep(distance, 3, 18)) *
        T.MathUtils.smoothstep(Math.cos(yaw - vistaYaw), 0.82, 0.99);
      break;
    }
  }
  camera.setViewOffset(
    innerWidth,
    innerHeight,
    offset,
    -innerHeight * (0.14 * reveal + 0.11 * vista),
    innerWidth,
    innerHeight,
  );
  leanBoom(dt);
  const boom = chase.update({
    dt,
    // Over the swimmer's head rather than level with the waves.
    pos: vista
      ? chaseAt.set(
          pos.x + 1.08 * vista * Math.cos(vistaYaw),
          pos.y + 0.36 * vista,
          pos.z - 1.08 * vista * Math.sin(vistaYaw),
        )
      : swim.on && !swim.under
        ? chaseAt.copy(pos).setY(pos.y + 0.42)
        : pos,
    lowest: swim.under || carUnder() || lean < 0 ? -0.75 : undefined,
    active,
    yaw,
    pitch: pitch + lean,
    speed,
    pullBack: reveal * 1.85,
    armed: sidearms.equipped && !firstPerson.on,
  });
  if (!currentArena) floatCamera(boom.focus);
  keepInSight(
    currentArena || firstPerson.on
      ? 0
      : Math.hypot(
          camera.position.x - boom.focus.x,
          camera.position.y - boom.focus.y,
          camera.position.z - boom.focus.z,
        ),
  );
  currentArena?.instance!.frameCamera?.(camera, pos, boom);
  const eyeBlend = firstPerson.update({
    dt,
    yaw,
    pitch,
    active,
    root: player.root,
    enabled: !pilot && !currentArena && !arrest,
    sight: sidearms.focusing && !active,
    speed,
  });
  if (pilot) {
    keepInSight(0);
    flightCamera(camera, pilot.f, yaw, pitch, airspace.ray);
  }
  if (inTrainCab()) {
    keepInSight(0);
    trainCamera();
  }
  if (firstPerson.on && swim.on && !swim.under) {
    // Keep the eyes out of the wave one is riding.
    const top = water.height(camera.position.x, camera.position.z);
    if (top !== null)
      camera.position.y = Math.max(camera.position.y, top + 0.14);
  }
  sidearms.update(
    dt,
    player.root,
    swim.on ||
      !!pilot ||
      !!active ||
      !!currentArena ||
      jump.vaulting ||
      meal.sick ||
      physics.busy(player.root),
    eyeBlend,
  );
  meal.present(dt, player.root, player.root.visible);
  gunShop.update(dt, {
    at:
      active || pilot || currentArena || swim.on || arrest || dying ? null : p,
    yaw,
    camera,
  });
  updateCrowd.sim.player.down = !!arrest || physics.busy(player.root);
  // Before those who ride in them.
  if (!currentArena) railwayView.update(dt, camera.position);
  updateCrowd(dt, pos, camera.position, camera, !!active || !!pilot);
  if (currentArena || pilot) strays.reset();
  else strays.update(dt, pos, !!active, updateCrowd.sim.active, commuterFeet);
  for (const a of updateCrowd.blows)
    if (Math.abs(a.y - p.y) < 1) struck(a, a.mood.power);
  if (!pilot && !active && !currentArena && !jump.airborne && !swim.on)
    chowpatty.playerFootfalls(player.root);
  for (const car of cars) {
    if (car.userData.bike)
      car.visible = car.position.distanceToSquared(pos) < 155 ** 2;
    visuals.get(car)?.(
      dt,
      car === active && (keys.has("Space") || input.y * speed < 0),
      car === active && vehicleRunning(car),
    );
  }
  if (physics.busy(player.root) || jump.airborne) mounting.stop();
  mounting.update(dt);
  open.pumpFire.update(dt, (at) => explode(at, BLAST, 1.15));
  crashFx.update(dt, { camera, active, speed });
  skidMarks.update(active);
  bumpMeshes.update(pos);
  breakables.update(dt, pos);
  patrolLights.update(pos, camera.position);
  crashFx.shakeCamera(camera);
  meal.sway(camera, firstPerson.on);
  const pace = active && !active.userData.afloat ? rushOf(active, speed) : 0;
  rush = T.MathUtils.damp(rush, pace, 4, dt);
  // Streaks would smear the dashboard.
  render.setRush(
    graphics.values.blur && !stillness.matches && !firstPerson.inCabin(active)
      ? Math.max(0, rush - 0.12)
      : 0,
  );
  $("damage").hidden = !active || active.userData.riderPose === "cart";
  drawDamage(active, dt);
  announceRide(active);
  // Warn once when the player's engine starts to burn.
  const fire = active?.userData.fire;
  if (fire && !fire.warned) {
    fire.warned = true;
    alertBanner("Engine fire: get out", "fire");
  }
  fares.update(dt, forHire(), speed);
  gps.update(dt, currentArena ? null : pos, course(), !!active);
  hud(pos);
  drawWorld(pos, dt, now);
}
function drawWorld(pos: T.Vector3, dt: number, now: number) {
  sun.position.copy(pos).add(sun.userData.offset);
  sun.target.position.copy(pos);
  const evening = currentArena?.instance!.evening ?? sun.userData.evening.value;
  headlights.update(
    active,
    movers,
    pos,
    camera.position,
    currentArena ? 0 : evening,
    railwayView.lamps(pos, camera.position, railway.ride),
  );
  water.look(camera, evening);
  rain.visible = !currentArena && !underwater.on && weather.rain > 0;
  if (rain.visible) {
    rain.shelter(gunShop.store);
    rain.material.uniforms.time.value += dt;
    rain.material.uniforms.rainAmount.value = weather.rain;
  }
  if (relit) {
    // Hold the last picture while the shaders for the new lights compile.
    relit = false;
    preparing = true;
    render.prepare().finally(() => (preparing = false));
  } else if (!currentArena && firstPerson.inCabin(active)) {
    // One shared interior, outside the deformable body and traffic pools.
    cabin ??= createCabin(scene, reflection, grip.scene);
    cabin.update(
      active,
      dt,
      speed,
      fares.state,
      player.root.name,
      hornPress.amount,
    );
    active!.visible = false;
    try {
      cabin.mirrors(renderer, puddles, now);
      cabin.root.visible = true;
      render(evening, true);
    } finally {
      cabin.root.visible = false;
      active!.visible = true;
    }
  } else render(evening);
}
// ---- Photos (P, gameplay/photos.ts) ----
let photoDue = false,
  sharpness = 1; // share of full resolution drawn when it is on auto
/** What it takes to find this spot again and to explain the picture. */
function photoDetails(): PhotoDetails {
  const at = active?.position ?? p,
    degrees = (a: number) => Math.round((a * 180) / pi) + "°",
    v = graphics.values,
    gl = renderer.getContext(),
    info = gl.getExtension("WEBGL_debug_renderer_info"),
    view = pilot
      ? performanceByType[pilot.f.id].name
      : firstPerson.inCabin(active)
        ? "Driver’s seat"
        : firstPerson.on
          ? active
            ? "Hood"
            : "First person"
          : "Third person";
  const rows: PhotoDetails = [
    ["Position", [at.x, at.y, at.z].map((n) => n.toFixed(1)).join(", ")],
    // The same 0 to 359 whichever way and however often the player has turned.
    ["Heading", degrees(((yaw % (2 * pi)) + 2 * pi) % (2 * pi))],
    ["Pitch", degrees(pitch)],
    ["View", view],
    ["Player", player.root.name],
  ];
  if (!currentArena)
    rows.push([
      "City time",
      clockText(cityMinutes) +
        " · " +
        describeSky(cityMinutes, cityWeather.air),
    ]);
  if (active) {
    const u = active.userData,
      kind =
        u.model ??
        (u.bicycle
          ? "Bicycle"
          : u.scooter
            ? "Scooter"
            : u.auto
              ? "Auto-rickshaw"
              : (u.riderPose ?? (u.bike ? "Motorcycle" : (u.cabin ?? "Car"))));
    rows.push([
      "Vehicle",
      kind + ", " + Math.round(Math.abs(speed) * 3.6) + " km/h",
    ]);
  }
  rows.push(
    [
      "Graphics",
      [
        v.detail + " detail",
        Math.round((v.scale === "auto" ? sharpness : v.scale) * 100) +
          "%" +
          (v.scale === "auto" ? " (auto)" : ""),
        v.aa === "off" ? "no AA" : v.aa.toUpperCase(),
        v.shadows === "off" ? "no shadows" : v.shadows + " shadows",
        ...(["ao", "bloom", "puddles", "blur"] as const)
          .filter((key) => !v[key])
          .map((key) => "no " + key),
      ].join(", "),
    ],
    ["Frame rate", $("fps").textContent || "not measured"],
    ["GPU", gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)],
  );
  if (location.search) rows.push(["Address", location.search]);
  if (__RELEASE__) rows.push(["Build", __RELEASE__.slice(0, 7)]);
  return rows;
}
/** Only right after a frame was drawn: see takePhoto(). */
async function photograph() {
  const place = $("place").querySelector("strong")?.textContent || "Mumbai";
  try {
    const shot = takePhoto(renderer.domElement, place, photoDetails());
    photoNotice.flash();
    const photo = await shot;
    await photos.add(photo);
    photoNotice.show("Photo saved", place, photo.thumb);
  } catch (e) {
    console.warn("No photo", e);
    const full = (e as Error | null)?.name === "QuotaExceededError";
    photoNotice.show(
      "Photo not saved",
      full ? "Storage is full. Delete some photos." : "Something went wrong.",
    );
  }
}
/**
 * @param clock the time now, which is not `now` in a benchmark (bench/bench.ts)
 */
function frame(now: number, clock = now) {
  // Shaders are compiling, "Busted" is up, or the city holds still under the
  // map and the pause menu.
  if (preparing || (bust && holdBusted(now))) {
    adapt(null);
    last = now;
    return;
  }
  touch?.update(touchState());
  // Coalesce slider events into one redraw without stepping simulation.
  if (previewTime && !currentArena && paused()) {
    const pos = active?.position ?? p;
    lightCity(pos);
    if (chowpatty.group.visible) chowpatty.update(0, now / 1000, pos);
    drawWorld(pos, 0, now);
  }
  previewTime = false;
  const began = performance.now();
  if (paused()) {
    if (cityMap.open) cityMap.draw(now);
    adapt(null);
    last = now;
    return;
  }
  const real = Math.min(0.05, (now - last) / 1000);
  const dt = real * wheel.timeScale(real);
  last = now;
  if (hintsLeft > 0 && loaded() && (hintsLeft -= real) <= 0)
    $("hud").classList.add("settled");
  if (wheel.open && !wheelReady()) wheel.hide(false);
  sidearms.restore();
  const input = dying ? { x: 0, y: 0 } : readInput(),
    from = active?.position ?? p;
  stepWalkers(dt, from);
  dressFar();
  followPlayer(from);
  const steps = stepsFor(dt);
  let impact = 0;
  for (let i = 0; i < steps; i++) {
    const event = simulate(dt / steps, now, input);
    if (event === "busted" || event === "wasted")
      return showBusted(now, event === "wasted");
    if (event === "escaped") alertBanner("Lost the police", "escaped");
    impact = Math.max(impact, active?.userData.physics?.impact ?? 0);
  }
  // Whoever asks next (fares.ts) wants the hardest hit of the whole frame.
  if (active?.userData.physics) active.userData.physics.impact = impact;
  // A rider is thrown instead (crashBike).
  crashRest = Math.max(0, crashRest - dt);
  const shaken = active && !active.userData.bike ? crashHarm(impact) : 0;
  if (shaken && !crashRest) {
    crashRest = 0.5;
    hurt(shaken);
  }
  poseBrawlers();
  present(dt, now, input);
  countFrame(clock);
  noteWork(performance.now() - began, clock);
  const { scale } = graphics.values;
  if (scale === "auto") {
    const { width, height } = renderer.domElement;
    const share = adapt(clock, width, height);
    if (share !== sharpness) keepScale(share);
    render.setScale((sharpness = share));
  }
  // Not while `preparing`: this frame kept the last picture and drew nothing.
  if (photoDue && !preparing) {
    photoDue = false;
    void photograph();
    adapt(null); // copying the picture says nothing about the pace
  }
  finishLoading();
  void keepOffline();
}
// The next frame is only asked for once this one is through, so an error stops
// the game rather than repeating every frame.
function tick(now: number) {
  frame(now);
  requestAnimationFrame(tick);
}
// ---- Benchmark (?bench, bench/bench.ts) ----
/** The player's own controls, and a few shortcuts to where things get busy. */
function benchGame() {
  const pilot = { root: cars[0], speed: 0, stuck: 0, back: 0 } as Cop;
  const key = (type: string, code: string) =>
    dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
  return {
    restart,
    travel,
    visit,
    async ride(at: XZ, towards: XZ) {
      await reach(at, ++trips);
      setOut();
      const route = pursuitRoute.plan(at, towards)!.points,
        car = cars[0];
      delete car.userData.physics;
      car.position.set(
        route[1].x,
        groundAt(route[1].x, route[1].z),
        route[1].z,
      );
      repair(car);
      righten(car);
      attachRider(car);
      car.rotation.set(
        0,
        Math.atan2(route[1].x - route[2].x, route[1].z - route[2].z),
        0,
      );
      settle(car);
      Object.assign(pilot, { root: car, stuck: 0, back: 0, route: undefined });
      active = car;
      faceRoad();
      player.root.visible = false;
      resetMotion();
      chase.reset();
      render.resetHistory("teleport");
    },
    stand(at: XZ, facing: number) {
      setOut();
      p.set(at.x, groundAt(at.x, at.z), at.z);
      resetMotion();
      yaw = facing;
      player.root.rotation.y = yaw + pi;
      chase.reset();
      render.resetHistory("teleport");
    },
    driveTo(at: XZ, cap: number, dt: number, streets = true) {
      if (!active) return false;
      Object.assign(pilot, { root: active, speed, cap });
      const aim = streets
          ? pursuitRoute.aim(pilot, at, dt)
          : { ...at, final: false, speed: cap },
        pedals = steerKeys(pilot, active, aim, aim.final, dt);
      for (const code of ["KeyW", "KeyA", "KeyS", "KeyD"])
        pedals.has(code) ? keys.add(code) : keys.delete(code);
      const { x, z } = active.position;
      return Math.hypot(x - at.x, z - at.z) < 30;
    },
    hold: (code: string, on = true) =>
      void (on ? keys.add(code) : keys.delete(code)),
    press(code: string) {
      key("keydown", code);
      key("keyup", code);
    },
    look(to: number, down = pitch) {
      yaw = to;
      pitch = clampPitch(down);
    },
    clock(minutes: number, sky: Weather = "clear") {
      cityMinutes = minutes;
      cityWeather.choose(sky);
      render.resetHistory("time of day");
      puddles.invalidate();
    },
    crime: (stars: number) => force.crime(STARS_AT[stars]),
    explode: (ahead: number) =>
      explode(
        {
          x: p.x - ahead * Math.sin(yaw),
          y: p.y,
          z: p.z - ahead * Math.cos(yaw),
        },
        BLAST,
        1,
      ),
    attack: (on: boolean) => (on ? attack() : sidearms.release()),
    release() {
      keys.clear();
      sidearms.cancel();
      // From the driver's seat by way of the bonnet.
      for (let i = 0; i < 3 && firstPerson.on; i++) firstPerson.toggle(active);
      clearWanted();
    },
    // Nobody is taken to hospital halfway through.
    heal: () => health.reset(),
    railway,
    get at() {
      return active?.position ?? p;
    },
    get yaw() {
      return yaw;
    },
    get scale() {
      const { scale } = graphics.values;
      return scale === "auto" ? sharpness : scale;
    },
  };
}
if (benching())
  (await import("./bench/bench.ts")).createBench(renderer, frame, benchGame());
else requestAnimationFrame(tick);
