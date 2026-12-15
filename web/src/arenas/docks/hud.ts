import { RULES, prompt, YARD } from "./fight.ts";
import css from "./hud.css?inline";
import type { createFight } from "./fight.ts";

export function drawMap(
  c: CanvasRenderingContext2D,
  x: number,
  z: number,
  yaw: number,
  alive: boolean,
) {
  c.save();
  c.fillStyle = "#14232d";
  c.fillRect(0, 0, 400, 400);
  c.translate(200, 200);
  c.rotate(yaw);
  c.scale(10, 10);
  c.translate(-x, -z);
  c.lineWidth = 0.24;
  c.strokeStyle = "#64848e";
  c.fillStyle = "#284350";
  const bounds: [number, number, number, number] = [
    -YARD.basinHalf,
    YARD.back,
    YARD.basinHalf * 2,
    YARD.front - YARD.back,
  ];
  c.fillRect(...bounds);
  c.strokeRect(...bounds);
  c.fillStyle = "#0d1622";
  for (let i = -2; i < 3; i++)
    for (const s of [-1, 1]) {
      c.fillRect(s * 10.5 - 1, 6 * i - 2, 2, 5.8);
      c.strokeRect(s * 10.5 - 1, 6 * i - 2, 2, 5.8);
    }
  if (alive) {
    c.rotate(-yaw);
    c.textAlign = "center";
    c.fillStyle = "#ff5550";
    c.font = "bold 4px serif";
    c.fillText("☠", 0, 1.4);
  }
  c.restore();
  c.save();
  c.translate(200, 200);
  c.fillStyle = "#a6d9ff33";
  c.beginPath();
  c.moveTo(0, 0);
  c.arc(0, 0, 142, -2.23, -0.91);
  c.fill();
  c.beginPath();
  c.moveTo(0, -20);
  c.lineTo(16, 17);
  c.lineTo(0, 10);
  c.lineTo(-16, 17);
  c.closePath();
  c.fillStyle = "white";
  c.fill();
  c.strokeStyle = "#13212b";
  c.lineWidth = 3;
  c.stroke();
  c.restore();
}

const flourish = `<svg viewBox="0 0 88 72"><path fill="#51495b" stroke="#151019" stroke-width="3" d="M87 20 Q66 12 79 2 Q60 4 64 21 Q40 -1 25 18 Q52 4 51 27 Q31 15 4 36 Q30 57 51 45 Q52 68 25 54 Q40 73 64 51 Q60 68 79 70 Q66 60 87 52 L70 36 Z"/><path fill="none" stroke="#baac99" d="M12 36Q52 12 68 36Q52 60 12 36M42 8Q70 26 82 24M42 64Q70 46 82 48"/><path fill="#c173ff" stroke="#300d50" stroke-width="3" d="M34 23L46 36L34 49L21 36Z"/></svg>`;
export function createHud() {
  const g = document.createElement("section");
  g.id = "simhika";
  const style = document.createElement("style");
  style.textContent = css;
  g.innerHTML = `<div class="throne"><h2>Asuri Simhika, the Shadow-Eating Sovereign</h2>
    <div class="frame">${flourish}<div class="blood"><i></i></div><div class="seals">${"<b></b>".repeat(RULES.seals)}</div>${flourish}</div>
    <div class="states"><b>⚔</b><b>✦</b><b>◈</b></div></div>
    <div class="slot"><svg viewBox="0 0 174 52"><path fill="#723c27" stroke="#b79767" stroke-width="3" d="M117 23L162 28L161 34L117 29Z"/><path fill="#9997a8" stroke="#eee" d="M119 20 Q92 24 79 16 Q42 29 8 9 Q36 42 75 39 Q87 30 115 33Z"/><path fill="#4e4651" d="M115 23 Q94 28 79 19 Q47 29 19 17 Q42 34 72 34 Q90 27 115 30Z"/><path fill="#b08954" d="M112 11 Q128 24 109 40 Q134 36 123 15Z"/></svg></div>
    <div class="vitals"><div>♥ <i></i></div><div>ϟ <i></i></div></div>
    <div class="cue"><kbd></kbd><span></span></div><div class="notice"></div>`;
  const el = (s: string) => g.querySelector(s),
    seals = g.querySelectorAll(".seals b");
  const [life, stamina] = g.querySelectorAll(
    ".vitals i",
  ) as NodeListOf<HTMLElement>;
  const [strike, rage, shield] = g.querySelectorAll(".states b");
  const bar = el(".blood i") as HTMLElement,
    cue = el(".cue span")!,
    key = el("kbd")!,
    notice = el(".notice")!;
  return {
    mount() {
      document.body.classList.add("docks");
      document.body.appendChild(g);
      document.head.appendChild(style);
    },
    unmount() {
      g.remove();
      style.remove();
      document.body.classList.remove("docks");
    },
    flash() {
      g.animate(
        [
          { boxShadow: "inset 0 0 10vw #c11d45aa" },
          { boxShadow: "inset 0 0 0 transparent" },
        ],
        550,
      );
    },
    update(f: ReturnType<typeof createFight>, dist: number) {
      bar.style.width = (100 * f.hp) / RULES.health + "%";
      life.style.width = f.life + "%";
      stamina.style.width = f.stamina + "%";
      seals.forEach((s, j) => s.classList.toggle("on", j < f.seals));
      shield.classList.toggle("on", !!f.seals);
      rage.classList.toggle("on", f.hp <= 500);
      strike.classList.toggle("on", dist <= RULES.reach);
      const msg = prompt(f, dist);
      if (cue.textContent !== msg) {
        cue.textContent = msg;
        key.textContent = !msg ? "" : msg === "Strike" ? "J" : "O";
      }
      const text =
        !f.hp && f.timer < -1
          ? "Simhika falls"
          : !f.life
            ? "You fell"
            : f.exposed
              ? "Barrier broken"
              : "";
      if (notice.textContent !== text) notice.textContent = text;
    },
  };
}
