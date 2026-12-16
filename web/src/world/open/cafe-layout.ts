// The café row across the road from the Carter Road promenade, in the frame of
// that pin. Everything faces the sea, along -u.
export const cafe = {
  floor: -0.24,
  deck: 9.5,
  front: 13.6,
  back: 22,
  from: -18,
  middle: -11.5,
  to: -5,
  height: 11.2,
};
export const bungalow = { front: 15.6, back: 22.5, from: -3.2, to: 8.6 };
export const counter = { u: 12.55, v: -8.3, w: 0.62, d: 4.1, h: 1.02 };
export const CHAIR = 0.44;
/** Tables on the pavement. `seats` are taken, as a side along the street. */
export const tables = [
  { u: 11.5, v: -16.7, parasol: false, seats: [-1, 1] },
  { u: 11.1, v: -13.2, parasol: true, seats: [1] },
  { u: 12.1, v: 0.4, parasol: true, seats: [-1, 1] },
  { u: 12.4, v: 5.2, parasol: true, seats: [-1] },
];
export const CHAIR_GAP = 0.84;
/** Posts by the kerb that hold up the lights. */
export const festoon = [cafe.from + 0.4, cafe.middle, cafe.to - 0.4, 2.4, 8.2];
export const menus = [
  { u: 9.95, v: -17.6, turn: -2.5 },
  { u: 10.2, v: -4.2, turn: -2.1 },
];

type Box = (
  x: number,
  z: number,
  width: number,
  depth: number,
  top: number,
  seat?: boolean,
) => void;
export function cafeWalls(box: Box) {
  const { front, back, from, to, height } = cafe;
  box((front + back) / 2, (from + to) / 2, back - front, to - from, height);
  const b = bungalow;
  box((b.front + b.back) / 2, (b.from + b.to) / 2, 6.9, b.to - b.from, 8);
  box(counter.u, counter.v, counter.w, counter.d, 1.1);
  for (const t of tables) {
    box(t.u, t.v, 0.8, 0.8, 0.9);
    // Out to the backrest of each chair.
    for (const side of [-1, 1])
      box(t.u, t.v + side * CHAIR_GAP, 0.42, 0.43, 0.82, true);
  }
  for (const v of festoon) box(cafe.deck + 0.15, v, 0.12, 0.12, 2.9);
  for (const m of menus) box(m.u, m.v, 0.55, 0.55, 1);
}
