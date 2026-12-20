// The baked scans have no skeleton at runtime. Whoever falls over, or changes
// from one baked pose to another, is bent here on the CPU: bind() works out
// once which rigid pieces (physics/ragdoll.ts) each vertex of the standing scan
// belongs to, and bend() moves the vertices along with them.
import { MathUtils } from "three";
import type { BufferGeometry, Matrix4 } from "three";

const ramp = MathUtils.smoothstep;

/** Pieces in the order the weights name them. */
export const NAMES = ["trunk", "head"].concat(
  ...["R", "L"].map((s) => [s + "Arm", s + "Fore", s + "Thigh", s + "Shin"]),
);
const TRUNK = 0,
  HEAD = 1,
  ARM = 2,
  THIGH = 4,
  LEFT = 4; // what to add for the other side
export const REACH = 5; // pieces that can pull on one vertex

export interface Binding {
  piece: Uint8Array; // REACH a vertex
  weight: Float32Array;
}

// Below the armpits the scans' arms are tubes of their own, close against the
// flank. Follow the mesh from the hands up instead of judging by the distance
// from the spine: part of the flank left behind with an arm, or of the sleeve
// with the flank, is drawn out into a web as soon as the arm lifts.
const ARMPIT = 0.753;
function armsOf(geometry: BufferGeometry, height: number) {
  const { position } = geometry.attributes,
    index = geometry.index!.array;
  const parent = Int32Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  // The texture's seams split vertices that are one and the same.
  const seams = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((v) => Math.round(v * 2000))
      .join();
    const twin = seams.get(key);
    if (twin == null) seams.set(key, i);
    else parent[find(i)] = find(twin);
  }
  const limit = ARMPIT * height,
    below = (i: number) => position.getY(i) < limit;
  for (let i = 0; i < index.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = index[i + j],
        b = index[i + ((j + 1) % 3)];
      if (below(a) && below(b)) parent[find(a)] = find(b);
    }
  // An arm stays clear of the middle and off the ground all the way.
  const inner = new Map<number, number>();
  for (let i = 0; i < position.count; i++) {
    if (!below(i)) continue;
    const root = find(i);
    const x = position.getY(i) < 0.3 * height ? 0 : Math.abs(position.getX(i));
    inner.set(root, Math.min(inner.get(root) ?? Infinity, x));
  }
  return (i: number) => below(i) && (inner.get(find(i)) ?? 0) > 0.055 * height;
}

/** Clothes hang from the waist as a tube round both legs; these are pinned on. */
const PINNED = new Set([3, 5, 6, 7, 8]); // caps, things carried, jewellery, bags

const bound = new WeakMap<BufferGeometry, Binding>();
/** Which pieces each vertex of a standing scan, or of its clothes, follows. */
export function bind(geometry: BufferGeometry, height: number): Binding {
  const known = bound.get(geometry);
  if (known) return known;
  const { position, zone, gAttr } = geometry.attributes;
  const piece = new Uint8Array(position.count * REACH),
    weight = new Float32Array(position.count * REACH);
  const arm = zone && armsOf(geometry, height);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) / height,
      h = position.getY(i) / height,
      out = Math.abs(x),
      side = x > 0 ? LEFT : 0;
    let n = i * REACH,
      left = 1;
    const pull = (to: number, w: number) => {
      if (w <= 0) return;
      piece[n] = to;
      weight[n++] = w;
      left -= w;
    };
    const kind = gAttr?.getX(i);
    if (gAttr && PINNED.has(kind!)) {
      const worn = kind === 3 || (kind === 7 && gAttr.getW(i) > 0.5);
      pull(worn ? HEAD : TRUNK, 1);
      continue;
    }
    if (h > 0.8) pull(HEAD, ramp(h, 0.81, 0.88));
    let held = 0;
    if (arm) {
      // Over the shoulder the pull fades towards the neck and the chest, and
      // inside the armpit towards the flank.
      const across = ramp(out, 0.066, 0.118) * (1 - ramp(h, 0.79, 0.85));
      held = arm(i)
        ? MathUtils.lerp(across, 1, ramp(ARMPIT - h, 0, 0.085))
        : h > ARMPIT
          ? across
          : 0;
    }
    if (held > 0) {
      const upper = ramp(h, 0.605, 0.69);
      held *= left;
      pull(ARM + side, held * upper);
      pull(ARM + 1 + side, held * (1 - upper));
    }
    const leg = held > 0 ? 0 : left * (1 - ramp(h, 0.46, 0.57));
    if (leg > 0) {
      // The crotch of the trousers goes with both legs, and so does a skirt
      // all the way down.
      const wide = zone
        ? MathUtils.lerp(0.001, 0.03, ramp(h, 0.36, 0.45))
        : 0.085;
      const other = ramp(x, -wide, wide),
        upper = ramp(h, 0.23, 0.34);
      for (const [s, w] of [
        [0, (1 - other) * leg],
        [LEFT, other * leg],
      ]) {
        pull(THIGH + s, w * upper);
        pull(THIGH + 1 + s, w * (1 - upper));
      }
    }
    pull(TRUNK, left);
  }
  const binding = { piece, weight };
  bound.set(geometry, binding);
  return binding;
}

const moves = new Float64Array(NAMES.length * 16);
/**
 * Bend `from` into `to`, two geometries with the same vertices, keeping
 * everything above the ground. Vertices from `end` on are left alone.
 */
export function bend(
  from: BufferGeometry,
  to: BufferGeometry,
  { piece, weight }: Binding,
  pieces: Record<string, Matrix4>,
  end = from.attributes.position.count,
) {
  // Side by side in one array, so that the loop has no objects to follow.
  NAMES.forEach((name, i) => moves.set(pieces[name].elements, i * 16));
  const m = moves;
  const p = from.attributes.position.array,
    q = from.attributes.normal.array,
    out = to.attributes.position,
    facing = to.attributes.normal;
  const a = out.array,
    b = facing.array;
  // The pieces only turn and move, so the normals turn with them: working them
  // out again from the triangles took ten times as long.
  for (let i = 0; i < end; i++) {
    const j = i * 3,
      x = p[j],
      y = p[j + 1],
      z = p[j + 2],
      nx = q[j],
      ny = q[j + 1],
      nz = q[j + 2];
    let px = 0,
      py = 0,
      pz = 0,
      ox = 0,
      oy = 0,
      oz = 0;
    for (let k = i * REACH, last = k + REACH; k < last; k++) {
      const w = weight[k];
      if (w === 0) break;
      const e = piece[k] * 16;
      px += w * (m[e] * x + m[e + 4] * y + m[e + 8] * z + m[e + 12]);
      py += w * (m[e + 1] * x + m[e + 5] * y + m[e + 9] * z + m[e + 13]);
      pz += w * (m[e + 2] * x + m[e + 6] * y + m[e + 10] * z + m[e + 14]);
      ox += w * (m[e] * nx + m[e + 4] * ny + m[e + 8] * nz);
      oy += w * (m[e + 1] * nx + m[e + 5] * ny + m[e + 9] * nz);
      oz += w * (m[e + 2] * nx + m[e + 6] * ny + m[e + 10] * nz);
    }
    // Math.hypot is many times slower.
    const l = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
    a[j] = px;
    a[j + 1] = py > 0 ? py : 0;
    a[j + 2] = pz;
    b[j] = ox * l;
    b[j + 1] = oy * l;
    b[j + 2] = oz * l;
  }
  out.needsUpdate = facing.needsUpdate = true;
}
