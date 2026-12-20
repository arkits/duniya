// Which casters throw a shadow into view.
//
// A shadow map covers all sides of the player, though most of what stands
// there throws its shadow where nobody looks. Follow each caster down its
// shadow instead: if all of that stays beside, above or behind the view, the
// map can do without it and the picture is the same.
import { Vector3 } from "three";
import type { Box3, PerspectiveCamera, Vector3Like } from "three";

/** The lowest that anything in the open city can catch a shadow, in metres. */
const SEABED = -4;

interface Side {
  /** Points into the view. */
  normal: Vector3;
  offset: number;
  /** How fast a shadow comes into view on its way down. */
  closing: number;
}

export function createShadowReach() {
  const back = new Vector3(),
    right = new Vector3(),
    up = new Vector3(),
    eye = new Vector3();
  const views: Side[][] = [];
  let used = 0,
    floor = SEABED,
    steep = 1; // how far down a shadow gets for each metre it is long

  const blank = (): Side[] =>
    Array.from({ length: 4 }, () => ({
      normal: new Vector3(),
      offset: 0,
      closing: 0,
    }));

  /** Anything behind the eye is outside one of the sides as well. */
  function add(
    camera: PerspectiveCamera,
    turn: number,
    slide: number,
    water?: number,
  ) {
    const sides = (views[used++] ??= blank()),
      p = camera.projectionMatrix.elements;
    camera.matrixWorld.extractBasis(right, up, back);
    eye.setFromMatrixPosition(camera.matrixWorld);
    // The slopes of the sides, which a view offset makes uneven.
    const slopes = [
      (1 + p[8]) / p[0],
      (1 - p[8]) / p[0],
      (1 + p[9]) / p[5],
      (1 - p[9]) / p[5],
    ];
    sides.forEach((side, i) => {
      const angle = Math.min(Math.PI / 2, Math.atan(slopes[i]) + turn);
      side.normal
        .copy(i < 2 ? right : up)
        .multiplyScalar(i % 2 ? Math.cos(angle) : -Math.cos(angle))
        .addScaledVector(back, -Math.sin(angle));
      side.offset = slide - side.normal.dot(eye);
      if (water === undefined) return;
      // The same view upside down, from below the water.
      side.normal.y *= -1;
      side.offset += 2 * side.normal.y * -water;
    });
  }

  const sees = (test: (sides: Side[]) => boolean) => {
    for (let i = 0; i < used; i++) if (test(views[i])) return true;
    return !used;
  };

  return {
    /** Nothing is left out until the next aim(). */
    open() {
      used = 0;
    },
    /**
     * @param towards unit vector to the sun
     * @param turn how far the camera may yet turn, in radians
     * @param slide and move, in metres
     * @param water height of the puddles, if there are any in view: what they
     *   show has shadows on it too
     */
    aim(
      camera: PerspectiveCamera,
      towards: Vector3Like,
      turn: number,
      slide: number,
      water?: number,
    ) {
      used = 0;
      add(camera, turn, slide);
      if (water !== undefined) add(camera, turn, slide, water);
      steep = Math.max(0.02, towards.y);
      floor = eye.y > SEABED ? SEABED : eye.y - 40;
      for (let i = 0; i < used; i++)
        for (const side of views[i]) {
          const { x, y, z } = side.normal;
          side.closing = Math.max(
            0,
            -(x * towards.x + y * towards.y + z * towards.z),
          );
        }
    },
    sphere({ x, y, z }: Vector3Like, radius: number) {
      const length = Math.max(0, y + radius - floor) / steep;
      return sees((sides) => {
        for (const { normal, offset, closing } of sides)
          if (
            normal.x * x + normal.y * y + normal.z * z + offset + radius <
            -closing * length
          )
            return false;
        return true;
      });
    },
    box({ min, max }: Box3) {
      const length = Math.max(0, max.y - floor) / steep;
      return sees((sides) => {
        for (const { normal: n, offset, closing } of sides)
          if (
            n.x * (n.x > 0 ? max.x : min.x) +
              n.y * (n.y > 0 ? max.y : min.y) +
              n.z * (n.z > 0 ? max.z : min.z) +
              offset <
            -closing * length
          )
            return false;
        return true;
      });
    },
  };
}
export type ShadowReach = ReturnType<typeof createShadowReach>;
