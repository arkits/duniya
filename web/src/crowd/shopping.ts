import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { patchShader } from "../render/patch-shader.ts";
import type { Agent } from "../types/crowd.ts";

const dyes = [0x335c53, 0x963f2f, 0x354b67, 0x96601e];
const bags = new Map<number, T.BufferGeometry>();
const canvas = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.91,
  side: T.DoubleSide,
});
const V = T.Vector3;

// The opening is pinched at the handles. The rounded gusset spreads out
// around the contents, and the fabric bunches again at the bottom seam.
// With black trim, the instanced batch adds the dye in the vertex shader.
// Keep each vertex's share of the dye separate from the canvas and fruit.
function marketBag(dye: number) {
  const weights: number[] = [];
  if (bags.has(dye)) return bags.get(dye);
  const parts = [];
  function part(g: T.BufferGeometry, colour: number) {
    const c = new T.Color(colour);
    const rgb = [];
    for (let i = 0; i < g.attributes.position.count; i++) {
      rgb.push(c.r, c.g, c.b);
      if (!dye) weights.push(colour === dye ? 1 : 0);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    parts.push(g);
  }
  const cream = 0xe6d4a8;
  const rows = [
    [0.15, 0.064, 0.148, cream],
    [0.17, 0.071, 0.152, dye],
    [0.185, 0.072, 0.154, cream],
    [0.34, 0.092, 0.169, cream],
    [0.342, 0.092, 0.169, dye],
    [0.354, 0.092, 0.17, dye],
    [0.356, 0.092, 0.17, cream],
    [0.378, 0.092, 0.17, cream],
    [0.38, 0.092, 0.17, dye],
    [0.44, 0.088, 0.166, dye],
    [0.467, 0.072, 0.154, dye],
    [0.473, 0.001, 0.001, 0x51412e],
  ];
  const panels = 24;
  const bag = new T.CylinderGeometry(1, 1, 1, panels, rows.length - 1, true);
  const { position } = bag.attributes;
  const rgb = [];
  const round = (n: number) => Math.sign(n) * Math.sqrt(Math.abs(n));
  for (const [j, [drop, w, d, c]] of rows.entries()) {
    for (let i = 0; i <= panels; i++) {
      const a = (i * Math.PI * 2) / panels;
      const ripple = Math.sin(a * 7 + j * 0.31) * 0.006;
      const light =
        (0.88 + ripple * 19) * (1 - 0.24 * (j / (rows.length - 1)) ** 4);
      const stripe = i % 6 === 1 || i % 6 === 5;
      if (!dye) weights.push(light * (c === dye ? 1 : stripe ? 0.47 : 0));
      const colour = new T.Color(c)
        .lerp(new T.Color(dye), stripe ? 0.47 : 0)
        .multiplyScalar(light);
      rgb.push(colour.r, colour.g, colour.b);
      position.setXYZ(
        j * (panels + 1) + i,
        round(Math.sin(a)) * (w + ripple),
        -drop - 0.015 * Math.cos(2 * a) * (1 - j / (rows.length - 1)),
        round(Math.cos(a)) * d,
      );
    }
  }
  bag.computeVertexNormals();
  bag.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  parts.push(bag);
  for (const side of [-1, 1]) {
    const handle = new T.CatmullRomCurve3([
      new V(side * 0.068, -0.19, -0.09),
      new V(side * 0.054, -0.083, -0.081),
      new V(side * 0.009, 0, -0.031),
      new V(side * 0.009, 0, 0.031),
      new V(side * 0.054, -0.083, 0.081),
      new V(side * 0.068, -0.19, 0.09),
    ]);
    part(new T.TubeGeometry(handle, 18, 0.009, 5), dye);
  }
  // Dark interior below the lip and produce peeking over the opening.
  part(
    new T.CylinderGeometry(0.071, 0.071, 0.015, 12)
      .scale(1, 1, 2)
      .translate(0, -0.18, 0),
    0x463629,
  );
  for (const [z, c] of [
    [-0.086, 0xb76a23],
    [0, 0x8b9439],
    [0.084, 0x9a4025],
  ])
    part(new T.SphereGeometry(0.053, 8, 5).translate(0, -0.166, z), c);
  const geometry = mergeGeometries(parts);
  if (!dye)
    geometry.setAttribute(
      "dyeWeight",
      new T.Float32BufferAttribute(weights, 1),
    );
  bags.set(dye, geometry);
  return geometry;
}

// Shared with the scan shader. Positions are in the two scans' local
// metres before height, girth, heading and lean are applied.
export const marketGrip = [
  new V(-0.348, 0.87, 0.087),
  new V(-0.328, 0.815, 0.087),
];

export function crowdBags(scene: T.Scene, count: number) {
  if (!count) return null;
  const cloth = canvas.clone();
  cloth.onBeforeCompile = (shader) => {
    shader.vertexShader = patchShader(
      shader.vertexShader,
      ["#include <common>", "#include <common>\nattribute float dyeWeight;"],
      ["#include <color_vertex>", "vColor.rgb=color+dyeWeight*instanceColor;"],
    );
  };
  const mesh = new T.InstancedMesh(marketBag(0), cloth, count);
  const colours = dyes.map((dye) => new T.Color(dye));
  mesh.setColorAt(0, colours[0]);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.name = "Resident market bags";
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  const local = new T.Matrix4();
  return {
    reset() {
      mesh.count = 0;
    },
    carry(a: Agent, matrix: T.Matrix4, walking: boolean, dt: number) {
      // The load trails the wrist on each step and settles during a chat.
      const phase = (a.phase * Math.PI) / 4;
      a.carry = T.MathUtils.damp(a.carry ?? 0, walking ? 1 : 0, 6, dt);
      const swing = a.carry * 0.108 * Math.sin(phase);
      const grip = marketGrip[a.model];
      local.makeRotationX(-0.245 * a.carry * Math.sin(phase - 1.14));
      local.setPosition(grip.x, grip.y + swing * swing, grip.z + swing);
      mesh.setColorAt(
        mesh.count,
        colours[Math.floor(a.bodySeed * colours.length)],
      );
      mesh.setMatrixAt(mesh.count++, local.premultiply(matrix));
      return swing;
    },
    flush() {
      if (mesh.count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }
    },
  };
}

export function shoppingBag(root: T.Group, id: number) {
  const side = id % 2 ? -1 : 1;
  const name = side === 1 ? "Left" : "Right";
  const arm = root.getObjectByName(name + "Arm")!;
  const hand = root.getObjectByName(name + "HandMiddle1")!;
  const dye = dyes[(id >> 1) % dyes.length];
  const bag = new T.Mesh(marketBag(dye), canvas);
  bag.name = "Market shopping";
  bag.castShadow = bag.receiveShadow = true;
  root.add(bag);

  const base = arm.quaternion.clone(),
    rotation = new T.Quaternion();
  const local = new T.Matrix4(),
    inverse = new T.Matrix4();
  const grip = new V(),
    start = new V(),
    shoulder = new V(),
    target = new V();
  let swing = 0,
    velocity = 0,
    lastZ: number;
  return {
    bag,
    // Remove the load correction before sampling the next mixer pose.
    restore() {
      arm.quaternion.copy(base);
    },
    update(dt: number) {
      base.copy(arm.quaternion);
      hand.updateWorldMatrix(true, false);
      inverse.copy(root.matrixWorld).invert();
      const inRoot = local.multiplyMatrices(inverse, arm.parent!.matrixWorld);
      grip
        .set(0, 0.028, 0.022)
        .applyMatrix4(hand.matrixWorld)
        .applyMatrix4(inverse);
      // Reduce the forward swing of the loaded arm and keep the shopper's
      // knuckles clear of the thigh. Rotate at the shoulder, preserving
      // the elbow bend and the hand's grip from the walking clip.
      shoulder.copy(arm.position).applyMatrix4(inRoot);
      start.copy(grip).sub(shoulder);
      const length = start.length();
      const x = side * 0.338 - shoulder.x,
        z = 0.085 + start.z * 0.39;
      target.set(
        x,
        -Math.sqrt(Math.max(0.01, length * length - x * x - z * z)),
        z,
      );
      grip.add(target).sub(start);
      inRoot.invert();
      rotation.setFromUnitVectors(
        start.transformDirection(inRoot),
        target.transformDirection(inRoot),
      );
      arm.quaternion.premultiply(rotation);
      // Match the lateral displacement applied to the hand in BODY_FIT.
      const [mass, shoulders, hips, belly] = root.userData.build;
      grip.x +=
        side *
        0.239 *
        (0.191 * mass + 0.105 * Math.max(hips, belly) + 0.038 * shoulders);
      bag.position.copy(grip);
      // A damped pendulum lags behind the moving grip, then settles when
      // the shopper stops. Substep to keep it stable on slower devices.
      if (lastZ != null) swing += (grip.z - lastZ) / 0.34;
      lastZ = grip.z;
      const duration = Math.min(dt, 0.1);
      const steps = Math.ceil(duration * 90);
      for (let i = 0; i < steps; i++) {
        const h = duration / steps;
        velocity -= (29 * Math.sin(swing) + 5 * velocity) * h;
        swing += velocity * h;
      }
      bag.rotation.set(
        0.42 * Math.tanh(swing / 0.42),
        side * 0.1,
        side * 0.075,
        "YXZ",
      );
    },
  };
}
