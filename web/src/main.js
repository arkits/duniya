import { mountRider } from "./player/rider.js";
import { createSoleProbe, dressPlayer } from "./player/wardrobe.js";
import { createFilm } from "./render/film.js";
import { shoreX, createChowpatty } from "./districts/chowpatty.js";
import { createSeaLink } from "./districts/sealink.js";
import { createGateway } from "./districts/gateway.js";
import { loadArenas, arenaAt } from "./arenas/registry.js";
import { retargetClip } from "./player/retarget.js";
import { populate } from "./crowd/crowd.js";
import { wetAsphalt } from "./render/monsoon.js";
import { createJump } from "./player/jump.js";
import { createChaseCamera } from "./player/camera.js";
import { groundHeight, solidAt } from "./world/grounding.js";
import { waterfront, locationAt } from "./world/coast.js";
import { makeRoadClear } from "./vehicles/collisions.js";
import { architecture } from "./world/architecture.js";
import { createFares, district } from "./gameplay/fares.js";
import { createTraffic } from "./vehicles/traffic.js";
import { createBridgeTraffic } from "./vehicles/bridge-traffic.js";
import { drive } from "./vehicles/physics.js";
import { animateVehicle, finishVehicles } from "./vehicles/vehicle-visuals.js";
import { stage, track, finishLoading } from "./loading.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { clone } from "three/addons/utils/SkeletonUtils.js";
import { world, blocks, roads, canMove, shadow, posts } from "./world/world.js";
const $ = (id) => document.getElementById(id),
  V = T.Vector3,
  pi = Math.PI;
const renderer = new T.WebGLRenderer({
  antialias: false,
  powerPreference: "high-performance",
});
document.body.appendChild(renderer.domElement);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(50, 1, 0.08, 2500);
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();
onresize = resize;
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
  sun,
  textiles,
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
  ]
    .map((n) => track(loader.loadAsync("/" + n + ".glb")))
    .concat(
      track(world(scene, architecture())),
      track(Promise.all(
        ["trucker", "jeans", "leather"].map((name) =>
          new T.TextureLoader().loadAsync("/" + name + ".jpg"),
        ),
      )),
    ),
);
for (const texture of textiles) {
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping;
  texture.anisotropy = 8;
}
sun.position.copy(sun.userData.offset);
finishVehicles(renderer, scene, [taxi, auto, premier, omni, bus, tempo]);
tempo.scene.traverse((o) => {
  if (o.name === "Windows") {
    o.material.metalness = 0.5;
    o.material.roughness = 0.16;
    o.material.envMapIntensity = 1.4;
  }
});
const puddles = wetAsphalt(scene);
stage("Raising the Sea Link");
const [sealink, chowpatty, gateway] = await Promise.all([
  track(createSeaLink(scene)),
  track(createChowpatty(scene)),
  track(createGateway(scene)),
]);
const sites = { sealink, chowpatty, gateway };
const coast = waterfront(sites, {
  height: (x, z, r) => groundHeight(x, z, r),
  clear: (q, r) => canMove(q, r) && !solidAt(q.x, q.z, r, q.y),
});
// Set-piece arenas sit far outside the city and bring their own ground.
stage("Clearing the arenas");
const arenas = await track(loadArenas());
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
function human(x, z, model = person) {
  const root = new T.Group(),
    body = clone(model.scene);
  body.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
      o.receiveShadow = true;
      if (model !== person) return;
      if (o.name.includes("Outfit_Top")) o.material.color.set(0x617994);
      if (o.name.includes("Bottom")) o.material.color.set(0x596f81);
      if (o.name.includes("Body") || o.name.includes("Wolf3D_Head"))
        o.material.color.set(0xbf8867);
      if (o.name.includes("Footwear")) o.material.color.set(0x655952);
    }
  });
  if (model !== person) root.name = dressPlayer(body, textiles);
  root.add(body, shadow(0.8, 0.65));
  scene.add(root);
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
  let state = -1;
  return {
    root,
    model,
    sole: model !== person ? createSoleProbe(root) : null,
    update(dt, next) {
      if (next !== state) {
        actions[state]?.fadeOut(0.2);
        actions[next].reset();
        if (state >= 0) actions[next].fadeIn(0.2);
        actions[next].play();
        state = next;
      }
      mixer.update(dt);
    },
  };
}
let player = human(76.74, 31, hero),
  p = player.root.position;
$("hud").dataset.character = player.root.name;
player.root.rotation.y = pi + 0.36;
let jump = createJump(player.root);
let alternate;
async function changePlayer() {
  if (active || jump.airborne) return;
  if (!alternate) {
    const model = await loader.loadAsync("/mira.glb");
    alternate = human(0, 0, model);
    alternate.root.visible = false;
  }
  if (active || jump.airborne) return;
  alternate.root.position.copy(p);
  alternate.root.rotation.copy(player.root.rotation);
  player.root.visible = false;
  [player, alternate] = [alternate, player];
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
  h.root.scale.setScalar(0.91 + 0.035 * (i % 5));
  h.root.scale.x *= 0.95 + ((i * 3) % 7) * 0.035;
  h.root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    if (o.name.includes("Daypack") || o.parent.name.includes("Daypack"))
      o.visible = false;
    if (o.name.includes("Bottom")) {
      o.material = o.material.clone();
      o.material.color.set([0xa9967c, 0x344661, 0x514d4a, 0x6e7581][i % 4]);
    }
    if (o.name.includes("Outfit_Top") || o.name.includes("Headwear")) {
      o.material = o.material.clone();
      o.material.color.set(
        [0xe8dfcb, 0xaa6560, 0x84a8ce, 0x555555, 0xc9a378][i % 5],
      );
    }
  });
  h.root.position.y = 0.12;
  h.dir = idle ? 0 : (i >> 1) % 2 ? 1 : -1;
  h.root.rotation.y = idle
    ? (-side * pi) / 2 + Math.sin(i)
    : h.dir === 1
      ? 0
      : pi;
  h.update(i * 0.17, idle ? 0 : 1);
  return h;
});
const visuals = new Map();
const bikeStart = { x: -240, z: 4.48, yaw: pi / 2 };
let fleetIndex = 0,
  smallIndex = 0;
function vehicle(x, z, angle, small = false, override, isPlayerBike = false) {
  const motorcycle = override === bike;
  const source =
    override ??
    (small ? auto : [premier, omni, taxi, taxi, omni, taxi][fleetIndex++ % 6]);
  const root = source.scene.clone();
  if (motorcycle) {
    Object.assign(root.userData, { bike: true, halfWidth: 0.39, height: 1.81 });
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      const chrome = o.name === "Brightwork";
      o.material.roughness = chrome ? 0.23 : o.name === "Enamel" ? 0.28 : 0.54;
      o.material.metalness = chrome ? 0.82 : 0.24;
      if (o.name === "Enamel")
        o.material.color.set(
          [0xffffff, 0x4cb9ff, 0x44747d, 0xddd99b][smallIndex % 4],
        );
    });
  }
  if (source === taxi && ((x === 0 && z === 0) || x < -7)) {
    root.getObjectByName("RoofRack").visible = false;
    const paint = [0xb9bec0, 0x345570, 0x943835, 0x596364, 0xd8d1bb][
      fleetIndex % 5
    ];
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
    plate.position.set(0, 0.585, 0.88);
    plate.rotation.x = -0.27;
    root.add(plate);
    const rear = new T.Mesh(
      new T.BoxGeometry(0.207, 0.057, 0.013),
      new T.MeshStandardMaterial({ color: 0xe92512, emissive: 0xff1304 }),
    );
    rear.material.name = "ec2521";
    rear.position.set(0, 0.707, 0.887);
    root.add(rear);
  }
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
    shadow(motorcycle ? 1.28 : 2.93, motorcycle ? 3.38 : small ? 4.45 : 6.35),
  );
  for (const wheel of root.children.filter((o) => o.name.startsWith("Wheel"))) {
    const contact = shadow(0.58, 0.85);
    contact.position.x = wheel.position.x;
    contact.position.z = wheel.position.z;
    root.add(contact);
  }
  root.userData.half = small ? 0.65 : 1.19;
  root.position.set(x, 0.015, z);
  root.rotation.y = angle;
  scene.add(root);
  visuals.set(root, animateVehicle(root));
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
];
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
function attachRider() {
  if (!riders.has(player.model))
    riders.set(player.model, mountRider(player.model, textiles));
  motorcycle.add(riders.get(player.model));
}
function dismount() {
  for (const rider of riders.values()) rider.removeFromParent();
  motorcycle.rotation.z = 0;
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
let throughIndex = 0;
function throughVehicle(x, z, angle, small) {
  if (small && (x < -7 || smallIndex++ % 3 !== 1))
    return vehicle(x, z, angle, true, bike);
  const cargo = !small && throughIndex++ % 7 === 1;
  return vehicle(x, z, angle, small, cargo ? tempo : undefined);
}
const {
  traffic,
  update: updateTraffic,
  reset: resetTraffic,
} = createTraffic(throughVehicle, {
  avenues: roads,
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
  : { traffic: [], update() {} };
// Everything that drives itself: city grid traffic plus sea link traffic.
const movers = traffic.concat(bridge.traffic);
const fares = createFares(scene);
const chase = createChaseCamera(camera, {
  blocks: blocks.concat(gateway.blocks ?? []),
  ground: coast.height,
  cars,
  traffic: movers,
  posts,
  walking: { height: 1.445, dist: 3.51 },
});
const roadClear = makeRoadClear({
  cars,
  traffic: movers,
  canMove: (q, r) => coast.clear(q, r, true),
});
let yaw = 0.518,
  pitch = 0.099,
  active = null,
  speed = 0,
  drag = false,
  lookTime = 0,
  nearest = null;
const keys = new Set();
function clearOnFoot(next) {
  const occupied = (car) => {
    if (car.userData.parkedBus)
      return (
        Math.abs(next.x - car.position.x) < 1.62 &&
        Math.abs(next.z - car.position.z) < 5.49
      );
    if (car.position.distanceToSquared(next) > 8) return false;
    const q = car.worldToLocal(next.clone());
    return (
      Math.abs(q.x) < (car.userData.bike ? 0.67 : 1.12) &&
      Math.abs(q.z) < car.userData.half + (car.userData.bike ? 0.69 : 1.16)
    );
  };
  return (
    (currentArena
      ? currentArena.instance.clear(next, 0.32)
      : coast.clear(next, 0.32)) &&
    !walkers.some(
      ({ root }) =>
        root.visible &&
        (root.position.x - next.x) ** 2 + (root.position.z - next.z) ** 2 <
          0.235,
    ) &&
    !cars.some(occupied) &&
    !movers.some(({ root }) => occupied(root))
  );
}
function interact() {
  if (active) {
    for (const [x, z] of [
      [1.62, 0],
      [-1.62, 0],
      [0, 2.92],
      [0, -2.92],
    ]) {
      const dest = new V(x, 0, z)
        .applyQuaternion(active.quaternion)
        .add(active.position);
      if (!clearOnFoot(dest)) continue;
      p.set(dest.x, coast.height(dest.x, dest.z), dest.z);
      jump.reset();
      player.root.visible = true;
      dismount();
      active = null;
      speed = 0;
      break;
    }
  } else if (nearest && !jump.airborne) {
    jump.reset();
    active = nearest;
    if (active === motorcycle) attachRider();
    delete active.userData.physics;
    yaw = active.rotation.y;
    player.root.visible = false;
    lookTime = 0;
  }
}
// Follow ramps and the bridge deck: height from the waterfront, pitch from the slope.
function settle(car) {
  const { x, z } = car.position;
  car.rotation.order = "YXZ";
  if (x > -7.5) {
    car.position.y = 0.015;
    car.rotation.x = 0;
    return;
  }
  const dx = -Math.sin(car.rotation.y) * 1.3,
    dz = -Math.cos(car.rotation.y) * 1.3,
    front = coast.height(x + dx, z + dz, 0),
    back = coast.height(x - dx, z - dz, 0);
  car.position.y = (front + back) / 2 + 0.015;
  car.rotation.x = Math.atan2(front - back, 2.6);
}
settle(motorcycle);
stage("Waking the commuters");
const updateCrowd = await track(populate(scene, sites, shadow, movers));
stage("Switching on the street lights");
const places = {
  Digit2: { name: "Chowpatty", key: "chowpatty" },
  Digit3: { name: "Sea Link", key: "sealink", drive: true },
  Digit4: { name: "Gateway", key: "gateway" },
};
for (const arena of arenas)
  places["Digit" + arena.digit] = { name: arena.name, key: arena.key, arena };
const arenaContext = { scene, renderer, camera, sun, loader, THREE: T };
async function travel(code) {
  const arena = places[code].arena;
  if (arena && !arena.instance) {
    arena.loading ??= arena
      .create(arenaContext)
      .then((i) => (arena.instance = i));
    await arena.loading;
  }
  teleport(code);
}
function teleport(code) {
  const place = places[code],
    s = place.arena
      ? place.arena.instance?.spawn
      : place.drive
        ? bikeStart
        : sites[place.key]?.spawn;
  if (!s) return;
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
    attachRider();
    car.rotation.set(0, s.yaw, 0);
    settle(car);
    active = car;
    player.root.visible = false;
  } else {
    p.set(s.x, groundAt(s.x, s.z), s.z);
    player.root.rotation.y = s.yaw + pi;
  }
  jump.reset();
  chase.reset();
}
onkeydown = (e) => {
  if (!e.repeat && places[e.code]) travel(e.code);
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === "KeyC" && !switching) {
    switching = true;
    changePlayer().finally(() => (switching = false));
  }
  if (e.code === "Space" && !active) {
    e.preventDefault();
    jump.request();
  }
  if (e.code === "KeyE") {
    interact();
    // Let an immediate F keypress request a fare before the next animation frame.
    fares.update(0, active === motorcycle ? null : active, speed);
  }
  if (e.code === "KeyR" || e.code === "Digit1") {
    lookTime = 0;
    fares.reset();
    const current = active?.position ?? p;
    if (
      Math.hypot(current.x - 76.74, current.z - 31) > 65 ||
      e.code === "Digit1"
    )
      resetTraffic();
    dismount();
    active = null;
    player.root.visible = true;

    p.set(76.74, 0, 31);
    jump.reset();
    chase.reset();
    player.root.rotation.y = pi + 0.36;
    nearest = cars[0];
    delete cars[0].userData.physics;
    cars[0].position.set(78.55, 0.015, 27.32);
    cars[0].rotation.set(0, 0, 0);
    speed = 0;
    yaw = 0.518;
    pitch = 0.099;
  }
};
onkeyup = (e) => keys.delete(e.code);
onblur = () => {
  keys.clear();
  drag = false;
};
onpointerdown = () => (drag = true);
onpointerup = () => (drag = false);
onpointermove = (e) => {
  if (drag) {
    yaw -= e.movementX * 0.005;
    pitch = T.MathUtils.clamp(pitch + e.movementY * 0.004, -0.065, 0.85);
    lookTime = 1.2;
  }
};
const axis = (a, b) =>
  Number(keys.has("Key" + a)) - Number(keys.has("Key" + b));
const map = $("map").getContext("2d");
let lastHint = "";
function hud(pos) {
  const hint = active ? "Exit" : nearest ? "Drive" : "";
  if (lastHint !== hint || !$("keys").innerHTML) {
    lastHint = hint;
    $("keys").innerHTML = [
      ["WASD", active ? "Drive" : "Move"],
      active ? ["Space", "Brake"] : ["Shift", "Sprint"],
      ...(!active
        ? [
            ["Space", "Jump"],
            ["C", "Character"],
          ]
        : []),
      ["Drag", "Look"],
      ...(active ? [["E", "Exit"]] : []),
      ["1–" + Math.max(4, ...arenas.map((a) => a.digit)), "Travel"],
    ]
      .map(([k, v]) => "<div><kbd>" + k + "</kbd>" + v + "</div>")
      .join("");
  }
  const speedLabel = active
    ? Math.round(Math.abs(speed) * 3.6) + " <span>KM/H</span>"
    : "";
  if ($("speed").innerHTML !== speedLabel) $("speed").innerHTML = speedLabel;
  const streetLabel =
    {
      sealink: "Bandra–Worli Sea Link",
      chowpatty: "Girgaum Chowpatty",
      gateway: "Apollo Bunder",
    }[locationAt(pos.x, pos.z)] ??
    currentArena?.name ??
    district(pos.x);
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
    (active === motorcycle
      ? "Ride through " + streetLabel
      : (nearest ? "Enter the vehicle" : "Find a vehicle") +
        " · " +
        streetLabel);
  if ($("objective").textContent !== objective)
    $("objective").textContent = objective;
  const prompt =
    !active && nearest && !jump.airborne ? "<kbd>E</kbd> Enter vehicle" : "";
  if ($("enter").innerHTML !== prompt) $("enter").innerHTML = prompt;
  const cash = "₹" + fares.state.earned.toLocaleString("en-IN");
  if ($("wallet").textContent !== cash) $("wallet").textContent = cash;
  if (active)
    $("speed").style.setProperty(
      "--dial",
      Math.min(270, Math.abs(speed) * 7.2) + "deg",
    );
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
  c.fillStyle = "#276279";
  c.fillRect(-1300, -600, 1900, 1200);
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
  c.fillStyle = "#323a39";
  c.fillRect(-1130, -410, 279, 820);
  c.fillStyle = "#22282b";
  c.fillRect(-13, -266, 247, 532);
  c.fillStyle = "#818a8f";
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
  for (const car of cars)
    if (car !== active && !car.userData.parkedBus) {
      c.fillStyle = "#ffcb50";
      c.beginPath();
      c.arc(car.position.x, car.position.z, 3.1, 0, pi * 2);
      c.fill();
    }
  fares.drawMap(c);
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
  c.font = "bold 27px Arial";
  c.textAlign = "center";
  c.fillText("N", x, y + 10);
}
const render = createFilm(renderer, scene, camera);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const a = axis("A", "D"),
    f = axis("W", "S"),
    pos = active?.position ?? p;
  if (active) {
    speed = drive(active, speed, dt, keys, roadClear);
    settle(active);
    if (active === motorcycle) {
      const lateral =
        (speed * speed * Math.tan(active.userData.physics.steer)) / 1.35;
      active.rotation.z = T.MathUtils.damp(
        active.rotation.z,
        Math.atan(lateral / 9.81) * 0.47,
        6,
        dt,
      );
    }
    lookTime -= dt;
    if (!drag && lookTime < 0)
      yaw +=
        Math.atan2(
          Math.sin(active.rotation.y - yaw),
          Math.cos(active.rotation.y - yaw),
        ) *
        (1 - Math.exp(-5 * dt));
  } else {
    const run = keys.has("ShiftLeft") || keys.has("ShiftRight");
    const v = new V(-a, 0, -f).normalize().applyAxisAngle(new V(0, 1, 0), yaw);
    if (v.lengthSq()) {
      const target = Math.atan2(v.x, v.z),
        r = player.root.rotation;
      r.y +=
        Math.atan2(Math.sin(target - r.y), Math.cos(target - r.y)) *
        (1 - Math.exp(-16 * dt));
      for (const k of ["x", "z"]) {
        const next = p.clone();
        next[k] += v[k] * dt * (run ? 5.5 : 1.85);
        if (clearOnFoot(next)) p.copy(next);
      }
    }
    player.update(dt, v.lengthSq() ? (run ? 2 : 1) : 0);
    jump.update(
      dt,
      groundAt(p.x, p.z) +
        (jump.airborne ? 0 : Math.min(0.035, Math.max(0, -player.sole()))),
    );
    nearest = cars.find(
      (car) => !car.userData.parkedBus && car.position.distanceTo(p) < 4.7,
    );
  }
  for (const h of walkers) {
    const q = h.root.position;
    const step = dt * h.dir * 1.45;
    const stopped =
      !active &&
      Math.abs(p.x - q.x) < 0.53 &&
      (p.z - q.z) * h.dir > 0 &&
      Math.abs(p.z - q.z) < 0.64;
    if (!stopped) q.z += step;
    if (Math.abs(q.z) > 257) q.z = -h.dir * 256;
    h.root.visible = q.distanceTo(pos) < 64;
    if (h.root.visible) {
      q.y = groundHeight(q.x, q.z) + 0.02 * h.root.scale.y;
      h.update(dt, h.dir && !stopped ? 1 : 0);
    }
  }
  // The reflector draws the city a second time. Skip it when none of the
  // patches within the shader's 46 m fade range can be visible.
  const arena = arenaAt(arenas, pos.x, pos.z) ?? null;
  if (arena !== currentArena) {
    currentArena?.instance.exit?.();
    currentArena = arena;
    currentArena?.instance.enter?.();
  }
  puddles.visible = !arena && pos.x > -62;
  if (arena)
    arena.instance.update?.(dt, now / 1000, { pos, keys, camera, player });
  else sun.userData.lightAt(pos, sites.chowpatty);
  for (const site of Object.values(sites)) site.update?.(dt, now / 1000);

  updateTraffic(dt, pos, cars, active);
  bridge.update(dt, pos, active);
  for (const npc of movers) {
    const braking = npc.v < 0.3 || npc.v < npc.lastSpeed - 0.5 * dt;
    visuals.get(npc.root)(dt, braking);
    npc.lastSpeed = npc.v;
  }
  const offset = T.MathUtils.damp(
    camera.view?.offsetX ?? innerWidth * 0.072,
    active ? 0 : innerWidth * 0.072,
    6,
    dt,
  );
  camera.setViewOffset(
    innerWidth,
    innerHeight,
    offset,
    0,
    innerWidth,
    innerHeight,
  );
  chase.update({ dt, pos, active, yaw, pitch, speed });
  updateCrowd(dt, pos, camera.position);
  sun.position.copy(pos).add(sun.userData.offset);
  sun.target.position.copy(pos);
  for (const car of cars)
    visuals.get(car)?.(
      dt,
      car === active && (keys.has("Space") || f * speed < 0),
    );
  fares.update(dt, active === motorcycle ? null : active, speed);
  hud(pos);
  render(currentArena?.instance.evening ?? sun.userData.evening.value);
  finishLoading();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
