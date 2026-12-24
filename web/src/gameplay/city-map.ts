// Full-screen city map (M). North is up: screen x is world x, screen y is
// world z. The game is paused underneath while it is open. Drag to pan, wheel
// to zoom about the cursor, click a pin or anywhere else to send the GPS there
// (gps.ts). The card that comes up can also travel there at once, as can the
// digit of a pin. "/" searches for a place by name (map-search.ts). Space finds
// yourself again, M or Esc closes the map.

import { BOUNDS } from "../world/open/geo.ts";
import type { XZ } from "../types/vehicles.ts";
import type { cityPainter } from "./city-ground.ts";
import { GPS_INK, fmtDist, minutes } from "./map-marks.ts";
import { createMapSearch } from "./map-search.ts";
import type { Destination } from "./gps.ts";

interface CityMapOptions {
  hud: HTMLElement;
  paintCity: ReturnType<typeof cityPainter>;
  paintBlips: (c: CanvasRenderingContext2D, unit: number) => void;
  /** Names across the streamed map. */
  places?: (XZ & { name: string })[];
  /** Where the player is and faces. */
  player: () => XZ & { heading: number };
  /** What can be travelled to. */
  pins: () => Pin[];
  /** The name of the district the player is in. */
  where: () => string | undefined;
  /** Takes the code of the pin to go to at once. */
  onTravel: (code: string) => void;
  /** The same for a point of the world without a pin. */
  onVisit: (at: XZ) => void;
  gps: {
    readonly target: Destination | null;
    /** m by road. */
    readonly left: number | null;
    /** Takes a point, and the pin on it if there is one. */
    aim: (at: XZ & { name?: string; code?: string }) => void;
    clear: () => void;
    /** True at the wheel, for the time it takes. */
    driving: () => boolean;
  };
  onOpen: () => void;
  /** Travelling: closed to send the player somewhere. */
  onClose: (state: { travelling: boolean }) => void;
}
/** The name of a region on the map. */
interface Label extends XZ {
  text: string;
  size: number;
  /** Zoomed in further than this, or further out than that. */
  min?: number;
  max?: number;
  spaced?: boolean;
  sea?: boolean;
  local?: boolean;
}
export interface Pin extends XZ {
  code: string;
  name: string;
  [detail: string]: any;
}

const ZOOM_MIN = 0.045,
  ZOOM_MAX = 7;

export const clamp = (v: number, a: number, b: number) =>
  Math.min(b, Math.max(a, v));

/** A round scale-bar length (m) that draws between about 70 and 170 px. */
export function scaleBar(zoom: number) {
  for (const m of [10, 25, 50, 100, 200, 250, 500, 1000, 2000])
    if (m * zoom >= 70) return m;
  return 2000;
}

/** World point under a screen point, for a view centred at (cx, cz). */
export function toWorld(
  sx: number,
  sy: number,
  view: { cx: number; cz: number; zoom: number },
  w: number,
  h: number,
) {
  return {
    x: view.cx + (sx - w / 2) / view.zoom,
    z: view.cz + (sy - h / 2) / view.zoom,
  };
}

/** False in the margins round the map, seen when it is zoomed right out. */
export const onChart = ({ x, z }: XZ) =>
  x >= BOUNDS.x0 && x <= BOUNDS.x1 && z >= BOUNDS.z0 && z <= BOUNDS.z1;

// Region names, in world space. `min` hides a label until zoomed in that far.
const LABELS: Label[] = [
  { text: "Girgaum Chowpatty", x: -420, z: -640, size: 17, min: 0.5 },
  { text: "Apollo Bunder", x: 384, z: 328, size: 17, min: 0.8 },
  {
    text: "Bandra–Worli Sea Link",
    x: -560,
    z: -3400,
    size: 17,
    spaced: true,
    min: 0.22,
  },
  { text: "Mumbai", x: 900, z: -6900, size: 30, max: 0.12 },
  { text: "Arabian Sea", x: -2300, z: -2500, size: 24, sea: true },
  { text: "Mumbai Harbour", x: 1900, z: -900, size: 20, sea: true },
  { text: "Thane Creek", x: 4700, z: -4300, size: 16, sea: true, min: 0.1 },
  { text: "Back Bay", x: -420, z: -250, size: 18, sea: true, min: 0.2 },
];

export function createCityMap({
  hud,
  paintCity,
  paintBlips,
  places = [], // { name, x, z } across the streamed map
  player,
  pins,
  where,
  onTravel,
  onVisit,
  gps,
  onOpen,
  onClose,
}: CityMapOptions) {
  const root = document.createElement("div");
  root.id = "citymap";
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `
    <canvas></canvas>
    <header>
      <small>Mumbai</small>
      <strong></strong>
    </header>
    <svg class="compass" viewBox="-30 -30 60 60" aria-hidden="true">
      <circle r="27"/>
      <path class="north" d="M0 -21 L7 2 L0 -3 L-7 2Z"/>
      <path class="south" d="M0 21 L7 -2 L0 3 L-7 -2Z"/>
      <text y="-29">N</text>
    </svg>
    <aside class="legend">
      <div><i class="you"></i>You</div>
      <div><i class="cop"></i>Police</div>
      <div><i class="gps"></i>GPS route</div>
      <div><i class="fare"></i>Fare route</div>
      <div><i class="rail"></i>Railway</div>
      <div><i class="store"></i>Gun store</div>
      <div><i class="pin"></i>Travel point</div>
    </aside>
    <section class="trip" aria-live="polite">
      <small>GPS destination</small>
      <strong></strong>
      <p></p>
      <dl>
        <div><dt>By road</dt><dd data-id="far"></dd></div>
        <div><dt data-id="how"></dt><dd data-id="time"></dd></div>
      </dl>
      <nav>
        <button type="button" data-do="go"><kbd>Enter</kbd>Start</button>
        <button type="button" data-do="jump"><kbd>T</kbd>Travel now</button>
        <button type="button" data-do="clear"><kbd>X</kbd>Clear</button>
      </nav>
    </section>
    <div class="scale"><i></i><span></span></div>
    <cite>© OpenStreetMap contributors</cite>
    <footer>
      <div><kbd>Drag</kbd>Pan</div>
      <div><kbd>Wheel</kbd>Zoom</div>
      <div><kbd>Click</kbd>Set GPS</div>
      <div><kbd>/</kbd>Search</div>
      <div><kbd>Space</kbd>Find me</div>
      <div><kbd>M</kbd>Close</div>
    </footer>`;
  hud.append(root);
  const canvas = root.querySelector("canvas")!,
    c = canvas.getContext("2d")!,
    title = root.querySelector("header strong")!,
    scaleBox = root.querySelector(".scale")!,
    scaleText = scaleBox.querySelector("span")!,
    trip = root.querySelector(".trip")!;
  const search = createMapSearch({
    parent: root.querySelector("header")!,
    // A neighbourhood with a pin of the same name is there once.
    places() {
      const all = pins(),
        named = new Set(all.map((pin) => pin.name));
      return [...all, ...places.filter((p) => !named.has(p.name))];
    },
    from: player,
    onPick({ name, x, z, code }) {
      hover = null;
      goal.cx = x;
      goal.cz = z;
      // Near enough to see the streets round a landmark, or a whole area.
      goal.zoom = code ? Math.max(goal.zoom, 1.25) : 0.7;
      clampGoal();
      aim({ x, z, name, code });
    },
  });

  const labels = LABELS.concat(
    places.map((p) => ({
      text: p.name,
      x: p.x,
      z: p.z,
      size: 14,
      min: 0.07,
      local: true,
    })),
  );
  let open = false,
    w = 0,
    h = 0,
    dpr = 1,
    hover: Pin | null = null,
    drag: {
      id: number;
      x: number;
      y: number;
      moved: number;
    } | null = null,
    last = 0;
  // `view` eases toward `goal`, which input moves directly.
  const goal = { cx: 0, cz: 0, zoom: 1.4 },
    view = { ...goal };

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = innerWidth;
    h = innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  function clampGoal() {
    goal.zoom = clamp(goal.zoom, ZOOM_MIN, ZOOM_MAX);
    goal.cx = within(goal.cx, BOUNDS.x0, BOUNDS.x1, w);
    goal.cz = within(goal.cz, BOUNDS.z0, BOUNDS.z1, h);
  }
  // Pan up to the edge of the chart, or centre it once it all fits.
  function within(v: number, lo: number, hi: number, pixels: number) {
    const half = pixels / 2 / goal.zoom;
    return hi - lo < 2 * half ? (lo + hi) / 2 : clamp(v, lo + half, hi - half);
  }
  const screen = (x: number, z: number) => [
    w / 2 + (x - view.cx) * view.zoom,
    h / 2 + (z - view.cz) * view.zoom,
  ];
  function pinAt(sx: number, sy: number) {
    let best = null,
      least = 22 ** 2;
    for (const pin of pins()) {
      const [px, py] = screen(pin.x, pin.z);
      const distance = (sx - px) ** 2 + (sy - py + 22) ** 2;
      if (distance < least) {
        best = pin;
        least = distance;
      }
    }
    return best;
  }
  function findMe() {
    const me = player();
    goal.cx = me.x;
    goal.cz = me.z;
    clampGoal();
  }

  /** Fill in the card for where the GPS leads, or put it away. */
  function showTrip() {
    const { target, left } = gps;
    root.classList.toggle("routed", !!target);
    if (!target) return;
    const driving = gps.driving(),
      set = (q: string, text: string) =>
        (trip.querySelector(q)!.textContent = text);
    set("strong", target.name);
    set("p", target.area);
    set('[data-id="far"]', left === null ? "No road" : fmtDist(left));
    set('[data-id="how"]', driving ? "Driving" : "On foot");
    set('[data-id="time"]', left === null ? "–" : minutes(left, driving));
  }
  function aim(at: Parameters<typeof gps.aim>[0]) {
    gps.aim(at);
    showTrip();
  }
  function forget() {
    gps.clear();
    showTrip();
  }
  /** Go there now, without the drive. */
  function jump() {
    const { target } = gps;
    if (!target) return;
    hide(true);
    gps.clear();
    if (target.code) onTravel(target.code);
    else onVisit(target);
  }
  function show() {
    if (open) return;
    open = true;
    resize();
    goal.zoom = 1.25;
    findMe();
    // Start close in over the player and pull back out to the city.
    Object.assign(view, goal, { zoom: 3.4 });
    title.textContent = where() || "City";
    hover = drag = null;
    search.reset();
    showTrip();
    last = performance.now();
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    onOpen?.();
  }
  // `travelling` tells onClose the map closed to send the player somewhere.
  function hide(travelling = false) {
    if (!open) return;
    open = false;
    drag = null;
    search.reset();
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    onClose?.({ travelling });
  }

  /** Where the GPS leads: a pin with a ring spreading from its foot. */
  function drawTarget(now: number) {
    const { target } = gps;
    if (!target) return;
    const [x, y] = screen(target.x, target.z),
      wave = (now / 1400) % 1,
      top = y - 27 - 2.5 * Math.abs(Math.sin(now / 420));
    c.save();
    c.strokeStyle = GPS_INK;
    c.globalAlpha = 1 - wave;
    c.lineWidth = 2.5;
    c.beginPath();
    c.ellipse(x, y, 6 + 22 * wave, 3 + 11 * wave, 0, 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = "#0009";
    c.beginPath();
    c.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = GPS_INK;
    c.strokeStyle = "#fff";
    c.lineWidth = 5;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(x, top + 27);
    c.bezierCurveTo(x - 6, top + 14, x - 15, top + 8, x - 15, top);
    c.arc(x, top, 15, Math.PI, 0);
    c.bezierCurveTo(x + 15, top + 8, x + 6, top + 14, x, top + 27);
    c.stroke();
    c.fill();
    c.fillStyle = "#fff";
    c.beginPath();
    c.arc(x, top, 5.5, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  function onTarget(sx: number, sy: number) {
    if (!gps.target) return false;
    const [x, y] = screen(gps.target.x, gps.target.z);
    return Math.hypot(sx - x, sy - y + 24) < 20;
  }

  function draw(now: number) {
    // The first frame can carry a time from before show().
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    const k = 1 - Math.exp(-11 * dt);
    view.cx += (goal.cx - view.cx) * k;
    view.cz += (goal.cz - view.cz) * k;
    view.zoom *= (goal.zoom / view.zoom) ** k;

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = "#276279";
    c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(view.zoom, view.zoom);
    c.translate(-view.cx, -view.cz);
    const a = toWorld(0, 0, view, w, h),
      b = toWorld(w, h, view, w, h);
    paintCity(c, { x0: a.x, x1: b.x, z0: a.z, z1: b.z, unit: 1 / view.zoom });
    paintBlips(c, 1 / view.zoom);
    c.restore();

    // Survey grid every 100 m, fading out as the map zooms away.
    const grid = clamp((view.zoom - 0.3) / 0.8, 0, 1) * 0.07;
    if (grid > 0.005) {
      c.strokeStyle = `rgba(230, 240, 245, ${grid})`;
      c.lineWidth = 1;
      c.beginPath();
      const { x: x0, z: z0 } = toWorld(0, 0, view, w, h),
        { x: x1, z: z1 } = toWorld(w, h, view, w, h);
      for (let x = Math.ceil(x0 / 100) * 100; x < x1; x += 100) {
        const [sx] = screen(x, 0);
        c.moveTo(Math.round(sx) + 0.5, 0);
        c.lineTo(Math.round(sx) + 0.5, h);
      }
      for (let z = Math.ceil(z0 / 100) * 100; z < z1; z += 100) {
        const [, sy] = screen(0, z);
        c.moveTo(0, Math.round(sy) + 0.5);
        c.lineTo(w, Math.round(sy) + 0.5);
      }
      c.stroke();
    }

    // Region names, haloed so they read over roads and water alike.
    c.textAlign = "center";
    c.textBaseline = "middle";
    // Neighbourhoods give way to whatever was drawn before them.
    const taken: number[][] = [];
    for (const l of labels) {
      const alpha = l.max
        ? clamp((l.max - view.zoom) / 0.04, 0, 1)
        : l.min
          ? clamp((view.zoom - l.min) / Math.min(0.25, l.min), 0, 1)
          : 1;
      if (!alpha) continue;
      const [sx, sy] = screen(l.x, l.z);
      if (sx < -150 || sx > w + 150 || sy < -20 || sy > h + 20) continue;
      if (l.local) {
        if (
          taken.some(
            ([x, y]) => Math.abs(x - sx) < 115 && Math.abs(y - sy) < 26,
          )
        )
          continue;
      }
      taken.push([sx, sy]);
      const size = Math.round(
        l.size * clamp(0.75 + view.zoom * 0.2, 0.8, 1.25),
      );
      c.globalAlpha = alpha;
      c.font = `${l.sea ? "italic 500" : "700"} ${size}px "Rajdhani", sans-serif`;
      c.letterSpacing = l.sea || l.spaced ? "0.3em" : "0.14em";
      const text = l.text.toUpperCase();
      c.lineWidth = 4;
      c.strokeStyle = l.sea ? "#123b4c" : "#0f1517d9";
      c.fillStyle = l.sea ? "#8fc3d4" : "#f3ecdc";
      c.strokeText(text, sx, sy);
      c.fillText(text, sx, sy);
    }
    c.globalAlpha = 1;
    c.letterSpacing = "0px";

    // Travel pins: a numbered teardrop that lifts on hover.
    for (const pin of pins()) {
      const [sx, sy] = screen(pin.x, pin.z);
      const on = hover?.code === pin.code,
        lift = on ? 4 : 0,
        top = sy - 22 - lift;
      c.fillStyle = "#0008";
      c.beginPath();
      c.ellipse(sx, sy, 7, 3, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = on ? "#ffffff" : "#ffd23f";
      c.strokeStyle = "#141a1c";
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(sx, sy - lift);
      c.bezierCurveTo(sx - 6, top + 10, sx - 13, top + 6, sx - 13, top);
      c.arc(sx, top, 13, Math.PI, 0);
      c.bezierCurveTo(sx + 13, top + 6, sx + 6, top + 10, sx, sy - lift);
      c.stroke();
      c.fill();
      c.fillStyle = "#141a1c";
      c.font = '700 16px "Rajdhani", sans-serif';
      c.fillText(pin.digit ?? "•", sx, top + 1);
      c.font = '700 13px "Rajdhani", sans-serif';
      c.letterSpacing = "0.12em";
      c.lineWidth = 4;
      c.strokeStyle = "#0f1517e6";
      c.fillStyle = on ? "#ffd23f" : "#fff";
      // Names crowd each other when zoomed out; hover still shows one.
      if (!on && view.zoom < (pin.digit ? 0.75 : 0.16)) {
        c.letterSpacing = "0px";
        continue;
      }
      const label = (on ? "Route to " : "") + pin.name;
      c.strokeText(label.toUpperCase(), sx, top - 24);
      c.fillText(label.toUpperCase(), sx, top - 24);
      c.letterSpacing = "0px";
    }

    drawTarget(now);

    // You: a heading arrow inside a slow sonar pulse.
    const me = player();
    const [mx, my] = screen(me.x, me.z);
    const pulse = (now / 1600) % 1;
    c.strokeStyle = `rgba(255, 255, 255, ${0.55 * (1 - pulse)})`;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(mx, my, 10 + 34 * pulse, 0, Math.PI * 2);
    c.stroke();
    c.save();
    c.translate(mx, my);
    c.rotate(-me.heading);
    c.fillStyle = "#fff";
    c.strokeStyle = "#183443";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(0, -14);
    c.lineTo(10, 10);
    c.lineTo(0, 5);
    c.lineTo(-10, 10);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();

    // Edge vignette.
    const v = c.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.45,
      w / 2,
      h / 2,
      Math.hypot(w, h) * 0.6,
    );
    v.addColorStop(0, "#0000");
    v.addColorStop(1, "#050a0ccc");
    c.fillStyle = v;
    c.fillRect(0, 0, w, h);

    const metres = scaleBar(view.zoom);
    (scaleBox as HTMLElement).style.setProperty(
      "--len",
      (metres * view.zoom).toFixed(1) + "px",
    );
    const label = metres >= 1000 ? metres / 1000 + " km" : metres + " m";
    if (scaleText.textContent !== label) scaleText.textContent = label;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    // A second finger is a gesture, never a click, and the first keeps the
    // map.
    if (drag && drag.id !== e.pointerId) return void (drag.moved = Infinity);
    canvas.setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      // The click that leaves the search box does nothing else.
      moved: search.open ? Infinity : 0,
    };
    search.leave();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (drag && drag.id !== e.pointerId) return;
    if (drag) {
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      goal.cx -= dx / view.zoom;
      goal.cz -= dy / view.zoom;
      view.cx -= dx / view.zoom;
      view.cz -= dy / view.zoom;
      clampGoal();
    }
    hover = drag?.moved! > 4 ? null : pinAt(e.clientX, e.clientY);
    root.classList.toggle(
      "over-pin",
      !!hover || onTarget(e.clientX, e.clientY),
    );
    root.classList.toggle("dragging", drag?.moved! > 4);
  });
  canvas.addEventListener("pointerup", (e) => {
    if (drag && drag.id !== e.pointerId) return;
    const click = drag && drag.moved <= 4;
    drag = null;
    root.classList.remove("dragging");
    if (!click) return;
    // Its own pin again takes the destination away.
    if (onTarget(e.clientX, e.clientY)) return forget();
    const pin = pinAt(e.clientX, e.clientY),
      at = toWorld(e.clientX, e.clientY, view, w, h);
    if (pin) aim({ x: pin.x, z: pin.z, name: pin.name, code: pin.code });
    else if (onChart(at)) aim(at);
  });
  trip.addEventListener("click", (e) => {
    const act = (e.target as Element).closest("button")?.dataset.do;
    if (act === "go") hide();
    if (act === "jump") jump();
    if (act === "clear") forget();
  });
  canvas.addEventListener("pointercancel", (e) => {
    if (drag?.id === e.pointerId) drag = null;
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? h : 1;
      const at = toWorld(e.clientX, e.clientY, goal, w, h);
      goal.zoom = clamp(
        goal.zoom * Math.exp((-e.deltaY * unit) / 600),
        ZOOM_MIN,
        ZOOM_MAX,
      );
      // Keep the point under the cursor where it is.
      goal.cx = at.x - (e.clientX - w / 2) / goal.zoom;
      goal.cz = at.z - (e.clientY - h / 2) / goal.zoom;
      clampGoal();
    },
    { passive: false },
  );
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("resize", () => open && resize());

  return {
    get open() {
      return open;
    },
    show,
    hide,
    draw,
    /** Keys while the map is up. Returns true when the map used the key. */
    key(e: KeyboardEvent) {
      const pan = 220 / goal.zoom;
      if (e.code === "KeyM" || e.code === "Escape") hide();
      else if (e.key === "/" || e.code === "Slash") search.focus();
      else if (e.code === "Space") findMe();
      else if (e.code === "Enter" && gps.target) hide();
      else if (e.code === "KeyT") jump();
      else if (e.code === "KeyX" || e.code === "Delete") forget();
      else if (e.code === "Equal" || e.code === "NumpadAdd") goal.zoom *= 1.4;
      else if (e.code === "Minus" || e.code === "NumpadSubtract")
        goal.zoom /= 1.4;
      else if (e.code === "ArrowLeft" || e.code === "KeyA") goal.cx -= pan;
      else if (e.code === "ArrowRight" || e.code === "KeyD") goal.cx += pan;
      else if (e.code === "ArrowUp" || e.code === "KeyW") goal.cz -= pan;
      else if (e.code === "ArrowDown" || e.code === "KeyS") goal.cz += pan;
      else {
        const pin = pins().find((p) => p.code === e.code);
        if (!pin) return false;
        hide(true);
        onTravel(pin.code);
        return true;
      }
      clampGoal();
      return true;
    },
  };
}
