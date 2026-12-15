// Unarmed combat on foot: LMB throws a jab, a cross and a hook in turn.
// Presses buffered during a punch chain into the next one; a pause longer
// than the combo window starts again with the jab. The hook floors people.
//
// No three.js import. People are { x, z } on the ground; yaw 0 faces +z.
//
//   const combo = createCombo()
//   combo.press()
//   combo.step(dt) -> punch spec at the moment of contact, else null
//   combo.current, combo.progress (0..1), combo.busy
//   pickTarget({ x, z, yaw }, people, reach, cone) -> nearest in front or null

export const PUNCHES = [
  // hand, total time (s), contact time (s), knock speed (m/s), reach (m)
  {
    name: "jab",
    hand: "Right",
    time: 0.34,
    strike: 0.12,
    force: 2.1,
    reach: 1.2,
  },
  {
    name: "cross",
    hand: "Left",
    time: 0.4,
    strike: 0.15,
    force: 2.7,
    reach: 1.25,
  },
  {
    name: "hook",
    hand: "Right",
    time: 0.56,
    strike: 0.24,
    force: 5.6,
    reach: 1.2,
  },
];
export const COMBO_WINDOW = 0.5; // s after a punch to carry on the combo
export const BUFFER = 0.45; // fraction of a punch after which a press queues
export const LOCK = 2.6; // m: turn to face the nearest person this close
export const CONE = 1.0; // rad either side of facing a punch can land

export function createCombo() {
  let index = -1, // punch in progress, -1 idle
    next = 0, // the punch the next press throws
    t = 0,
    since = Infinity, // s since the last punch ended
    queued = false,
    struck = false;
  function start() {
    index = since < COMBO_WINDOW ? next : 0;
    next = (index + 1) % PUNCHES.length;
    t = 0;
    struck = false;
    queued = false;
  }
  return {
    press() {
      if (index < 0) start();
      else if (t / PUNCHES[index].time > BUFFER) queued = true;
    },
    step(dt) {
      if (index < 0) {
        since += dt;
        return null;
      }
      t += dt;
      const p = PUNCHES[index];
      let hit = null;
      if (!struck && t >= p.strike) {
        struck = true;
        hit = p;
      }
      if (t >= p.time) {
        index = -1;
        since = 0;
        if (queued) start();
      }
      return hit;
    },
    cancel() {
      index = -1;
      queued = false;
      since = Infinity;
    },
    get busy() {
      return index >= 0;
    },
    get current() {
      return index >= 0 ? PUNCHES[index] : null;
    },
    get progress() {
      return index >= 0 ? Math.min(1, t / PUNCHES[index].time) : 0;
    },
  };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Nearest person within reach and inside the cone around facing. */
export function pickTarget(from, people, reach = LOCK, cone = Math.PI) {
  let best = null,
    bestD = reach;
  for (const q of people) {
    const dx = q.x - from.x,
      dz = q.z - from.z,
      d = Math.hypot(dx, dz);
    if (d >= bestD || d < 1e-3) continue;
    if (Math.abs(wrap(Math.atan2(dx, dz) - from.yaw)) > cone) continue;
    best = q;
    bestD = d;
  }
  return best;
}
