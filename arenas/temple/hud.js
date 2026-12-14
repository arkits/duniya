// Boss-fight HUD overlay, created on enter() and removed on exit(): the
// boss name and ornate health bar (top centre), status sigils, player health
// and stamina (bottom left, beside the minimap), the action prompt (bottom
// right), an equipped-weapon slot under the wallet, and hit / victory flashes.
const CSS = `
#temple-hud { position: fixed; inset: 0; pointer-events: none; z-index: 2;
  font: 600 14px "Arial Narrow", "Helvetica Neue", Arial, sans-serif; color: #f4ece0; }
#temple-hud .boss { position: absolute; top: 4.2%; left: 50%; transform: translateX(-50%);
  width: min(46vw, 880px); text-align: center; }
#temple-hud .boss h2 { margin: 0 0 0.45em; font: 700 clamp(15px, 1.45vw, 27px)/1 "Trajan Pro", "Cinzel", Georgia, serif;
  letter-spacing: 0.04em; text-transform: uppercase; text-shadow: 0 2px 4px #000, 0 0 12px #000a; }
#temple-hud .frame { position: relative; height: clamp(14px, 1.25vw, 22px); margin: 0 3.2%;
  background: linear-gradient(#1b1210, #0b0706); border: 2px solid #8d8173;
  box-shadow: 0 0 0 1px #000, inset 0 0 6px #000, 0 3px 10px #000a; }
#temple-hud .frame::before, #temple-hud .frame::after { content: ""; position: absolute; top: 50%;
  width: 4.2%; aspect-ratio: 2.6; transform: translateY(-50%);
  background: linear-gradient(#c8bcab, #6c6258 55%, #39322c); }
#temple-hud .frame::before { right: 100%; margin-right: 1px; clip-path: polygon(0 50%, 38% 0, 100% 18%, 100% 82%, 38% 100%); }
#temple-hud .frame::after { left: 100%; margin-left: 1px; clip-path: polygon(100% 50%, 62% 0, 0 18%, 0 82%, 62% 100%); }
#temple-hud .frame .lag, #temple-hud .frame .fill { position: absolute; inset: 2px auto 2px 2px; }
#temple-hud .frame .lag { background: #e8c7a0; transition: width 0.6s 0.35s ease-out; }
#temple-hud .frame .fill { background: linear-gradient(#ff5a45, #c3150f 45%, #6d0705); box-shadow: 0 0 10px #ff20108a; }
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
#temple-hud .prompt { position: absolute; right: 3%; bottom: 16%; font: 700 clamp(14px, 1.3vw, 24px)/1 "Arial Narrow", Arial, sans-serif;
  letter-spacing: 0.03em; text-shadow: 0 1px 3px #000; transition: opacity 0.15s; }
#temple-hud .prompt kbd { display: inline-block; border: 1.5px solid #fffc; border-radius: 3px; padding: 0.08em 0.32em;
  margin-right: 0.35em; font: inherit; color: inherit; background: #121110a8; min-width: 0; box-shadow: none; }
#temple-hud .prompt.warn { color: #fff; animation: temple-pulse 0.5s infinite alternate; }
@keyframes temple-pulse { to { color: #ff8a70; text-shadow: 0 0 12px #ff2a14, 0 1px 3px #000; } }
#temple-hud .slot { position: absolute; top: calc(5% + 3.3em); right: 2.6%; display: flex; gap: 8px; align-items: center; }
#temple-hud .slot .main { width: 58px; height: 58px; transform: rotate(45deg); border: 2px solid #b9ad9b;
  background: #14110fc8; display: grid; place-content: center; box-shadow: 0 0 0 1px #000; }
#temple-hud .slot .main svg { transform: rotate(-45deg); width: 46px; height: 46px; }
#temple-hud .slot .sub { width: 40px; height: 40px; border: 1.5px solid #b9ad9b99; background: #14110fa0; }
#temple-hud .flash { position: absolute; inset: 0; opacity: 0; transition: opacity 0.45s;
  background: radial-gradient(ellipse at center, transparent 45%, #b00a04aa); }
#temple-hud .banner { position: absolute; top: 40%; left: 0; right: 0; text-align: center; opacity: 0; transition: opacity 0.8s;
  font: 700 clamp(28px, 3.4vw, 60px)/1.1 "Trajan Pro", "Cinzel", Georgia, serif; letter-spacing: 0.08em;
  text-shadow: 0 0 20px #000, 0 2px 4px #000; }
#temple-hud .banner small { display: block; font: 600 clamp(12px, 1vw, 18px) Arial; letter-spacing: 0.3em; color: #ffcf8a; margin-top: 0.6em; }
body.temple-arena #place { display: none; }
`;

const AXE = `<svg viewBox="0 0 48 48"><path d="M10 42 L30 14" stroke="#8a5a34" stroke-width="3.4" stroke-linecap="round"/>
<path d="M26 8 C34 6 42 12 42 22 C36 20 32 21 29 24 L24 17 Z" fill="#cfd3d6" stroke="#3a3a3a" stroke-width="1"/>
<path d="M27 15 L20 10 L22 16 Z" fill="#9aa0a4"/></svg>`;

export function createHud(bossName) {
  let root = null,
    style = null,
    els = {},
    last = {};
  const set = (key, el, prop, value) => {
    if (last[key] === value) return;
    last[key] = value;
    if (prop === "width") el.style.width = value;
    else if (prop === "html") el.innerHTML = value;
    else if (prop === "class") el.className = value;
    else el.style[prop] = value;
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
        <div class="slot"><div class="sub"></div><div class="sub"></div><div class="main">${AXE}</div></div>
        <div class="vitals">
          <div class="hp"><b>&#x2665;</b><div class="bar"><span></span></div></div>
          <div class="st"><b>&#x26A1;</b><div class="bar"><span></span></div></div>
        </div>
        <div class="prompt"></div>
        <div class="banner"></div>`;
      root.querySelector("h2").textContent = bossName;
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
    update(v) {
      if (!root) return;
      const pct = (f) => `calc(${(f * 100).toFixed(2)}% - 4px)`;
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
