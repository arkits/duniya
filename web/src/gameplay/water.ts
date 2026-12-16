// The sea and the lakes as things happen to them: bullets, falling crates,
// blasts and swimmers. Ties the ripples (physics/waves.ts), the spray
// (render/splash.ts), the drawn surface (render/water-surface.ts) and what
// floats (physics/buoyancy.ts) together around the player.
//
//   const water = createWater({ scene, sea, coast, beach, space, ... });
//   water.level(x, z)            still level there, or null on dry land
//   water.height(x, z)           the moving surface, or null
//   water.enter(x, z, kg, m/s)   something fell in
//   water.strike(point, dir)     a bullet
//   water.blast(point, size)
//   water.wade(dt, ...)          legs or a swimmer pushing through
//   water.update(dt, seconds, pos)   once a frame, before drawing
//   water.look(camera, evening)      once the camera stands where it will
import * as T from "three";
import { createBuoyancy } from "../physics/buoyancy.ts";
import { shoal, swell, swellScale } from "../physics/swell.ts";
import { createWaves } from "../physics/waves.ts";
import { createSpray, splashRadius, splashSpeed } from "../render/splash.ts";
import { createWaterSurface } from "../render/water-surface.ts";
import { SEA_LEVEL } from "../render/atmosphere.ts";
import { underwater } from "../render/underwater.ts";
import type { Space } from "../physics/space.ts";
import type { Corner } from "../render/water-surface.ts";
import type { Point, XZ } from "../types/vehicles.ts";

/** Where there is water, and what is under it (world/coast.ts). */
interface Shores {
  plane(x: number, z: number): number | null;
  floor(x: number, z: number): number;
  footing(x: number, z: number, r?: number): number;
}
/** The breakers on the beach, which are a mesh of their own. */
interface Beach {
  cover(x: number, z: number): number;
  level(x: number, z: number, t: number): number;
}
interface WaterOptions {
  scene: T.Scene;
  sea: T.ShaderMaterial;
  coast: Shores;
  beach: Beach;
  space: Space;
  low?: boolean;
  /** Something splashed: `strength` 0..1. */
  heard?: (strength: number, at: Point) => void;
}

const BULLET = 0.4; // m: what a pistol round opens in the water
const SLACK = 3.2; // m the player may stray from the middle of the square
const DRY = 0.02; // m of water that still counts as none

export function createWater({
  scene,
  sea,
  coast,
  beach,
  space,
  low = false,
  heard = () => {},
}: WaterOptions) {
  const waves = createWaves(
    low ? { cells: 160, size: 0.3 } : { cells: 256, size: 0.2 },
  );
  const surface = createWaterSurface(scene, sea, { waves, low });
  const side = surface.lattice + 1,
    step = surface.step;
  const corners: Corner[] = Array.from({ length: side * side }, () => ({
    wet: false,
    depth: 0,
    cover: 0,
  }));
  // What was asked of the map for each corner, so a shift asks only for the
  // new ones.
  let planes: (number | null)[] = Array(side * side).fill(null),
    floors = new Float32Array(side * side);
  let time = 0,
    still: number | null = null, // level of the water in the square
    placed = false,
    row = 0,
    stale = false,
    off = false;

  function level(x: number, z: number) {
    const plane = off ? null : coast.plane(x, z);
    return plane !== null && coast.floor(x, z) < plane - DRY ? plane : null;
  }
  /** Depth and surf cover from the lattice, or straight from the map. */
  const spot = { depth: 0, cover: 0 };
  function sound(x: number, z: number, plane: number) {
    const u = (x - waves.x0) / step,
      v = (z - waves.z0) / step,
      i = Math.floor(u),
      j = Math.floor(v);
    if (still === plane && i >= 0 && j >= 0 && i < side - 1 && j < side - 1) {
      const k = j * side + i,
        s = u - i,
        t = v - j,
        a = corners[k],
        b = corners[k + 1],
        c = corners[k + side],
        d = corners[k + side + 1];
      const mix = (p: number, q: number, r: number, w: number) =>
        (p * (1 - s) + q * s) * (1 - t) + (r * (1 - s) + w * s) * t;
      spot.depth = mix(a.depth, b.depth, c.depth, d.depth);
      spot.cover = mix(a.cover, b.cover, c.cover, d.cover);
    } else {
      spot.depth = plane - coast.floor(x, z);
      spot.cover = beach.cover(x, z);
    }
    return spot;
  }
  /** 1 well inside the square, 0 at its edge, as the shader has it. */
  function within(x: number, z: number) {
    const q = Math.max(
      Math.abs((x - waves.x0) / waves.span - 0.5),
      Math.abs((z - waves.z0) / waves.span - 0.5),
    );
    const t = Math.min(1, Math.max(0, (q - 0.4) / 0.09));
    return 1 - t * t * (3 - 2 * t);
  }
  function height(x: number, z: number) {
    const plane = off ? null : coast.plane(x, z);
    if (plane === null) return null;
    const { depth, cover } = sound(x, z, plane);
    if (depth < -0.6) return null;
    const open =
      swell(x, z, time) * swellScale(plane) * shoal(depth) +
      waves.height(x, z) * (still === plane ? 1 : 0);
    const y = plane + within(x, z) * open;
    if (cover <= 0) return depth > DRY ? y : null;
    const surf = beach.level(x, z, time) + waves.height(x, z),
      top = y + (surf - y) * cover;
    // A wave runs up sand that lies above the still sea.
    return top > plane - depth + DRY ? top : null;
  }
  function slope(x: number, z: number, out: { x: number; z: number }) {
    const e = 0.25,
      c = height(x, z) ?? 0;
    out.x = ((height(x + e, z) ?? c) - (height(x - e, z) ?? c)) / (2 * e);
    out.z = ((height(x, z + e) ?? c) - (height(x, z - e) ?? c)) / (2 * e);
    return out;
  }

  const spray = createSpray(scene, {
    surface: height,
    floor: coast.floor,
    low,
  });
  spray.onDrop = (x, z, size) => {
    // Every drop leaves its own little ring.
    if (size > 0.006 && Math.random() < 0.4)
      waves.press(x, z, 0.14, -1.2 * size, 0, 0.1);
  };
  /** A hole of this radius: its water goes into the rim around it. */
  function dent(x: number, z: number, r: number, froth: number) {
    const deep = Math.min(0.5, 0.55 * r);
    waves.press(x, z, 1.9 * r, deep / 1.9 ** 2, 0, 0.5 * froth);
    waves.press(x, z, r, -deep, -0.35 * splashSpeed(r), froth);
  }
  function open(x: number, z: number, radius: number, depth = 9) {
    const y = height(x, z);
    if (y === null) return;
    // No hole is deeper than the water.
    const r = Math.min(radius, 0.25 + 0.8 * Math.max(0, depth));
    dent(x, z, r, Math.min(1, 0.35 + r));
    spray.splash(x, y, z, r);
    spray.bubbles(x, y - 0.25 - 0.3 * r, z, 10 + 50 * r, 0.6 * r);
    heard(Math.min(1, r / 1.1), { x, y, z });
  }
  let quiet = 0; // s until small splashes may be heard again
  function enter(x: number, z: number, mass: number, speed: number, r = 1) {
    const plane = off ? null : coast.plane(x, z);
    if (plane === null) return;
    const { depth } = sound(x, z, plane);
    const radius = Math.min(
      splashRadius(0.5 * mass * speed * speed),
      0.2 + 1.5 * r,
    );
    if (radius > 0.09 || quiet <= 0) open(x, z, radius, depth);
    quiet = 0.05;
  }
  const stir = (x: number, z: number, r: number, speed: number) =>
    waves.press(x, z, Math.min(1, r), 0, 0.06 * speed, 0);
  const buoyancy = createBuoyancy(space, { height, slope, enter, stir });
  space.soak = buoyancy.hold;

  function ask(i: number, j: number) {
    const x = waves.x0 + i * step,
      z = waves.z0 + j * step,
      k = j * side + i;
    const plane = coast.plane(x, z),
      floor = plane === null ? 0 : Math.max(-1e3, coast.floor(x, z));
    const changed = planes[k] !== plane || Math.abs(floors[k] - floor) > 0.01;
    planes[k] = plane;
    floors[k] = floor;
    return changed;
  }
  /** Move the square under the player, keeping what is known of it. */
  function follow(x: number, z: number) {
    const cx = waves.x0 + waves.span / 2,
      cz = waves.z0 + waves.span / 2;
    if (placed && Math.abs(x - cx) < SLACK && Math.abs(z - cz) < SLACK) {
      // Tiles arrive and change while one stands still: look again, a row at
      // a time.
      for (let i = 0; i < side; i++) stale = ask(i, row) || stale;
      row = (row + 1) % side;
      if (stale && row === 0) settle(x, z);
      return;
    }
    const x0 = waves.x0,
      z0 = waves.z0;
    waves.centre(x, z, step);
    const di = Math.round((waves.x0 - x0) / step),
      dj = Math.round((waves.z0 - z0) / step);
    const was = planes,
      had = floors;
    planes = Array(side * side);
    floors = new Float32Array(side * side);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const a = i + di,
          b = j + dj;
        if (placed && a >= 0 && b >= 0 && a < side && b < side) {
          planes[j * side + i] = was[b * side + a];
          floors[j * side + i] = had[b * side + a];
        } else ask(i, j);
      }
    placed = true;
    settle(x, z);
  }
  /** Which water the square shows, and its shape. */
  function settle(x: number, z: number) {
    stale = false;
    let best = Infinity,
      found: number | null = null;
    for (let j = 0, k = 0; j < side; j++)
      for (let i = 0; i < side; i++, k++) {
        const plane = planes[k];
        if (plane === null || floors[k] > plane - DRY) continue;
        const d =
          (waves.x0 + i * step - x) ** 2 + (waves.z0 + j * step - z) ** 2;
        if (d < best) ((best = d), (found = plane));
      }
    if (found !== still) waves.calm();
    still = found;
    if (still === null) return surface.hide();
    const sealed = Math.abs(still - SEA_LEVEL) < 0.01;
    for (let j = 0, k = 0; j < side; j++)
      for (let i = 0; i < side; i++, k++) {
        const plane = planes[k],
          c = corners[k];
        c.wet = plane !== null && Math.abs(plane - still) < 0.3;
        c.depth = c.wet ? still - floors[k] : -1;
        c.cover = sealed
          ? beach.cover(waves.x0 + i * step, waves.z0 + j * step)
          : 0;
      }
    const ratio = waves.size / step;
    waves.shape((i, j) => {
      const u = Math.min(side - 1.001, (i + 0.5) * ratio),
        v = Math.min(side - 1.001, (j + 0.5) * ratio),
        a = Math.floor(u),
        b = Math.floor(v),
        s = u - a,
        t = v - b,
        k = b * side + a;
      const at = (n: number) =>
        // The run-up wets the sand a little above the still sea.
        corners[n].depth + 0.35 * corners[n].cover;
      return (
        (at(k) * (1 - s) + at(k + 1) * s) * (1 - t) +
        (at(k + side) * (1 - s) + at(k + side + 1) * s) * t
      );
    });
    surface.shape(still, corners);
  }

  let stride = 0,
    spurt = 0, // drops owed off a vehicle's wheels
    rush = 0;
  const head = new T.Vector3(),
    heel = new T.Vector3();
  return {
    waves,
    spray,
    level,
    height,
    floor: coast.floor,
    enter,
    /** For tests and the HUD: the level the square shows. */
    get still() {
      return still;
    },
    get time() {
      return time;
    },
    /** A round goes in at `point`, flying along `dir`. */
    strike(point: Point, dir: Point, size = 1) {
      const y = height(point.x, point.z) ?? point.y,
        r = BULLET * size;
      dent(point.x, point.z, 0.75 * r, 0.7);
      spray.column(point.x, y, point.z, dir.x, dir.z, r);
      // It drags a string of air down after it.
      for (let i = 1; i < 7; i++)
        spray.bubbles(
          point.x + dir.x * 0.16 * i,
          y + dir.y * 0.16 * i - 0.05,
          point.z + dir.z * 0.16 * i,
          3,
          0.03,
        );
      heard(0.28 * size, { x: point.x, y, z: point.z });
    },
    blast(at: Point, size: number) {
      const y = height(at.x, at.z);
      if (y === null || at.y - y > 2.5 * size) return false;
      open(at.x, at.z, 2.4 * size, 9);
      return true;
    },
    plip(x: number, z: number, speed: number) {
      waves.press(x, z, 0.14, -0.012, -0.05 * speed, 0.15);
      const y = height(x, z);
      if (y !== null) spray.flick(x, y, z, 0, 0.9, 0, 3);
    },
    /**
     * Someone moving through the water. `v` is their speed, `depth` how much
     * of them is in it; `swimming` is for arms and legs rather than shins.
     */
    wade(
      dt: number,
      at: XZ,
      v: XZ,
      { depth, swimming = false }: { depth: number; swimming?: boolean },
    ) {
      const speed = Math.hypot(v.x, v.z);
      if (depth < 0.03 || speed < 0.15) return;
      const nx = v.x / speed,
        nz = v.z / speed,
        bulk = Math.min(1, depth / 0.6);
      // Water piles up ahead and is drawn down behind: that is the wake.
      const reach = swimming ? 0.5 : 0.22,
        push = Math.min(1.1, 0.5 * speed) * bulk * 5 * dt;
      waves.press(at.x + nx * reach, at.z + nz * reach, 0.32, 0, push, 0);
      waves.press(
        at.x - nx * reach,
        at.z - nz * reach,
        0.36,
        0,
        -push * 0.79,
        swimming ? 1.1 * dt * speed : 0.5 * dt * speed,
      );
      stride += speed * dt;
      const pace = swimming ? 0.85 : speed > 3 ? 1.3 : 0.74;
      if (stride < pace) return;
      stride = 0;
      const y = height(at.x, at.z);
      if (y === null) return;
      const k = Math.min(1, speed / 4) * bulk,
        lead = swimming ? 0.6 : 0.2;
      spray.flick(
        at.x + nx * lead,
        y,
        at.z + nz * lead,
        nx * speed * 0.7,
        0.9 + 2.2 * k,
        nz * speed * 0.7,
        4 + 22 * k,
      );
      heard(swimming ? 0.07 : 0.05 + 0.16 * k, { x: at.x, y, z: at.z });
    },
    /**
     * A vehicle driving or drifting through the water: a bow wave, foam down
     * its sides and sheets of spray off the front wheels. `v` is its speed
     * along `yaw`, `depth` how deep it sits.
     */
    plough(
      dt: number,
      at: Point,
      yaw: number,
      v: number,
      { depth, half, wide }: { depth: number; half: number; wide: number },
    ) {
      const speed = Math.abs(v);
      if (depth < 0.04 || speed < 0.3) return;
      const s = Math.sign(v),
        nx = -Math.sin(yaw) * s,
        nz = -Math.cos(yaw) * s,
        bulk = Math.min(1, depth / 0.5),
        push = Math.min(1.6, 0.28 * speed) * bulk * 5 * dt,
        nose = half + 0.8;
      for (const side of [-0.6, 0.6]) {
        const ox = -nz * side * wide,
          oz = nx * side * wide;
        waves.press(
          at.x + nx * nose + ox,
          at.z + nz * nose + oz,
          0.75,
          0,
          push,
          0.1 * dt * speed,
        );
        waves.press(
          at.x - nx * nose + ox,
          at.z - nz * nose + oz,
          0.8,
          0,
          -push * 0.88,
          0.3 * dt * Math.min(9, speed),
        );
      }
      const k = Math.min(1, speed / 11) * bulk;
      spurt += dt * (4 + 26 * k);
      if (speed < 1.2) spurt = 0;
      while (spurt >= 1) {
        spurt--;
        const side = Math.random() < 0.5 ? -1 : 1,
          along = (0.3 + 0.7 * Math.random()) * nose,
          x = at.x + nx * along - nz * side * wide,
          z = at.z + nz * along + nx * side * wide,
          y = height(x, z);
        if (y === null) continue;
        const out = (0.8 + 3.2 * k) * side;
        spray.flick(
          x,
          y,
          z,
          nx * speed * 0.35 - nz * out,
          0.8 + 3.6 * k,
          nz * speed * 0.35 + nx * out,
          3 + Math.round(9 * k),
        );
      }
      rush += dt * (0.8 + 2.4 * k);
      if (rush < 1) return;
      rush = 0;
      heard(0.08 + 0.4 * k, { x: at.x, y: at.y, z: at.z });
    },
    /** Who the surface should show through: their two ends, or null. */
    body(a: T.Object3D | null, b?: T.Object3D | null) {
      if (!a || !b) return surface.body(null);
      surface.body(a.getWorldPosition(head), b.getWorldPosition(heel));
    },
    update(dt: number, seconds: number, pos: XZ, indoors = false) {
      time = seconds;
      quiet -= dt;
      if (indoors !== off) {
        off = indoors;
        placed = false;
        still = null;
        surface.hide();
        spray.clear();
        waves.calm();
      }
      if (off) return;
      follow(pos.x, pos.z);
      waves.step(dt);
      buoyancy.update(pos.x, pos.z);
      spray.update(dt, underwater.light);
      surface.update(seconds);
    },
    /** The eye: is it in the water? */
    look(camera: T.Camera, evening: number) {
      const { x, y, z } = camera.position,
        top = height(x, z);
      underwater.light = 1 - 0.84 * evening;
      underwater.time = time;
      underwater.on = top !== null && y < top + 0.2;
      if (top === null) return;
      underwater.level = top;
      underwater.green = swellScale(still ?? top) < 1 ? 1 : 0;
    },
    reset() {
      waves.calm();
      spray.clear();
      placed = false;
    },
  };
}
export type Water = ReturnType<typeof createWater>;
