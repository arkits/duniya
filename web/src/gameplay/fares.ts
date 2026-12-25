// Optional taxi / auto fare loop for Duniya.
//
//   const fares = createFares(scene);
//   fares.update(dt, activeVehicleOrNull, signedSpeedMps); // every frame
//   fares.drawMap(ctx);  // inside the minimap's world transform
//   fares.reset();       // drop the current job (earnings are kept)
//   fares.dispose();     // remove listener, HUD and meshes
//
// While driving, F requests a nearby passenger. Pull up at the pickup marker
// and stop, then drive to the destination and stop again to get paid. F
// during a job cancels it; leaving the vehicle cancels it too. Nothing is
// shown on foot.
//
// Passengers wait along the streets all over the city (fare-map.ts).
import * as T from "three";
import { fmtDist, onRim } from "./map-marks.ts";
import type { XZ } from "../types/vehicles.ts";
import type { createFareMap } from "./fare-map.ts";
import type { FareRoute, FareStop } from "../types/streets.ts";
import type { Vehicle } from "../types/vehicles.ts";
import type { Object3D } from "three";

type Spot = XZ & Partial<FareStop>;
/** Which stops to choose between. */
interface Search {
  min: number;
  max: number;
  /** The furthest fit to fall back on. */
  limit?: number;
  vehicles?: Object3D[];
  /** The player's own vehicle. */
  except?: Object3D | null;
  avoid?: FareStop;
}
interface Job {
  stage: "pickup" | "ride";
  pickup: FareStop;
  passenger: string;
  hold: number; // s stopped at the marker
  // Once aboard.
  dest: FareStop;
  len: number;
  par: number; // s it should take
  time: number;
  driven: number;
  bumps: number;
}
interface FareOptions {
  city: ReturnType<typeof createFareMap>;
  hud?: HTMLElement;
  /** Where the F key is listened for. */
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
  /** True while the key belongs to something else: a menu, the map. */
  blocked?: () => boolean;
}

const COLOR = { pickup: "#ffa94d", ride: "#5ad8c6" };
const RADIUS = 5.6; // stopping distance from a marker centre
const STOPPED = 0.8; // m/s
const REPLAN = 3; // m driven before the route is worked out again
const HOLD = { pickup: 1.3, ride: 1 }; // seconds stopped to board / alight
const RATES = {
  taxi: { label: "KAALI-PEELI", base: 32, perM: 0.12 },
  auto: { label: "AUTO", base: 26, perM: 0.1 },
};
const PASSENGERS = [
  "Priya",
  "Mr. Desai",
  "Farhan",
  "Aaji",
  "Rohan",
  "Meera Tai",
  "Imran",
  "Sunita",
  "Kabir",
  "Anjali",
  "Joseph Uncle",
  "Neha",
  "Vikram",
  "Fatima",
];
const GRUMBLES = ["Arre, dhyaan se!", "Bhai, slowly!", "My chai!", "Careful!"];

// Vehicles resting out of play are hidden, and traffic will move along.
const vehiclesIn = (scene: T.Scene) =>
  scene.children.filter(
    (o) =>
      o.userData?.half !== undefined && o.visible && !o.userData.streetMover,
  );

// A stop is free when no other vehicle is parked across it.
export function stopFree(
  stop: FareStop,
  vehicles: Object3D[],
  except?: Object3D | null,
) {
  return !vehicles.some((o) => {
    if (o === except) return false;
    const x = o.position.x - stop.x,
      z = o.position.z - stop.z;
    return (
      Math.abs(x * stop.dz - z * stop.dx) < 2.6 &&
      Math.abs(x * stop.dx + z * stop.dz) < 8
    );
  });
}

const pick = <P>(list: P[]) => list[Math.floor(Math.random() * list.length)];
const rupees = (n: number) => "₹" + Math.round(n);

// Road distances trips are drawn from, with how often each is picked. An
// auto-rickshaw is slow, so it is not asked to cross the city.
const TRIPS = [
  { min: 300, max: 900, share: 0.5 },
  { min: 900, max: 2400, share: 0.35 },
  { min: 2400, max: 6000, share: 0.15, taxi: true },
];
const FARTHEST = 900; // m to the furthest pickup worth offering

/**
 * A stop anywhere in the city between min and max metres by road, or the
 * closest fit up to `limit`.
 */
export function chooseCityStop(
  city: Pick<ReturnType<typeof createFareMap>, "from" | "stops" | "free">,
  from: Spot,
  { min, max, limit = max, vehicles = [], except, avoid }: Search,
): FareStop | null {
  const reach = city.from(from),
    fit: FareStop[] = [],
    other: { s: FareStop; d: number }[] = [];
  for (const s of city.stops) {
    if (s === avoid) continue;
    const d = reach(s);
    if (d >= min && d <= max) fit.push(s);
    else if (d >= min && d <= limit) other.push({ s, d });
  }
  const free = (s: FareStop) => stopFree(s, vehicles, except) && city.free(s);
  while (fit.length) {
    const [s] = fit.splice(Math.floor(Math.random() * fit.length), 1);
    if (free(s)) return s;
  }
  other.sort((a, b) => a.d - b.d);
  return other.find(({ s }) => free(s))?.s ?? null;
}

function texture(draw: (g: CanvasRenderingContext2D) => void) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  if (!g) return null;
  draw(g);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** A ring on the road with a pin and a beam of light over it. */
export function makeMarker(name = "fare-marker") {
  const group = new T.Group();
  group.visible = false;
  group.name = name;
  const mat = (o: T.MeshBasicMaterialParameters) =>
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
  const glow = texture((g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "#fff0");
    r.addColorStop(0.72, "#fff3");
    r.addColorStop(0.97, "#fffa");
    r.addColorStop(1, "#fff0");
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
  const fade = texture((g) => {
    const l = g.createLinearGradient(0, 0, 0, 128);
    l.addColorStop(0, "#fff0");
    l.addColorStop(0.75, "#fff5");
    l.addColorStop(1, "#fffd");
    g.fillStyle = l;
    g.fillRect(0, 0, 128, 128);
  });
  const disc = new T.Mesh(
    new T.CircleGeometry(3.3, 48),
    mat({ map: glow, opacity: glow ? 0.5 : 0.1 }),
  );
  const ring = new T.Mesh(
    new T.RingGeometry(3.05, 3.3, 64),
    mat({ opacity: 0.85 }),
  );
  // Both lie on the road, tilted with it on a hill.
  const flat = new T.Group();
  flat.add(disc, ring);
  for (const m of [disc, ring]) {
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.06;
    m.renderOrder = 2;
  }
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.3, 0.38, 24, 16, 1, true),
    mat({ map: fade, opacity: 0.6, side: T.DoubleSide, fog: false }),
  );
  beam.position.y = 12;
  const pin = new T.Mesh(
    new T.OctahedronGeometry(0.34),
    mat({ opacity: 0.95, fog: false }),
  );
  pin.scale.y = 1.5;
  group.add(flat, beam, pin);
  const up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3();
  let time = 0;
  return {
    group,
    show(stop: XZ & Partial<FareStop>, color: string) {
      group.position.set(stop.x, stop.y ?? 0, stop.z);
      const slope = stop.slope ?? 0;
      normal.set(-slope * (stop.dx ?? 0), 1, -slope * (stop.dz ?? 0));
      flat.quaternion.setFromUnitVectors(up, normal.normalize());
      for (const m of [disc, ring, beam, pin]) m.material.color.set(color);
      group.visible = true;
    },
    hide() {
      group.visible = false;
    },
    animate(dt: number, near: number, progress: number) {
      time += dt;
      const s = 1 + 0.035 * Math.sin(time * 3.2);
      ring.scale.set(s, s, 1);
      // Fade the beam out as the car rolls in so it never fills the screen.
      const vis = T.MathUtils.smoothstep(near, 6, 26);
      beam.material.opacity = 0.05 + 0.6 * vis;
      pin.material.opacity = 0.15 + 0.8 * vis;
      pin.position.y = 4.2 + 0.2 * Math.sin(time * 2.4);
      pin.rotation.y = time * 1.6;
      disc.material.opacity =
        (disc.material.map ? 0.45 : 0.1) + 0.45 * progress;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}

const CSS = `
#fares{position:absolute;top:30px;left:34px;max-width:min(380px,72vw);text-shadow:0 1px 3px #000b,0 2px 14px #0009;opacity:0;transform:translateY(-6px);transition:opacity .3s,transform .3s}
#fares.on{opacity:1;transform:none}
#fares small{display:flex;align-items:center;gap:8px;margin-bottom:6px}
#fares small i{width:8px;height:8px;border-radius:50%;background:var(--c);box-shadow:0 0 9px var(--c)}
#fares .goal{display:block;font-size:22px;letter-spacing:-.6px}
#fares .sub{margin-top:4px;font-size:13px;color:#fffe}
#fares .sub b{color:#fff}
#fares .row{display:flex;gap:22px;margin-top:10px;align-items:end}
#fares .row div{font:700 26px var(--ui-font)}
#fares .row span{display:block;font:600 11px var(--ui-font);letter-spacing:2.4px;color:#ffdb8e;margin-bottom:2px}
#fares .bar{height:3px;width:170px;margin-top:9px;border-radius:2px;background:#fff3;overflow:hidden}
#fares .bar i{display:block;height:100%;background:var(--c)}
#fares .hint{margin-top:9px;font-size:12px;color:#fffb}
#fares .hint kbd{min-width:20px;padding:2px 5px;font-size:11px}
#fares-toast{position:absolute;top:16%;left:50%;text-shadow:0 1px 3px #000b,0 2px 14px #0009;transform:translate(-50%,10px);text-align:center;opacity:0;transition:opacity .35s,transform .35s;white-space:nowrap}
#fares-toast.on{opacity:1;transform:translate(-50%,0)}
#fares-toast b{display:block;font:700 46px var(--ui-font);color:#ffdb8e}
#fares-toast span{font-size:13px;letter-spacing:.4px}
@media (max-width:800px){#fares{top:22px;left:24px}#fares .goal{font-size:19px}}
`;

function makeHud(parent?: HTMLElement) {
  if (typeof document === "undefined") return null;
  const host = parent ?? document.getElementById("hud") ?? document.body;
  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
  const card = document.createElement("div"),
    toast = document.createElement("div");
  card.id = "fares";
  toast.id = "fares-toast";
  host.append(card, toast);
  let html = "",
    toastHtml = "";
  return {
    card(next: string, color?: string) {
      if (next !== html) {
        html = next;
        if (next) card.innerHTML = next;
        card.classList.toggle("on", !!next);
      }
      if (color) card.style.setProperty("--c", color);
    },
    toast(next: string) {
      if (next && next !== toastHtml) toast.innerHTML = next;
      if (next) toastHtml = next;
      toast.classList.toggle("on", !!next);
    },
    dispose() {
      style.remove();
      card.remove();
      toast.remove();
    },
  };
}

export function createFares(scene: T.Scene, options: FareOptions) {
  const target = options.target ?? globalThis.window;
  const { city } = options;
  const marker = makeMarker();
  scene.add(marker.group);
  const ui = makeHud(options.hud);
  let vehicle: Vehicle | null = null,
    kind: "taxi" | "auto" = "taxi",
    job: Job | null = null,
    path: FareRoute | null = null,
    planned: (XZ & { stop: FareStop }) | null = null, // where and when `path` was worked out
    earned = 0,
    rides = 0,
    bumpCool = 0,
    toastTime = 0,
    note: { text: string; t: number } | null = null; // transient passenger remark: {text, t}

  const say = (html: string, seconds = 2.8) => {
    toastTime = seconds;
    ui?.toast(html);
  };

  function request() {
    if (!vehicle || job) return false;
    const pickup = chooseCityStop(city, vehicle.position, {
      min: 40,
      max: 230,
      limit: FARTHEST,
      vehicles: vehiclesIn(scene),
      except: vehicle,
    });
    if (!pickup) {
      say("<span>No passengers nearby</span>", 2);
      return false;
    }
    job = {
      stage: "pickup",
      pickup,
      passenger: pick(PASSENGERS),
      hold: 0,
    } as Job;
    marker.show(pickup, COLOR.pickup);
    return true;
  }

  function cancel(message?: string) {
    if (!job) return;
    job = null;
    path = planned = null;
    marker.hide();
    if (message) say("<span>" + message + "</span>", 2);
  }

  function destination() {
    const trips = TRIPS.filter((t) => kind === "taxi" || !t.taxi);
    let roll = Math.random() * trips.reduce((sum, t) => sum + t.share, 0);
    const { min, max } = trips.find((t) => (roll -= t.share) < 0) ?? trips[0];
    return chooseCityStop(city, job!.pickup, {
      min,
      max,
      limit: max * 2,
      vehicles: vehiclesIn(scene),
      except: vehicle,
      avoid: job!.pickup,
    });
  }

  function board() {
    const dest = destination();
    if (!dest) return cancel("Passenger changed their mind");
    planned = null;
    const len = city.route(job!.pickup, dest).len;
    Object.assign(job!, {
      stage: "ride",
      dest,
      len,
      par: len / 8.5 + 14,
      time: 0,
      driven: 0,
      bumps: 0,
      hold: 0,
    });
    marker.show(dest, COLOR.ride);
    say(
      "<span>" +
        job!.passenger +
        " is in · to " +
        dest.name +
        ", " +
        dest.area +
        "</span>",
      2.2,
    );
  }

  function fareNow() {
    const r = RATES[kind];
    return r.base + r.perM * Math.min(job!.driven, job!.len * 1.35 + 30);
  }
  function tipNow(fare: number) {
    const late = Math.max(0, job!.time - job!.par) / (0.8 * job!.par);
    const frac = Math.max(
      0,
      0.25 * (1 - Math.min(1, late)) - 0.07 * job!.bumps,
    );
    return Math.round(fare * frac);
  }

  function arrive() {
    const fare = Math.round(fareNow()),
      tip = tipNow(fare);
    earned += fare + tip;
    rides++;
    say(
      "<b>+" +
        rupees(fare + tip) +
        "</b><span>Fare " +
        rupees(fare) +
        (tip ? " · Tip " + rupees(tip) : " · No tip") +
        "</span>",
      3.2,
    );
    job = null;
    path = planned = null;
    marker.hide();
  }

  function onKey(e: KeyboardEvent) {
    if (e.code !== "KeyF" || e.repeat || !vehicle) return;
    if (options.blocked?.()) return;
    if (job) cancel("Fare cancelled");
    else request();
  }
  target?.addEventListener?.("keydown", onKey);

  function render() {
    if (!ui) return;
    if (!vehicle) return ui.card("");
    const rate = RATES[kind];
    if (!job) {
      return ui.card(
        "<small><i></i>" +
          rate.label +
          " · FOR HIRE</small>" +
          '<div class="hint"><kbd>F</kbd>' +
          (rides ? "Next fare" : "Find a fare") +
          (rides
            ? " &nbsp;·&nbsp; " +
              rupees(earned) +
              " from " +
              rides +
              (rides > 1 ? " rides" : " ride")
            : "") +
          "</div>",
        "#ffdb8e",
      );
    }
    const pickup = job.stage === "pickup",
      stop = pickup ? job.pickup : job.dest,
      dist = path ? path.len : 0,
      close = dist < 24;
    let sub = "<b>" + stop.name + "</b> · " + stop.area + " · " + fmtDist(dist);
    if (note) sub = "“" + note.text + "”";
    else if (job.hold > 0)
      sub = pickup ? job.passenger + " is getting in…" : "Paying the fare…";
    else if (close) sub = "<b>Pull over</b> and stop at the marker";
    let html =
      "<small><i></i>" +
      rate.label +
      " · " +
      (pickup ? "PICKUP" : "ON METER") +
      "</small>" +
      '<strong class="goal">' +
      (pickup ? "Pick up " : "Drop ") +
      job.passenger +
      "</strong>" +
      '<div class="sub">' +
      sub +
      "</div>";
    if (job.hold > 0)
      html +=
        '<div class="bar"><i style="width:' +
        Math.round((100 * job.hold) / HOLD[job.stage]) +
        '%"></i></div>';
    if (!pickup) {
      const fare = fareNow();
      html +=
        '<div class="row"><div><span>METER</span>' +
        rupees(fare) +
        "</div><div><span>TIP</span>" +
        rupees(tipNow(fare)) +
        "</div></div>";
    }
    html += '<div class="hint"><kbd>F</kbd>Cancel</div>';
    ui.card(html, COLOR[job.stage]);
  }

  return {
    update(dt: number, active: Vehicle | null, speed = 0) {
      if (toastTime > 0 && (toastTime -= dt) <= 0) ui?.toast("");
      if (active !== vehicle) {
        if (job)
          cancel(
            active
              ? "Fare cancelled"
              : "Fare cancelled · you left the " +
                  (kind === "auto" ? "auto" : "taxi"),
          );
        vehicle = active ?? null;
        if (vehicle) kind = vehicle.userData.half! < 1 ? "auto" : "taxi";
      }
      if (!vehicle) {
        marker.hide();
        path = null;
        return render();
      }
      if (job) {
        const stop = job.stage === "pickup" ? job.pickup : job.dest;
        const at = vehicle.position;
        // Searching the whole city every frame would be waste.
        if (
          planned?.stop !== stop ||
          Math.hypot(at.x - planned.x, at.z - planned.z) > REPLAN
        ) {
          path = city.route(at, stop);
          planned = { stop, x: at.x, z: at.z };
        }
        const near = Math.hypot(
          at.x - stop.x,
          at.z - stop.z,
          // Under or over the stop on a flyover is not there yet.
          Math.max(0, Math.abs(at.y - (stop.y ?? at.y)) - 2) * 4,
        );
        if (near < RADIUS && Math.abs(speed) < STOPPED) job.hold += dt;
        else job.hold = 0;
        if (job.stage === "ride") {
          job.time += dt;
          job.driven += Math.abs(speed) * dt;
          // Charge a knock only for an actual collision, never for hard braking.
          bumpCool -= dt;
          if (bumpCool <= 0 && (vehicle.userData.physics?.impact ?? 0) > 4) {
            job.bumps++;
            bumpCool = 1.2;
            note = { text: pick(GRUMBLES), t: 2 };
          }
        }
        if (note && (note.t -= dt) <= 0) note = null;
        marker.animate(dt, near, Math.min(1, job.hold / HOLD[job.stage]));
        if (job.hold >= HOLD[job.stage])
          job.stage === "pickup" ? board() : arrive();
      }
      render();
    },
    reset() {
      job = null;
      path = planned = null;
      note = null;
      marker.hide();
      ui?.card("");
    },
    // `unit` is world units per screen pixel on the full map, so the route
    // stays readable with the whole city in view.
    drawMap(ctx: CanvasRenderingContext2D, unit = 0) {
      if (!vehicle || !job || !path) return;
      const color = COLOR[job.stage],
        pts = path.pts,
        [tx, tz] = pts[pts.length - 1];
      ctx.save();
      ctx.lineJoin = ctx.lineCap = "round";
      for (const [w, c] of [
        [Math.max(3.2, 6 * unit), "#10181cbb"],
        [Math.max(1.6, 3 * unit), color],
      ] as [width: number, color: string][]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        pts.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
        ctx.stroke();
      }
      ctx.fillStyle = color;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = Math.max(1.1, 1.5 * unit);
      ctx.beginPath();
      ctx.arc(tx, tz, Math.max(3.4, 6 * unit), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Pin the target to the rim when it is beyond the visible disc.
      if (!unit)
        onRim(ctx, tx, tz, (x, y) => {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, y, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
      ctx.restore();
    },
    // Take up to `amount` from the session's earnings (a police fine).
    charge(amount: number) {
      const taken = Math.min(earned, Math.max(0, amount));
      earned -= taken;
      return taken;
    },
    /** Earned by other work, such as driving a train. */
    pay(amount: number) {
      earned += Math.max(0, amount);
    },
    // Extras for integration and tests.
    request,
    cancel: () => cancel(),
    get state() {
      return {
        stage: job?.stage ?? (vehicle ? "idle" : "off"),
        meter: job?.stage === "ride" ? Math.round(fareNow()) : 0,
        pickup: job?.pickup ?? null,
        dest: job?.dest ?? null,
        distance: path?.len ?? null,
        earned,
        rides,
      };
    },
    dispose() {
      target?.removeEventListener?.("keydown", onKey);
      marker.dispose();
      ui?.dispose();
    },
  };
}
