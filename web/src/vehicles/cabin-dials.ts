import * as T from "three";

export const sweep = (fraction: number) => (fraction - 0.5) * 1.43 * Math.PI;
const ivory = "#ffeac0";

export function panel(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  size: number,
  round = false,
) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = Math.round((size * h) / w);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const face = new T.Mesh(
    round ? new T.CircleGeometry(w / 2, 48) : new T.PlaneGeometry(w, h),
    new T.MeshStandardMaterial({
      map,
      roughness: 0.55,
      emissiveMap: map,
      emissive: 0x999999,
    }),
  );
  parent.add(face);
  face.position.set(x, y, z);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(size / 2, canvas.height / 2);
  ctx.scale(size / 512, size / 512);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  return { ctx, map, face };
}

export function text(
  c: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  size: number,
  color = ivory,
) {
  c.font = "bold " + size + "px Arial, sans-serif";
  c.fillStyle = color;
  c.fillText(str, x, y);
}

export function gauge(
  parent: T.Group,
  x: number,
  label: string,
  brand = "P R E M I E R",
  diameter = label === "km/h" ? 0.137 : 0.086,
  depth = 0.011,
) {
  const rpm = label === "RPM";
  const main = label === "km/h" || rpm;
  const { ctx: c, face } = panel(
    parent,
    x,
    0,
    depth,
    diameter,
    diameter,
    main ? 512 : 256,
    true,
  );
  const dial = c.createRadialGradient(0, -80, 30, 0, 0, 256);
  dial.addColorStop(0, "#353738");
  dial.addColorStop(0.85, "#191b1b");
  dial.addColorStop(1, "#060809");
  c.fillStyle = dial;
  c.fillRect(-256, -256, 512, 512);
  const ticks = main ? 40 : 8;
  for (let i = 0; i <= ticks; i++) {
    const a = sweep(i / ticks) * (main ? 1 : 0.57);
    const major = i % (main ? 5 : 4) === 0;
    c.save();
    c.rotate(a);
    c.fillStyle = (rpm ? i >= 32 : !main && (label === "FUEL" ? i < 2 : i > 6))
      ? "#f55532"
      : ivory;
    c.fillRect(major ? -4 : -2, -235, major ? 8 : 4, major ? 36 : 18);
    c.restore();
    if (major)
      text(
        c,
        main
          ? String(rpm ? i / 5 : i * 4)
          : (label === "FUEL" ? ["E", "½", "F"] : ["C", "", "H"])[i / 4],
        163 * Math.sin(a),
        -163 * Math.cos(a),
        main ? 38 : 54,
      );
  }
  text(c, label, 0, main ? 96 : 106, main ? 28 : 46);
  if (rpm) text(c, "× 1000", 0, 145, 24);
  else if (main) {
    text(c, brand, 0, -86, 19);
    text(c, "INDIA", 0, 195, 16);
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 26;
      c.fillStyle = i === 5 ? "#cbb89a" : "#090b0b";
      c.fillRect(x - 12, 122, 24, 39);
      text(c, "084317"[i], x, 143, 29, i === 5 ? "#2c2320" : ivory);
    }
  }
  const needle = new T.Group();
  parent.add(needle);
  needle.position.copy(face.position);
  needle.position.z += 0.002;
  const pointer = new T.Mesh(
    new T.BoxGeometry(0.003, 0.51 * diameter, 0.002),
    new T.MeshStandardMaterial({ color: 0xff6530, emissive: 0xc62e07 }),
  );
  pointer.position.y = 0.16 * diameter;
  needle.add(pointer);
  needle.name = label;
  needle.rotation.z = label === "FUEL" ? -0.44 : 0.12;
  return needle;
}

/** What the fare meter shows (gameplay/fares.ts state). */
export interface FareReading {
  stage: string;
  meter: number; // rupees
}

export function dashboard(
  cluster: T.Group,
  dash: T.Group,
  wheel: T.Group,
  meter: T.Group,
) {
  const speedometer = gauge(cluster, 0, "km/h");
  gauge(cluster, -0.128, "FUEL");
  gauge(cluster, 0.128, "TEMP");
  const { ctx: radio } = panel(dash, 0, 0.815, -0.608, 0.153, 0.043, 512);
  radio.fillStyle = "#1c2321";
  radio.fillRect(-256, -72, 512, 144);
  text(radio, "88     92     96     100     104     108", 0, -37, 25);
  for (let i = -25; i <= 25; i++) {
    radio.fillStyle = ivory;
    radio.fillRect(i * 9, -10, 2, i % 5 === 0 ? 24 : 13);
  }
  text(radio, "M U M B A I     •     F M    S T E R E O", 0, 44, 18, "#d6964d");
  radio.fillStyle = "#fb5626";
  radio.fillRect(42, -65, 5, 87);
  const { ctx: badge } = panel(wheel, 0, 0, 0.056, 0.062, 0.062, 256, true);
  badge.fillStyle = "#611c18";
  badge.fillRect(-256, -256, 512, 512);
  badge.strokeStyle = "#e9bd73";
  badge.lineWidth = 12;
  badge.beginPath();
  badge.arc(0, 0, 226, 0, Math.PI * 2);
  badge.stroke();
  badge.fillStyle = ivory;
  badge.font = "italic bold 320px Georgia,serif";
  badge.fillText("P", -9, 23);
  text(badge, "P R E M I E R", 0, 160, 29);
  const updateMeter = fareMeter(meter);
  return (speed: number, fare: FareReading) => {
    speedometer.rotation.z = -sweep(Math.min(1, (Math.abs(speed) * 3.6) / 160));
    updateMeter(fare);
  };
}

export function fareMeter(meter: T.Group) {
  const { ctx: c, map } = panel(meter, 0, 0, 0.048, 0.183, 0.067, 512);
  let previous: string;
  return (fare: FareReading) => {
    const reading =
      fare.stage === "ride"
        ? "₹ " + fare.meter
        : fare.stage === "pickup"
          ? "BOOKED"
          : fare.stage === "idle"
            ? "FOR HIRE"
            : "OFF";
    if (reading === previous) return;
    previous = reading;
    c.fillStyle = "#1d1413";
    c.fillRect(-256, -96, 512, 192);
    text(c, "M U M B A I    •    T A X I", 0, -60, 24, "#e2c7a4");
    c.shadowColor = "#ff4313";
    c.shadowBlur = 14;
    text(c, reading, 0, 29, 86, "#ff683b");
    c.shadowBlur = 0;
    map.needsUpdate = true;
  };
}
