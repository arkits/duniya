// The lash of the whip: a chain of points hung from the handle. It drags on
// the ground behind the hand, and at a blow it uncurls towards the target
// from the handle outwards, so that the end arrives last and cracks.
import * as T from "three";
import type { Blow } from "./fight-pose.ts";

const LENGTH = 2.6, // m
  COUNT = 24, // points
  LINK = LENGTH / (COUNT - 1),
  FINE = 3, // rings drawn per link
  RINGS = (COUNT - 1) * FINE + 1,
  SIDES = 5,
  GRAVITY = 14,
  STEP = 1 / 120; // s
const thick = (i: number) => 0.0105 * (1 - (0.7 * i) / (COUNT - 1));

/** The blow under way: where it is aimed, and how far through it is, 0..1. */
export interface Lashing {
  blow: Blow;
  t: number;
  target: T.Vector3;
}

export function createLash(
  ground: (x: number, z: number, feet: number) => number,
) {
  const points = Array.from({ length: COUNT }, () => new T.Vector3()),
    before = points.map((p) => p.clone());
  const geometry = new T.BufferGeometry(),
    position = new T.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3),
    normal = position.clone();
  position.setUsage(T.DynamicDrawUsage);
  normal.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("position", position);
  geometry.setAttribute("normal", normal);
  const faces: number[] = [];
  for (let i = 0; i < RINGS - 1; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = i * SIDES + k,
        b = i * SIDES + ((k + 1) % SIDES);
      faces.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
    }
  geometry.setIndex(faces);
  const mesh = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ color: 0x4a2415, roughness: 0.62 }),
  );
  mesh.name = "Lash";
  mesh.castShadow = true;
  mesh.frustumCulled = false; // the bounds would lag behind it
  let hung = false,
    left = 0;
  const along = new T.Vector3(),
    goal = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3(),
    out = new T.Vector3(),
    gap = new T.Vector3();
  const Y = new T.Vector3(0, 1, 0),
    X = new T.Vector3(1, 0, 0);
  /** `tip` is the end of the handle, `way` where it points. */
  function step(tip: T.Vector3, way: T.Vector3, lashing: Lashing | null) {
    for (const [i, p] of points.entries()) {
      if (!i) continue;
      gap.subVectors(p, before[i]).multiplyScalar(0.972);
      before[i].copy(p);
      p.add(gap);
      p.y -= GRAVITY * STEP * STEP;
    }
    if (lashing) {
      const { blow, t, target } = lashing,
        k = blow.strike / blow.time;
      // The bend runs along the lash and reaches the end at the strike.
      const front = ((t - 0.45 * k) / (0.55 * k)) * COUNT,
        fade = 1 - T.MathUtils.smoothstep(t, k, k + 0.12);
      if (front > 0 && fade > 0) {
        along.subVectors(target, tip);
        const far = Math.min(LENGTH * 0.97, along.length());
        along.normalize();
        for (let i = 1; i < Math.min(COUNT, front); i++) {
          const s = i / (COUNT - 1);
          goal
            .copy(tip)
            .addScaledVector(along, s * far)
            // An arch that is flat by the time it cracks.
            .addScaledVector(
              Y,
              0.5 * Math.sin(Math.PI * s) * Math.max(0, 1 - front / COUNT),
            );
          points[i].lerp(goal, 0.34 * fade);
        }
      }
    }
    // Leather bends, but not at a corner.
    for (let i = 2; i < COUNT - 1; i++) {
      goal.addVectors(points[i - 1], points[i + 1]).multiplyScalar(0.5);
      points[i].lerp(goal, 0.3);
    }
    for (let pass = 0; pass < 14; pass++) {
      points[0].copy(tip);
      // It leaves the handle the way the handle points.
      points[1].lerp(goal.copy(tip).addScaledVector(way, LINK), 0.5);
      for (let i = 1; i < COUNT; i++) {
        gap.subVectors(points[i], points[i - 1]);
        const d = gap.length() || 1e-6,
          pull = (d - LINK) / d;
        // The hand does not give.
        if (i > 1) points[i - 1].addScaledVector(gap, 0.5 * pull);
        points[i].addScaledVector(gap, i > 1 ? -0.5 * pull : -pull);
      }
    }
  }
  const curve = new T.CatmullRomCurve3(points),
    place = new T.Vector3();
  function draw() {
    side.copy(X);
    for (let i = 0; i < RINGS; i++) {
      const u = i / (RINGS - 1);
      curve.getPoint(u, place);
      curve.getTangent(u, along);
      // Carry the frame along, so the tube never twists shut.
      side.addScaledVector(along, -side.dot(along));
      if (side.lengthSq() < 1e-6) side.crossVectors(along, Y);
      side.normalize();
      up.crossVectors(along, side);
      for (let k = 0; k < SIDES; k++) {
        const a = (2 * Math.PI * k) / SIDES;
        out
          .copy(side)
          .multiplyScalar(Math.cos(a))
          .addScaledVector(up, Math.sin(a));
        const j = i * SIDES + k;
        normal.setXYZ(j, out.x, out.y, out.z);
        out.multiplyScalar(thick(i / FINE)).add(place);
        position.setXYZ(j, out.x, out.y, out.z);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
  return {
    mesh,
    points,
    /** Let it fall afresh from wherever the handle is next. */
    drop() {
      hung = false;
    },
    update(
      dt: number,
      tip: T.Vector3,
      way: T.Vector3,
      lashing: Lashing | null = null,
    ) {
      // In hand for the first time, or carried off somewhere at once.
      if (!hung || tip.distanceToSquared(points[0]) > 9) {
        hung = true;
        for (const [i, p] of points.entries()) {
          p.copy(tip).addScaledVector(way, LINK * Math.min(i, 3));
          p.y -= LINK * Math.max(0, i - 3);
          before[i].copy(p);
        }
      }
      left = Math.min(left + dt, 0.05);
      const floor = ground(tip.x, tip.z, tip.y - 1);
      for (; left >= STEP; left -= STEP) {
        step(tip, way, lashing);
        for (const [i, p] of points.entries())
          if (i && p.y < floor + thick(i)) {
            p.y = floor + thick(i);
            // It drags.
            before[i].lerp(p, 0.25);
            before[i].y = p.y;
          }
      }
      points[0].copy(tip);
      draw();
    },
  };
}
export type Lash = ReturnType<typeof createLash>;
