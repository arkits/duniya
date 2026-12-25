// On-screen controls for phones and tablets. The left thumb gets a stick that
// appears where it lands, dragging anywhere else looks around, and the buttons
// follow what the player can do. Buttons and the stick send ordinary key
// events, so arenas, menus and driving need no touch code of their own.
import { goLandscape } from "./fullscreen.ts";

/** What a finger on the screen is doing. */
interface Finger {
  kind: "button" | "stick" | "look";
  x: number;
  y: number;
  /** The button it is on. */
  id?: string;
}
/** What the player is up to, as far as the buttons care. */
interface TouchState {
  map: boolean;
  paused: boolean;
  wheel: boolean;
  driving: boolean;
  flying?: boolean;
  helicopter?: boolean;
  arena: boolean;
  armed: boolean;
  knife: boolean;
  aiming: boolean;
  near: boolean; // a vehicle to get into
  food?: boolean; // a stall to eat at, nearer than any vehicle
  fare: boolean; // one that can take passengers
  siren?: boolean; // one that has a siren
  swimming?: boolean;
  /** On a seat of a train, or at its handles. */
  train?: "seat" | "cab" | null;
}
interface TouchActions {
  look(dx: number, dy: number): void;
  punch(): void;
  block(on: boolean): void;
  aim(): void;
  weapons(): void;
  /** The weapon wheel was tapped. */
  pick(e: PointerEvent): void;
  /** An arena was picked on the map: close it and go there. */
  travel(code: string): void;
  /** After every finished tap: browsers only allow audio from those. */
  gesture(): void;
}
interface TouchButton {
  id: string;
  label: string;
  /** Its place in touch.css. */
  at: string;
  /** The key it stands for, or what it calls instead. */
  code?: string;
  /** Dragging it still looks around. */
  look?: boolean;
  act?: (actions: TouchActions, down: boolean) => void;
  show: (s: TouchState) => boolean;
}

export const DEAD = 0.18; // stick deflection ignored around the centre
const STEP = 0.38; // deflection that counts as holding a direction key
const SPRINT = 0.9;
const RADIUS = 52; // px of thumb travel for full deflection

/** Pure: thumb offset in px (y down) to a stick vector (y forward), length <= 1. */
export function stickVector(dx: number, dy: number, radius = RADIUS) {
  const length = Math.hypot(dx, dy);
  if (length < DEAD * radius) return { x: 0, y: 0 };
  const scale = 1 / Math.max(length, radius);
  return { x: dx * scale, y: -dy * scale };
}

/** Pure: the keys a stick vector holds down. Pedals are separate buttons. */
export function stickKeys(
  { x, y }: { x: number; y: number },
  driving?: boolean,
) {
  const keys = [];
  if (x < -STEP) keys.push("KeyA");
  if (x > STEP) keys.push("KeyD");
  if (driving) return keys;
  if (y > STEP) keys.push("KeyW");
  if (y < -STEP) keys.push("KeyS");
  if (Math.hypot(x, y) > SPRINT) keys.push("ShiftLeft");
  return keys;
}

// Each button sends `code`, or calls `act(actions, down)`. `at` is its place
// in touch.css and `show` the situation it belongs to.
const onFoot = (s: TouchState) => !s.driving && !s.arena && !s.train;
const fists = (s: TouchState) => onFoot(s) && !s.armed && !s.swimming;
const armed = (s: TouchState) => onFoot(s) && s.armed && !s.knife;
const melee = (s: TouchState) => fists(s) || (onFoot(s) && s.knife);
export const BUTTONS: TouchButton[] = [
  {
    id: "gas",
    label: "Gas",
    at: "main",
    code: "KeyW",
    show: (s) => s.driving && !s.helicopter,
  },
  {
    id: "power",
    label: "Power",
    at: "main",
    code: "KeyW",
    show: (s) => s.train === "cab",
  },
  {
    id: "slow",
    label: "Brake",
    at: "left",
    code: "KeyS",
    show: (s) => s.train === "cab",
  },
  {
    id: "forward",
    label: "Forward",
    at: "main",
    code: "KeyW",
    show: (s) => !!s.helicopter,
  },
  {
    id: "backward",
    label: "Back",
    at: "left",
    code: "KeyS",
    show: (s) => !!s.helicopter,
  },
  {
    id: "reverse",
    label: "Brake",
    at: "left",
    code: "KeyS",
    show: (s) => s.driving && !s.helicopter,
  },
  {
    id: "handbrake",
    label: "Hand brake",
    at: "up",
    code: "Space",
    show: (s) => s.driving && !s.flying,
  },
  {
    id: "exit",
    label: "Exit",
    at: "mid",
    code: "KeyE",
    show: (s) => s.driving || !!s.train,
  },
  {
    id: "punch",
    label: "Punch",
    at: "main",
    act: (a, down) => down && a.punch(),
    show: fists,
  },
  {
    id: "slash",
    label: "Slash",
    at: "main",
    code: "KeyJ",
    show: (s) => onFoot(s) && s.knife,
  },
  { id: "kick", label: "Kick", at: "mid", code: "KeyF", show: melee },
  {
    id: "block",
    label: "Block",
    at: "up",
    act: (a, down) => a.block(down),
    show: melee,
  },
  {
    id: "fire",
    label: "Fire",
    at: "main",
    code: "KeyJ",
    look: true, // keep aiming with the thumb that fires
    show: armed,
  },
  {
    id: "aim",
    label: "Aim",
    at: "mid",
    act: (a, down) => down && a.aim(),
    show: armed,
  },
  { id: "reload", label: "Reload", at: "up", code: "KeyR", show: armed },
  {
    id: "attack",
    label: "Attack",
    at: "main",
    code: "KeyJ",
    show: (s) => s.arena,
  },
  {
    id: "evade",
    label: "Evade",
    at: "mid",
    code: "KeyO",
    show: (s) => s.arena,
  },
  {
    id: "jump",
    label: "Jump",
    at: "left",
    code: "Space",
    show: (s) => !s.driving && !s.swimming && !s.train,
  },
  {
    id: "dive",
    label: "Dive",
    at: "main",
    code: "KeyX",
    show: (s) => !!s.swimming,
  },
  {
    id: "rise",
    label: "Rise",
    at: "left",
    code: "Space",
    show: (s) => !!s.swimming,
  },
  {
    id: "enter",
    label: "Enter",
    at: "use",
    code: "KeyE",
    show: (s) => s.near && !s.food,
  },
  { id: "eat", label: "Eat", at: "use", code: "KeyE", show: (s) => !!s.food },
  {
    id: "horn",
    label: "Horn",
    at: "row",
    code: "KeyH",
    show: (s) => (s.driving && !s.flying) || s.train === "cab",
  },
  {
    id: "fare",
    label: "Fare",
    at: "row",
    code: "KeyF",
    show: (s) => s.driving && s.fare,
  },
  {
    id: "siren",
    label: "Siren",
    at: "row",
    code: "KeyF",
    show: (s) => s.driving && !!s.siren,
  },
  {
    id: "weapons",
    label: "Weapons",
    at: "row",
    act: (a, down) => down && a.weapons(),
    show: (s) => onFoot(s) && !s.swimming,
  },
  {
    id: "climb",
    label: "Climb",
    at: "up",
    code: "Space",
    show: (s) => !!s.flying,
  },
  {
    id: "descend",
    label: "Descend",
    at: "row",
    code: "KeyX",
    show: (s) => !!s.flying,
  },
  {
    id: "view",
    label: "View",
    at: "row",
    code: "KeyV",
    show: (s) => !s.arena && !s.flying,
  },
  {
    id: "character",
    label: "Swap",
    at: "row",
    code: "KeyC",
    show: (s) => !s.driving && !s.armed && !s.swimming && !s.train,
  },
  { id: "photo", label: "Photo", at: "row", code: "KeyP", show: () => true },
  {
    id: "leave",
    label: "Leave",
    at: "row",
    code: "Digit1",
    show: (s) => s.arena,
  },
  {
    id: "pause",
    label: "Pause",
    at: "pause",
    code: "Escape",
    show: () => true,
  },
  { id: "map", label: "Map", at: "map", code: "KeyM", show: (s) => !s.arena },
];

/** Pure: ids of the buttons to show. */
export function buttonsFor(state: TouchState) {
  if (state.wheel) return [];
  return BUTTONS.filter((b) => b.show(state)).map((b) => b.id);
}

function key(type: string, code?: string) {
  dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
}

const portrait = () => matchMedia("(orientation: portrait)").matches;

/**
 * @param hud      element to build the controls in
 * @param arenas   [{ code, name }] travel buttons shown on the city map
 * @param actions  look(dx, dy), punch(), block(on), aim(), weapons(),
 *                 pick(event) when the weapon wheel is tapped, gesture() on
 *                 every finished tap (browsers only allow audio from those)
 */
export function createTouchControls({
  hud,
  arenas,
  actions,
}: {
  hud: HTMLElement;
  /** Travel buttons on the city map. */ arenas: {
    code: string;
    name: string;
  }[];
  actions: TouchActions;
}) {
  document.body.classList.add("touch");
  const root = document.createElement("div");
  root.id = "touch";
  root.innerHTML = `<div class="stick" hidden><i></i></div>
    ${BUTTONS.filter((b) => b.at !== "row")
      .map(
        (b) => `<button data-id="${b.id}" class="${b.at}">${b.label}</button>`,
      )
      .join("")}
    <div class="row">${BUTTONS.filter((b) => b.at === "row")
      .map((b) => `<button data-id="${b.id}">${b.label}</button>`)
      .join("")}</div>`;
  const mapBar = document.createElement("div");
  mapBar.id = "touch-map";
  mapBar.innerHTML = `<div class="arenas">${arenas
    .map((a) => `<button data-travel="${a.code}">${a.name}</button>`)
    .join("")}</div>
    <div class="zoom">
      <button data-tap="Equal" aria-label="Zoom in">+</button>
      <button data-tap="Minus" aria-label="Zoom out">−</button>
      <button data-tap="KeyM">Close</button>
    </div>`;
  const turn = document.createElement("div");
  turn.id = "touch-turn";
  turn.innerHTML = `<i></i><strong>Turn your phone sideways</strong>
    <span>If it stays upright, switch off the rotation lock.</span>`;
  hud.append(root, mapBar, turn);

  const stickEl = root.querySelector(".stick") as HTMLElement,
    knob = stickEl.querySelector("i")!,
    els = new Map(
      BUTTONS.map((b) => [
        b.id,
        root.querySelector<HTMLElement>(`[data-id="${b.id}"]`),
      ]),
    ),
    byId = new Map(BUTTONS.map((b) => [b.id, b]));
  const stick = { x: 0, y: 0, active: false };
  const fingers = new Map<number, Finger>(); // pointerId -> what that finger is doing
  let held = new Set<string>(), // keys the stick is holding
    state = {} as Partial<TouchState>,
    shown = "";

  function holdKeys(codes: string[]) {
    const next = new Set(codes);
    for (const code of held) if (!next.has(code)) key("keyup", code);
    for (const code of next) if (!held.has(code)) key("keydown", code);
    held = next;
  }
  function press(id: string, down: boolean) {
    const b = byId.get(id)!;
    els.get(id)!.classList.toggle("down", down);
    if (b.act) b.act(actions, down);
    else key(down ? "keydown" : "keyup", b.code);
  }
  function lift(pointerId: number) {
    const f = fingers.get(pointerId);
    if (!f) return;
    fingers.delete(pointerId);
    if (f.kind === "button") press(f.id!, false);
    if (f.kind === "stick") {
      Object.assign(stick, { x: 0, y: 0, active: false });
      stickEl.hidden = true;
      holdKeys([]);
    }
  }
  const liftAll = () => [...fingers.keys()].forEach(lift);

  root.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Keep receiving this finger wherever it slides.
    root.setPointerCapture(e.pointerId);
    const at = { x: e.clientX, y: e.clientY };
    if (state.wheel) return actions.pick(e);
    const id = (e.target as Element).closest("button")?.dataset.id;
    if (id) {
      fingers.set(e.pointerId, { kind: "button", id, ...at });
      return press(id, true);
    }
    const free = ![...fingers.values()].some((f) => f.kind === "stick");
    if (free && e.clientX < innerWidth * 0.42) {
      fingers.set(e.pointerId, { kind: "stick", ...at });
      stick.active = true;
      stickEl.hidden = false;
      stickEl.style.left = at.x + "px";
      stickEl.style.top = at.y + "px";
      knob.style.transform = "";
    } else fingers.set(e.pointerId, { kind: "look", ...at });
  });
  root.addEventListener("pointermove", (e) => {
    e.stopPropagation();
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x,
      dy = e.clientY - f.y;
    if (f.kind === "stick") {
      const v = stickVector(dx, dy);
      stick.x = v.x;
      stick.y = v.y;
      const reach = Math.min(1, RADIUS / (Math.hypot(dx, dy) || 1));
      knob.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
      holdKeys(stickKeys(v, state.driving));
    } else if (f.kind === "look" || byId.get(f.id!)!.look) {
      f.x = e.clientX;
      f.y = e.clientY;
      actions.look(dx, dy);
    }
  });
  for (const type of ["pointerup", "pointercancel"] as const)
    root.addEventListener(type, (e) => {
      e.stopPropagation();
      lift(e.pointerId);
      if (type === "pointerup") actions.gesture();
    });
  root.addEventListener("contextmenu", (e) => e.preventDefault());
  // Play already went fullscreen. This returns to it after switching apps.
  root.addEventListener("click", goLandscape);
  turn.addEventListener("click", goLandscape);
  addEventListener("blur", liftAll);

  mapBar.addEventListener("click", (e) => {
    const { tap, travel } =
      (e.target as Element).closest("button")?.dataset ?? {};
    if (tap) key("keydown", tap);
    if (travel) actions.travel(travel);
  });
  for (const el of [mapBar, turn])
    for (const type of ["pointerdown", "pointermove", "mousedown"])
      el.addEventListener(type, (e) => e.stopPropagation());

  return {
    stick,
    /** The phone is upright, so the game should wait. */
    get waiting() {
      return portrait();
    },
    /**
     * Call every frame, paused or not. state = { driving, arena, armed, aiming,
     * near, fare, wheel, map, paused }
     */
    update(next: TouchState) {
      const stopped = next.map || next.paused || next.wheel || portrait();
      // A menu clears the game's keys, so start from nothing afterwards too.
      if (stopped || next.driving !== state.driving) liftAll();
      state = next;
      mapBar.classList.toggle("open", !!next.map);
      document.body.classList.toggle("paused", !!next.paused);
      document.body.classList.toggle("in-arena", !!next.arena);
      els.get("aim")!.classList.toggle("on", !!next.aiming);
      const ids = buttonsFor(next),
        signature = ids.join();
      if (signature === shown) return;
      shown = signature;
      for (const [id, el] of els) {
        el!.hidden = !ids.includes(id);
        if (el!.hidden)
          for (const [pointer, f] of fingers) if (f.id === id) lift(pointer);
      }
    },
  };
}
