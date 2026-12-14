// Boss-fight HUD overlay for the Tempest arena. Created on enter, removed on
// exit. Reuses the game's #objective and #wallet; hides #keys and #place
// while the fight is on and restores them afterwards.
const CSS = `
#tempest-hud{position:absolute;inset:0;pointer-events:none;font-family:"Arial Narrow","Helvetica Neue",Arial,sans-serif;color:#fff;text-transform:uppercase}
#tempest-hud .boss{position:absolute;top:3.1%;left:50%;transform:translateX(-50%);width:46vw;text-align:center}
#tempest-hud .name{font:bold clamp(13px,1.32vw,25px)/1 "Arial Narrow",Arial,sans-serif;letter-spacing:.06em;text-shadow:0 0 6px #000,0 1px 2px #000;margin-bottom:.45vw}
#tempest-hud .frame{position:relative;height:1.55vw;margin:0 1.2vw;
 background:linear-gradient(#5d646b,#1d2125 45%,#3c4248);
 clip-path:polygon(0 50%,2.2% 0,97.8% 0,100% 50%,97.8% 100%,2.2% 100%);
 filter:drop-shadow(0 0 4px #000)}
#tempest-hud .barwrap{position:relative}
#tempest-hud .caps{position:absolute;left:-1.8vw;right:-1.8vw;top:-.55vw;height:2.65vw;pointer-events:none}
#tempest-hud .caps i{position:absolute;top:0;width:4vw;height:2.65vw;background:linear-gradient(#9aa1a8,#2a2e33 60%,#5a6168);
 clip-path:polygon(0 50%,30% 0,42% 32%,100% 38%,100% 62%,42% 68%,30% 100%)}
#tempest-hud .caps i:last-child{right:0;transform:scaleX(-1)}
#tempest-hud .caps i:first-child{left:0}
#tempest-hud .track{position:absolute;inset:.3vw 1.1vw;background:#1a0b0b;box-shadow:inset 0 0 4px #000}
#tempest-hud .lag{position:absolute;inset:0;width:100%;background:#e8d6c2;opacity:.75;transition:width .8s ease .35s}
#tempest-hud .fill{position:absolute;inset:0;width:100%;background:linear-gradient(#ff5146,#c1171b 55%,#86090c);box-shadow:0 0 10px #ff2a2088}
#tempest-hud .icons{display:flex;gap:.35vw;margin:.55vw 0 0 4.2vw}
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
#tempest-hud .prompt{position:absolute;right:2.6%;bottom:5.2%;padding:.75em 1.1em;font:bold clamp(13px,1.2vw,22px)/1 "Arial Narrow",Arial,sans-serif;
 background:#0c0f11d9;border:1px solid #c8d0d455;letter-spacing:.03em;text-shadow:0 1px 2px #000}
#tempest-hud .warn{position:absolute;top:15%;left:50%;transform:translateX(-50%);font:bold clamp(14px,1.4vw,26px)/1 "Arial Narrow",Arial,sans-serif;
 letter-spacing:.12em;color:#bfe9ff;text-shadow:0 0 12px #2aa7ff,0 0 3px #000;opacity:0;transition:opacity .2s}
#tempest-hud .warn.on{opacity:1;animation:tempest-pulse .5s infinite alternate}
#tempest-hud .hurt{position:absolute;inset:0;box-shadow:inset 0 0 14vw #c3150fcc;opacity:0;transition:opacity .5s}
#tempest-hud .banner{position:absolute;top:42%;left:0;right:0;text-align:center;font:bold clamp(26px,3vw,56px)/1 Georgia,serif;letter-spacing:.18em;
 text-shadow:0 0 20px #000,0 0 6px #000;opacity:0;transition:opacity 1s}
#tempest-hud .banner.on{opacity:1}
#tempest-hud .banner small{display:block;margin-top:.6em;font:bold clamp(11px,1vw,18px) Arial;letter-spacing:.3em;color:#bcd}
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
    '<svg viewBox="0 0 120 30"><g fill="none" stroke="#e6eef2" stroke-width="2.4" stroke-linecap="round"><path d="M4 15h92"/><path d="M96 15h20M100 6c8 0 12 4 16 9M100 24c8 0 12-4 16-9"/><path d="M96 7v16"/></g><path d="M12 12h8v6h-8z" fill="#9b6a35"/></svg>',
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
