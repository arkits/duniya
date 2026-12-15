import { HALL, PILLAR, BOSS } from "./layout.ts";

export function drawTempleMap(
  c: CanvasRenderingContext2D,
  x: number,
  z: number,
  yaw: number,
  alive: boolean,
) {
  c.save();
  c.fillStyle = "#121d25";
  c.fillRect(0, 0, 400, 400);
  c.translate(200, 200);
  c.rotate(yaw);
  c.scale(9, 9);
  c.translate(-x, -z);
  const rect = (half: number, fill: string) => {
    c.fillStyle = fill;
    c.fillRect(-half, HALL.back, 2 * half, HALL.front - HALL.back);
    c.strokeStyle = "#8ea8a9";
    c.lineWidth = 0.27;
    c.strokeRect(-half, HALL.back, 2 * half, HALL.front - HALL.back);
  };
  rect(HALL.halfWidth, "#364246");
  rect(HALL.basinHalf, "#245062");
  c.fillStyle = "#151e21";
  for (const side of [-1, 1])
    for (const pz of PILLAR.zs)
      c.fillRect(side * PILLAR.x - 0.86, pz - 0.86, 1.72, 1.72);
  c.strokeStyle = "#a6e7ff15";
  c.lineWidth = 0.12;
  c.beginPath();
  for (let i = -40; i <= 40; i += 4) {
    c.moveTo(i, -55);
    c.lineTo(i, 44);
    c.moveTo(-43, i);
    c.lineTo(43, i);
  }
  c.stroke();
  if (alive) {
    c.save();
    c.translate(BOSS.x, BOSS.z);
    c.rotate(-yaw);
    c.fillStyle = "#ed554d";
    c.strokeStyle = "#371811";
    c.lineWidth = 0.32;
    c.beginPath();
    c.moveTo(-2, -2.6);
    c.lineTo(-0.7, -1.25);
    c.lineTo(0.7, -1.25);
    c.lineTo(2, -2.6);
    c.lineTo(1.74, 0.38);
    c.lineTo(0, 2);
    c.lineTo(-1.74, 0.38);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#351c21";
    for (const side of [-1, 1])
      c.fillRect(side * 0.69 - 0.29, -0.22, 0.58, 0.46);
    c.restore();
  }
  c.restore();
  c.save();
  c.fillStyle = "#ecf7ff";
  c.strokeStyle = "#0d1e23";
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(200, 179);
  c.lineTo(217, 218);
  c.lineTo(200, 209);
  c.lineTo(183, 218);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

// Boss-fight HUD overlay, created on enter() and removed on exit(): the
// boss name and ornate health bar (top centre), status sigils, player health
// and stamina (bottom left, beside the minimap), the action prompt (bottom
// right), an equipped-weapon slot under the wallet, and hit / victory flashes.
const CSS = `
#temple-hud { position: fixed; inset: 0; pointer-events: none; z-index: 2;
  font: 600 14px var(--ui-font); color: #f4ece0; }
#temple-hud .boss { position: absolute; top: 3.65%; left: 50%; transform: translateX(-50%);
  width: min(46vw, 880px); text-align: center; }
#temple-hud .boss h2 { margin: 0 0 0.45em; font: 700 clamp(12px, 1.32vw, 27px)/1 var(--ui-font);
  letter-spacing: 0.02em; text-transform: uppercase; text-shadow: 0 2px 4px #000, 0 0 12px #000a; }
#temple-hud .frame { position: relative; height: clamp(14px, 1.25vw, 22px); margin: 0 3.2%;
  background: linear-gradient(#1b1210, #0b0706); border: 2px solid #8d8173;
  box-shadow: 0 0 0 1px #000, inset 0 0 6px #000, 0 3px 10px #000a; }
#temple-hud .frame::before, #temple-hud .frame::after { content: ""; position: absolute; top: 50%;
  width: 7.2%; aspect-ratio: 1.28; transform: translateY(-50%);
  background: linear-gradient(#c8bcab, #6c6258 55%, #39322c); }
#temple-hud .frame::before { right: 100%; margin-right: 1px; clip-path: polygon(0 50%, 35% 39%, 74% 0, 61% 30%, 100% 12%, 78% 50%, 100% 88%, 61% 70%, 74% 100%, 35% 61%); }
#temple-hud .frame::after { left: 100%; margin-left: 1px; transform: translateY(-50%) scaleX(-1); clip-path: polygon(0 50%, 35% 39%, 74% 0, 61% 30%, 100% 12%, 78% 50%, 100% 88%, 61% 70%, 74% 100%, 35% 61%); }
#temple-hud .frame .lag, #temple-hud .frame .fill { position: absolute; inset: 2px auto 2px 2px; }
#temple-hud .frame .lag { background: #e8c7a0; transition: width 0.6s 0.35s ease-out; }
#temple-hud .frame .fill { background: linear-gradient(#fc8170, #b71f1b 38%, #741412 70%, #ba4439); border-right: 2px solid #ffecdc; box-shadow: inset -4px 0 6px #ff9775,0 0 10px #ff20108a; }
#temple-hud .gem { position: absolute; left: 50%; top: 100%; width: 12px; height: 12px; margin: 4px 0 0 -6px;
  background: #c5160d; transform: rotate(45deg); border: 2px solid #8d8173; box-shadow: 0 0 8px #f00a; }
#temple-hud .sigils { position: absolute; left: 3.2%; top: calc(100% + 10px); display: flex; gap: 6px; }
#temple-hud .sigils i { width: clamp(22px, 1.8vw, 34px); aspect-ratio: 1; border: 1.5px solid #c03a2a;
  background: radial-gradient(#7a0f08, #2a0503); box-shadow: inset 0 0 6px #000; display: grid; place-content: center;
  font: normal clamp(12px, 1vw, 18px)/1 serif; color: #ffb59a; opacity: 0.35; transition: opacity 0.3s; }
#temple-hud .sigils i.on { opacity: 1; box-shadow: inset 0 0 6px #000, 0 0 10px #ff2a14; }
#temple-hud .vitals { position: absolute; left: calc(clamp(135px, 13vw, 191px) + 54px); bottom: 34px;
  display: grid; gap: 7px; width: clamp(170px, 15vw, 300px); }
#temple-hud .vitals div { display: flex; align-items: center; gap: 8px; }
#temple-hud .vitals b { width: 1.2em; text-align: center; font-size: 15px; text-shadow: 0 1px 3px #000; }
#temple-hud .bar { flex: 1; height: 11px; background: #0c0b0acc; border: 1px solid #ffffff40;
  box-shadow: 0 0 0 1px #000a; position: relative; overflow: hidden; }
#temple-hud .bar span { position: absolute; inset: 1px auto 1px 1px; }
#temple-hud .hp b { color: #74d96a; } #temple-hud .hp span { background: linear-gradient(#a8f08e, #3fa53a); }
#temple-hud .st b { color: #e8c552; } #temple-hud .st span { background: linear-gradient(#ffe17a, #c4951d); }
#temple-hud .st .bar { height: 7px; width: 82%; flex: none; }
#temple-hud .prompt { position: absolute; right: 3%; bottom: 6%; font: 700 clamp(14px, 1.3vw, 24px)/1 var(--ui-font);
  letter-spacing: 0.03em; text-shadow: 0 1px 3px #000; transition: opacity 0.15s; }
#temple-hud .prompt kbd { display: inline-block; border: 1.5px solid #fffc; border-radius: 3px; padding: 0.08em 0.32em;
  margin-right: 0.35em; font: inherit; color: inherit; background: #121110a8; min-width: 0; box-shadow: none; }
#temple-hud .prompt.warn { color: #fff; animation: temple-pulse 0.5s infinite alternate; }
@keyframes temple-pulse { to { color: #ff8a70; text-shadow: 0 0 12px #ff2a14, 0 1px 3px #000; } }
#temple-hud .slot { position: absolute; top: 6%; right: 3.2%; display: flex; gap: 8px; align-items: center; }
#temple-hud .slot .main { width: clamp(36px,3.8vw,64px); aspect-ratio: 1; transform: rotate(45deg); border: 2px solid #b9ad9b;
  background: #14110fc8; display: grid; place-content: center; box-shadow: 0 0 0 1px #000; }
#temple-hud .slot .main svg { transform: rotate(-45deg); width: 92%; height: 92%; }

#temple-hud .flash { position: absolute; inset: 0; opacity: 0; transition: opacity 0.45s;
  background: radial-gradient(ellipse at center, transparent 45%, #b00a04aa); }
#temple-hud .banner { position: absolute; top: 40%; left: 0; right: 0; text-align: center; opacity: 0; transition: opacity 0.8s;
  font: 700 clamp(28px, 3.4vw, 60px)/1.1 var(--ui-font); letter-spacing: 0.08em;
  text-shadow: 0 0 20px #000, 0 2px 4px #000; }
#temple-hud .banner small { display: block; font: 600 clamp(12px, 1vw, 18px) var(--ui-font); letter-spacing: 0.3em; color: #ffcf8a; margin-top: 0.6em; }
body.temple-arena #place,body.temple-arena #keys {display:none;}
body.temple-arena #wallet {right:8.6%;color:#f6d392;}
body.temple-arena #map {border-color:#272322;box-shadow:0 0 0 2px #998671,0 2px 12px #000;}
#temple-hud .slot .main {background:linear-gradient(#353130,#0e1012);box-shadow:inset 0 0 0 3px #17171b,inset 0 0 0 4px #7a6753,0 0 8px #000;}
@media(max-width:850px){
 #temple-hud .boss {width:52vw;}
 #temple-hud .slot,body.temple-arena #fps{display:none;}
 #temple-hud .vitals {left:18px;bottom:15px;width:126px;gap:1px;}
 body.temple-arena #map {left:21px;bottom:64px;width:96px;}
 body.temple-arena #objective {padding-right:0;max-width:20vw;}
}
`;

const AXE = `<svg viewBox="0 0 48 48"><path d="M10 42 L30 14" stroke="#8a5a34" stroke-width="3.4" stroke-linecap="round"/>
<path d="M26 8 C34 6 42 12 42 22 C36 20 32 21 29 24 L24 17 Z" fill="#cfd3d6" stroke="#3a3a3a" stroke-width="1"/>
<path d="M27 15 L20 10 L22 16 Z" fill="#9aa0a4"/></svg>`;

export function createHud(bossName: string) {
  let root: HTMLDivElement | null = null,
    style: HTMLStyleElement | null = null,
    els: Record<string, any> = {},
    last: Record<string, string> = {};
  const set = (key: string, el: HTMLElement, prop: string, value: string) => {
    if (last[key] === value) return;
    last[key] = value;
    if (prop === "width") el.style.width = value;
    else if (prop === "html") el.innerHTML = value;
    else if (prop === "class") el.className = value;
    else el.style[prop as "opacity"] = value;
  };
  return {
    mount() {
      if (root) return;
      style = document.createElement("style");
      style.textContent = CSS;
      document.head.appendChild(style);
      root = document.createElement("div");
      root.id = "temple-hud";
      root.innerHTML = `
        <div class="flash"></div>
        <div class="boss"><h2></h2>
          <div class="frame"><div class="lag"></div><div class="fill"></div><div class="gem"></div>
            <div class="sigils"><i title="Blood fire">&#x2668;</i><i title="Rage">&#x2735;</i><i title="Shockwave">&#x2726;</i></div>
          </div>
        </div>
        <div class="slot"><div class="main">${AXE}</div></div>
        <div class="vitals">
          <div class="hp"><b>&#x2665;</b><div class="bar"><span></span></div></div>
          <div class="st"><b>&#x26A1;</b><div class="bar"><span></span></div></div>
        </div>
        <div class="prompt"></div>
        <div class="banner"></div>`;
      root.querySelector("h2")!.textContent = bossName;
      els = {
        fill: root.querySelector(".fill"),
        lag: root.querySelector(".lag"),
        sig: [...root.querySelectorAll(".sigils i")],
        hp: root.querySelector(".hp span"),
        st: root.querySelector(".st span"),
        prompt: root.querySelector(".prompt"),
        flash: root.querySelector(".flash"),
        banner: root.querySelector(".banner"),
      };
      last = {};
      document.body.appendChild(root);
      document.body.classList.add("temple-arena");
    },
    unmount() {
      root?.remove();
      style?.remove();
      root = style = null;
      document.body.classList.remove("temple-arena");
    },
    /** v: { boss, player, stamina (0..1), prompt, warn, enraged, power, banner } */
    update(v: {
      boss: number;
      player: number;
      stamina: number;
      prompt: string;
      warn: boolean;
      enraged: boolean;
      power: number;
      banner: string;
    }) {
      if (!root) return;
      const pct = (f: number) => `calc(${(f * 100).toFixed(2)}% - 4px)`;
      set("fill", els.fill, "width", pct(v.boss));
      set("lag", els.lag, "width", pct(v.boss));
      set("hp", els.hp, "width", pct(v.player));
      set("st", els.st, "width", pct(v.stamina));
      const keyFor = v.prompt === "DODGE SHOCKWAVE" ? "O" : "J";
      set(
        "prompt",
        els.prompt,
        "html",
        v.prompt ? `<kbd>${keyFor}</kbd>${v.prompt}` : "",
      );
      set("warn", els.prompt, "class", "prompt" + (v.warn ? " warn" : ""));
      set("s0", els.sig[0], "class", v.power > 0.3 ? "on" : "");
      set("s1", els.sig[1], "class", v.enraged ? "on" : "");
      set("s2", els.sig[2], "class", v.warn ? "on" : "");
      set("banner", els.banner, "html", v.banner ?? "");
      set("bannerOp", els.banner, "opacity", v.banner ? "1" : "0");
    },
    flash() {
      if (!els.flash) return;
      els.flash.style.transition = "none";
      els.flash.style.opacity = "1";
      requestAnimationFrame(() => {
        els.flash.style.transition = "opacity 0.6s";
        els.flash.style.opacity = "0";
      });
    },
  };
}
