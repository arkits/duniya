import { specFor, SPECS } from "./physics.ts";
import type { Vehicle } from "../types/vehicles.ts";

// Display-only estimate. The arcade driveline has a continuous torque
// curve, so derive the dial from wheel speed without changing acceleration.
const ratios = [0.21, 0.39, 0.59, 0.79, 1];
export function instruments(
  car: any,
  speed: number,
  lastGear: number | string = 0,
) {
  const spec = specFor(car);
  const fraction = Math.min(1, Math.abs(speed) / spec.top);
  if (spec === SPECS.bicycle || car.userData?.riderPose === "cart")
    return { gear: "", dial: fraction };
  if (Math.abs(speed) < 0.14) return { gear: "N", dial: 0.12 };
  if (speed < 0)
    return {
      gear: "R",
      dial: 0.12 + 0.6 * Math.min(1, -speed / spec.reverseTop),
    };
  if (spec === SPECS.scooter)
    return { gear: "D", dial: 0.15 + 0.72 * Math.sqrt(fraction) };
  let gear = Number(lastGear) || 1;
  while (gear < ratios.length && fraction > ratios[gear - 1] * 0.92) gear++;
  // Overlap shift points so creeping around a threshold doesn't hunt.
  while (gear > 1 && fraction < ratios[gear - 2] * 0.81) gear--;
  return {
    gear: String(gear),
    dial: Math.max(0.12, (0.94 * fraction) / ratios[gear - 1]),
  };
}

export function createInstruments(element: HTMLElement) {
  const speedText = document.createTextNode("");
  const unit = document.createElement("span");
  unit.textContent = "KM/H";
  const gear = document.createElement("b");
  const scale = document.createElement("div");
  scale.className = "tach";
  scale.setAttribute("aria-hidden", "true");
  for (let i = 0; i <= 8; i++) {
    const label = document.createElement("i");
    const angle = (i / 8 - 0.5) * Math.PI * 1.5;
    label.style.left = 50 + 32 * Math.sin(angle) + "%";
    label.style.top = 50 - 32 * Math.cos(angle) + "%";
    label.textContent = String(i);
    scale.append(label);
  }
  let previous: Vehicle | null = null;
  return (car: Vehicle | null, speed: number) => {
    if (car !== previous) {
      previous = car;
      element.replaceChildren();
      if (car) {
        gear.textContent = "";
        element.append(speedText, unit);
        if (!car.userData.bicycle && car.userData.riderPose !== "cart")
          element.append(gear, scale);
      }
    }
    if (!car) return;
    const reading = instruments(car, speed, gear.textContent);
    const kmh = String(Math.round(Math.abs(speed) * 3.6));
    if (speedText.data !== kmh) speedText.data = kmh;
    if (gear.textContent !== reading.gear) gear.textContent = reading.gear;
    element.style.setProperty(
      "--dial",
      (reading.dial * 270).toFixed(1) + "deg",
    );
  };
}
