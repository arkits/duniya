// Being stared at. Stand close to somebody, look straight at them for about a
// second, and they notice: they turn round and look back. Whoever they are
// with catches on after them. Plain logic, no three.js.
//
//   const stare = createStare({ people })
//   stare.update(dt, gaze)     once a frame; gaze is null while driving etc.
//
// Each cluster (a group, or strangers standing together) has a temper of its
// own, always the same one: some square up and hold the player's eye, some
// only peek and look away, some hardly care. While somebody looks back they
// carry a `regard`: which way to turn the body, the chest and the head. The
// simulation (crowd-ai.ts, commuters.ts) turns the body, the renderer the rest.
import type { Gaze, Onlooker } from "../types/crowd.ts";

/** How a cluster takes being stared at. Times in seconds, angles in radians. */
export interface Temper {
  name: string;
  patience: number; // stared at this long before the first one notices
  spread: number; // until the next one does
  share: number; // of the others who bother to look
  hold: [number, number]; // how long they look back
  rest: [number, number]; // looking elsewhere before the next time
  after: number; // how long they go on once the player looks away
  slack: number; // how far off square the body may stay
  pace: number; // rad/s turning round
  stops: boolean; // walkers stop for it, rather than look in passing
}

export const TEMPERS: Temper[] = [
  {
    name: "bold",
    patience: 0.8,
    spread: 0.3,
    share: 1,
    hold: [12, 22],
    rest: [1, 2],
    after: 2.4,
    slack: 0.06,
    pace: 2.7,
    stops: true,
  },
  {
    name: "curious",
    patience: 1,
    spread: 0.5,
    share: 0.85,
    hold: [5, 10],
    rest: [1.5, 3.5],
    after: 1.3,
    slack: 0.3,
    pace: 2.2,
    stops: true,
  },
  {
    name: "wary",
    patience: 1.3,
    spread: 0.8,
    share: 0.65,
    hold: [2.5, 5],
    rest: [1.5, 3],
    after: 0.9,
    slack: 0.7,
    pace: 1.7,
    stops: false,
  },
  {
    name: "shy",
    patience: 1.1,
    spread: 1,
    share: 0.5,
    hold: [0.9, 1.8],
    rest: [1.6, 3.2],
    after: 0.2,
    slack: 0.75,
    pace: 2,
    stops: false,
  },
  {
    name: "aloof",
    patience: 2.3,
    spread: 1.2,
    share: 0.35,
    hold: [1.6, 3.2],
    rest: [4, 8],
    after: 0.4,
    slack: 0.55,
    pace: 1.5,
    stops: false,
  },
];

const REACH = 4.5; // m from the player
const LOST = 7; // m at which they give up looking back
const STROLL = 1; // m/s; anyone faster is passing by, not staring
const SLIP = 0.35; // s the eye may wander off without starting over
const HEAD = 0.6, // rad the neck turns
  CHEST = 0.24; // and the shoulders on top of it
const SIGHT = 1.9; // rad to either side that they can see without turning
const EYE = 1.58; // m, the player's eyes
// Too busy to notice, and those with their hands full: only the head turns.
const AWAY = new Set(["stagger", "fallen", "dodge", "fight", "flee"]);
const FIXED = new Set([
  "vendor",
  "cook",
  "ordering",
  "photographer",
  "poser",
  "football",
  "cricket",
  "feeder",
  "observer",
]);
const ROUTES = new Set(["wander", "slot"]);

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));
const part = (v: number) => v - Math.floor(v);
const between = ([a, b]: [number, number], t: number) => a + (b - a) * t;

/** The temper of these people, whichever of them is looked at first. */
export function temperOf(members: Onlooker[]): Temper {
  // Made from a random number each of them already has.
  let sum = 0;
  for (const a of members) sum += part(a.gesture * 7.31);
  const temper = TEMPERS[Math.floor(part(sum * 5.17) * TEMPERS.length)],
    k = 0.8 + 0.45 * part(sum * 11.3);
  return {
    ...temper,
    patience: temper.patience * k,
    spread: temper.spread * k,
  };
}

/** Whoever belongs with `first`: their group, or those standing around. */
export function clusterOf(first: Onlooker, people: Onlooker[]): Onlooker[] {
  if (first.group) return first.group.members.slice();
  const out = [first];
  for (let i = 0; i < out.length && out.length < 8; i++)
    for (const b of people) {
      const a = out[i];
      if (b.group || out.includes(b) || b.moving !== a.moving) continue;
      if ((b.x - a.x) ** 2 + (b.z - a.z) ** 2 > 1.6 ** 2) continue;
      // Walking: only those keeping step.
      if (a.moving && Math.hypot(a.vx - b.vx, a.vz - b.vz) > 0.4) continue;
      out.push(b);
    }
  return out;
}

const attentive = (a: Onlooker) =>
  !a.dead && a.mood.state === "calm" && a.mood.life > 0 && !AWAY.has(a.mode);

/** Whom the player is looking at, if anyone within reach. */
export function staredAt(gaze: Gaze, people: Onlooker[]): Onlooker | null {
  const { eye, dir, at } = gaze,
    l = Math.hypot(dir.x, dir.z);
  if (l < 0.5) return null; // at the sky or their own feet
  const fx = dir.x / l,
    fz = dir.z / l;
  let found: Onlooker | null = null,
    best = 1.25;
  for (const a of people) {
    const px = a.x - at.x,
      pz = a.z - at.z;
    if (px * px + pz * pz > REACH * REACH || Math.abs(a.y - at.y) > 1.6)
      continue;
    // Nobody between the camera and the player's back.
    if (px * fx + pz * fz < 0.1 || !attentive(a)) continue;
    const ex = a.x - eye.x,
      ez = a.z - eye.z,
      depth = ex * fx + ez * fz,
      height = eye.y + (dir.y / l) * depth - a.y;
    const top = (a.seated ? 0.6 : 1) * a.height;
    if (height < -0.5 || height > top + 0.6) continue;
    const off = Math.abs(ex * fz - ez * fx) / (0.36 + 0.045 * depth);
    if (off > 1) continue;
    const score = off + 0.05 * Math.hypot(px, pz);
    if (score < best) {
      best = score;
      found = a;
    }
  }
  return found;
}

interface Member {
  a: Onlooker;
  notice: number; // s of staring until they do
  rest: number; // s before they look again
}
interface Watch {
  temper: Temper;
  member: Member;
  hold: number;
  after: number;
  turning: boolean;
}

export function createStare({
  people,
  rnd = Math.random,
}: {
  /** Everyone who might be near. */
  people: () => Onlooker[];
  rnd?: () => number;
}) {
  let cluster: { temper: Temper; members: Member[] } | null = null,
    time = 0, // s they have been stared at
    slip = 0;
  const watching = new Map<Onlooker, Watch>();

  function approach(first: Onlooker, all: Onlooker[]) {
    const members = clusterOf(first, all),
      temper = temperOf(members);
    // Word spreads outwards from whoever is stared at.
    const far = (a: Onlooker) => (a.x - first.x) ** 2 + (a.z - first.z) ** 2;
    members.sort((a, b) => far(a) - far(b));
    let rank = 0;
    cluster = {
      temper,
      members: members.map((a) => ({
        a,
        notice:
          a === first || part(a.gesture * 3.77) < temper.share
            ? temper.patience +
              rank++ * temper.spread * (0.7 + 0.6 * part(a.gesture * 9.13))
            : Infinity,
        rest: 0,
      })),
    };
    time = slip = 0;
  }

  // Which way to turn. False once they cannot see the player any more.
  function face(a: Onlooker, w: Watch, at: Gaze["at"]) {
    const dx = at.x - a.x,
      dz = at.z - a.z,
      d = Math.hypot(dx, dz);
    if (d > LOST) return false;
    const bearing = Math.atan2(dx, dz),
      off = wrap(bearing - a.yaw),
      { slack, pace, stops } = w.temper;
    const stop = ROUTES.has(a.mode) && stops,
      walking = a.moving && !stop;
    const turns = !a.seated && !walking && !FIXED.has(a.role);
    if (!turns && Math.abs(off) > SIGHT) return false;
    // Feet stay put until the player has moved some way round.
    if (Math.abs(off) > slack + 0.25) w.turning = true;
    else if (Math.abs(off) < slack + 0.02) w.turning = false;
    const eyes = (a.seated ? 0.5 : 0.94) * a.height;
    a.regard = {
      yaw:
        turns && w.turning
          ? bearing - Math.sign(off) * slack
          : turns
            ? a.yaw
            : null,
      pace,
      stop,
      head: clamp(off, HEAD),
      chest: clamp(off - clamp(off, HEAD), CHEST),
      pitch: clamp(Math.atan2(a.y + eyes - at.y - EYE, Math.max(d, 0.5)), 0.42),
    };
    return true;
  }

  function update(dt: number, gaze: Gaze | null) {
    const still = gaze && gaze.speed < STROLL;
    const all = still ? people() : [],
      target = still && staredAt(gaze, all);
    let chosen = target && cluster?.members.find((m) => m.a === target);
    if (!chosen && cluster && (slip += dt) > SLIP) cluster = null;
    if (target && !cluster) {
      approach(target, all);
      chosen = cluster!.members[0];
    }
    if (chosen) {
      slip = 0;
      time += dt;
      const { temper, members } = cluster!;
      // Even those who could not care less, once they are singled out.
      if (chosen.notice === Infinity)
        chosen.notice = time + 0.6 * temper.patience;
      for (const member of members) {
        const { a } = member;
        if (watching.has(a) || (member.rest -= dt) > 0) continue;
        if (time < member.notice || !attentive(a)) continue;
        watching.set(a, {
          temper,
          member,
          hold: between(temper.hold, rnd()),
          after: temper.after * (0.6 + 0.8 * rnd()),
          turning: false,
        });
      }
    }

    for (const [a, w] of watching) {
      if (chosen && cluster!.members.includes(w.member)) w.hold -= dt;
      else w.after -= dt;
      if (
        gaze &&
        w.hold > 0 &&
        w.after > 0 &&
        attentive(a) &&
        face(a, w, gaze.at)
      )
        continue;
      w.member.rest = between(w.temper.rest, rnd());
      a.regard = null;
      watching.delete(a);
    }
  }
  return { update };
}
