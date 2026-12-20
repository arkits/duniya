// Nobody snaps from one pose into the next. The residents are drawn in batches
// of one baked pose each (crowd.ts), so whoever stands up, sets off or starts
// to fall moves from one batch to another between two frames. For a moment they
// are drawn on their own instead, on the way from the pose they were last seen
// in to whatever the new batch has them do.
import * as T from "three";
import type { Agent, PoseBatch } from "../types/crowd.ts";

const MOST = 6; // at once: each is bent vertex by vertex on the CPU
/** Nobody further from the camera than this is blended, m. */
export const BLEND_RANGE = 24;
const PER_SHAPE = 3; // kept ready for each body and wardrobe

/** How much of a geometry itself, and then of each of its morph targets. */
type Weights = ArrayLike<number>;

/** What somebody was last drawn as. */
interface Drawn {
  frame: number;
  body: T.BufferGeometry;
  cloth: T.BufferGeometry;
  weights: number[];
}
interface Figure {
  batch: PoseBatch;
  body: T.BufferGeometry; // whose indices and panels it has
  cloth: T.BufferGeometry;
  from: Float32Array[]; // position and normal of the body, then the clothes
}
interface Blend {
  figure: Figure;
  fresh: boolean; // not bent yet
  t: number;
  span: number;
}

const KEYS = ["position", "normal"] as const;

/** Pure: a morphed attribute as the shader would work it out, into `out`. */
export function morphed(
  geometry: T.BufferGeometry,
  key: (typeof KEYS)[number],
  weights: Weights,
  out: Float32Array,
) {
  const targets = geometry.morphAttributes[key] ?? [];
  const n = Math.min(out.length, geometry.attributes[key].array.length);
  let blank = true;
  for (let k = 0; k <= targets.length; k++) {
    const w = weights[k] ?? 0;
    if (Math.abs(w) < 1e-4) continue;
    const from = (k ? targets[k - 1] : geometry.attributes[key]).array;
    // Most are in one pose or between two, so clearing first is a pass wasted.
    if (blank) for (let i = 0; i < n; i++) out[i] = w * from[i];
    else for (let i = 0; i < n; i++) out[i] += w * from[i];
    blank = false;
  }
  if (blank) out.fill(0, 0, n);
  return n;
}

export function createPoseBlends(
  /** A body and clothes for one person, sharing the crowd's materials. */
  makeFigure: (
    model: number,
    body: T.BufferGeometry,
    cloth: T.BufferGeometry,
  ) => PoseBatch,
) {
  const drawn = new WeakMap<Agent, Drawn>();
  const blends = new Map<Agent, Blend>();
  const free: Figure[] = [];
  let frame = 0;

  // The same triangles and panels; only the vertices move.
  const own = (geometry: T.BufferGeometry) => {
    const g = new T.BufferGeometry().setIndex(geometry.index);
    g.attributes = { ...geometry.attributes };
    for (const key of KEYS)
      g.setAttribute(
        key,
        new T.BufferAttribute(
          new Float32Array(geometry.attributes[key].array.length),
          3,
        ).setUsage(T.DynamicDrawUsage),
      );
    return g;
  };
  const alike = (a: T.BufferGeometry, b: T.BufferGeometry) =>
    a.index === b.index &&
    a.attributes.position.count === b.attributes.position.count &&
    a.attributes.gAttr === b.attributes.gAttr;
  function figureFor(
    model: number,
    body: T.BufferGeometry,
    cloth: T.BufferGeometry,
  ) {
    const fits = (f: Figure) => alike(f.body, body) && alike(f.cloth, cloth);
    const at = free.findIndex(fits);
    if (at >= 0) return free.splice(at, 1)[0];
    const batch = makeFigure(model, own(body), own(cloth));
    return {
      batch,
      body,
      cloth,
      from: [batch.mesh, batch.cloth].flatMap(({ geometry }) =>
        KEYS.map((key) => new Float32Array(geometry.attributes[key].array)),
      ),
    };
  }
  function release(a: Agent, { figure }: Blend) {
    blends.delete(a);
    figure.batch.mesh.visible = figure.batch.cloth.visible = false;
    if (
      free.filter(
        (f) => alike(f.body, figure.body) && alike(f.cloth, figure.cloth),
      ).length < PER_SHAPE
    )
      free.push(figure);
    else
      for (const mesh of [figure.batch.mesh, figure.batch.cloth]) {
        mesh.removeFromParent();
        mesh.dispose();
      }
  }

  // The weights three puts in the morph texture for an instance.
  function weightsOf({ mesh }: PoseBatch, i: number, out: number[]) {
    out.length = 0;
    if (!mesh.morphTexture) return out.push(1);
    const { data, width } = mesh.morphTexture.image as {
      data: Float32Array;
      width: number;
    };
    for (let k = 0; k < width; k++) out.push(data[i * width + k]);
  }
  // Remember the shape somebody has at the moment.
  function start(
    figure: Figure,
    body: T.BufferGeometry,
    cloth: T.BufferGeometry,
    last: Drawn,
    blend?: Blend,
  ) {
    for (const [g, now] of [body, cloth].entries())
      for (const [k, key] of KEYS.entries()) {
        const out = figure.from[g * 2 + k];
        // Whatever comes with the new pose alone, such as a cup, has no past.
        out.set(now.attributes[key].array);
        if (blend) {
          const { mesh, cloth: worn } = blend.figure.batch;
          const was = (g ? worn : mesh).geometry.attributes[key].array;
          out.set((was as Float32Array).subarray(0, out.length));
        } else morphed(g ? last.cloth : last.body, key, last.weights, out);
      }
  }
  let target = new Float32Array(0);
  function advance(
    { figure, t }: Blend,
    body: T.BufferGeometry,
    cloth: T.BufferGeometry,
    weights: Weights,
  ) {
    const part = T.MathUtils.smoothstep(t, 0, 1);
    const { mesh, cloth: worn } = figure.batch;
    for (const g of [0, 1])
      for (const [k, key] of KEYS.entries()) {
        const attribute = (g ? worn : mesh).geometry.attributes[key];
        const out = attribute.array,
          from = figure.from[g * 2 + k];
        if (target.length < out.length) target = new Float32Array(out.length);
        morphed(g ? cloth : body, key, weights, target);
        for (let i = 0; i < out.length; i++)
          out[i] = from[i] + (target[i] - from[i]) * part;
        attribute.needsUpdate = true;
      }
  }

  return {
    /** Once a frame, before anybody is drawn. */
    begin() {
      frame++;
      for (const { figure } of blends.values())
        figure.batch.mesh.visible = figure.batch.cloth.visible = false;
    },
    /** Whether `a` is between two poses: keep to the level of detail. */
    has: (a: Agent) => blends.has(a),
    /**
     * `a` has just been written to instance `i` of `batch`, whose geometries
     * are `body` and `cloth`. Returns true if they are drawn on their own this
     * frame and that instance has to go.
     * @param options.rest keep the shape of the last frame, for someone small
     */
    draw(
      a: Agent,
      batch: PoseBatch,
      body: T.BufferGeometry,
      cloth: T.BufferGeometry,
      i: number,
      dt: number,
      { near = true, span = 0.32, rest = false } = {},
    ) {
      const last = drawn.get(a);
      const seen = last?.frame === frame - 1;
      let blend = blends.get(a);
      if (blend && (!seen || !near)) {
        release(a, blend);
        blend = undefined;
      }
      if (
        seen &&
        near &&
        last.body !== body &&
        last.body.attributes.position.count ===
          body.attributes.position.count &&
        (blend || blends.size < MOST)
      ) {
        const figure = figureFor(a.model, body, cloth);
        start(figure, body, cloth, last, blend);
        if (blend) release(a, blend);
        blend = { figure, fresh: true, t: 0, span };
        blends.set(a, blend);
      }
      const now = last ?? { frame, body, cloth, weights: [] };
      Object.assign(now, { frame, body, cloth });
      weightsOf(batch, i, now.weights);
      drawn.set(a, now);
      if (blend && (blend.t += dt / blend.span) >= 1) {
        release(a, blend);
        blend = undefined;
      }
      if (!blend) return false;
      if (!rest || blend.fresh) advance(blend, body, cloth, now.weights);
      blend.fresh = false;
      copyInstance(batch, i, blend.figure.batch);
      return true;
    },
    /** Who is on the way from one pose to another. */
    get size() {
      return blends.size;
    },
  };
}
function copyInstance(from: PoseBatch, i: number, to: PoseBatch) {
  const row = (
    a: T.BufferAttribute | T.InterleavedBufferAttribute,
    b: T.BufferAttribute | T.InterleavedBufferAttribute,
  ) => {
    const n = a.itemSize;
    for (let k = 0; k < n; k++) b.setComponent(0, k, a.getComponent(i, k));
    b.needsUpdate = true;
  };
  row(from.mesh.instanceMatrix, to.mesh.instanceMatrix);
  row(from.mesh.instanceColor!, to.mesh.instanceColor!);
  for (const name in from.attrs) row(from.attrs[name], to.attrs[name]);
  to.mesh.visible = to.cloth.visible = true;
}
