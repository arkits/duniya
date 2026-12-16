import * as T from "three";
import { sharedPanels } from "./detail.ts";
import type { MorphWeights, Resident, Site } from "../types/crowd.ts";
import type { XZ } from "../types/vehicles.ts";

type Child = Omit<Resident, "gesture" | "site">;
type Player = Child & {
  /** Weights of the last three footballFrames, and how closely they watch the ball. */
  kick: MorphWeights & { attention: number };
};

const V = T.Vector3,
  smooth = T.MathUtils.smoothstep;
const radius = 0.112;
const passPeriod = (n: number) => 1.76 + 0.16 * Math.sin(n * 2.29);
const travelAt = (t: number) => t * (1.32 - 0.32 * t);

// Right-footed pass. Swing the thigh about the hip and the shin about
// the moving knee. Leave the opposite sole planted through the follow-through.
export function footballFrames(rest: T.BufferGeometry) {
  const { position, zone } = rest.attributes;
  const v = new V();
  function frame(thigh: number, shin: number, lean: number, spread: number) {
    const g = sharedPanels(rest);
    const p = position.clone();
    const kneeY = 0.924 - 0.435 * Math.cos(thigh),
      kneeZ = 0.435 * Math.sin(thigh);
    for (let i = 0; i < p.count; i++) {
      const { x, y, z } = v.fromBufferAttribute(position, i);
      const leg = zone.getZ(i) + zone.getW(i);
      const right = leg * smooth(-x, 0, 0.045) * (1 - smooth(y, 0.83, 1.015));
      if (right > 0) {
        const lower = 1 - smooth(y, 0.412, 0.57);
        const angle = thigh + (shin - thigh) * lower;
        const dy = y - 0.489;
        v.y += right * (kneeY + dy * Math.cos(angle) + z * Math.sin(angle) - y);
        v.z += right * (kneeZ - dy * Math.sin(angle) + z * Math.cos(angle) - z);
      }
      // Transfer weight to the left hip, with the arms out for balance.
      const core = smooth(y, 0.48, 0.94);
      const arm =
        (1 - leg) * smooth(Math.abs(x), 0.14, 0.2) * (1 - smooth(y, 1.4, 1.55));
      const side = Math.sign(x);
      const reach = arm * (1.5 - y);
      v.x += 0.06 * core + side * reach * spread;
      v.y += reach * spread * spread * 0.58;
      v.z += side * reach * thigh * 0.48;
      const pitch = lean * core;
      const dy = v.y - 0.91;
      v.y = 0.91 + dy * Math.cos(pitch) - v.z * Math.sin(pitch);
      v.z = v.z * Math.cos(pitch) + dy * Math.sin(pitch);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.setAttribute("position", p);
    g.deleteAttribute("normal");
    g.morphAttributes = {};
    return g;
  }
  return [
    frame(0.13, -0.13, 0.17, 0.18),
    frame(-0.14, -0.98, 0.26, 0.52),
    frame(0.39, 0.14, 0.15, 0.46),
    frame(0.83, 0.57, 0.04, 0.69),
  ];
}

// Truncate an icosahedron. Each original face gives a hexagonal leather
// panel, each vertex a dark pentagon. Inset the stitched edges slightly.
function footballGeometry() {
  const ico = new T.IcosahedronGeometry(1);
  const p = ico.attributes.position,
    faces: T.Vector3[][] = [],
    // Directed edges of the pentagon around each original vertex.
    corners = new Map<string, [from: T.Vector3, to: T.Vector3][]>();
  for (let i = 0; i < p.count; i += 3) {
    const triangle = [0, 1, 2].map((j) =>
      new V().fromBufferAttribute(p, i + j),
    );
    const face: T.Vector3[] = [];
    for (let j = 0; j < 3; j++) {
      const a = triangle[j],
        b = triangle[(j + 1) % 3];
      const left = a
          .clone()
          .lerp(b, 1 / 3)
          .normalize(),
        right = b
          .clone()
          .lerp(a, 1 / 3)
          .normalize();
      face.push(left, right);
      const key = a.toArray().join(",");
      let edges = corners.get(key);
      if (!edges) corners.set(key, (edges = []));
      edges.push([
        left,
        a
          .clone()
          .lerp(triangle[(j + 2) % 3], 1 / 3)
          .normalize(),
      ]);
    }
    faces.push(face);
  }
  const positions: number[] = [],
    colors: number[] = [],
    colour = new T.Color();
  function panel(points: T.Vector3[], tint: number) {
    const center = points.reduce((v, q) => v.add(q), new V()).normalize();
    colour.set(tint);
    function push(q: T.Vector3, shade: number) {
      positions.push(q.x * radius, q.y * radius, q.z * radius);
      colors.push(colour.r * shade, colour.g * shade, colour.b * shade);
    }
    const rim = points.map((q) => q.clone().multiplyScalar(0.947));
    const inner = points.map((q) => q.clone().lerp(center, 0.06).normalize());
    for (let j = 0; j < points.length; j++) {
      const k = (j + 1) % points.length;
      push(center, 1);
      push(inner[j], 0.95);
      push(inner[k], 0.95);
      push(inner[j], 0.85);
      push(rim[j], 0.13);
      push(rim[k], 0.13);
      push(inner[j], 0.85);
      push(rim[k], 0.13);
      push(inner[k], 0.85);
    }
  }
  for (const face of faces) panel(face, 0xfff1ce);
  for (const edges of corners.values()) {
    const ring = [edges[0][1]];
    while (ring.length < 5) {
      const last = ring[ring.length - 1];
      const next = edges.find(([from]) => from.distanceToSquared(last) < 1e-8);
      if (!next) throw new Error("Football panel does not close");
      ring.push(next[1]);
    }
    panel(ring, 0x162336);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function footTarget(a: Child) {
  const forward = 0.42 * a.scale + radius;
  const across = -0.14 * a.scale * a.girth;
  return new V(
    a.x + Math.sin(a.yaw) * forward + Math.cos(a.yaw) * across,
    0,
    a.z + Math.cos(a.yaw) * forward - Math.sin(a.yaw) * across,
  );
}

function ready(a: Child) {
  return (
    a.mode === "idle" &&
    Math.hypot(a.x - a.anchor.x, a.z - a.anchor.z) < 0.23 &&
    Math.cos(a.yaw - a.anchor.yaw) > 0.97
  );
}

// Each pass starts at the striking toe. The receiver cushions the ball,
// winds up, then sends it back. Both poses use the ball's clock.
function pose(
  a: Player,
  back: number,
  meet: number,
  through: number,
  attention: number,
) {
  const k = a.kick;
  k.morphTargetInfluences[0] = back;
  k.morphTargetInfluences[1] = meet;
  k.morphTargetInfluences[2] = through;
  k.attention = attention;
}

function join(child: Child): Player {
  return Object.assign(child, {
    kick: { morphTargetInfluences: [0, 0, 0], attention: 0 },
  });
}

/**
 * One ball per pair of children. The returned update() also writes each
 * ball's contact shadow into the start of `shadows`, and returns how many.
 */
export function beachFootball(
  scene: T.Object3D,
  site: Site,
  pairs: [Child, Child][],
) {
  const balls = new T.InstancedMesh(
    footballGeometry(),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
    }),
    pairs.length,
  );
  balls.name = "Beach footballs";
  balls.count = 0;
  balls.castShadow = balls.receiveShadow = true;
  balls.instanceMatrix.setUsage(T.DynamicDrawUsage);
  balls.frustumCulled = false;
  balls.userData.always = true;
  scene.add(balls);
  const games = pairs.map((pair, index) => {
    const a = join(pair[0]),
      b = join(pair[1]);
    const start = footTarget(a),
      end = footTarget(b);
    const axis = new V(end.z - start.z, 0, start.x - end.x).normalize();
    const time = 1.29 - index * 0.39;
    return {
      a,
      b,
      start,
      end,
      axis,
      time,
      direction: 1,
      pass: index,
      spin: 0,
      previous: time,
    };
  });
  const point = new V(),
    scale = new V(),
    matrix = new T.Matrix4();
  return function update(dt: number, pos: XZ, shadows: T.InstancedMesh) {
    let count = 0;
    balls.count = 0;
    for (const game of games) {
      if ((game.a.x - pos.x) ** 2 + (game.a.z - pos.z) ** 2 > 104 ** 2)
        continue;
      const canPass = ready(game.a) && ready(game.b);
      const period = passPeriod(game.pass);
      if (canPass || game.time < 1.08) game.time += Math.min(0.1, dt);
      if (game.time >= period) {
        [game.a, game.b] = [game.b, game.a];
        [game.start, game.end] = [game.end, game.start];
        game.time -= period;
        game.pass++;
        game.direction *= -1;
        game.previous = 0;
      }
      const { a, b, start, end, time: t, pass } = game;
      const flight = 0.95 + 0.1 * Math.sin(pass * 1.73);
      const until = passPeriod(pass) - t;
      const u = Math.min(1, t / flight);
      const travel = travelAt(u);
      point.lerpVectors(start, end, travel);
      const y = site.height(point.x, point.z);
      const first = 0.43 + 0.1 * Math.sin(pass * 2.63);
      let bounce = 0,
        begin = 0;
      for (const duration of [first, first * 0.48, first * 0.23]) {
        if (game.previous < begin + duration && t >= begin + duration)
          site.splash?.(point.x, point.z, duration * 1.8);
        if (t <= begin + duration) {
          bounce = 4.905 * (t - begin) * (begin + duration - t);
          break;
        }
        begin += duration;
      }
      const follow = smooth(t, 0, 0.14);
      pose(a, 0, 1 - follow, follow * (1 - smooth(t, 0.14, 0.62)), 1 - u);
      const trap = smooth(t, flight - 0.29, flight);
      const pull = smooth(until, 0.19, 0.49);
      const strike = 1 - smooth(until, 0, 0.19);
      pose(b, (1 - pull) * (1 - strike), trap * pull + strike, 0, u);
      // Roll through the final metres, retaining spin between bounces.
      const lastU = Math.min(1, game.previous / flight);
      const distance = (travel - travelAt(lastU)) * start.distanceTo(end);
      game.spin += (game.direction * distance) / radius;
      game.previous = t;
      matrix.makeRotationAxis(game.axis, game.spin);
      const floor = site.waterLevel?.(point.x, point.z) ?? -Infinity;
      point.y = Math.max(y + radius + bounce, floor + radius * 0.48);
      balls.setMatrixAt(balls.count++, matrix.setPosition(point));
      matrix
        .makeRotationX(-Math.PI / 2)
        .scale(scale.setScalar(0.39 + bounce * 0.5));
      shadows.setMatrixAt(
        count++,
        matrix.setPosition(point.x, y + 0.014, point.z),
      );
    }
    balls.visible = balls.count > 0;
    if (balls.visible) balls.instanceMatrix.needsUpdate = true;
    return count;
  };
}
