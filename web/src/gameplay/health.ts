// How much the player can take on foot and at the wheel, and what hurts. The
// arenas keep score their own way. Pure data and functions, no three.js.
//
//   const health = createHealth()
//   health.hurt(amount)      -> true for the blow that finishes them
//   health.step(dt)          heals once nothing has hurt for a while
//   health.feed(amount)      a bite of something: heals at once
//   health.sap(amount)       takes it back, though never the last of it
//   health.left, .sting      0..1: what remains, how fresh the last blow is
//   health.reset()

export const FULL = 100;
export const REST = 6; // s without a scratch before it heals
export const HEAL = 7; // a second
export const LOW = 0.3; // of full: the HUD warns
export const DREGS = 10; // what a bad stomach always leaves
export const BILL = 300; // ₹ the hospital asks
export const PUNCH = 7;
export const GUARD_BREAK = 10; // the punch that gets through a broken guard

const over = (v: number, from: number, rate: number) =>
  Math.max(0, v - from) * rate;
/** Thrown by a car, a blast or a crashing bike, at `speed` m/s. */
export const knockHarm = (speed: number) => over(speed, 3, 6.5);
/** Inside a vehicle that lost `dv` m/s in one hit. */
export const crashHarm = (dv: number) => over(dv, 9, 4);
/** Caught in the open by an explosion `size` (1 for a car's tank), besides
 * what being thrown by it does. */
export const blastHarm = (distance: number, reach: number, size: number) =>
  100 * size * Math.max(0, 1 - distance / reach) ** 2;
/** Landed on solid ground at `speed` m/s; a 3 m drop does no harm. */
export const fallHarm = (speed: number) => over(speed, 12, 8);

export function createHealth() {
  let left = FULL,
    rest = 0, // s before healing starts
    sting = 0;
  return {
    hurt(amount: number) {
      if (!(amount > 0) || !left) return false;
      left = Math.max(0, left - amount);
      rest = REST;
      sting = Math.min(1, Math.max(sting, 0.35 + amount / 50));
      return !left;
    },
    step(dt: number) {
      sting = Math.max(0, sting - 1.6 * dt);
      if (!left) return;
      rest = Math.max(0, rest - dt);
      if (!rest) left = Math.min(FULL, left + HEAL * dt);
    },
    feed(amount: number) {
      if (left) left = Math.min(FULL, left + Math.max(0, amount));
    },
    sap(amount: number) {
      left = Math.max(Math.min(left, DREGS), left - amount);
      rest = REST;
    },
    reset() {
      left = FULL;
      rest = sting = 0;
    },
    get left() {
      return left / FULL;
    },
    get sting() {
      return sting;
    },
    get dead() {
      return !left;
    },
  };
}
