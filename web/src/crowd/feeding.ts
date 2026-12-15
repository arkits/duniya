import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sharedPanels } from "./detail.ts";
import type { MorphWeights, Resident } from "../types/crowd.ts";

export interface Feeder extends Resident {
  feed: {
    /** Seconds into the scoop, throw and rest. */
    time: number;
    /** Seconds since the last handful left the hand. */
    age: number;
    /** Handfuls thrown, which varies where they land. */
    shot: number;
    start: T.Vector3;
    end: T.Vector3;
  };
}

const V = T.Vector3,
  smooth = T.MathUtils.smoothstep;
const pocket = new V(0.15, 1.11, 0.385);
const release = new V(-0.24, 1.22, 0.592);
const targets = [new V(0.09, 1.216, 0.41), new V(-0.29, 0.947, 0.29), release];

// Solve the elbow on the circle shared by the upper arm and forearm.
// Bias the bend down and out so the wrist can reach across to the paper bag.
export function reach(side: number, target: T.Vector3) {
  const shoulder = new V(side * 0.186, 1.514, 0);
  const elbow = new V(side * 0.22, 1.19, 0.018);
  const hand = new V(side * 0.244, 0.871, 0.175);
  const axis = target.clone().sub(shoulder);
  const d = axis.length();
  axis.normalize();
  const upper = shoulder.distanceTo(elbow),
    lower = elbow.distanceTo(hand);
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const joint = new V(side * 0.53, -1, -0.55)
    .projectOnPlane(axis)
    .setLength(Math.sqrt(Math.max(0, upper * upper - along * along)))
    .addScaledVector(axis, along)
    .add(shoulder);
  const bone = (a: T.Vector3, b: T.Vector3, c: T.Vector3, d: T.Vector3) =>
    new T.Quaternion().setFromUnitVectors(
      b.clone().sub(a).normalize(),
      d.clone().sub(c).normalize(),
    );
  const arm = bone(shoulder, elbow, shoulder, joint);
  const wrist = bone(elbow, hand, joint, target);
  const p = new V();
  return (v: T.Vector3, weight: number) => {
    p.copy(v).sub(elbow).applyQuaternion(wrist).add(joint);
    return v.sub(shoulder).applyQuaternion(arm).add(shoulder).lerp(p, weight);
  };
}

// The same three poses share the scan's UVs and topology. The left hand
// holds the packet steady through the scoop, backswing and release.
export function feedingFrames(rest: T.BufferGeometry) {
  const { position, zone } = rest.attributes;
  const left = reach(1, pocket);
  const v = new V(),
    moved = new V();
  return targets.map((target) => {
    const frame = sharedPanels(rest);
    frame.morphAttributes = {};
    const right = reach(-1, target),
      p = position.clone();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(position, i);
      const weight =
        (1 - zone.getZ(i) - zone.getW(i)) *
        smooth(Math.abs(v.x), 0.143, 0.187) *
        (1 - smooth(v.y, 1.44, 1.56));
      if (weight < 0.001) continue;
      const bend = v.y < 0.97 ? 1 : zone.getY(i);
      const point = (v.x < 0 ? right : left)(moved.copy(v), bend);
      v.lerp(point, weight);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    frame.setAttribute("position", p);
    frame.deleteAttribute("normal");
    return frame;
  });
}

function packet() {
  const pieces: T.BufferGeometry[] = [];
  function part(geo: T.BufferGeometry, tint: number) {
    const c = new T.Color(tint),
      rgb: number[] = [];
    for (let i = 0; i < geo.attributes.position.count; i++)
      rgb.push(c.r, c.g, c.b);
    geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    pieces.push(geo.index ? geo.toNonIndexed() : geo);
  }
  // Open folded paper with a printed stripe and grain just below the rim.
  const sleeve = new T.CylinderGeometry(0.096, 0.062, 0.216, 6, 1, true);
  const p = sleeve.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(i, p.getY(i) + 0.019 * Math.sin(35 * p.getX(i)));
  sleeve.scale(0.87, 1, 1.18);
  part(sleeve, 0xbe8749);
  part(
    new T.CylinderGeometry(0.085, 0.081, 0.036, 6, 1, true)
      .scale(0.88, 1, 1.19)
      .translate(0, 0.012, 0),
    0x963e26,
  );
  part(
    new T.CylinderGeometry(0.09, 0.054, 0.008, 6)
      .scale(0.87, 1, 1.18)
      .translate(0, 0.081, 0),
    0x744322,
  );
  for (let i = 0; i < 23; i++) {
    const a = i * 2.4,
      r = 0.013 * Math.sqrt(i);
    part(
      new T.IcosahedronGeometry(0.011).translate(
        Math.cos(a) * r,
        0.087 + 0.003 * Math.sin(i),
        Math.sin(a) * r,
      ),
      i % 2 ? 0xd29a45 : 0xf6cf79,
    );
  }
  return mergeGeometries(pieces);
}

export function feedingProps(scene: T.Object3D, feeders: Feeder[]) {
  const count = feeders.length;
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const bags = new T.InstancedMesh(packet(), material, count);
  bags.name = "Birdseed packets";
  const grains = 32;
  const seeds = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial(),
    grains * count,
  );
  seeds.name = "Scattered grain";
  for (let i = 0; i < seeds.count; i++)
    seeds.setColorAt(i, new T.Color([0xe6ad57, 0xf4d388, 0xb67a34][i % 3]));
  for (const mesh of [bags, seeds]) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  bags.castShadow = true;
  const local = new T.Matrix4(),
    point = new V();
  const grip = pocket.clone().add(new V(-0.044, 0.012, 0.017));
  const weights: MorphWeights = { morphTargetInfluences: [0, 0] };
  // One ballistic arc per kernel, with a short bounce on the paving.
  function scatter(a: Feeder, age: number) {
    const { start, end } = a.feed;
    for (let j = 0; j < grains; j++) {
      const angle = j * 2.4 + a.gesture;
      const t = age - j * 0.002;
      if (t < 0) continue;
      const flight = 0.56 + 0.057 * Math.sin(angle * 3);
      const radius = 0.118 * Math.sqrt(j);
      const bounce = Math.max(0, t - flight);
      const u = Math.min(1, t / flight);
      const span = (u + 0.11 * Math.min(1, bounce / 0.14)) * radius;
      point.lerpVectors(start, end, u);
      point.x += Math.sin(angle) * span;
      point.z += Math.cos(angle) * span;
      point.y +=
        4.905 *
        (flight * flight * u * (1 - u) + bounce * Math.max(0, 0.154 - bounce));
      const s =
        (0.013 + 0.0025 * Math.sin(j)) *
        (1 - smooth(t, 2.6 + j * 0.036, 3.9 + j * 0.036));
      if (s <= 0) continue;
      local.makeScale(1.17 * s, 0.78 * s, s).setPosition(point);
      seeds.setMatrixAt(seeds.count++, local);
    }
  }
  return {
    reset(dt: number) {
      bags.count = seeds.count = 0;
      // Once released, a handful lands even if its owner turns away
      // or moves out of the camera frustum during the throw.
      for (const a of feeders) {
        const food = a.feed;
        if (food.age >= 5.1) continue;
        const previous = food.age;
        food.age += dt;
        if (previous < 0.54 && food.age >= 0.54)
          a.site.feedPigeons?.(food.end.x, food.end.z);
        scatter(a, food.age);
      }
    },
    pose(
      a: Feeder,
      matrix: T.Matrix4,
      mesh: T.InstancedMesh,
      i: number,
      dt: number,
    ) {
      const food = a.feed;
      const previous = food.time;
      const t = (food.time = (previous + Math.min(0.1, dt)) % 5.7);
      const up = smooth(t, 0.68, 1.01);
      const back = smooth(t, 1.24, 1.97);
      weights.morphTargetInfluences[0] =
        smooth(t, 0.13, 0.68) * (1 - up) + back * (1 - smooth(t, 3.76, 4.72));
      weights.morphTargetInfluences[1] = up * (1 - back);
      // It only reads the weights, though its type asks for a whole mesh.
      mesh.setMorphAt(i, weights as T.Mesh);
      bags.setMatrixAt(
        bags.count++,
        local.makeTranslation(grip).premultiply(matrix),
      );
      if (t >= 1 && previous < 1) {
        const shot = food.shot++;
        food.start.copy(release).applyMatrix4(matrix);
        food.end
          .set(
            -0.18 + 0.18 * Math.sin(shot * 2.4),
            0,
            2.7 + 0.36 * Math.sin(shot * 1.73),
          )
          .applyMatrix4(matrix);
        food.end.y = a.y + 0.011;
        food.age = t - 1;
        scatter(a, food.age);
      }
    },
    flush() {
      for (const mesh of [bags, seeds]) {
        mesh.visible = mesh.count > 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
