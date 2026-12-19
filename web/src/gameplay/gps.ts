// The GPS: a point picked on the city map (city-map.ts) becomes a route by
// road. It is drawn on both maps, painted on the road ahead (gps-trail.ts),
// and called out turn by turn at the top of the screen.
//
//   const gps = createGps({ scene, hud, streets, city, ground, label })
//   gps.aim({ x, z }, player)        plan the way there; gps.clear() ends it
//   gps.update(dt, at, yaw, driving) every frame in the city, or null to hide
//   gps.drawMap(ctx, unit)           inside a map's world transform
import type * as T from "three";
import { makeMarker } from "./fares.ts";
import {
  createPlanner,
  follow,
  laneAt,
  nextTurn,
  pointAt,
  type Course,
  type Stop,
} from "./gps-course.ts";
import { createTrail } from "./gps-trail.ts";
import { GPS_INK, fmtDist, minutes, onRim } from "./map-marks.ts";
import type { XZ } from "../types/vehicles.ts";

type Planner = Parameters<typeof createPlanner>[0];
/** Where the player is. The height tells a flyover from the street below. */
type Spot = XZ & { y?: number };
export interface Destination extends XZ {
  name: string;
  area: string;
  /** The travel point it stands on (city-map.ts). */
  code?: string;
}
interface GpsOptions extends Planner {
  scene: T.Object3D;
  hud: HTMLElement;
  ground: (x: number, z: number, feet?: number) => number;
  /** What a point is called, where nothing else names it. */
  label: (at: XZ, stop: Stop) => { name: string; area: string };
}

const CASING = "#1c0d38";
const ARRIVE = { drive: 13, walk: 7 }; // m from the end of the road
const ASTRAY = 30; // m beside the route that make it a wrong turn
const BACK = 35; // m driven back along it
const REPLAN = 18; // m moved before another search
const ROADSIDE = 7; // m beside the kerb that still count as on the street
const DRAW = 900; // ms the line takes to reach its end
const FAREWELL = 4; // s "You have arrived" stays up

/** Distance to a corner, in steps that don't flicker. */
const closing = (m: number) =>
  m < 100 ? Math.max(5, Math.round(m / 5) * 5) + " m" : fmtDist(m);

type Move = "straight" | "bear" | "turn" | "sharp" | "back" | "arrive";
/** What to do at a corner, and to which side. */
export function moveAt(angle: number): { move: Move; right: boolean } {
  const a = Math.abs(angle);
  return {
    move: a < 1 ? "bear" : a < 2.1 ? "turn" : a < 2.75 ? "sharp" : "back",
    right: angle > 0,
  };
}
const corner = (what: string, street: string) =>
  street ? what + " onto " + street : what;
/** `street` is empty where it has no name, as in the Fort. */
const SAY: Record<Move, (side: string, street: string) => string> = {
  straight: (_, street) => (street ? "Stay on " + street : "Go straight on"),
  bear: (side, street) => corner("Bear " + side, street),
  turn: (side, street) => corner("Turn " + side, street),
  sharp: (side, street) => corner("Sharp " + side, street),
  back: (_, street) => corner("Make a U-turn", street),
  arrive: () => "Your destination is ahead",
};
// Drawn to the right on a 48 px square, and mirrored for the left.
const ARROWS: Record<Move, string> = {
  straight: "M24 41V9M13 20 24 9l11 11",
  bear: "M17 41V28q0-5 4-9l11-9M18.5 9H33v14.5",
  turn: "M14 41V25q0-7 7-7h18M28.5 7.5 39 18 28.5 28.5",
  sharp: "M13 41V12q0-4 3-1l19 20M36 16v16H20",
  back: "M13 41V19a9.5 9.5 0 0 1 19 0v17M22 27l10 10 10-10",
  arrive: "M24 42S10 29 10 19a14 14 0 0 1 28 0c0 10-14 23-14 23ZM24 19h.01",
};

function makeHud(host: HTMLElement) {
  const root = document.createElement("div");
  root.id = "gps";
  root.setAttribute("role", "status");
  root.innerHTML = `
    <svg viewBox="0 0 48 48" aria-hidden="true"><path/></svg>
    <div class="move"><strong></strong><span></span></div>
    <div class="trip"><b></b><span></span></div>
    <i></i>`;
  host.append(root);
  const find = (q: string) => root.querySelector(q)!,
    arrow = root.querySelector("path")!,
    icon = find("svg"),
    far = find("strong"),
    say = find(".move span"),
    goal = find(".trip b"),
    left = find(".trip span"),
    set = (el: Element, text: string) => {
      if (el.textContent !== text) el.textContent = text;
    };
  return {
    show(card: {
      move: Move;
      right: boolean;
      far: string;
      say: string;
      goal: string;
      left: string;
      done: number; // share of the way behind the player
      soon: boolean;
      /** Degrees the arrow is turned by, to point at something. */
      turn?: number;
    }) {
      if (arrow.getAttribute("d") !== ARROWS[card.move])
        arrow.setAttribute("d", ARROWS[card.move]);
      icon.classList.toggle("left", !card.right);
      arrow.style.rotate = Math.round(card.turn ?? 0) + "deg";
      set(far, card.far);
      set(say, card.say);
      set(goal, card.goal);
      set(left, card.left);
      root.style.setProperty("--done", card.done.toFixed(3));
      root.classList.toggle("soon", card.soon);
      root.classList.add("on");
    },
    hide: () => root.classList.remove("on", "soon"),
  };
}

export function createGps({
  scene,
  hud,
  streets,
  city,
  ground,
  label,
}: GpsOptions) {
  const planner = createPlanner({ streets, city }),
    trail = createTrail(scene, ground),
    marker = makeMarker("gps-marker"),
    card = makeHud(hud);
  scene.add(marker.group);

  let target: Destination | null = null,
    stop: Stop | null = null, // the end of the road for it
    course: Course | null = null,
    s = 0, // m along the course
    best = 0, // and the furthest the player has been along it
    total = 1, // m the whole trip takes, with the detours
    travelled = 0,
    here: XZ = { x: 0, z: 0 }, // the player
    planned = here, // where the last search started
    drawnAt = 0, // when the line was set, for it to run out to its end
    farewell = 0,
    driving = false;

  function plan(from: Spot) {
    travelled += best;
    course = stop && planner.plan(from, stop);
    s = best = 0;
    here = planned = { x: from.x, z: from.z };
    total = travelled + (course?.length ?? 0) || 1;
  }
  function clear() {
    target = stop = course = null;
    travelled = best = s = 0;
    marker.hide();
    trail.update(0, null);
  }
  /** Off in a field, a yard or at sea, `off` metres from the route. */
  const astray = (off: number) =>
    off > (pointAt(course!, s).street?.half ?? 8) + ROADSIDE;
  const remaining = () => (course ? course.length - s : 0);

  function arrive() {
    const { name } = target!;
    clear();
    farewell = FAREWELL;
    card.show({
      move: "arrive",
      right: true,
      far: "You have arrived",
      say: name,
      goal: "",
      left: "",
      done: 1,
      soon: true,
    });
  }

  /** Whether the player faces back along the route. */
  function backwards(yaw: number) {
    const { dx, dz } = pointAt(course!, s + 4);
    return -Math.sin(yaw) * dx - Math.cos(yaw) * dz < -0.55;
  }

  /** The way to the road the route runs along. */
  function approach(at: Spot, yaw: number, off: number) {
    const road = pointAt(course!, s),
      left = remaining() + off,
      name = road.street?.name;
    card.show({
      move: "straight",
      right: true,
      far: fmtDist(off),
      say: name ? "Head for " + name : "Head for the road",
      goal: target!.name,
      left: fmtDist(left) + " · " + minutes(left, driving),
      done: Math.min(1, (travelled + s) / total),
      soon: false,
      turn: ((yaw + Math.atan2(road.x - at.x, at.z - road.z)) * 180) / Math.PI,
    });
  }

  function announce(yaw: number) {
    const left = remaining(),
      turn = nextTurn(course!, s),
      gap = turn ? Math.max(0, turn.s - s) : left,
      trip = {
        goal: target!.name,
        left: fmtDist(left) + " · " + minutes(left, driving),
        done: Math.min(1, (travelled + s) / total),
      };
    if (backwards(yaw))
      return card.show({
        ...trip,
        move: "back",
        right: true,
        far: "Turn around",
        say: "The route is behind you",
        soon: true,
      });
    let { move, right } = turn
        ? moveAt(turn.angle)
        : { move: "arrive" as Move, right: true },
      street = turn?.street ?? "";
    // A long way to go before it: only say which street to stay on.
    if (gap > 420) {
      move = "straight";
      right = true;
      street = pointAt(course!, s).street?.name ?? "";
    }
    card.show({
      ...trip,
      move,
      right,
      far: !turn ? fmtDist(left) : gap < 12 ? "Now" : closing(gap),
      say: SAY[move](right ? "right" : "left", street),
      soon: gap < 60,
    });
  }

  function path(c: CanvasRenderingContext2D, from: number, to: number) {
    const a = pointAt(course!, from),
      b = pointAt(course!, to);
    c.beginPath();
    c.moveTo(a.x, a.z);
    for (const p of course!.points)
      if (p.s > from && p.s < to) c.lineTo(p.x, p.z);
    c.lineTo(b.x, b.z);
  }

  return {
    get target() {
      return target;
    },
    /** What is left of the trip, or null without a way there. */
    get left() {
      return course && remaining();
    },
    /** Plan the way to a point. False where no road comes near it. */
    aim(
      at: XZ & { name?: string; code?: string },
      from: Spot,
      byCar = driving,
    ) {
      clear();
      stop = planner.snap(at);
      if (!stop) return false;
      driving = byCar;
      target = { ...label(at, stop), ...at } as Destination;
      plan(from);
      farewell = 0;
      drawnAt = performance.now();
      if (course) {
        const end = laneAt(course, course.length);
        marker.show(
          { x: end.x, z: end.z, y: ground(end.x, end.z, stop.y) },
          GPS_INK,
        );
      }
      return !!course;
    },
    clear() {
      clear();
      farewell = 0;
      card.hide();
    },
    /** `at` is null where there are no roads to follow: inside an arena. */
    update(dt: number, at: Spot | null, yaw: number, byCar: boolean) {
      if (farewell > 0 && (farewell -= dt) <= 0) card.hide();
      if (!at || !course || !target) {
        trail.update(dt, null);
        marker.group.visible = false;
        if (farewell <= 0) card.hide();
        return;
      }
      driving = byCar;
      here = { x: at.x, z: at.z };
      let { off, ...now } = follow(course, at, s);
      s = now.s;
      best = Math.max(best, s);
      // A wrong turn, a turn back or a lift across town: find another way.
      if (
        (off > ASTRAY || s < best - BACK) &&
        Math.hypot(at.x - planned.x, at.z - planned.z) > REPLAN
      ) {
        plan(at);
        ({ off, ...now } = follow(course, at, 0));
        s = now.s;
      }
      const { position } = marker.group,
        near = Math.hypot(at.x - position.x, at.z - position.z),
        // Not from the street under a flyover.
        level = Math.abs((at.y ?? position.y) - position.y) < 5,
        there = byCar ? ARRIVE.drive : ARRIVE.walk;
      if (
        (near < there && level) ||
        Math.hypot(at.x - target.x, at.z - target.z) < there
      )
        return arrive();
      marker.group.visible = true;
      marker.animate(dt, near, 0);
      trail.update(dt, course, s);
      if (astray(off)) approach(at, yaw, off);
      else announce(yaw);
    },
    /**
     * The way still to go. `unit` is world units per screen pixel on the city
     * map and 0 on the minimap.
     */
    drawMap(c: CanvasRenderingContext2D, unit = 0) {
      if (!course || !target) return;
      const now = performance.now(),
        t = Math.min(1, (now - drawnAt) / DRAW),
        to = unit
          ? s + (course.length - s) * (1 - (1 - t) ** 3)
          : course.length;
      c.save();
      c.lineJoin = c.lineCap = "round";
      path(c, s, to);
      for (const [width, pixels, ink] of [
        [8, 10, CASING + "cc"],
        [5.2, 6, GPS_INK],
      ] as const) {
        c.lineWidth = unit ? pixels * unit : width;
        c.strokeStyle = ink;
        c.stroke();
      }
      // Beads of light running towards the end.
      const bead = unit || 0.8;
      c.setLineDash([0.1 * bead, 13 * bead]);
      c.lineDashOffset = -((now / 45) % 13.1) * bead;
      c.lineWidth = 2.6 * bead;
      c.strokeStyle = "#f3eaff";
      c.stroke();
      c.setLineDash([]);

      // Dots where there is no road: to the first one and on from the last.
      const end = course.points.at(-1)!,
        start = pointAt(course, s),
        gaps: [XZ, XZ][] = [];
      if (astray(Math.hypot(start.x - here.x, start.z - here.z)))
        gaps.push([here, start]);
      if (unit && t === 1 && Math.hypot(end.x - target.x, end.z - target.z) > 6)
        gaps.push([end, target]);
      c.setLineDash([0.1 * bead, 8 * bead]);
      c.lineWidth = 3.4 * bead;
      c.strokeStyle = "#d9c2ff";
      for (const [a, b] of gaps) {
        c.beginPath();
        c.moveTo(a.x, a.z);
        c.lineTo(b.x, b.z);
        c.stroke();
      }
      c.setLineDash([]);
      if (unit) return c.restore();
      c.fillStyle = GPS_INK;
      c.strokeStyle = "#fff";
      c.lineWidth = 1.7;
      c.beginPath();
      c.arc(end.x, end.z, 5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      // Beyond the edge it becomes an arrowhead on the rim.
      onRim(c, end.x, end.z, (x, y, angle) => {
        c.translate(x, y);
        c.rotate(angle);
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(17, 0);
        c.lineTo(-9, 14);
        c.lineTo(-4, 0);
        c.lineTo(-9, -14);
        c.closePath();
        c.stroke();
        c.fill();
      });
      c.restore();
    },
  };
}
