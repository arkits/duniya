// CPU side of temporal anti-aliasing: the sub-pixel jitter sequence, the
// jittered projection, previous-frame matrices for reprojection and the
// rules that throw history away (first frame, resize, camera cuts such as
// teleports and arena switches, long stalls). No GL here so it unit-tests in
// node; post/taa.ts owns the shader and targets.
import * as T from "three";

/** Radical inverse in `base` of index i (i >= 1): the Halton sequence. */
export function halton(i: number, base: number) {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

// Halton(2,3) samples centred on the pixel, in pixels (-0.5..0.5). Eight
// phases (UE's default) cover the pixel evenly without visible cycling.
export const JITTER_PHASES = 8;
export function jitterAt(frame: number, phases = JITTER_PHASES) {
  const i = (frame % phases) + 1;
  return [halton(i, 2) - 0.5, halton(i, 3) - 0.5];
}

/** Pure: as many samples for each pixel of a picture scaled up `ratio` times. */
export const phasesFor = (ratio: number) =>
  Math.ceil(JITTER_PHASES * Math.max(1, ratio) ** 2 - 1e-6);

/**
 * Shift a projection matrix by (jx, jy) pixels of a width x height target.
 * Works for perspective and orthographic matrices: the offset is added to
 * clip x/y scaled by w, i.e. a sub-pixel translation of the image.
 */
export function jitterProjection(
  m: T.Matrix4,
  jx: number,
  jy: number,
  width: number,
  height: number,
) {
  const e = m.elements;
  const ox = (2 * jx) / width,
    oy = (2 * jy) / height;
  // clip.x += ox * clip.w  <=>  row0 += ox * row3 (column-major storage)
  for (let c = 0; c < 4; c++) {
    e[c * 4] += ox * e[c * 4 + 3];
    e[c * 4 + 1] += oy * e[c * 4 + 3];
  }
  return m;
}

// A camera that moves farther than this in one frame, or turns more than
// this many radians, has cut: its history no longer describes the view.
export const CUT_DISTANCE = 12;
export const CUT_ANGLE = 0.6;
// Frames this far apart (seconds) are not a continuous shot: the map, the
// pause menu or a hidden tab stalled rendering while the world moved on.
export const STALL_SECONDS = 0.5;

const fwd = new T.Vector3(),
  prevFwd = new T.Vector3();

/** True when going from camera matrix `prev` to `cur` is a cut. */
export function isCameraCut(prev: T.Matrix4, cur: T.Matrix4) {
  const p = prev.elements,
    c = cur.elements;
  const dx = c[12] - p[12],
    dy = c[13] - p[13],
    dz = c[14] - p[14];
  if (dx * dx + dy * dy + dz * dz > CUT_DISTANCE * CUT_DISTANCE) return true;
  fwd.set(-c[8], -c[9], -c[10]).normalize();
  prevFwd.set(-p[8], -p[9], -p[10]).normalize();
  return fwd.dot(prevFwd) < Math.cos(CUT_ANGLE);
}

/**
 * Per-frame bookkeeping. begin() jitters the camera for the scene, depth and
 * composite passes; end() restores it and records this frame's unjittered
 * matrices as next frame's "previous".
 */
export function createTemporalState({ now = () => performance.now() } = {}) {
  const prevView = new T.Matrix4(),
    prevProj = new T.Matrix4(),
    prevCam = new T.Matrix4(),
    proj = new T.Matrix4(),
    projInv = new T.Matrix4(),
    savedProj = new T.Matrix4(),
    savedProjInv = new T.Matrix4();
  const jitter = new T.Vector2();
  let frame = 0,
    width = 0,
    height = 0,
    lastTime = -Infinity,
    valid = false,
    pending = "start";

  const state = {
    jitter,
    /** Unjittered projection of the current frame (and its inverse). */
    proj,
    projInv,
    prevView,
    prevProj,
    /** Why the last begin() dropped history, or null if it kept it. */
    resetReason: null as string | null,
    get frame() {
      return frame;
    },
    get historyValid() {
      return valid;
    },
    /** Drop history on the next frame (teleport, scene switch, ...). */
    reset(reason = "manual") {
      pending ??= reason;
    },
    begin(
      camera: T.PerspectiveCamera,
      w: number,
      h: number,
      {
        jitter: jitterOn = true,
        phases = JITTER_PHASES,
        history = { width: w, height: h }, // where that isn't the size drawn
      } = {},
    ) {
      camera.updateMatrixWorld();
      const t = now();
      let reason = pending;
      if (!reason && (history.width !== width || history.height !== height))
        reason = "resize";
      if (!reason && t - lastTime > STALL_SECONDS * 1000) reason = "stall";
      if (!reason && isCameraCut(prevCam, camera.matrixWorld)) reason = "cut";
      pending = null!;
      lastTime = t;
      ({ width, height } = history);
      valid = !reason;
      state.resetReason = reason;

      proj.copy(camera.projectionMatrix);
      projInv.copy(camera.projectionMatrixInverse);
      savedProj.copy(camera.projectionMatrix);
      savedProjInv.copy(camera.projectionMatrixInverse);
      if (jitterOn) {
        const [jx, jy] = jitterAt(frame, phases);
        jitter.set(jx, jy);
        jitterProjection(camera.projectionMatrix, jx, jy, w, h);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      } else jitter.set(0, 0);
      if (!valid) {
        // No usable previous frame: reproject onto itself.
        prevView.copy(camera.matrixWorld).invert();
        prevProj.copy(proj);
      }
      return state;
    },
    end(camera: T.PerspectiveCamera) {
      camera.projectionMatrix.copy(savedProj);
      camera.projectionMatrixInverse.copy(savedProjInv);
      prevView.copy(camera.matrixWorld).invert();
      prevProj.copy(proj);
      prevCam.copy(camera.matrixWorld);
      frame++;
    },
  };
  return state;
}
