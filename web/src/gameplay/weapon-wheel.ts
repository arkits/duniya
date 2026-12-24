import { arsenal } from "./arsenal.ts";
import { loadout } from "./shooting.ts";
import type { Weapon } from "../types/shooting.ts";
import type { createSidearms } from "./sidearms.ts";

// Hold Tab: a radial picker over a slowed, dimmed street. Mouse movement (or
// the cursor, without pointer lock) points at a slot; releasing Tab or
// clicking equips it, Esc-like cancels (blur) keep the current weapon.

/** One wedge of the wheel. */
interface WheelSlot {
  kind: Weapon | null; // nothing in hand
  name: string;
  type: string;
  accent: string;
}

// Clockwise from the top: small arms on the right, blades below, and the
// long guns on the left. Only what the player owns gets a wedge.
const ROUND: Weapon[] = [
  "pistol",
  "katta",
  "revolver",
  "kukri",
  "talwar",
  "claws",
  "whip",
  "smg",
  "m4",
  "ak",
  "rocket",
];
const unarmed: WheelSlot = {
  kind: null,
  name: "Unarmed",
  type: "Holstered",
  accent: "#efe9dc",
};
export const slotsFor = (owns: (kind: Weapon) => boolean): WheelSlot[] => [
  unarmed,
  ...ROUND.filter(owns).map((kind) => ({ kind, ...arsenal[kind] })),
];

const START = -90; // first slot straight up, then clockwise
const DEAD_ZONE = 26; // px of pointer travel before a slot is picked
const REACH = 90; // pointer travel is clamped to this radius

const slotAngle = (i: number, count: number) => START + (i * 360) / count;

/** Slot index the pointer offset (screen px, y down) points at, or -1. */
export function slotAt(dx: number, dy: number, count: number) {
  if (Math.hypot(dx, dy) < DEAD_ZONE) return -1;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI - START;
  return Math.round((((deg % 360) + 360) % 360) / (360 / count)) % count;
}

const R_OUT = 262,
  R_IN = 118,
  GAP = 5;
const rad = (d: number) => (d * Math.PI) / 180;
const pt = (r: number, a: number) =>
  (r * Math.cos(rad(a))).toFixed(2) + " " + (r * Math.sin(rad(a))).toFixed(2);
function sector(r0: number, r1: number, a0: number, a1: number) {
  // Constant-width gutters: pad each arc by the same chord, not angle.
  const p1 = (GAP / r1) * (180 / Math.PI),
    p0 = (GAP / r0) * (180 / Math.PI);
  const large = a1 - a0 - 2 * p1 > 180 ? 1 : 0;
  return (
    `M${pt(r1, a0 + p1)}A${r1} ${r1} 0 ${large} 1 ${pt(r1, a1 - p1)}` +
    `L${pt(r0, a1 - p0)}A${r0} ${r0} 0 ${large} 0 ${pt(r0, a0 + p0)}Z`
  );
}
const arc = (r: number, a0: number, a1: number) =>
  `M${pt(r, a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(r, a1)}`;

export function createWeaponWheel({
  hud,
  sidearms,
}: {
  hud: HTMLElement;
  sidearms: ReturnType<typeof createSidearms>;
}) {
  const root = document.createElement("div");
  root.id = "wheel";
  root.setAttribute("aria-hidden", "true");
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const long = i % 6 === 0;
    return `<path d="M${pt(284, i * 5)}L${pt(long ? 296 : 290, i * 5)}"${long ? ' class="long"' : ""}/>`;
  }).join("");
  root.innerHTML = `<div class="veil"></div>
    <div class="dial">
      <svg viewBox="-300 -300 600 600">
        <defs>
          <radialGradient id="wheel-glass">
            <stop offset="40%" stop-color="#0c0e10" stop-opacity="0.2"/>
            <stop offset="100%" stop-color="#0c0e10" stop-opacity="0.86"/>
          </radialGradient>
        </defs>
        <circle class="disc" r="${R_OUT + 24}"/>
        <g class="ticks">${ticks}</g>
        <g class="slices"></g>
        <g class="pointer"><path d="M${R_IN - 16} -9 L${R_IN - 4} 0 L${R_IN - 16} 9Z"/></g>
      </svg>
      <div class="items"></div>
      <div class="core">
        <div class="core-text">
          <small></small>
          <strong></strong>
          <div class="meter"><i></i></div>
          <span></span>
        </div>
      </div>
      <div class="help"><kbd>Tab</kbd>release to equip</div>
    </div>`;
  hud.append(root);
  const dial = root.querySelector(".dial")!,
    pointer = root.querySelector(".pointer") as HTMLElement,
    core = root.querySelector(".core-text") as HTMLElement,
    coreType = core.querySelector("small")!,
    coreName = core.querySelector("strong")!,
    coreAmmo = core.querySelector("span")!,
    slices = root.querySelector(".slices")!,
    items = root.querySelector(".items")!;
  let slots: WheelSlot[] = [],
    sliceEls: Element[] = [],
    itemEls: Element[] = [];
  /** Lay the wedges out afresh once there is something new to hold. */
  function deal() {
    const next = slotsFor(sidearms.owns),
      count = next.length,
      step = 360 / count;
    if (count === slots.length) return;
    slots = next;
    // Past six the labels need room.
    root.style.setProperty("--fit", String(Math.min(1, 6.4 / count)));
    slices.innerHTML = slots
      .map((slot, i) => {
        const a = slotAngle(i, count),
          a0 = a - step / 2,
          a1 = a + step / 2,
          pad = (GAP / (R_OUT + 12)) * (180 / Math.PI);
        return `<g class="slice" data-i="${i}" style="--i:${i};--accent:${slot.accent};--dx:${(Math.cos(rad(a)) * 14).toFixed(1)}px;--dy:${(Math.sin(rad(a)) * 14).toFixed(1)}px">
        <path class="plate" d="${sector(R_IN, R_OUT, a0, a1)}"/>
        <path class="edge" pathLength="1" d="${arc(R_OUT + 12, a0 + pad, a1 - pad)}"/>
      </g>`;
      })
      .join("");
    items.innerHTML = slots
      .map((slot, i) => {
        const a = slotAngle(i, count),
          r = (R_IN + R_OUT) / 2 / 600;
        return `<div class="item" data-i="${i}" style="--i:${i};--accent:${slot.accent};left:${(50 + 100 * r * Math.cos(rad(a))).toFixed(2)}%;top:${(50 + 100 * r * Math.sin(rad(a))).toFixed(2)}%">
        ${slot.kind ? `<div class="silhouette ${slot.kind}"></div>` : '<div class="fist"></div>'}
        <strong>${slot.name}</strong>
        <small></small>
      </div>`;
      })
      .join("");
    sliceEls = [...slices.children];
    itemEls = [...items.children];
  }
  deal();

  let open = false,
    hovered = 0,
    angle = START, // unwrapped, so the pointer always turns the short way
    scale = 1;
  const v = { x: 0, y: 0 };

  const equippedIndex = () =>
    Math.max(
      0,
      slots.findIndex((s) => s.kind === sidearms.slot),
    );

  function ammoText(slot: WheelSlot) {
    if (!slot.kind) return "Fists";
    const gun = loadout[slot.kind];
    return gun ? sidearms.ammo(slot.kind) + " / " + gun.capacity : slot.type;
  }

  function hover(i: number) {
    if (i < 0 || (i === hovered && root.dataset.hover)) return;
    hovered = i;
    const slot = slots[i];
    root.dataset.hover = String(i);
    root.style.setProperty("--accent", slot.accent);
    sliceEls.forEach((el, j) => el.classList.toggle("on", j === i));
    itemEls.forEach((el, j) => el.classList.toggle("on", j === i));
    let delta = slotAngle(i, slots.length) - angle;
    delta = ((((delta + 180) % 360) + 360) % 360) - 180;
    angle += delta;
    pointer.style.transform = `rotate(${angle}deg)`;
    coreType.textContent = slot.type;
    coreName.textContent = slot.name;
    const gun = loadout[slot.kind!];
    coreAmmo.textContent = gun
      ? ammoText(slot) + (gun.rocket ? " rocket" : " rounds")
      : slot.kind
        ? "3-hit combo"
        : "Hands free";
    core.style.setProperty(
      "--fill",
      gun ? (100 * sidearms.ammo(slot.kind!)) / gun.capacity + "%" : "0%",
    );
    // Restart the swap-in animation for the new name.
    core.classList.remove("swap");
    void core.offsetWidth;
    core.classList.add("swap");
  }

  function show() {
    if (open) return;
    open = true;
    deal();
    sidearms.release();
    sidearms.focus(false);
    const current = equippedIndex();
    itemEls.forEach((el, j) => {
      el.querySelector("small")!.textContent = ammoText(slots[j]);
      el.classList.toggle("equipped", j === current);
    });
    const a = rad(slotAngle(current, slots.length));
    v.x = Math.cos(a) * REACH * 0.6;
    v.y = Math.sin(a) * REACH * 0.6;
    delete root.dataset.hover;
    hover(current);
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
  }

  function hide(commit: boolean) {
    if (!open) return;
    open = false;
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    if (commit && slots[hovered].kind !== sidearms.slot)
      sidearms.equip(slots[hovered].kind);
  }

  return {
    get open() {
      return open;
    },
    show,
    hide,
    /** Pointer-lock movement deltas, or a cursor position when unlocked. */
    move(e: PointerEvent, locked: boolean) {
      if (!open) return;
      if (locked) {
        v.x += e.movementX;
        v.y += e.movementY;
        const len = Math.hypot(v.x, v.y);
        if (len > REACH) {
          v.x *= REACH / len;
          v.y *= REACH / len;
        }
      } else {
        const box = dial.getBoundingClientRect();
        v.x = e.clientX - (box.left + box.width / 2);
        v.y = e.clientY - (box.top + box.height / 2);
      }
      hover(slotAt(v.x, v.y, slots.length));
    },
    /** World time multiplier: the street slows while the wheel is up. */
    timeScale(dt: number) {
      scale += ((open ? 0.22 : 1) - scale) * (1 - Math.exp(-14 * dt));
      if (Math.abs(scale - 1) < 1e-3) scale = 1;
      return scale;
    },
  };
}
