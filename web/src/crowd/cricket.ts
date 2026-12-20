// A match shares one clock for the hands, bat, ball and the runs between
// wickets. Local +Z is from the striker towards the bowler.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Agent, MorphWeights } from "../types/crowd.ts";
import type { XZ } from "../types/vehicles.ts";
import { cricketGrounds, wicket } from "../world/open/cricket-layout.ts";
import { POSE, stride } from "./crowd-ai.ts";
import { sharedPanels } from "./detail.ts";
import { reach } from "./feeding.ts";
import { marketGrip } from "./shopping.ts";

const V = T.Vector3,
  smooth = T.MathUtils.smoothstep,
  pi = Math.PI;
const ready = 0,
  scoop = 1,
  wind = 2,
  release = 3,
  guard = 4,
  lift = 5,
  drive = 6,
  finish = 7;
const down = new V(0, -1, 0);
function stance(right: T.Vector3, left: T.Vector3, bend: number, drop: number) {
  return { right, left, bend, drop, axis: down };
}
// Grip is between the two palms. The bat extends past the bottom (right) hand.
function batting(grip: T.Vector3, axis: T.Vector3, bend: number) {
  axis.normalize();
  return {
    ...stance(
      grip.clone().addScaledVector(axis, 0.056),
      grip.clone().addScaledVector(axis, -0.056),
      bend,
      0.075,
    ),
    axis,
  };
}
const poses = [
  stance(new V(-0.19, 1.03, 0.36), new V(0.19, 1.03, 0.36), 0.26, 0.1),
  stance(new V(-0.075, 0.98, 0.435), new V(0.075, 0.98, 0.435), 1.15, 0.395),
  stance(new V(-0.4, 1.52, -0.55), new V(0.21, 2.01, 0.35), -0.17, 0.04),
  stance(new V(-0.22, 2.18, 0.13), new V(0.33, 1.05, 0.27), 0.15, 0),
  batting(new V(-0.14, 1.06, 0.3), new V(-0.09, -1, 0.05), 0.22),
  batting(new V(-0.33, 1.32, 0.26), new V(-0.52, 0.7, -0.75), 0.15),
  batting(new V(-0.18, 1.13, 0.47), new V(0.05, -0.94, 0.47), 0.32),
  batting(new V(0.23, 1.62, 0.36), new V(0.45, 0.92, 0.02), -0.07),
];

// Bend about the hips, moving both knees forward and keeping the feet planted.
function lean(v: T.Vector3, p: (typeof poses)[number], weight = 1) {
  const z = v.z,
    y = v.y - 0.93,
    c = Math.cos(p.bend * weight),
    s = Math.sin(p.bend * weight);
  v.y = 0.93 + y * c - z * s - p.drop * weight;
  v.z = z * c + y * s;
  return v;
}

export function cricketFrames(
  rest: T.BufferGeometry,
  garment: T.BufferGeometry,
) {
  const { position, zone } = rest.attributes;
  const v = new V(),
    moved = new V();
  const bodies = [rest, ...poses].map((_, index) => {
    const frame = sharedPanels(rest);
    frame.morphAttributes = {};
    frame.deleteAttribute("normal");
    if (!index) return frame;
    const pose = poses[index - 1],
      p = position.clone();
    const arms = [reach(-1, pose.right), reach(1, pose.left)];
    for (let i = 0; i < p.count; i++) {
      const { x, y } = v.fromBufferAttribute(position, i);
      const legs = zone.getZ(i) + zone.getW(i);
      const arm =
        (1 - legs) *
        smooth(Math.abs(x), 0.143, 0.187) *
        (1 - smooth(y, 1.44, 1.56));
      if (arm > 0.001) {
        arms[+(x > 0)](moved.copy(v), 1 - smooth(y, 1.115, 1.25));
        v.lerp(moved, arm);
      }
      const core = Math.max(arm, smooth(y, 0.78, 1.04));
      lean(v, pose, core);
      v.y -= pose.drop * (1 - core) * smooth(y, 0.06, 0.9);
      v.z +=
        legs *
        Math.sqrt(pose.drop) *
        0.56 *
        Math.sin(pi * T.MathUtils.clamp((y - 0.09) / 0.81, 0, 1));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    frame.setAttribute("position", p);
    return frame;
  });
  const clothes = poses.map((pose) => {
    const frame = sharedPanels(garment);
    const { position, gAttr } = garment.attributes,
      p = position.clone();
    for (let i = 0; i < p.count; i++) {
      if (gAttr.getX(i) !== 3) continue; // cap
      lean(v.fromBufferAttribute(position, i), pose);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    return frame.setAttribute("position", p);
  });
  return { bodies, clothes: [garment, ...clothes] };
}

// Contact points in the scan's frame, after bending about the hips.
const hands = poses.map((p) => lean(p.right.clone(), p));
const grips = poses.map((p) => lean(p.right.clone().lerp(p.left, 0.5), p));
const sweetSpot = grips[drive].clone().addScaledVector(poses[drive].axis, 0.53);
sweetSpot.z += 0.082;

function makeBat() {
  function piece(g: T.BufferGeometry, tint: number) {
    const c = new T.Color(tint),
      count = g.attributes.position.count;
    const colour = new T.BufferAttribute(new Float32Array(count * 3), 3);
    for (let i = 0; i < count; i++) colour.setXYZ(i, c.r, c.g, c.b);
    return g.setAttribute("color", colour);
  }
  return mergeGeometries([
    piece(new T.CylinderGeometry(0.019, 0.021, 0.32, 10), 0x23385b),
    piece(
      new T.BoxGeometry(0.113, 0.61, 0.056).translate(0, -0.445, 0),
      0xffda91,
    ),
    piece(
      new T.BoxGeometry(0.106, 0.16, 0.059).translate(0, -0.255, 0),
      0xc43824,
    ),
    piece(
      new T.BoxGeometry(0.11, 0.04, 0.061).translate(0, -0.37, 0),
      0x284a74,
    ),
  ]);
}

type Player = MorphWeights & { a: Agent; bat: boolean; running: boolean };
type Spawn = (
  x: number,
  z: number,
  yaw: number,
  bat: boolean,
  stadium: boolean,
) => Agent;
type Ground = (typeof cricketGrounds)[number];

function team(site: Ground, spawn: Spawn) {
  const stadium = site.cricket !== "maidan";
  const c = Math.cos(site.yaw),
    s = Math.sin(site.yaw);
  const at = (x: number, z: number) => ({
    x: site.x + c * x + s * z,
    z: site.z - s * x + c * z,
  });
  function add(x: number, z: number, bat = false) {
    const point = at(x, z);
    const a = spawn(
      point.x,
      point.z,
      site.yaw + Math.atan2(-x, -z),
      bat,
      stadium,
    );
    const p = {
      a,
      bat,
      running: false,
      morphTargetInfluences: Array(8).fill(0),
    };
    return p;
  }
  const crease = wicket - 0.65;
  const batters = [add(0.2, -crease, true), add(2.5, crease, true)];
  const bowler = add(-0.93, 18),
    keeper = add(0, -14);
  const fielders = [
    [-0.91, 0.35],
    [0.81, 0.58],
    [-0.56, 0.82],
    [0.96, -0.23],
    [-0.8, -0.57],
    ...(stadium
      ? [
          [0.5, -0.83],
          [-0.27, -0.96],
          [0.33, 0.94],
          [-0.83, 0.55],
        ]
      : []),
  ].map(([x, z], i) => {
    const radius = stadium ? (i < 5 ? 32 : 48) : 23;
    return { x: x * radius, z: z * radius, p: add(x * radius, z * radius) };
  });
  return {
    site,
    at,
    batters,
    bowler,
    keeper,
    fielders,
    crease,
    time: 0,
    number: 0,
  };
}

function pose(p: Player, key: number, weight = 1, next = key) {
  const w = p.morphTargetInfluences;
  w.fill(0);
  w[key] = weight;
  if (next !== key) w[next] = 1 - weight;
}

const delivery = 2.45,
  bounce = delivery + 0.56,
  hit = delivery + 0.79,
  pickup = hit + 2.1,
  send = pickup + 0.64,
  caught = send + 1.32,
  period = 11;
const arc = (t: number, duration: number) =>
  4.905 * duration * duration * t * (1 - t);

export function createCricket(scene: T.Scene, spawn: Spawn) {
  const games = cricketGrounds.map((s) => team(s, spawn));
  const capacity = Math.max(...games.map((g) => g.fielders.length + 4));
  // Only one ground can be in crowd range. Reuse the same kit across the city.
  const bats = new T.InstancedMesh(
    makeBat(),
    new T.MeshStandardMaterial({ vertexColors: true }),
    2,
  );
  const ball = new T.Mesh(
    new T.SphereGeometry(0.058, 12, 8),
    new T.MeshStandardMaterial({ color: 0xee251e }),
  );
  bats.name = "Cricket bats";
  ball.name = "Cricket ball";
  bats.frustumCulled = false;
  bats.castShadow = ball.castShadow = true;
  bats.visible = ball.visible = false;
  scene.add(bats, ball);
  const playing = new Map<Agent, Player>();
  const matrix = new T.Matrix4(),
    rot = new T.Quaternion(),
    grip = new V(),
    axis = new V();
  function bat(p: Player, body: T.Matrix4) {
    let swing = 0;
    if (p.running) {
      swing = 0.108 * Math.sin((p.a.phase * pi) / 4);
      grip.copy(marketGrip[0]);
      grip.y += swing * swing;
      grip.z += swing;
      axis.set(-0.18, -0.57, -0.8);
    } else {
      grip.setScalar(0);
      axis.setScalar(0);
      for (let i = guard; i <= finish; i++) {
        const weight = p.morphTargetInfluences[i],
          key = poses[i];
        if (!weight) continue;
        grip.addScaledVector(grips[i], weight);
        axis.addScaledVector(key.axis, weight);
      }
    }
    rot.setFromUnitVectors(down, axis.normalize());
    matrix.makeRotationFromQuaternion(rot).setPosition(grip).premultiply(body);
    bats.setMatrixAt(bats.count++, matrix);
    bats.visible = true;
    bats.instanceMatrix.needsUpdate = true;
    return swing;
  }
  function update(dt: number, pos: XZ) {
    playing.clear();
    bats.count = 0;
    bats.visible = ball.visible = false;
    const game = games.find(
      ({ site }) => Math.hypot(site.x - pos.x, site.z - pos.z) < 155,
    );
    if (!game) return;
    const { site, bowler, keeper, batters, at, fielders, crease } = game;
    const live = (p: Player) => p.a.mode === "idle" && !p.a.dead;
    const next = game.number + Number(game.time + dt >= period);
    const f = fielders[next % fielders.length];
    // Yield to the crowd simulation during a disturbance. The next delivery
    // waits until the participants have returned to their marks.
    if (!live(bowler) || !batters.every(live) || !live(f.p)) return;
    game.time += dt;
    if (game.time >= period) {
      game.time %= period;
      game.number++;
      batters.reverse();
    }
    const t = game.time;
    function place(p: Player, x: number, z: number, yaw: number, walk = false) {
      const a = p.a;
      if (!live(p)) return;
      const point = at(x, z);
      const dx = point.x - a.x,
        dz = point.z - a.z;
      // Move the return mark with the player. The crowd treats movement
      // relative to lx/lz as an external shove on the following frame.
      a.x = a.lx = point.x;
      a.z = a.lz = point.z;
      a.yaw = a.face = site.yaw + yaw;
      Object.assign(a.anchor!, point, { yaw: a.yaw });
      a.moving = p.running = walk;
      if (walk) {
        const moved = Math.hypot(dx, dz);
        stride(a, moved, moved / Math.max(0.001, dt));
        a.vx = dx / Math.max(0.001, dt);
        a.vz = dz / Math.max(0.001, dt);
      }
      a.pose = !walk ? POSE.talk : a.running ? POSE.run : POSE.walk;
      playing.set(a, p);
    }
    const run = smooth(t, 0, delivery - 0.12),
      follow = smooth(t, delivery + 0.22, hit);
    const retreat = smooth(t, caught + 0.32, period - 0.42);
    const bz = 18 - 8 * run - 2 * follow + 10 * retreat;
    const face = Math.atan2(f.x + 0.93, f.z - 8);
    const turn = smooth(t, hit, hit + 0.57);
    const angle =
      pi + Math.atan2(Math.sin(face - pi), Math.cos(face - pi)) * turn;
    const back = smooth(t, caught, caught + 0.38);
    const reset = Math.atan2(Math.sin(-angle), Math.cos(-angle));
    place(
      bowler,
      -0.93,
      bz,
      angle + reset * back + pi * smooth(t, period - 0.42, period),
      t < delivery - 0.31 ||
        (follow > 0 && follow < 1) ||
        (retreat > 0 && retreat < 1),
    );
    if (t < delivery)
      pose(bowler, wind, 1 - smooth(t, delivery - 0.2, delivery), release);
    else if (t < hit)
      pose(bowler, release, 1 - smooth(t, delivery, delivery + 0.28), ready);
    else
      pose(
        bowler,
        ready,
        0.35 +
          0.65 *
            smooth(t, send, caught) *
            (1 - smooth(t, caught, caught + 0.35)),
      );
    const cross = smooth(t, hit + 0.52, hit + 5.14);
    const running = cross > 0 && cross < 1;
    for (const [i, p] of batters.entries()) {
      const fraction = i ? 1 - cross : cross;
      const lane = (i ? 1 : -1) * 1.12 * Math.sin(pi * cross);
      const x = 0.2 + 2.3 * fraction + lane,
        z = crease * (2 * fraction - 1);
      place(
        p,
        x,
        z,
        pi * (i ? 1 - smooth(cross, 0.9, 1) : smooth(cross, 0.9, 1)),
        running,
      );
      if (i || running || cross === 1) pose(p, guard);
      else if (t < hit - 0.16)
        pose(p, guard, 1 - smooth(t, delivery - 0.05, hit - 0.16), lift);
      else if (t < hit) pose(p, lift, 1 - smooth(t, hit - 0.16, hit), drive);
      else pose(p, drive, 1 - smooth(t, hit, hit + 0.22), finish);
    }
    place(keeper, 0, -14, 0);
    pose(
      keeper,
      ready,
      0.93 -
        0.54 * smooth(t, hit, hit + 0.5) * (1 - smooth(t, period - 1, period)),
    );
    for (const man of fielders) {
      const chase =
        man === f
          ? smooth(t, hit + 0.25, pickup - 0.18) -
            smooth(t, send + 0.38, send + 2.65)
          : 0;
      const x = man.x * (1 - 0.21 * chase),
        z = man.z * (1 - 0.21 * chase);
      const bearing = Math.atan2(-x, -crease - z);
      const throwing = man === f && t > pickup - 0.3 && t < send + 0.38;
      const towardBall = Math.atan2(-x, -z),
        towardBowler = Math.atan2(-0.93 - x, 8 - z);
      const heading =
        man === f
          ? bearing +
            (towardBall - bearing) * smooth(t, hit, hit + 0.25) +
            (towardBowler - towardBall) *
              smooth(t, pickup - 0.38, pickup - 0.14) +
            (towardBall + pi - towardBowler) *
              smooth(t, send + 0.15, send + 0.38) +
            (bearing - towardBall - pi) * smooth(t, send + 2.65, send + 3.06)
          : bearing;
      place(man.p, x, z, heading, !throwing && chase > 0 && chase < 1);
      if (throwing) {
        if (t < pickup + 0.13)
          pose(man.p, ready, 1 - smooth(t, pickup - 0.16, pickup), scoop);
        else if (t < send - 0.17)
          pose(man.p, scoop, 1 - smooth(t, pickup + 0.13, send - 0.17), wind);
        else if (t < send)
          pose(man.p, wind, 1 - smooth(t, send - 0.17, send), release);
        else pose(man.p, release, 1 - smooth(t, send, send + 0.38), ready);
      } else
        pose(
          man.p,
          ready,
          0.48 +
            0.18 * Math.sin(2.4 * t + man.p.a.gesture) +
            0.29 *
              smooth(t, delivery - 0.5, hit) *
              (1 - smooth(t, hit, hit + 0.6)),
        );
    }
    // Use the pose and position at each instant of contact. The bowler
    // follows through and both batters move while the ball is in flight.
    ball.visible =
      t >= delivery - 0.23 &&
      t <= caught &&
      Math.hypot(pos.x - site.x, pos.z - site.z) < 92;
    if (!ball.visible) return;
    const point = (x: number, y: number, z: number) => {
      const q = at(x, z);
      return new V(q.x, bowler.a.y + y, q.z);
    };
    function contact(
      p: Player,
      local: T.Vector3,
      x: number,
      z: number,
      yaw: number,
    ) {
      const { scale, girth } = p.a;
      return local
        .clone()
        .multiplyScalar(scale)
        .multiply(new V(girth, 1, girth))
        .applyAxisAngle(T.Object3D.DEFAULT_UP, site.yaw + yaw)
        .add(point(x, 0.006, z));
    }
    function flight(
      start: T.Vector3,
      end: T.Vector3,
      from: number,
      to: number,
    ) {
      const u = (t - from) / (to - from);
      ball.position.lerpVectors(start, end, u);
      ball.position.y += arc(u, to - from);
    }
    if (t < delivery) {
      ball.position
        .copy(contact(bowler, hands[wind], -0.93, bz, pi))
        .lerp(
          contact(bowler, hands[release], -0.93, bz, pi),
          smooth(t, delivery - 0.2, delivery),
        );
      return;
    }
    const pitch = point(-0.14, 0.098, -4.42);
    const strike = contact(batters[0], sweetSpot, 0.2, -crease, 0);
    const fx = f.x * 0.79,
      fz = f.z * 0.79,
      throwYaw = Math.atan2(-0.93 - fx, 8 - fz);
    const fieldHand = (key: number) =>
      contact(f.p, hands[key], fx, fz, throwYaw);
    if (t < bounce)
      flight(
        contact(bowler, hands[release], -0.93, 10, pi),
        pitch,
        delivery,
        bounce,
      );
    else if (t < hit) flight(pitch, strike, bounce, hit);
    else if (t < pickup) flight(strike, fieldHand(scoop), hit, pickup);
    else if (t < send) {
      ball.position
        .copy(fieldHand(scoop))
        .lerp(fieldHand(wind), smooth(t, pickup + 0.13, send - 0.17))
        .lerp(fieldHand(release), smooth(t, send - 0.17, send));
    } else
      flight(
        fieldHand(release),
        contact(bowler, hands[ready], -0.93, 8, face),
        send,
        caught,
      );
  }
  return { update, playing, bat, capacity };
}
