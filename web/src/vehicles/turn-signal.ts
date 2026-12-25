// When the amber lamps flash, and on which side. Traffic knows where it will
// turn and says so (`signal` in vehicles/street-traffic.ts). The player has no
// lever to work, so theirs goes by the steering.
export const FLASH = 0.68; // s from one flash to the next, half of it dark
const TURNING = 0.16, // rad of lock that is more than keeping to the lane
  STRAIGHT = 0.06,
  MEANT = 0.25, // s it has to be held for
  CANCEL = 0.5; // s with the wheels straight before it goes off
const LEAST = 3; // flashes

export interface Driver {
  steer: number; // rad, + to the left
  signal?: number; // 1 left, -1 right, 0 neither; unset if it goes by `steer`
}

/** @returns a step that tells which side is lit: 1 left, -1 right, 0 neither */
export function turnSignal() {
  let side = 0,
    time = 0,
    held = 0,
    straight = 0;
  function set(next: number) {
    if (next !== side) time = 0;
    side = next;
    held = straight = 0;
  }
  return (dt: number, driver: Driver | null) => {
    time += dt;
    if (!driver) set(0);
    else if (driver.signal !== undefined) set(driver.signal);
    else {
      const { steer } = driver,
        wanted = Math.abs(steer) > TURNING ? Math.sign(steer) : 0;
      held = wanted && wanted !== side ? held + dt : 0;
      straight = steer * side > STRAIGHT ? 0 : straight + dt;
      if (held > MEANT) set(wanted);
      else if (side && straight > CANCEL && time > LEAST * FLASH) set(0);
    }
    return time % FLASH < FLASH / 2 ? side : 0;
  };
}
