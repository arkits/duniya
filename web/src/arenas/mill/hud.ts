// Boss-fight overlay for the mill: boss name, health and stagger bars,
// weapon badge, player bars beside the minimap, evade prompt and action
// wheel, a radar with the boss danger cone, and hit / banner feedback.
// Created on enter() and removed on exit(); reads only plain fight state.

import type { createFight } from "./fight.ts";
import type { XZ } from "../../types/vehicles.ts";

const CSS = /* css */ `
body.mill-arena #keys, body.mill-arena #place { display: none; }
body.mill-arena #wallet { right: calc(2.6% + 5.2vw); }
#mill-hud { position: fixed; inset: 0; pointer-events: none; z-index: 2;
  font: bold 15px/1.1 var(--ui-font); color: #f4ede0;
  text-shadow: 0 1px 3px #000; text-transform: uppercase; }
#mill-hud .boss { position: absolute; top: 3.2%; left: 50%; transform: translateX(-50%); width: 42vw; text-align: center; }
#mill-hud .boss .name { font-size: clamp(14px, 1.45vw, 26px); letter-spacing: 0.02em; margin-bottom: 0.45em; font-weight: 600; }
#mill-hud .bar { position: relative; height: clamp(9px, 0.85vw, 15px); margin: 0 1.4vw;
  background: linear-gradient(#0d0b0add, #1c1714dd); border: 1px solid #b5904f; box-shadow: 0 0 0 1px #000a, 0 2px 6px #000a; }
#mill-hud .bar::before, #mill-hud .bar::after { content: ""; position: absolute; top: 50%; width: 1.5vw; height: 1.5vw;
  transform: translateY(-50%) rotate(45deg); border: 2px solid #c8a160; background: #15110e; }
#mill-hud .bar::before { left: -1.25vw; } #mill-hud .bar::after { right: -1.25vw; }
#mill-hud .bar i { position: absolute; inset: 1px auto 1px 1px; display: block; transition: width 0.08s; }
#mill-hud .hp .trail { background: #f1d7a1; opacity: 0.75; transition: width 0.6s 0.35s; }
#mill-hud .hp .fill { background: linear-gradient(#ff6a4a, #c3170f 55%, #7d0905); box-shadow: 0 0 10px #ff3b1f88; }
#mill-hud .stag { height: clamp(5px, 0.45vw, 8px); margin: 0.55vw 3.2vw 0; border-color: #7d6a46; }
#mill-hud .stag::before, #mill-hud .stag::after { width: 0.7vw; height: 0.7vw; }
#mill-hud .stag::before { left: -0.7vw; } #mill-hud .stag::after { right: -0.7vw; }
#mill-hud .stag .fill { background: linear-gradient(#ffe7a0, #e3a83c 60%, #9a6517); }
#mill-hud .stag.full .fill { background: linear-gradient(#fff, #ffd56a); box-shadow: 0 0 12px #ffc84a; }
#mill-hud .stag b { position: absolute; top: 0; bottom: 0; width: 2px; background: #0009; }
#mill-hud .weapon { position: absolute; top: 4.2%; right: 2.3%; width: 4.4vw; aspect-ratio: 1; }
#mill-hud .weapon .dia { position: absolute; inset: 10%; transform: rotate(45deg); border: 2px solid #c8a160;
  background: radial-gradient(#2a2521ee, #0f0d0bee); box-shadow: 0 0 0 2px #0009, inset 0 0 12px #000; }
#mill-hud .weapon svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#mill-hud .pips { position: absolute; top: calc(5% + 2.9vw); right: calc(2.6% + 5.2vw); display: flex; gap: 0.32vw; }
#mill-hud .pips span { width: 0.95vw; height: 0.95vw; border-radius: 50%; border: 1px solid #c8a160;
  background: radial-gradient(circle at 35% 35%, #3a342e, #121010); box-shadow: 0 1px 3px #000; }
#mill-hud .pips span.on { background: radial-gradient(circle at 35% 35%, #fff3cf, #e0b25a 50%, #8a5e1c); }
#mill-hud .vitals { position: absolute; left: calc(clamp(135px, 13vw, 191px) + 46px); bottom: 34px; width: 16vw; }
#mill-hud .vitals div { position: relative; display: flex; align-items: center; gap: 0.6vw; margin-top: 0.5vw; }
#mill-hud .vitals em { flex: none; width: 1.35vw; height: 1.35vw; border-radius: 50%; display: grid; place-content: center;
  font: bold 0.8vw var(--ui-font); font-style: normal; border: 1px solid #c8a16099; background: #0d0c0bcc; }
#mill-hud .vitals .bar { flex: 1; margin: 0; height: 0.62vw; border-color: #6e624f; clip-path: polygon(0 0, 100% 0, 97% 100%, 0 100%); }
#mill-hud .vitals .bar::before, #mill-hud .vitals .bar::after { display: none; }
#mill-hud .vitals .st .fill { background: linear-gradient(#a9d6ff, #3c8fe0); }
#mill-hud .vitals .hpb .fill { background: linear-gradient(#b6ff8a, #3fae2b 60%, #22761a); }
#mill-hud .vitals .fo .fill { background: linear-gradient(#fff0a8, #e2b12d); }
#mill-hud .vitals .fo.full .fill { box-shadow: 0 0 10px #ffd34d; }
#mill-hud .vitals .seg b { position: absolute; top: 0; bottom: 0; width: 2px; background: #000a; }
#mill-hud .evade { position: absolute; right: 13.2vw; bottom: 12.5%; text-align: right; font-size: clamp(14px, 1.25vw, 22px); }
#mill-hud .evade kbd { font: inherit; color: #fff; min-width: 0; box-shadow: none; border: 1px solid #fffb; border-radius: 3px; padding: 0.05em 0.3em; margin-right: 0.35em; background: #121110a8; }
#mill-hud .evade .bar { width: 13vw; margin: 0.55vw 0 0 auto; height: 0.55vw; border-color: #6e624f; }
#mill-hud .evade .bar::before, #mill-hud .evade .bar::after { display: none; }
#mill-hud .evade .fill { background: linear-gradient(90deg, #22496a, #8fd0ff); box-shadow: 0 0 8px #6cc4ff88; }
#mill-hud .evade.ready { color: #fff; } #mill-hud .evade.low { color: #ff8f7a; }
#mill-hud .evade.urgent kbd { background: #e8341d; border-color: #ffd2c6; box-shadow: 0 0 14px #ff5a2a; }
#mill-hud .wheel { position: absolute; right: 2.4vw; bottom: 4.2%; width: 9.5vw; aspect-ratio: 1; }
#mill-hud .wheel span { position: absolute; width: 38%; aspect-ratio: 1; border-radius: 50%; display: grid; place-content: center;
  background: radial-gradient(circle at 40% 35%, #34302bee, #0d0c0bee); border: 2px solid #a88b5a; box-shadow: 0 2px 8px #000c;
  font: bold 0.75vw var(--ui-font); text-align: center; }
#mill-hud .wheel span svg { width: 2.1vw; height: 2.1vw; margin: auto; display: block; }
#mill-hud .wheel span small { display: block; margin: 0; letter-spacing: 0; color: #f4e7c6; font-size: 0.62vw; }
#mill-hud .wheel .n { left: 31%; top: 0; } #mill-hud .wheel .s { left: 31%; bottom: 0; }
#mill-hud .wheel .w { left: 0; top: 31%; } #mill-hud .wheel .e { right: 0; top: 31%; }
#mill-hud .wheel span.busy { filter: grayscale(1) brightness(0.55); }
#mill-hud .wheel span.lit { border-color: #ffe0a0; box-shadow: 0 0 14px #ffc46a; }
#mill-hud canvas.radar { position: absolute; bottom: 32px; left: 34px; width: clamp(135px, 13vw, 191px); aspect-ratio: 1; border-radius: 50%; }
#mill-hud .banner { position: absolute; top: 38%; left: 0; right: 0; text-align: center; font-size: clamp(26px, 3.4vw, 60px);
  letter-spacing: 0.18em; opacity: 0; transition: opacity 0.4s; color: #f6e2b5; text-shadow: 0 0 24px #000, 0 2px 4px #000; }
#mill-hud .banner.on { opacity: 1; }
#mill-hud .banner small { display: block; font-size: 0.32em; letter-spacing: 0.3em; color: #e7c27d; margin-top: 0.6em; }
#mill-hud .hurt { position: absolute; inset: 0; opacity: 0; background: radial-gradient(ellipse at center, transparent 58%, #a0140a88); transition: opacity 0.5s; }
#mill-hud .hurt.on { opacity: 1; transition: none; }
#mill-hud .dmg { position: absolute; font-size: clamp(16px, 1.4vw, 26px); color: #ffe7b0; transition: transform 0.9s ease-out, opacity 0.9s; }
`;

const SWORD = `<svg viewBox="0 0 100 100"><defs><linearGradient id="mb" x1="0" x2="1"><stop offset="0" stop-color="#fff6d8"/><stop offset="1" stop-color="#ff9a3a"/></linearGradient></defs>
<path d="M74 14 L82 18 L44 62 L38 56 Z" fill="url(#mb)" stroke="#3a2a18" stroke-width="1.5"/>
<path d="M30 52 L48 70 L44 74 L26 56 Z" fill="#c8a160" stroke="#3a2a18" stroke-width="1.5"/>
<path d="M36 66 L24 78 L28 82 L40 70 Z" fill="#5a3a22"/><circle cx="23" cy="80" r="4" fill="#c8a160"/></svg>`;
const ICONS = {
  attack: `<svg viewBox="0 0 40 40"><path d="M30 6l4 2-16 18-3-3z" fill="#f6e7c4"/><path d="M11 21l8 8-2 2-8-8z" fill="#c8a160"/><path d="M13 27l-6 6 2 2 6-6z" fill="#7a5532"/></svg>`,
  evade: `<svg viewBox="0 0 40 40"><path d="M8 26c6-12 16-14 26-10" fill="none" stroke="#9fd6ff" stroke-width="3"/><path d="M30 10l5 6-7 3z" fill="#9fd6ff"/><circle cx="12" cy="30" r="3" fill="#9fd6ff" opacity=".6"/></svg>`,
  focus: `<svg viewBox="0 0 40 40"><path d="M20 5c4 8 10 10 8 20-1 6-6 9-8 9s-8-3-8-10c0-6 6-8 8-19z" fill="#ff9b3d"/><path d="M20 18c2 4 5 5 4 10-1 3-3 4-4 4s-4-1-4-5c0-3 3-4 4-9z" fill="#ffe7a0"/></svg>`,
  guard: `<svg viewBox="0 0 40 40"><path d="M20 5l12 5v9c0 8-6 13-12 16-6-3-12-8-12-16v-9z" fill="none" stroke="#e0c48a" stroke-width="3"/></svg>`,
};

function el(tag: string, cls?: string, html?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function createHUD({ bossName }: { bossName: string }) {
  let root: HTMLElement | null = null,
    style: HTMLElement | null = null,
    refs: {
      pips: HTMLElement[];
      radar: CanvasRenderingContext2D;
      [element: string]: any;
    } | null = null,
    lastHp: number | null = null;

  function mount() {
    if (root) return;
    style = el("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    document.body.classList.add("mill-arena");
    root = el("div");
    root.id = "mill-hud";
    root.innerHTML = `
<div class="boss"><div class="name"></div>
  <div class="bar hp"><i class="trail"></i><i class="fill"></i></div>
  <div class="bar stag">${[1, 2, 3, 4].map((k) => `<b style="left:${k * 20}%"></b>`).join("")}<i class="fill"></i></div></div>
<div class="pips">${"<span></span>".repeat(5)}</div>
<div class="weapon"><div class="dia"></div>${SWORD}</div>
<canvas class="radar" width="256" height="256"></canvas>
<div class="vitals">
  <div class="st"><em>&#x26E8;</em><div class="bar seg">${[1, 2, 3].map((k) => `<b style="left:${k * 25}%"></b>`).join("")}<i class="fill"></i></div></div>
  <div class="hpb"><em style="color:#7dff5a">+</em><div class="bar"><i class="fill"></i></div></div>
  <div class="fo"><em style="color:#ffd34d">&#x26A1;</em><div class="bar seg">${[1, 2, 3].map((k) => `<b style="left:${k * 25}%"></b>`).join("")}<i class="fill"></i></div></div>
</div>
<div class="evade"><div><kbd>O</kbd>Evade</div><div class="bar"><i class="fill"></i></div></div>
<div class="wheel">
  <span class="n">${ICONS.attack}<small>J / Click</small></span>
  <span class="w">${ICONS.guard}<small>Q</small></span>
  <span class="e">${ICONS.focus}<small>Focus</small></span>
  <span class="s">${ICONS.evade}<small>O</small></span>
</div>
<div class="banner"></div>
<div class="hurt"></div>`;
    document.body.appendChild(root);
    const q = (s: string) => root!.querySelector<HTMLElement>(s)!;
    refs = {
      name: q(".boss .name"),
      hp: q(".hp .fill"),
      trail: q(".hp .trail"),
      stag: q(".stag"),
      stagFill: q(".stag .fill"),
      pips: [...root.querySelectorAll<HTMLElement>(".pips span")],
      st: q(".vitals .st .fill"),
      hpb: q(".vitals .hpb .fill"),
      fo: q(".vitals .fo"),
      foFill: q(".vitals .fo .fill"),
      evade: q(".evade"),
      evadeFill: q(".evade .fill"),
      attackBtn: q(".wheel .n"),
      evadeBtn: q(".wheel .s"),
      focusBtn: q(".wheel .e"),
      radar: (q("canvas.radar") as HTMLCanvasElement).getContext("2d")!,
      banner: q(".banner"),
      hurt: q(".hurt"),
    };
    refs.name.textContent = bossName;
    lastHp = null;
  }

  function unmount() {
    root?.remove();
    style?.remove();
    document.body.classList.remove("mill-arena");
    root = style = refs = null;
  }

  const pct = (v: number, max: number) =>
    Math.max(0, Math.min(100, (v / max) * 100)).toFixed(2) + "%";
  let bannerTimer = 0;

  function banner(text: string, sub = "", seconds = 2.2) {
    if (!refs) return;
    refs.banner.innerHTML = text + (sub ? `<small>${sub}</small>` : "");
    refs.banner.classList.add("on");
    bannerTimer = seconds;
  }

  function hurt() {
    if (!refs) return;
    refs.hurt.classList.add("on");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => refs?.hurt.classList.remove("on")),
    );
  }

  /** Floating damage number at screen position (px). */
  function damage(n: number, x: number, y: number, heavy: boolean) {
    if (!root) return;
    const d = el("div", "dmg", String(n));
    d.style.left = x + "px";
    d.style.top = y + "px";
    if (heavy) {
      d.style.color = "#ffb347";
      d.style.fontSize = "clamp(22px, 2vw, 36px)";
    }
    root.appendChild(d);
    requestAnimationFrame(() => {
      d.style.transform = `translate(${(Math.random() - 0.5) * 40}px, -60px)`;
      d.style.opacity = "0";
    });
    setTimeout(() => d.remove(), 950);
  }

  function radar(
    fight: ReturnType<typeof createFight>,
    player: XZ,
    playerYaw: number,
    cameraYaw: number,
  ) {
    const c = refs!.radar,
      S = 256,
      scale = 2.6; // px per metre
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = "#141a1d";
    c.fillRect(0, 0, S, S);
    // grid
    c.strokeStyle = "#2a3538";
    c.lineWidth = 1;
    for (let k = -8; k <= 8; k++) {
      c.beginPath();
      c.moveTo(S / 2 + k * 18, 0);
      c.lineTo(S / 2 + k * 18, S);
      c.moveTo(0, S / 2 + k * 18);
      c.lineTo(S, S / 2 + k * 18);
      c.stroke();
    }
    // world -> radar: up on the radar is the camera's forward (-z at yaw 0)
    c.translate(S / 2, S / 2);
    c.rotate(cameraYaw);
    c.scale(scale, scale);
    c.translate(-player.x, -player.z);
    c.strokeStyle = "#8e979a";
    c.lineWidth = 0.5;
    c.strokeRect(-17, -50, 34, 78);
    const b = fight.boss;
    // danger cone: committed strike, or the boss's facing
    const f = b.facing,
      striking = b.state === "slam" || b.state === "stomp";
    c.fillStyle = striking ? "#ff2a1acc" : "#d61e1266";
    c.beginPath();
    c.moveTo(b.x, b.z);
    const reach = striking ? 14 : 11,
      half = striking ? 0.62 : 0.48;
    for (let a = -half; a <= half + 1e-6; a += half / 6)
      c.lineTo(b.x + Math.sin(f + a) * reach, b.z + Math.cos(f + a) * reach);
    c.closePath();
    c.fill();
    if (b.target) {
      c.strokeStyle = "#ff5a3a";
      c.lineWidth = 0.6;
      c.beginPath();
      c.arc(b.target.x, b.target.z, b.target.radius, 0, Math.PI * 2);
      c.stroke();
    }
    // boss glyph: horned head
    c.save();
    c.translate(b.x, b.z);
    c.rotate(-cameraYaw);
    c.fillStyle = b.state === "dead" ? "#555" : "#e0291a";
    c.beginPath();
    c.arc(0, 0.3, 1.5, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(-1.2, -0.4);
    c.quadraticCurveTo(-2.8, -1.4, -2.2, -3);
    c.lineTo(-0.6, -0.9);
    c.moveTo(1.2, -0.4);
    c.quadraticCurveTo(2.8, -1.4, 2.2, -3);
    c.lineTo(0.6, -0.9);
    c.fill();
    c.restore();
    c.restore();
    // player arrow (centre), pointing along the character's heading
    c.save();
    c.translate(S / 2, S / 2);
    c.rotate(cameraYaw - playerYaw + Math.PI);
    c.fillStyle = "#cfe8ff";
    c.strokeStyle = "#0b1a24";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(0, -16);
    c.lineTo(11, 12);
    c.lineTo(0, 6);
    c.lineTo(-11, 12);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
    // north tick
    c.fillStyle = "#e8e2d4";
    c.font = '700 24px "Rajdhani", sans-serif';
    c.textAlign = "center";
    const nx = S / 2 + Math.sin(cameraYaw) * 104,
      ny = S / 2 - Math.cos(cameraYaw) * 104;
    c.fillText("N", nx, ny + 8);
  }

  function update(
    dt: number,
    fight: ReturnType<typeof createFight>,
    {
      player,
      playerYaw,
      cameraYaw,
      impactIn,
    }: {
      player: XZ;
      playerYaw: number;
      cameraYaw: number;
      impactIn: number | null;
    },
  ) {
    if (!refs) return;
    const R = fight.rules,
      b = fight.boss,
      p = fight.player;
    const hpw = pct(b.hp, R.boss.hp);
    refs.hp.style.width = hpw;
    if (lastHp === null || b.hp >= lastHp) refs.trail.style.width = hpw;
    else setTimeout(() => refs && (refs.trail.style.width = hpw), 0);
    lastHp = b.hp;
    refs.stagFill.style.width =
      b.state === "stagger" ? "100%" : pct(b.stagger, R.boss.stagger);
    refs.stag.classList.toggle("full", b.state === "stagger");
    refs.pips.forEach((s, i) => s.classList.toggle("on", i < p.combo));
    refs.st.style.width = pct(p.stamina, R.player.stamina);
    refs.hpb.style.width = pct(p.hp, R.player.hp);
    refs.foFill.style.width = pct(p.focus, 100);
    refs.fo.classList.toggle("full", p.focus >= 100);
    refs.evadeFill.style.width = pct(p.stamina, R.player.stamina);
    const canEvade = p.stamina >= R.player.evadeCost && !p.evading;
    refs.evade.classList.toggle("ready", canEvade);
    refs.evade.classList.toggle("low", !canEvade);
    refs.evade.classList.toggle("urgent", impactIn != null && impactIn < 0.6);
    refs.evadeBtn.classList.toggle("busy", !canEvade);
    refs.attackBtn.classList.toggle("busy", p.attackCooldown > 0);
    refs.focusBtn.classList.toggle("lit", p.focus >= 100);
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) refs.banner.classList.remove("on");
    }
    radar(fight, player, playerYaw, cameraYaw);
  }

  return {
    mount,
    unmount,
    update,
    banner,
    hurt,
    damage,
    get mounted() {
      return !!root;
    },
  };
}
