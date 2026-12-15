import { COAST } from "./fight.ts";
import { BOSS, RINGS, buildings, WALL_BREAKS, zToAngle } from "./layout.ts";
import type { createFight } from "./fight.ts";

const blocks = buildings();

export function drawCoast(
  c: CanvasRenderingContext2D,
  x: number,
  z: number,
  yaw: number,
  fight: ReturnType<typeof createFight>,
) {
  c.save();
  c.fillStyle = "#43494c";
  c.fillRect(0, 0, 400, 400);
  c.translate(200, 200);
  c.rotate(yaw);
  c.scale(3.64, 3.64);
  c.translate(-x, -z);
  c.lineWidth = 0.9;
  c.fillStyle = "#2b3239";
  c.strokeStyle = "#18252a";
  for (const b of blocks) {
    if (Math.abs(b.x - x) > 95 || Math.abs(b.z - z) > 95) continue;
    c.save();
    c.translate(b.x, b.z);
    c.rotate(b.a);
    c.fillRect(-b.d / 2, -b.w / 2, b.d, b.w);
    c.strokeRect(-b.d / 2, -b.w / 2, b.d, b.w);
    c.restore();
  }
  for (const [r, color] of [
    [RINGS.road + 1, "#1d272b"],
    [RINGS.road, "#626568"],
    [RINGS.walk + 1, "#312e2a"],
    [RINGS.walk, "#895451"],
    [RINGS.walk - 3, "#6b716f"],
    [RINGS.wall + 1, "#262d33"],
    [RINGS.wall, "#3a5663"],
    [RINGS.wall - 3, "#182f3a"],
  ] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(COAST.cx, 0, r, 0, Math.PI * 2);
    c.fill();
  }
  c.lineWidth = 2.4;
  c.strokeStyle = "#507c87";
  for (const [z0, z1] of WALL_BREAKS) {
    c.beginPath();
    c.arc(COAST.cx, 0, RINGS.wall, zToAngle(z1), zToAngle(z0));
    c.stroke();
  }
  c.lineWidth = 0.4;
  c.strokeStyle = "#cef2ff28";
  c.beginPath();
  for (let i = -240; i < 250; i += 12) {
    c.moveTo(i, -250);
    c.lineTo(i, 250);
    c.moveTo(-250, i);
    c.lineTo(250, i);
  }
  c.stroke();
  if (fight.strike) {
    c.strokeStyle = "#ffc380";
    c.fillStyle = "#ff724676";
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(
      fight.strike.x,
      fight.strike.z,
      fight.config.strikeRadius,
      0,
      Math.PI * 2,
    );
    c.fill();
    c.stroke();
  }
  if (fight.wave) {
    c.strokeStyle = "#cdf9ff";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(COAST.cx, 0, RINGS.wall + fight.wave.front, 0, Math.PI * 2);
    c.stroke();
  }
  if (fight.phase !== "down") {
    const k = Math.min(1, 37 / Math.hypot(BOSS.x - x, BOSS.z - z));
    c.translate(x + (BOSS.x - x) * k, z + (BOSS.z - z) * k);
    c.rotate(-yaw);
    c.fillStyle = "#d65b44";
    c.strokeStyle = "#170e0b";
    c.lineWidth = 0.63;
    c.beginPath();
    c.moveTo(-5, -6);
    for (const [a, b] of [
      [-2, -2],
      [2, -2],
      [5, -6],
      [4, 1],
      [0, 5],
      [-4, 1],
    ])
      c.lineTo(a, b);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "#190e0a";
    for (const side of [-1, 1]) c.fillRect(side * 1.71 - 0.67, 0, 1.34, 1.2);
  }
  c.restore();
  c.save();
  const beam = c.createLinearGradient(200, 200, 200, 8);
  beam.addColorStop(0, "#47d8cd63");
  beam.addColorStop(1, "#47d8cd00");
  c.fillStyle = beam;
  c.beginPath();
  c.moveTo(200, 200);
  c.lineTo(40, 0);
  c.lineTo(360, 0);
  c.fill();
  const northX = 200 + 168 * Math.sin(yaw),
    northY = 200 - 168 * Math.cos(yaw);
  c.beginPath();
  c.arc(northX, northY, 20, 0, Math.PI * 2);
  c.fillStyle = "#171f25";
  c.strokeStyle = "#a8bac3";
  c.lineWidth = 2;
  c.fill();
  c.stroke();
  c.font = 'bold 26px "Rajdhani", sans-serif';
  c.textAlign = "center";
  c.fillStyle = "#e6f4ff";
  c.fillText("N", northX, northY + 9);
  c.strokeStyle = "#0b1c20";
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(200, 182);
  c.lineTo(214, 215);
  c.lineTo(200, 206);
  c.lineTo(186, 215);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

// Boss-fight HUD overlay for the Tempest arena. Created on enter, removed on
// exit. Reuses the game's #objective and #wallet; hides #keys and #place
// while the fight is on and restores them afterwards.
const CSS = `
#tempest-hud{position:absolute;inset:0;pointer-events:none;font-family:var(--ui-font);color:#fff;text-transform:uppercase}
#tempest-hud .boss{position:absolute;top:4.6%;left:50%;transform:translateX(-50%);width:46vw;text-align:center}
#tempest-hud .name{font:bold clamp(13px,1.24vw,25px)/1 var(--ui-font);letter-spacing:.025em;text-shadow:0 0 6px #000,0 1px 2px #000;margin-bottom:.45vw}
#tempest-hud .frame{position:relative;height:1.55vw;margin:0 1.2vw;
 background:linear-gradient(#e0ded0,#433d3a 14%,#0c1114 29%,#636868 50%,#14171d 75%,#9eacae 92%,#12191e);
 clip-path:polygon(0 50%,2.2% 0,97.8% 0,100% 50%,97.8% 100%,2.2% 100%);
 filter:drop-shadow(0 0 4px #000)}
#tempest-hud .barwrap{position:relative}
#tempest-hud .caps{position:absolute;left:0;top:-.725vw;width:100%;height:3vw;filter:drop-shadow(0 1px 2px #000)}
#tempest-hud .track{position:absolute;inset:.3vw 1.1vw;background:#1a0b0b;box-shadow:inset 0 0 4px #000}
#tempest-hud .lag{position:absolute;inset:0;width:100%;background:#e8d6c2;opacity:.75;transition:width .8s ease .35s}
#tempest-hud .fill{position:absolute;inset:0;border-right:2px solid #ffd7ae;width:100%;background:linear-gradient(#993939,#630b10 38%,#b41e1c 85%,#620c13);box-shadow:0 0 10px #ff2a2088}
#tempest-hud .icons{display:flex;gap:.35vw;margin:.55vw 0 0 3.1vw}
#tempest-hud .icons b{width:1.55vw;height:1.84vw;background:linear-gradient(#8e2925,#310d0e);border:1px solid #d57868;box-shadow:inset 0 0 4px #000;display:grid;place-items:center;clip-path:polygon(0 0,100% 0,100% 77%,50% 100%,0 77%)}
#tempest-hud .icons svg{width:72%;height:72%;fill:#ffd9cf}
#tempest-hud .slot{position:absolute;top:calc(5% + clamp(18px,1.75vw,30px) + 1.5vw);right:2.6%;width:8.6vw;height:3.3vw;
 background:linear-gradient(90deg,#0d1114aa,#0d1114e6);border:1px solid #9aa6ad66;display:grid;place-items:center}
#tempest-hud .slot svg{width:82%;height:60%}
#tempest-hud .slot .charge{position:absolute;right:-.45vw;top:0;bottom:0;width:.22vw;background:#ffffff22}
#tempest-hud .slot .charge i{position:absolute;bottom:0;left:0;right:0;background:#4fd6ff;box-shadow:0 0 6px #4fd6ff}
#tempest-hud .items{position:absolute;top:calc(5% + clamp(18px,1.75vw,30px) + 5.4vw);right:2.6%;display:flex;gap:.45vw}
#tempest-hud .items b{width:2.5vw;height:2.5vw;background:#0d1114cc;border:1px solid #9aa6ad55;display:grid;place-items:center}
#tempest-hud .items svg{width:60%;height:60%;fill:#c9d0d4}
#tempest-hud .bars{position:absolute;left:calc(clamp(135px,13vw,191px) + 46px);bottom:30px;display:grid;gap:.5vw}
#tempest-hud .bar{display:flex;align-items:center;gap:.5vw}
#tempest-hud .bar svg{width:1.05vw;height:1.05vw}
#tempest-hud .bar span{position:relative;display:block;height:.62vw;background:#0b0f12cc;border:1px solid #ffffff30}
#tempest-hud .bar span i{position:absolute;inset:0;width:100%}
#tempest-hud .prompt{position:absolute;right:2.6%;bottom:5.2%;padding:.75em 1.1em;font:bold clamp(13px,1.2vw,22px)/1 var(--ui-font);
 background:#0c0f11d9;border:1px solid #c8d0d455;letter-spacing:.03em;text-shadow:0 1px 2px #000}
#tempest-hud .warn{position:absolute;bottom:15%;left:50%;transform:translateX(-50%);font:bold clamp(14px,1.4vw,26px)/1 var(--ui-font);
 letter-spacing:.09em;color:#e2f6ff;text-shadow:0 0 12px #2aa7ff,0 0 3px #000;opacity:0;transition:opacity .2s}
#tempest-hud .warn.on{opacity:1;animation:tempest-pulse .5s infinite alternate}
#tempest-hud .hurt{position:absolute;inset:0;box-shadow:inset 0 0 14vw #c3150fcc;opacity:0;transition:opacity .5s}
#tempest-hud .banner{position:absolute;top:42%;left:0;right:0;text-align:center;font:bold clamp(26px,3vw,56px)/1 var(--ui-font);letter-spacing:.18em;
 text-shadow:0 0 20px #000,0 0 6px #000;opacity:0;transition:opacity 1s}
#tempest-hud .banner.on{opacity:1}
#tempest-hud .banner small{display:block;margin-top:.6em;font:bold clamp(11px,1vw,18px) var(--ui-font);letter-spacing:.3em;color:#bcd}
@keyframes tempest-pulse{to{opacity:.45}}
`;

const icon = {
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>',
  wave: '<svg viewBox="0 0 24 24"><path d="M2 15c3-5 6-5 9 0s6 5 9 0v5H2z"/></svg>',
  storm:
    '<svg viewBox="0 0 24 24"><path d="M6 10a5 5 0 0 1 10-1 4 4 0 0 1 1 8H7a4 4 0 0 1-1-7zm5 9-1 4 4-5h-2l1-3z"/></svg>',
  rage: '<svg viewBox="0 0 24 24"><path d="M12 2c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-3 1-6 1-9z"/></svg>',
  cross:
    '<svg viewBox="0 0 24 24"><path d="M5 3 3 5l7 7-7 7 2 2 7-7 7 7 2-2-7-7 7-7-2-2-7 7z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="#4aa8ff"><path d="m12 2 3 7h7l-6 4 2 8-6-5-6 5 2-8-6-4h7z"/></svg>',
  life: '<svg viewBox="0 0 24 24" fill="#43d35a"><path d="M12 2 4 5v6c0 5 3 9 8 11 5-2 8-6 8-11V5z"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="#3fb6e8"><path d="M12 2 4 5v6c0 5 3 9 8 11 5-2 8-6 8-11V5zm0 4 4 2v4c0 3-2 5-4 6z"/></svg>',
  flask:
    '<svg viewBox="0 0 24 24"><path d="M9 2h6v2h-1v5l5 9a3 3 0 0 1-3 4H8a3 3 0 0 1-3-4l5-9V4H9z"/></svg>',
  trident:
    '<svg viewBox="0 0 120 30" fill="#d0d5d4"><path d="M0 15l21-4 4-4-6 7h13L20 5 6 3 24 1l11 9 7-4-4 7h69l6-3 7 5-7 5-6-3H38l4 7-7-4-11 9-18-2 14-2 12-9H19l6 7-4-4Z"/></svg>',
};

export function createHud(name: string) {
  const hud = document.getElementById("hud") ?? document.body;
  const style = document.createElement("style");
  style.textContent = CSS;
  const el = document.createElement("div");
  el.id = "tempest-hud";
  el.innerHTML = `
<div class="boss"><div class="name">${name}</div>
 <div class="barwrap"><div class="frame"><div class="track"><div class="lag"></div><div class="fill"></div></div></div>
 <svg class="caps" aria-hidden="true" viewBox="0 0 736 48">
  <defs>
   <linearGradient id="tempest-rim" x2="0" y2="100%">
    <stop stop-color="#e9f0f4"/><stop offset=".23" stop-color="#525865"/>
    <stop offset=".51" stop-color="#bac7cd"/><stop offset=".56" stop-color="#29313c"/>
    <stop offset="1" stop-color="#9da4ab"/>
   </linearGradient>
   <g id="tempest-wing" stroke="#10181e" fill="url(#tempest-rim)" stroke-width="1.4">
    <path d="M2 24Q18 20 25 4L43 11Q53 13 42 3L68 11Q75 14 70 5L104 14H43L28 10 15 24 29 38 46 35H114L84 40 89 37Q69 36 54 44L58 39Q37 38 26 45Q19 31 2 24Z"/>
    <path d="M13 24 30 9 44 14 35 24 43 34 29 39Z"/>
    <path d="M20 24 32 14 27 24 31 34Z" fill="#233040"/>
    <path d="M304 35H368V47Q355 38 338 43Q337 39 304 35Z"/>
   </g>
  </defs>
  <use href="#tempest-wing"/><use href="#tempest-wing" transform="translate(736 0) scale(-1 1)"/>
 </svg></div>
 <div class="icons">${(["bolt", "wave", "storm", "rage", "cross"] as const).map((k) => `<b>${icon[k]}</b>`).join("")}</div>
</div>
<div class="slot">${icon.trident}<div class="charge"><i></i></div></div>
<div class="items"><b>${icon.flask}</b><b></b><b></b></div>
<div class="bars">
 <div class="bar">${icon.star}<span style="width:9.5vw"><i class="b-charge" style="background:linear-gradient(#5fb4ff,#2c6fd6)"></i></span></div>
 <div class="bar">${icon.life}<span style="width:13vw"><i class="b-life" style="background:linear-gradient(#7af27f,#2fa53c)"></i></span></div>
 <div class="bar">${icon.shield}<span style="width:9.5vw"><i class="b-stamina" style="background:linear-gradient(#78d8ff,#2b8fc4)"></i></span></div>
</div>
<div class="prompt"><span class="key">[O] </span>Dash / Jump wave</div>
<div class="warn"></div>
<div class="hurt"></div>
<div class="banner"></div>`;
  const q = (s: string) => el.querySelector<HTMLElement>(s)!;
  const hidden = ["keys", "place", "enter"]
    .map((id) => document.getElementById(id)!)
    .filter(Boolean)
    .map((node) => ({ node, was: node.style.visibility }));
  return {
    mount() {
      document.head.appendChild(style);
      hud.appendChild(el);
      for (const { node } of hidden) node.style.visibility = "hidden";
    },
    unmount() {
      el.remove();
      style.remove();
      for (const { node, was } of hidden) node.style.visibility = was;
    },
    update(v: {
      boss: number;
      life: number;
      stamina: number;
      charge: number;
      warning: string;
      hurt: number;
      banner: string;
    }) {
      const pct = (x: number) =>
        (Math.max(0, Math.min(1, x)) * 100).toFixed(1) + "%";
      q(".fill").style.width = pct(v.boss);
      q(".lag").style.width = pct(v.boss);
      q(".b-life").style.width = pct(v.life);
      q(".b-stamina").style.width = pct(v.stamina);
      q(".b-charge").style.width = pct(v.charge);
      q(".slot .charge i").style.height = pct(v.charge);
      const warn = q(".warn");
      if (warn.textContent !== v.warning) warn.textContent = v.warning;
      warn.classList.toggle("on", !!v.warning);
      q(".hurt").style.opacity = v.hurt.toFixed(2);
      const banner = q(".banner");
      if (banner.innerHTML !== v.banner) banner.innerHTML = v.banner;
      banner.classList.toggle("on", !!v.banner);
      q(".icons").style.opacity = (v.boss > 0 ? 1 : 0.3) as unknown as string;
    },
  };
}
