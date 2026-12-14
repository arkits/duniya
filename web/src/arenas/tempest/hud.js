import { COAST } from "./fight.js";
import { BOSS, RINGS } from "./layout.js";

export function drawCoast(c, x, z, yaw, fight) {
  c.save();
  c.fillStyle = "#303438";
  c.fillRect(0, 0, 400, 400);
  c.translate(200, 200);
  c.rotate(yaw);
  c.scale(3.64, 3.64);
  c.translate(-x, -z);
  for (const [r, color] of [
    [RINGS.road, "#6a6660"],
    [RINGS.walk + 1, "#312e2a"],
    [RINGS.walk, "#895451"],
    [RINGS.walk - 3, "#6b716f"],
    [RINGS.wall + 1, "#262d33"],
    [RINGS.wall, "#18404c"],
  ]) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(COAST.cx, 0, r, 0, Math.PI * 2);
    c.fill();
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
  if (fight.wave) {
    c.strokeStyle = "#cdf9ff";
    c.lineWidth = 1.8;
    c.beginPath();
    c.arc(COAST.cx, 0, RINGS.wall + fight.wave.front, 0, Math.PI * 2);
    c.stroke();
  }
  if (fight.phase !== "down") {
    const k = Math.min(1, 47 / Math.hypot(BOSS.x - x, BOSS.z - z));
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
  c.fillStyle = "#e6f4ff";
  c.strokeStyle = "#0b1c20";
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
#tempest-hud .caps{position:absolute;left:-1.8vw;right:-1.8vw;top:-.55vw;height:2.65vw;pointer-events:none}
#tempest-hud .caps i{position:absolute;top:0;width:4vw;height:2.65vw;background:linear-gradient(135deg,#3d4143,#afb5b8 26%,#20272c 29%,#939b9d 39%,#232529 44%,#acb7bc 48%,#191d21 59%,#797f85);
 clip-path:polygon(0 50%,23% 29%,38% 0,41% 22%,66% 3%,57% 28%,100% 38%,58% 48%,100% 62%,55% 68%,62% 93%,39% 76%,38% 100%,20% 71%)}
#tempest-hud .caps i:last-child{right:0;transform:scaleX(-1)}
#tempest-hud .caps i:first-child{left:0}
#tempest-hud .track{position:absolute;inset:.3vw 1.1vw;background:#1a0b0b;box-shadow:inset 0 0 4px #000}
#tempest-hud .lag{position:absolute;inset:0;width:100%;background:#e8d6c2;opacity:.75;transition:width .8s ease .35s}
#tempest-hud .fill{position:absolute;inset:0;border-right:2px solid #ffd7ae;width:100%;background:linear-gradient(#993939,#630b10 38%,#b41e1c 85%,#620c13);box-shadow:0 0 10px #ff2a2088}
#tempest-hud .icons{display:flex;gap:.35vw;margin:.55vw 0 0 3.1vw}
#tempest-hud .icons b{width:1.55vw;height:1.55vw;background:linear-gradient(#b4231d,#6e0d0b);border:1px solid #2a0605;box-shadow:0 0 0 1px #d9443a77;display:grid;place-items:center}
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

export function createHud(name) {
  const hud = document.getElementById("hud") ?? document.body;
  const style = document.createElement("style");
  style.textContent = CSS;
  const el = document.createElement("div");
  el.id = "tempest-hud";
  el.innerHTML = `
<div class="boss"><div class="name">${name}</div>
 <div class="barwrap"><div class="frame"><div class="track"><div class="lag"></div><div class="fill"></div></div></div>
 <div class="caps"><i></i><i></i></div></div>
 <div class="icons">${["bolt", "wave", "storm", "rage", "cross"].map((k) => `<b>${icon[k]}</b>`).join("")}</div>
</div>
<div class="slot">${icon.trident}<div class="charge"><i></i></div></div>
<div class="items"><b>${icon.flask}</b><b></b><b></b></div>
<div class="bars">
 <div class="bar">${icon.star}<span style="width:9.5vw"><i class="b-charge" style="background:linear-gradient(#5fb4ff,#2c6fd6)"></i></span></div>
 <div class="bar">${icon.life}<span style="width:13vw"><i class="b-life" style="background:linear-gradient(#7af27f,#2fa53c)"></i></span></div>
 <div class="bar">${icon.shield}<span style="width:9.5vw"><i class="b-stamina" style="background:linear-gradient(#78d8ff,#2b8fc4)"></i></span></div>
</div>
<div class="prompt">[O] Dash / Jump wave</div>
<div class="warn"></div>
<div class="hurt"></div>
<div class="banner"></div>`;
  const q = (s) => el.querySelector(s);
  const hidden = ["keys", "place", "enter"]
    .map((id) => document.getElementById(id))
    .filter(Boolean)
    .map((node) => [node, node.style.visibility]);
  return {
    mount() {
      document.head.appendChild(style);
      hud.appendChild(el);
      for (const [node] of hidden) node.style.visibility = "hidden";
    },
    unmount() {
      el.remove();
      style.remove();
      for (const [node, v] of hidden) node.style.visibility = v;
    },
    update(v) {
      const pct = (x) => (Math.max(0, Math.min(1, x)) * 100).toFixed(1) + "%";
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
      q(".icons").style.opacity = v.boss > 0 ? 1 : 0.3;
    },
  };
}
