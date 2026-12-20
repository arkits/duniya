import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { POSE } from "./crowd-ai.ts";
import { PIECES as P } from "./crowd-outfits.ts";

const V = (x?: number, y?: number, z?: number) => new T.Vector3(x, y, z);
const point = (p: Float32Array, i: number) => V().fromArray(p, 3 * i);
const smooth = T.MathUtils.smoothstep;

// The scan wears a bulky jacket even under short sleeves. Relax the ridges
// on the lower arms using shared neighbours across UV islands. Use the same
// weights on every key so that a wrist can travel through a clean arc.
export function tailorSleeves(
  poses: Float32Array[],
  zone: T.BufferAttribute,
  index: ArrayLike<number>,
  female: boolean,
) {
  const rest = poses[0],
    neighbours = new Map(),
    edges = [];
  const wrist = female ? 0.91 : 0.975;
  for (let i = 0; i < zone.count; i++) {
    const key = point(rest, i).toArray().join();
    if (!neighbours.has(key)) neighbours.set(key, new Set());
    edges.push(neighbours.get(key));
  }
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index[i + j],
        b = index[i + ((j + 1) % 3)];
      edges[a].add(b);
      edges[b].add(a);
    }
  }
  const arms = new Set<number>();
  for (let i = 0; i < zone.count; i++) if (zone.getY(i) > 0.8) arms.add(i);
  for (const i of arms)
    for (const j of edges[i])
      if (rest[j * 3 + 1] < (female ? 1.255 : 1.335) && zone.getZ(j) < 0.05)
        arms.add(j);
  const weights = [];
  for (const i of arms) {
    const h = rest[3 * i + 1];
    const t =
      smooth(h, wrist - 0.043, wrist + 0.022) *
      (1 - smooth(h, wrist + 0.22, wrist + 0.34));
    if (t > 0 && edges[i].size) weights.push([i, t]);
    // Split the sleeve from the hand at a consistent cuff on both scans.
    if (h < wrist + 0.19)
      zone.setXYZW(i, 0, smooth(h, wrist - 0.02, wrist + 0.014), 0, 0);
  }
  for (const p of poses) {
    const tmp = p.slice();
    for (let k = 0; k < 5; k++) {
      for (const [i, t] of weights) {
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (const j of edges[i]) sum += p[3 * j + c];
          tmp[3 * i + c] = T.MathUtils.lerp(
            p[3 * i + c],
            sum / edges[i].size,
            t * 0.47,
          );
        }
      }
      p.set(tmp);
    }
  }
}

// Reading grip in the right hand. The knuckles are across the back of the
// case. Roll the fingertips around its right edge, leaving the thumb free.
export function fitPhone(
  poses: Float32Array[],
  gear: Float32Array[],
  attr: T.BufferAttribute,
  zone: T.BufferAttribute,
  female: boolean,
) {
  const p = poses[POSE.phone],
    rest = poses[0];
  const centre = female ? V(-0.008, 1.194, 0.3) : V(0.009, 1.285, 0.308);
  const up = V(0, 0.59, 0.807).normalize(),
    normal = V(0, up.z, -up.y);
  for (let i = 0; i < zone.count; i++) {
    if (rest[3 * i] > -0.15 || rest[3 * i + 1] > 1.01 || zone.getZ(i) > 0.05)
      continue;
    const q = point(p, i).sub(centre);
    const d = Math.max(0, q.x - 0.033);
    if (d === 0) continue;
    const theta = Math.min(2.4, d / 0.024);
    q.x = 0.033 + 0.024 * Math.sin(theta);
    q.addScaledVector(normal, 0.024 * (1 - Math.cos(theta)))
      .add(centre)
      .toArray(p, 3 * i);
  }
  placePhone(gear[POSE.phone], attr, centre, up, V(1, 0, 0));
  fitCamera(poses, gear, attr, zone, female);
}

function placePhone(
  g: Float32Array,
  attr: T.BufferAttribute,
  centre: T.Vector3,
  along: T.Vector3,
  across: T.Vector3,
) {
  // Same non-indexed face order as the bake, including duplicate corners.
  const box = new T.BoxGeometry(0.156, 0.076, 0.011).toNonIndexed().attributes
    .position;
  const normal = along.clone().cross(across);
  let j = 0;
  for (let i = 0; i < attr.count; i++) {
    if (attr.getX(i) !== 4) continue;
    centre
      .clone()
      .addScaledVector(along, box.getX(j))
      .addScaledVector(across, box.getY(j))
      .addScaledVector(normal, box.getZ(j))
      .toArray(g, 3 * i);
    j++;
  }
}

function fitCamera(
  poses: Float32Array[],
  gear: Float32Array[],
  attr: T.BufferAttribute,
  zone: T.BufferAttribute,
  female: boolean,
) {
  // Identify each hand before the fingers cross. Blend the wrist turn
  // spatially, including both halves of the seam at the sleeve opening.
  const rest = poses[0],
    p = poses[POSE.photo],
    y = female ? 1.561 : 1.696;
  for (const side of [-1, 1]) {
    const wrist = female
      ? V(side * 0.078, 1.478, 0.38)
      : V(side * 0.075, 1.6, 0.38);
    const along = female
      ? V(-side * 0.087, 0.064, 0.104)
      : V(-side * 0.108, 0.105, 0.085);
    const rotation = new T.Quaternion().setFromUnitVectors(
      along.normalize(),
      V(-side * 0.12, 1, 0.12).normalize(),
    );
    const bend = new T.Quaternion();
    for (let i = 0; i < zone.count; i++) {
      if (
        rest[3 * i] * side < 0.15 ||
        rest[3 * i + 1] > 1.2 ||
        zone.getZ(i) > 0.1
      )
        continue;
      const v = point(p, i).sub(wrist);
      const t = v.dot(along);
      bend.identity().slerp(rotation, smooth(t, -0.06, 0.045));
      v.applyQuaternion(bend);
      v.x +=
        side *
        (0.015 * smooth(t, -0.115, 0.045) - 0.014 * smooth(t, 0.1, 0.17));
      // Curl the fingertips over the top instead of splaying them
      // straight up past the case. Keep the heel of each palm planted.
      v.add(wrist);
      const tip = Math.max(0, v.y - y - 0.024);
      const angle = Math.min(1.7, tip / 0.033);
      v.y += 0.033 * Math.sin(angle) - tip;
      v.x -= side * 0.033 * (1 - Math.cos(angle));
      v.toArray(p, 3 * i);
    }
  }
  placePhone(gear[POSE.photo], attr, V(0, y, 0.387), V(-1, 0, 0), V(0, 1, 0));
}

/** Adds a geometry to the prop, x aside, h up and z forward of the hand. */
type Part = (
  g: T.BufferGeometry,
  x: number,
  h: number,
  z: number,
  dye: number,
) => void;

// Keep hand props in the garment draw call for the pose that uses
// them, without carrying them in every walking morph target.
function handProp(
  geometry: T.BufferGeometry,
  piece: number,
  y: number,
  build: (part: Part) => void,
) {
  const { position, gAttr, capRest } = geometry.attributes;
  const points = [...position.array],
    attrs = [...gAttr.array],
    rest = [...capRest.array];
  const indices = [...geometry.index!.array];
  const part: Part = (g, x, h, z, dye) => {
    const offset = points.length / 3;
    for (const i of g.index!.array) indices.push(i + offset);
    g.translate(x, y + h, z);
    points.push(...g.attributes.position.array);
    for (let i = 0; i < g.attributes.position.count; i++) {
      attrs.push(piece, 0, dye, 0);
      rest.push(-0.234, 0.9, 0.16);
    }
  };
  build(part);
  geometry.setIndex(indices);
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("gAttr", new T.Float32BufferAttribute(attrs, 4));
  geometry.setAttribute("capRest", new T.Float32BufferAttribute(rest, 3));
  geometry.deleteAttribute("normal");
  geometry.computeVertexNormals();
}

export function addChai(geometry: T.BufferGeometry, female: boolean) {
  handProp(geometry, 9, female ? 1.2 : 1.291, (part) => {
    // A thrown clay cup with a foot, wheel marks, rolled lip and tea.
    const profile = [
      [0, -45],
      [30, -45],
      [31, -39],
      [29, -36],
      [34, -11],
      [36, -9],
      [35, -6],
      [38, 16],
      [40, 18],
      [39, 21],
      [43, 54],
      [46, 57],
      [46, 62],
      [43, 65],
      [40, 63],
      [38, 52],
      [37, 41],
    ];
    const shell = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r * 0.001, h * 0.001)),
      16,
    );
    part(shell, 0, 0, 0.297, 0);
    part(
      new T.TorusGeometry(0.043, 0.003, 5, 16).rotateX(Math.PI / 2),
      0,
      0.062,
      0.297,
      1,
    );
    part(
      new T.CircleGeometry(0.038, 16).rotateX(-Math.PI / 2),
      0,
      0.044,
      0.297,
      2,
    );
  });
}

export function addCamera(geometry: T.BufferGeometry, female: boolean) {
  handProp(
    geometry,
    8,
    female ? 1.561 : 1.696,
    (
      part: (
        a: T.BufferGeometry,
        b: number,
        c: number,
        d: number,
        e: number,
      ) => void,
    ) => {
      const box = (w: number, h: number, d: number) =>
        new T.BoxGeometry(w, h, d);
      const barrel = (r: number, d: number) =>
        new T.CylinderGeometry(r, r, d, 16).rotateX(Math.PI / 2);
      // Rubber grip, silver top plate, viewfinder, shutter and rear display.
      part(box(0.147, 0.086, 0.05), 0, 0, 0.391, 0);
      part(box(0.035, 0.088, 0.062), -0.054, -0.003, 0.402, 1);
      part(box(0.144, 0.009, 0.048), 0, 0.045, 0.391, 2);
      part(box(0.052, 0.021, 0.041), 0.006, 0.058, 0.389, 0);
      part(
        new T.CylinderGeometry(0.011, 0.011, 0.007, 10),
        -0.05,
        0.053,
        0.4,
        1,
      );
      part(box(0.087, 0.058, 0.003), 0.006, 0, 0.365, 3);
      // Alternating knurled rings, coloured coating and recessed front glass.
      part(barrel(0.042, 0.032), 0.006, 0, 0.43, 1);
      part(barrel(0.041, 0.006), 0.006, 0, 0.447, 2);
      part(barrel(0.039, 0.053), 0.006, 0, 0.475, 0);
      part(barrel(0.041, 0.017), 0.006, 0, 0.483, 1);
      part(barrel(0.033, 0.003), 0.006, 0, 0.502, 3);
      part(barrel(0.025, 0.003), 0.006, 0, 0.504, 4);
      part(barrel(0.006, 0.002), 0.015, 0.012, 0.506, 2);
    },
  );
}

// Runners lean and bob: where their waist has gone, and how far up.
function waistband(body: Float32Array[], pose: number, waist: number) {
  const rest = body[0],
    p = body[pose];
  let front = -Infinity,
    back = Infinity,
    rise = 0,
    n = 0;
  for (let i = 0; i < rest.length; i += 3) {
    if (Math.abs(rest[i]) > 0.15 || Math.abs(rest[i + 1] - waist) > 0.03)
      continue;
    front = Math.max(front, p[i + 2]);
    back = Math.min(back, p[i + 2]);
    rise += p[i + 1] - rest[i + 1];
    n++;
  }
  return { front: front + 0.014, back: back - 0.014, rise: rise / n };
}

// The baked leg-to-leg axis flips rapidly as the ankles pass. Re-slice
// walking hems horizontally so corresponding pleats stay on the same side.
function drapeHem(
  body: Float32Array[],
  gear: Float32Array,
  attr: T.BufferAttribute,
  pose: number,
  female: boolean,
  zone: T.BufferAttribute,
) {
  const key = (pose >= POSE.run ? pose - POSE.run : pose - POSE.walk) % 8,
    walking = pose >= POSE.run || (pose >= POSE.walk && pose < POSE.ride);
  const sitting = pose === POSE.sit;
  if (!walking && !sitting) {
    if (pose < POSE.sit || pose === POSE.phone || pose === POSE.photo) {
      // The baked skirt follows the tilt of the ankle and has a projecting
      // ridge below the waistband. Let the pleats hang from the hips instead.
      for (let i = 0; attr.getX(i) < 2; i++) {
        const short = attr.getX(i) === 1;
        const t = attr.getY(i) * (short ? 0.61 : 1),
          angle = ((i % 25) * Math.PI) / 12;
        const hip = smooth(t, 0, 0.16);
        const flare = smooth(t, 0.48, 1);
        // Vary the spacing of the folds around the tuck. A little
        // fullness at the hip tapers to the knee before the hem flares.
        const pleat =
          (0.004 + 0.009 * t) *
          Math.cos(9 * angle + t + 0.76 * Math.sin(3 * angle));
        const w =
          0.143 +
          0.069 * smooth(t, 0, 0.135) +
          0.036 * flare -
          0.023 * smooth(t, 0.21, 0.49) * (1 - flare);
        const front =
          (female ? 0.195 : 0.175) +
          0.015 * Math.sin(hip * Math.PI) +
          0.038 * flare;
        const back = (female ? -0.121 : -0.137) - 0.038 * hip - 0.016 * flare;
        gear[3 * i] = -0.006 + (w + pleat) * Math.cos(angle);
        gear[3 * i + 1] = 1.063 - 1.006 * t + 0.007 * t * Math.sin(5 * angle);
        gear[3 * i + 2] =
          (front + back) / 2 + ((front - back) / 2 + pleat) * Math.sin(angle);
      }
    } else if (pose !== POSE.lounge) {
      // Tuck the upper edge under the shirt rather than leaving a gap.
      for (let i = 0; attr.getX(i) < 2; i++)
        if (attr.getY(i) === 0) {
          gear[3 * i] *= 0.85;
          gear[3 * i + 2] *= 0.85;
        }
    }
    return;
  }
  let waist = female ? 1.056 : 1.045;
  const band = pose >= POSE.run ? waistband(body, pose, waist) : null;
  if (band) waist += band.rise;
  const phase = (key * Math.PI) / 4;
  let ahead = 0,
    behind = 0;
  for (let start = 0; attr.getX(start) < 2; start += 25) {
    const short = attr.getX(start) === 1;
    const t = attr.getY(start);
    const fall = t * (short ? 0.61 : 1);
    const y = waist - (waist - 0.092) * fall;
    let min = 0,
      max = 0;
    if (walking) {
      // The leg vertices are chosen in the rest scan. A swinging hand
      // beside the knee should never drag fabric out with it.
      for (let i = 0; i < body[0].length; i += 3) {
        if (zone.getZ(i / 3) < 0.5) continue;
        const height = body[pose][i + 1];
        if (
          Math.abs(height - y) > 0.069 &&
          !(y < 0.3 && height > 0.1 && height < 0.31)
        )
          continue;
        const z = body[pose][i + 2];
        min = Math.min(min, z);
        max = Math.max(max, z);
      }
      if (pose >= POSE.run) {
        // A raised knee or heel lifts the cloth off the leg below it too.
        ahead = t ? Math.max(max, 0.88 * ahead) : max;
        behind = t ? Math.min(min, 0.88 * behind) : min;
        max = ahead;
        min = behind;
      }
    }
    for (let k = 0; k <= 24; k++) {
      const i = start + k,
        angle = (2 * Math.PI * k) / 24,
        cs = Math.cos(angle),
        sn = Math.sin(angle);
      const fold =
        Math.cos(9 * angle + t + 0.76 * Math.sin(3 * angle)) * 0.011 * t;
      let x, h, z;
      if (sitting) {
        // A skirt pools over the crossed shins, flat along the ground.
        const flare = Math.sin(Math.PI * 0.54 * t);
        const w = 0.176 + (female ? 0.212 : 0.26) * flare + fold * 1.5;
        const front = (female ? 0.204 : 0.18) + (short ? 0.205 : 0.354) * flare;
        const back = -0.124 - 0.024 * flare;
        x = cs * (w + fold);
        h =
          0.282 * (1 - t ** 2.2) +
          0.009 +
          0.008 * sn -
          0.047 * sn * sn * 4 * t * (1 - t) +
          0.008 * Math.sin(7 * angle) * Math.sin(t * Math.PI);
        z = (front + back) / 2 + sn * ((front - back) / 2 + fold);
      } else {
        const leg = smooth(fall, 0.16, 0.53);
        const w =
          (short ? 0.16 : 0.143) +
          (short ? 0.073 : 0.09) * smooth(fall, 0, 0.2) +
          0.023 * fall;
        let front =
          !short && t < 0.17
            ? 0.195 + 0.014 * Math.sin((Math.PI * t) / 0.17)
            : Math.max(female ? 0.2 : 0.177, max + 0.038);
        // Leave room for the raised heel when the rear foot rolls off.
        let back =
          Math.min(-0.151, min - 0.047) - 0.036 * smooth(fall, 0.74, 1);
        if (band) {
          const tied = 1 - smooth(fall, 0, 0.2);
          front = Math.max(
            T.MathUtils.lerp(front, band.front, tied),
            max + 0.02,
          );
          back = Math.min(T.MathUtils.lerp(back, band.back, tied), min - 0.03);
        }
        // A rounded rectangle makes space for the two shins at opposite
        // corners without twisting or inflating the cloth at mid-stride.
        const radius = (1 - 0.49 * leg * Math.sin(2 * angle) ** 2) ** -0.25;
        x =
          cs * (w + fold) * radius +
          0.024 * Math.cos(phase) * smooth(y, 0.16, 0.91);
        h =
          y +
          0.014 * fall * Math.sin(angle + phase) +
          0.015 * (1 - fall) * Math.cos(phase) ** 2;
        z = (front + back) / 2 + sn * ((front - back) / 2 + fold) * radius;
        if (t === 0 && short) z *= 0.83;
      }
      gear.set([x, h, z], 3 * i);
    }
  }
}

// A local frame for rigid accessories. The cap rings in the bake are fixed
// to the skull, including in the phone, seated and flinch poses.
function basis(origin: T.Vector3, right: T.Vector3, up: T.Vector3) {
  const x = right.normalize(),
    z = x.clone().cross(up).normalize();
  return new T.Matrix4()
    .makeBasis(x, z.clone().cross(x), z)
    .setPosition(origin);
}
function bindings(
  bodies: Float32Array[],
  gear: Float32Array[],
  attr: T.BufferAttribute,
  female: boolean,
) {
  let cap = 0;
  while (attr.getX(cap) !== 3) cap++;
  const head = gear.map((p) => {
    const a = point(p, cap),
      b = point(p, cap + 10);
    return basis(
      a.clone().lerp(b, 0.5),
      point(p, cap + 5).sub(point(p, cap + 15)),
      point(p, cap + 21)
        .add(point(p, cap + 31))
        .sub(a)
        .sub(b),
    );
  });
  // Use averages on the trunk, away from the moving arms and the collar.
  const groups: number[][] = [[], [], []],
    rest = bodies[0];
  for (let i = 0; i < rest.length; i += 3) {
    const x = rest[i],
      y = rest[i + 1];
    if (Math.abs(x) > 0.116) continue;
    if (Math.abs(y - (female ? 1.35 : 1.43)) < 0.06)
      groups[+(x > 0)].push(i / 3);
    if (Math.abs(y - 1.067) < 0.05) groups[2].push(i / 3);
  }
  const chest = bodies.map((p) => {
    const [left, right, waist] = groups.map((ids) =>
      ids.reduce((v, i) => v.add(point(p, i)), V()).divideScalar(ids.length),
    );
    return basis(
      waist,
      right.clone().sub(left),
      left.lerp(right, 0.5).sub(waist),
    );
  });
  for (const transforms of [head, chest]) {
    const inverse = transforms[0].clone().invert();
    for (const m of transforms) m.multiply(inverse);
  }
  return { head, chest };
}

// All accessories are built once in scan metres. Append their vertices to
// the garment morph keys, keeping one draw per occupied pose and scan.
export function tailorGarments(
  bodies: Float32Array[],
  gear: Float32Array[],
  attr: T.BufferAttribute,
  index: T.BufferAttribute,
  female: boolean,
  zone: T.BufferAttribute,
) {
  const { head, chest } = bindings(bodies, gear, attr, female);
  for (const [pose, p] of gear.entries()) {
    drapeHem(bodies, p, attr, pose, female, zone);
    if (pose >= POSE.vend && pose < POSE.vend + 3) {
      for (let i = 0; i < attr.count; i++)
        if (attr.getX(i) === 5) {
          p[i * 3 + 1] -= 0.009;
          p[i * 3 + 2] -= 0.052;
        }
    }
  }
  // The oval on the tray shares its local coordinates across all serving
  // keys. At a fruit stall it sits directly in the palm as a single mango.
  let bottom = Infinity;
  for (let i = 0; i < attr.count; i++)
    if (attr.getX(i) === 5 && attr.getY(i) === 1)
      bottom = Math.min(bottom, gear[POSE.vend][3 * i + 1]);
  for (let i = 0; i < attr.count; i++)
    if (attr.getX(i) === 5 && attr.getY(i) === 1)
      attr.setZ(i, (gear[POSE.vend][3 * i + 1] - bottom) / 0.046);
  const pieces = [],
    indices = [],
    extra = gear.map((): number[] => []);
  const start = () => attr.count + pieces.length / 4;
  const append = (
    geometry: T.BufferGeometry,
    mask: number,
    material: number,
    transforms = chest,
  ) => {
    const offset = start(),
      pos = geometry.attributes.position;
    if (geometry.index)
      for (const j of geometry.index.array) indices.push(offset + j);
    else for (let j = 0; j < pos.count; j++) indices.push(offset + j);
    for (let i = 0; i < pos.count; i++) {
      const p = V().fromBufferAttribute(pos, i);
      pieces.push(7, mask, material, +(transforms === head));
      for (const [j, m] of transforms.entries())
        extra[j].push(...p.clone().applyMatrix4(m).toArray());
    }
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const oval = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => new T.SphereGeometry(1, 10, 6).scale(w, h, d).translate(x, y, z);
  const tube = (path: T.Vector3[], r: number) =>
    new T.TubeGeometry(
      new T.CatmullRomCurve3(path),
      Math.max(3, path.length * 2),
      r,
      5,
    );
  const face = new T.Matrix4()
    .makeRotationY(female ? -0.245 : -0.31)
    .setPosition(female ? V(0.004, 1.607, 0.032) : V(-0.01, 1.718, 0.036));
  const wear = (g: T.BufferGeometry, m: number, c: number) =>
    append(g.applyMatrix4(face), m, c, head);
  const gold = 1,
    dark = 2,
    canvas = 3,
    light = 4,
    leather = 5,
    metal = 6,
    lens = 7,
    hair = 8,
    accent = 9;
  const frames = P.glasses | P.shades;
  for (const s of [-1, 1]) {
    const x = 0.033 * s - 0.005;
    wear(
      new T.TorusGeometry(0.026, 0.0028, 4, 14)
        .scale(1.1, 0.8, 1)
        .translate(x, 0.003, 0.102),
      frames,
      dark,
    );
    wear(
      new T.CircleGeometry(0.026, 14)
        .scale(1.1, 0.8, 1)
        .translate(x, 0.003, 0.102),
      P.shades,
      lens,
    );
    wear(
      tube(
        [
          V(0.061 * s - 0.005, 0.007, 0.102),
          V(0.076 * s, 0.005, 0.085),
          V(0.083 * s, 0.002, 0.002),
        ],
        0.0026,
      ),
      frames,
      dark,
    );
    if (female) {
      // The lobes sit just behind the origin of the glasses frame.
      const lobe = 0.069 * s - 0.003;
      wear(oval(lobe, -0.027, -0.003, 0.005, 0.005, 0.005), P.earrings, gold);
      wear(
        tube(
          [
            V(lobe, -0.027, -0.003),
            V(lobe + s * 0.004, -0.034, 0.001),
            V(lobe + s * 0.004, -0.04, 0.001),
          ],
          0.0014,
        ),
        P.earrings,
        gold,
      );
      wear(
        new T.ConeGeometry(0.009, 0.016, 10).translate(
          lobe + s * 0.004,
          -0.044,
          0.001,
        ),
        P.earrings,
        gold,
      );
      wear(
        oval(lobe + s * 0.004, -0.054, 0.001, 0.0035, 0.004, 0.0035),
        P.earrings,
        light,
      );
    }
  }
  wear(box(-0.005, 0.007, 0.105, 0.016, 0.004, 0.006), frames, dark);
  // Fit two hair silhouettes in the same local frame as the glasses. An
  // uneven crown breaks up the outline, with a tighter curl at the temples.
  const crown = new T.SphereGeometry(1, 44, 26);
  const scalp = crown.attributes.position;
  for (let i = 0; i < scalp.count; i++) {
    const x = scalp.getX(i),
      y = scalp.getY(i),
      z = scalp.getZ(i);
    const lock =
      Math.sin(18 * x + 6 * y) * Math.cos(16 * z - 8 * y) +
      0.55 * Math.sin(29 * y + 14 * z) * Math.cos(27 * x);
    const r = 1 + 0.061 * lock;
    scalp.setXYZ(
      i,
      -0.006 + x * 0.098 * r,
      (female ? 0.06 : 0.067) + y * 0.091 * r + z * 0.019,
      z * 0.107 * r - 0.009,
    );
  }
  wear(crown, P.curls, hair);
  // A shallow part curves away from the forehead. Raise the longer
  // section and taper it at the temples and the back of the head.
  const sweep = new T.SphereGeometry(1, 40, 20);
  const wave = sweep.attributes.position;
  for (let i = 0; i < wave.count; i++) {
    const x = wave.getX(i),
      y = wave.getY(i),
      z = wave.getZ(i);
    const s = x + 0.36 * z + 0.075 * y;
    const part = Math.exp(-s * s * 68);
    const lift = 0.009 * smooth(s, -0.24, 0.38);
    const r = 1 - 0.054 * part + 0.008 * Math.cos(y * 19 + x * 8 + 5 * z);
    wave.setXYZ(
      i,
      -0.006 + x * 0.092 * r,
      (female ? 0.058 : 0.069) + y * 0.075 * r + lift + z * 0.012,
      z * 0.11 * r - 0.007,
    );
  }
  wear(sweep, P.part, hair);
  if (female) {
    // Interleaved locks taper below the bun, gathered with a ribbon.
    for (let i = 0; i < 8; i++) {
      const radius = 0.026 - i * 0.00155;
      const lock = new T.SphereGeometry(1, 7, 4)
        .scale(radius, 0.036, radius)
        .rotateZ(i % 2 ? 0.47 : -0.47)
        .translate(
          i % 2 ? 0.009 : -0.009,
          -0.057 - i * 0.024,
          -0.123 - i * 0.005,
        );
      wear(lock, P.plait, hair);
    }
    wear(
      new T.CylinderGeometry(0.021, 0.019, 0.017, 9).translate(
        0,
        -0.239,
        -0.157,
      ),
      P.plait,
      accent,
    );
    wear(oval(0, -0.262, -0.157, 0.017, 0.023, 0.017), P.plait, hair);
    for (let i = -4; i <= 4; i++) {
      const t = i * 0.44;
      wear(
        new T.IcosahedronGeometry(0.013, 0).translate(
          0.045 * Math.sin(t),
          -0.034 + 0.042 * Math.cos(t),
          -0.121,
        ),
        P.flowers,
        i % 3 === 0 ? accent : light,
      );
    }
  } else {
    // Turn the ribbed cuff back under the hairline to close the gap
    // below the brim when viewed from behind or below.
    const knit = (profile: number[][], colour: number) => {
      const g = new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        64,
      );
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const ridge =
          1 + 0.012 * Math.cos(Math.PI * Math.floor(i / profile.length));
        p.setXYZ(
          i,
          p.getX(i) * ridge - 0.006,
          p.getY(i) + 0.1 * p.getZ(i),
          p.getZ(i) * 1.16 * ridge - 0.006,
        );
      }
      wear(g, P.knit, colour);
    };
    knit(
      [
        [0.098, 0.055],
        [0.101, 0.086],
        [0.093, 0.12],
        [0.077, 0.146],
        [0.049, 0.162],
        [0.018, 0.17],
        [0, 0.168],
      ],
      canvas,
    );
    knit(
      [
        [0.069, 0.032],
        [0.1, 0.025],
        [0.107, 0.031],
        [0.108, 0.063],
        [0.105, 0.071],
        [0.094, 0.073],
      ],
      accent,
    );
  }

  const y = female ? 1.456 : 1.546;
  const back = female ? -0.11 : -0.145;
  const front = female ? 0.181 : 0.159;
  // Rounded daypack, zipped outside pocket, webbing and a steel water flask.
  const bag = (g: T.BufferGeometry, m: number, c: number) => append(g, m, c);
  bag(oval(0, y - 0.245, back - 0.068, 0.162, 0.224, 0.093), P.pack, canvas);
  bag(oval(0, y - 0.305, back - 0.13, 0.133, 0.113, 0.055), P.pack, accent);
  bag(box(0, y - 0.269, back - 0.18, 0.182, 0.009, 0.007), P.pack, dark);
  bag(box(0.068, y - 0.284, back - 0.188, 0.009, 0.03, 0.006), P.pack, metal);
  bag(
    new T.CylinderGeometry(0.034, 0.034, 0.177, 10).translate(
      0.144,
      y - 0.311,
      back - 0.06,
    ),
    P.pack,
    metal,
  );
  bag(
    new T.CylinderGeometry(0.024, 0.024, 0.034, 10).translate(
      0.144,
      y - 0.206,
      back - 0.06,
    ),
    P.pack,
    dark,
  );
  bag(
    tube(
      [
        V(-0.05, y - 0.067, back - 0.076),
        V(0, y - 0.007, back - 0.07),
        V(0.05, y - 0.067, back - 0.076),
      ],
      0.012,
    ),
    P.pack,
    dark,
  );
  for (const s of [-1, 1]) {
    bag(
      tube(
        [
          V(0.094 * s, y - 0.124, back - 0.05),
          V(0.12 * s, y + 0.014, -0.026),
          V(0.123 * s, y, 0.076),
          V(0.117 * s, y - 0.175, front - 0.01),
          V(0.158 * s, y - 0.299, 0.083),
          V(0.157 * s, y - 0.322, back - 0.025),
        ],
        0.019,
      ),
      P.pack,
      dark,
    );
  }
  bag(
    tube(
      [
        V(-0.119, 1.05, 0.218),
        V(-0.04, 1.21, front + 0.028),
        V(0.106, y - 0.1, 0.126),
        V(0.129, y + 0.015, 0.025),
        V(0.117, y - 0.06, back + 0.015),
        V(0.024, 1.255, back - 0.003),
        V(-0.132, 1.042, back - 0.018),
      ],
      0.015,
    ),
    P.sling,
    leather,
  );
  bag(
    new RoundedBoxGeometry(0.213, 0.177, 0.067, 1, 0.014).translate(
      -0.083,
      1.003,
      0.207,
    ),
    P.sling,
    leather,
  );
  bag(
    new RoundedBoxGeometry(0.216, 0.098, 0.019, 1, 0.008).translate(
      -0.083,
      1.045,
      0.244,
    ),
    P.sling,
    canvas,
  );
  bag(box(-0.083, 0.998, 0.255, 0.032, 0.048, 0.008), P.sling, leather);
  bag(box(-0.083, 0.991, 0.261, 0.024, 0.017, 0.006), P.sling, gold);
  // A bib apron, with neck loop, contrast stitching and divided pocket.
  for (const s of [-1, 1])
    bag(
      tube(
        [
          V(0.103 * s, 1.33, front + 0.022),
          V(0.085 * s, y - 0.08, 0.114),
          V(0.079 * s, y + 0.029, 0.012),
          V(0.06 * s, y, -0.065),
        ],
        0.011,
      ),
      P.apron,
      leather,
    );
  const panel = new T.PlaneGeometry(0.33, 0.628, 8, 8);
  const pos = panel.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) + 1.04,
      x = pos.getX(i) * (1 - 0.33 * smooth(h, 1.09, 1.32));
    pos.setXYZ(
      i,
      x,
      h,
      front +
        0.057 -
        0.99 * x * x +
        0.012 * Math.cos(x * 60) -
        0.032 * smooth(h, 1.05, 1.34),
    );
  }
  bag(panel, P.apron, canvas);
  bag(box(0, 1.012, front + 0.07, 0.172, 0.106, 0.009), P.apron, accent);
  bag(box(0, 1.012, front + 0.076, 0.004, 0.106, 0.004), P.apron, light);
  if (female) {
    // Continuous pleated pallu from the waist tuck across the bust, over
    // the left shoulder and down the back. Width narrows at the shoulder.
    const path = [
      [-0.062, 0.976, 0.15, 0.173],
      [-0.079, 1.048, 0.212, 0.204],
      [-0.061, 1.103, 0.21, 0.217],
      [-0.017, 1.164, 0.205, 0.236],
      [0.031, 1.239, 0.19, 0.228],
      [0.077, 1.314, 0.169, 0.175],
      [0.112, 1.402, 0.12, 0.128],
      [0.124, 1.462, 0.069, 0.117],
      [0.125, 1.48, 0.008, 0.119],
      [0.115, 1.46, -0.067, 0.13],
      [0.093, 1.345, -0.125, 0.166],
      [0.074, 1.164, -0.135, 0.203],
      [0.05, 0.964, -0.174, 0.245],
      [0.041, 0.779, -0.217, 0.281],
    ];
    const offset = start(),
      columns = 13;
    for (const [r, [cx, cy, cz, width]] of path.entries()) {
      const t = r / (path.length - 1);
      for (let k = 0; k < columns; k++) {
        const u = k / (columns - 1),
          s = u - 0.5;
        const fold = 0.0038 * Math.cos(u * 8 * Math.PI + t * 2);
        const front = r < 8,
          turn = r >= 7 && r <= 9;
        const p = V(
          cx + s * width,
          cy + (turn ? fold - 0.035 * s : r > 9 ? -0.034 * s : -s * 0.045),
          cz +
            (front ? 1 : -1) * (fold - s * s * 0.038) -
            (front ? cx * s * 0.23 : 0),
        );
        // Curve the outside edge round the right hip and bury the end of
        // the cloth inside the waistband, including on broad builds.
        if (r < 4)
          p.z -= 0.082 * (1 - smooth(p.x, -0.175, -0.038)) * (1 - r / 5);
        pieces.push(2, t, u, 0);
        for (const [j, m] of chest.entries()) {
          const q = p.clone().applyMatrix4(m);
          if (j === POSE.sit || j === POSE.lounge) q.y = Math.max(0.024, q.y);
          extra[j].push(...q.toArray());
        }
        if (k && r) {
          const b = offset + r * columns + k;
          indices.push(
            b - columns - 1,
            b - columns,
            b,
            b - columns - 1,
            b,
            b - 1,
          );
        }
      }
    }
  }
  const triangles = [];
  for (let i = 0; i < index.count; i += 3) {
    if (female && attr.getX(index.getX(i)) === 2) continue;
    triangles.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
  }
  return {
    gAttr: new T.Float32BufferAttribute([...attr.array, ...pieces], 4),
    gIndex: new T.Uint16BufferAttribute([...triangles, ...indices], 1),
    gPos: gear.map((p, i) => Float32Array.from([...p, ...extra[i]])),
  };
}
