// HUD diagram of the player's vehicle: a top-down outline whose panels and
// wheels shade from cream through amber to red as they wear, flashing when
// freshly hit, with engine and tyre condition underneath.
//
//   const draw = createDamageHud(canvas);
//   draw(root, dt)   every frame while driving (root.userData.parts, see
//                    damage.ts); draw(null) clears it.

import type { Parts, Vehicle } from "../types/vehicles.ts";

const W = 96,
  H = 150;
const CREAM = [241, 238, 226],
  AMBER = [255, 199, 106],
  RED = [237, 72, 47],
  DEEP = [140, 28, 18];

function tint(d: number, flash = 0) {
  const stops: [damage: number, color: number[]][] = [
    [0, CREAM],
    [0.35, AMBER],
    [0.75, RED],
    [1, DEEP],
  ];
  let i = 1;
  while (i < stops.length - 1 && d > stops[i][0]) i++;
  const [a, ca] = stops[i - 1],
    [b, cb] = stops[i];
  const t = Math.max(0, Math.min(1, (d - a) / (b - a)));
  const c = ca.map((v, k) => v + (cb[k] - v) * t + (255 - v) * flash * 0.8);
  const alpha = d < 0.02 ? 0.55 : 0.92;
  return `rgba(${c.map((v) => Math.round(Math.min(255, v))).join(",")},${alpha})`;
}

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

export function createDamageHud(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const flash = new Map<string, number>(); // part key -> seconds of flash left
  const seen = new Map<string, number>(); // part key -> last value
  let shown: Vehicle | null = null;

  function bump(key: string, value: number, dt: number) {
    const was = seen.get(key) ?? value;
    if (value > was + 0.004) flash.set(key, 0.6);
    seen.set(key, value);
    const left = Math.max(0, (flash.get(key) ?? 0) - dt);
    flash.set(key, left);
    // Blink while flashing.
    return left > 0 ? (Math.sin(left * 40) > 0 ? left / 0.6 : 0) : 0;
  }

  return function draw(root: Vehicle | null, dt = 0) {
    if (!root) {
      if (shown) c.clearRect(0, 0, canvas.width, canvas.height);
      shown = null;
      return;
    }
    if (shown !== root) {
      seen.clear();
      flash.clear();
      shown = root;
    }
    const dpr = canvas.width / W;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    roundRect(c, 0, 0, W, H, 10);
    c.fillStyle = "rgba(25,26,25,0.79)";
    c.fill();

    const data = root.userData,
      parts: Omit<Parts, "roof"> & { roof?: number } = data.parts ?? {
        front: 0,
        rear: 0,
        left: 0,
        right: 0,
        engine: 0,
        wheels: [],
      };
    const bike = !!data.bike;
    const cx = W / 2,
      cy = 58,
      bw = bike ? 7 : 20,
      bh = 46;
    const half = data.half ?? 1.19,
      nose = half + (bike ? 0.413 : 0.935),
      width = data.halfWidth ?? (bike ? 0.39 : 0.94);

    // Wheels sit under the body; draw them first.
    const wheels = parts.wheels.length
      ? parts.wheels
      : bike
        ? [
            { key: "F", x: 0, z: -(half + 0.2), damage: 0 },
            { key: "R", x: 0, z: half + 0.2, damage: 0 },
          ]
        : ["FL", "FR", "RL", "RR"].map((key) => ({
            key,
            x: (key[1] === "L" ? -1 : 1) * (width - 0.16),
            z: (key[0] === "F" ? -1 : 1) * (half + 0.08),
            damage: 0,
          }));
    for (const w of wheels) {
      const f = bump("w" + w.key, w.damage, dt);
      const x = cx + (bike ? 0 : Math.sign(w.x) * (bw + 1)),
        y = cy + (w.z / nose) * bh;
      const ww = bike ? 6 : 7,
        wh = bike ? 22 : 15;
      roundRect(c, x - ww / 2, y - wh / 2, ww, wh, 2);
      c.fillStyle = tint(w.damage, f);
      c.fill();
      if (w.damage > 0.85) {
        // Flat: a slash through the tyre.
        c.strokeStyle = "rgba(25,26,25,0.9)";
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(x - ww / 2, y + wh / 2 - 2);
        c.lineTo(x + ww / 2, y - wh / 2 + 2);
        c.stroke();
      }
    }

    // Body panels, clipped to the outline with dark seams between them.
    c.save();
    roundRect(c, cx - bw, cy - bh, 2 * bw, 2 * bh, bike ? 6 : [12, 12, 8, 8]);
    c.fillStyle = "rgba(25,26,25,0.9)";
    c.fill();
    c.clip();
    const seam = 1.5,
      frontEnd = cy - bh * 0.42,
      rearStart = cy + bh * 0.5,
      mid = bike ? 0 : bw * 0.38;
    const panel = (
      key: "front" | "rear" | "left" | "right",
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      c.fillStyle = tint(parts[key], bump(key, parts[key], dt));
      c.fillRect(x, y, w, h);
    };
    panel("front", cx - bw, cy - bh, 2 * bw, frontEnd - (cy - bh) - seam);
    panel("rear", cx - bw, rearStart + seam, 2 * bw, cy + bh - rearStart);
    panel("left", cx - bw, frontEnd, bw - mid - seam / 2, rearStart - frontEnd);
    panel(
      "right",
      cx + mid + seam / 2,
      frontEnd,
      bw - mid - seam / 2,
      rearStart - frontEnd,
    );
    if (!bike) {
      // Cabin: the roof, dim until it is crushed in a roll.
      const roof = parts.roof ?? 0,
        rf = bump("roof", roof, dt);
      c.fillStyle =
        roof > 0.02 || rf ? tint(roof, rf) : "rgba(241,238,226,0.16)";
      c.fillRect(
        cx - mid + seam / 2,
        frontEnd,
        2 * mid - seam,
        rearStart - frontEnd,
      );
      c.fillStyle = "rgba(25,26,25,0.75)";
      c.fillRect(cx - mid + seam / 2, frontEnd + 4, 2 * mid - seam, 7);
    }
    c.restore();

    // Doors and bumpers: amber while hanging loose, a red gap once gone.
    for (const p of Object.values(data.panels ?? {})) {
      if (p.state === "on") continue;
      const f = bump("p" + p.key, p.state === "off" ? 1 : 0.5, dt);
      const colour = tint(p.state === "off" ? 0.8 : 0.4, f);
      c.lineWidth = 2;
      c.strokeStyle = colour;
      c.setLineDash(p.state === "off" ? [2, 2] : []);
      c.beginPath();
      if (p.kind === "bumper") {
        const y = p.key === "bumperF" ? cy - bh - 2.5 : cy + bh + 2.5;
        c.moveTo(cx - bw + 3, y);
        c.lineTo(cx + bw - 3, y);
      } else {
        const front = p.key[4] === "F";
        const x = cx + p.side * (bw + (bike ? 0 : 2.5)),
          y0 = front ? frontEnd + 2 : (frontEnd + rearStart) / 2 + 2,
          y1 = front ? (frontEnd + rearStart) / 2 - 2 : rearStart - 2;
        c.moveTo(x, y0);
        c.lineTo(x, y1);
      }
      c.stroke();
      c.setLineDash([]);
    }

    // Engine block marker.
    const rear = data.auto || (!bike && half < 0.9);
    const ey = bike ? cy : rear ? cy + bh * 0.72 : cy - bh * 0.72;
    const ef = bump("engine", parts.engine, dt);
    c.fillStyle = "rgba(25,26,25,0.85)";
    roundRect(c, cx - 6, ey - 4.5, 12, 9, 2);
    c.fill();
    c.fillStyle = tint(parts.engine, ef);
    roundRect(c, cx - 4.5, ey - 3, 9, 6, 1.5);
    c.fill();

    // Readout.
    const worstTyre = Math.max(0, ...wheels.map((w) => w.damage));
    c.font = '700 10.5px "Rajdhani", sans-serif';
    c.textBaseline = "alphabetic";
    const line = (label: string, d: number, y: number) => {
      c.textAlign = "left";
      c.fillStyle = "rgba(241,238,226,0.7)";
      c.fillText(label, 9, y);
      c.textAlign = "right";
      c.fillStyle = tint(d);
      c.fillText(Math.round((1 - d) * 100) + "%", W - 9, y);
    };
    line("ENGINE", parts.engine, 126);
    line("TYRES", worstTyre, 140);
  };
}
