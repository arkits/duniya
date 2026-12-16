// The traffic light: a striped post with one head at eye level and another on
// a mast over the road. Its lights face +Z, towards those who stop for it, and
// the mast reaches out along +X. Both halves of the city draw the same one.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const lampColors = [0xff1004, 0xff9905, 0x00ff8f];

/** The shapes it is made of, for one scene. */
export const signalShapes = () => ({
  pole: new T.CylinderGeometry(1, 1, 1, 12),
  box: new T.BoxGeometry(),
  backing: new RoundedBoxGeometry(0.47, 1.24, 0.19, 2, 0.056),
  hood: new T.CylinderGeometry(
    0.147,
    0.157,
    0.218,
    18,
    1,
    true,
    -1.91,
    3.82,
  ).rotateX(-Math.PI / 2),
  lamp: new T.CircleGeometry(0.133, 24),
});

type Put = (
  shape: keyof ReturnType<typeof signalShapes>,
  finish: "iron" | "enamel" | "lens",
  tint: number,
  x: number,
  y: number,
  z: number,
  w?: number,
  h?: number,
  d?: number,
  rx?: number,
  rz?: number,
) => void;

export function drawSignal(put: Put) {
  const head = (x: number, y: number) => {
    put("backing", "enamel", 0x191e21, x, y, 0.117);
    put("box", "iron", 0x494e4b, x, y, -0.018, 0.139, 1.02, 0.115);
    for (let j = 0; j < 3; j++) {
      const h = y + 0.37 * (1 - j),
        turn = Math.PI / 2;
      put("pole", "iron", 0x37383a, x, h, 0.22, 0.162, 0.055, 0.162, turn);
      put("hood", "enamel", 0x1b1e1a, x, h, 0.343);
      put("lamp", "lens", lampColors[j], x, h, 0.25);
    }
  };
  put("pole", "iron", 0x54554f, 0, 3.21, 0, 0.098, 6.3, 0.098);
  put("pole", "iron", 0x333432, 0, 0.38, 0, 0.17, 0.54, 0.17);
  for (let i = 0; i < 7; i++) {
    const tint = i % 2 ? 0xeeb63b : 0x242526;
    put("pole", "enamel", tint, 0, 0.786 + i * 0.267, 0, 0.11, 0.264, 0.11);
  }
  const across = Math.PI / 2;
  put("pole", "iron", 0x595956, 1.91, 6.13, 0, 0.088, 4.05, 0.088, 0, across);
  put("pole", "iron", 0x555858, 0.79, 5.68, 0, 0.047, 1.815, 0.047, 0, -1.059);
  put("pole", "iron", 0x4f575a, 3.6, 5.76, 0, 0.059, 0.87, 0.059);
  head(3.6, 5.363);
  head(0, 3.16);
  for (const dy of [2.49, 3.813, 5.17, 6.23])
    put("pole", "iron", 0x878781, 0, dy, 0, 0.119, 0.054, 0.119);
}
