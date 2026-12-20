import { performanceByType } from "./flight.ts";
import { revs, shiftGear } from "./gearbox.ts";
import { specFor } from "./handling.ts";
import type { Vehicle, Flight } from "../types/vehicles.ts";

/** What the dial and the gear readout show. */
export function instruments(
  car: Pick<Vehicle, "userData">,
  speed: number,
  lastGear: number | string = 0,
) {
  const spec = specFor(car);
  const fraction = Math.min(1, Math.abs(speed) / spec.top);
  if (!spec.gears) return { gear: "", dial: fraction };
  if (Math.abs(speed) < 0.14) return { gear: "N", dial: 0.12 };
  if (speed < 0)
    return {
      gear: "R",
      dial: 0.12 + 0.6 * Math.min(1, -speed / spec.reverseTop),
    };
  if (spec.gears === 1)
    return { gear: "D", dial: 0.15 + 0.72 * Math.sqrt(fraction) };
  const gear = shiftGear(spec, (Number(lastGear) || 1) - 1, speed);
  return {
    gear: String(gear + 1),
    dial: Math.min(1, Math.max(0.12, 0.94 * revs(spec, gear, speed))),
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
  let previous: Vehicle | Flight | null = null;
  return (car: Vehicle | null, speed: number, flight?: Flight) => {
    const current = flight ?? car;
    if (current !== previous) {
      previous = current;
      element.replaceChildren();
      if (flight) element.append(speedText, unit);
      if (car) {
        gear.textContent = "";
        element.append(speedText, unit);
        if (!car.userData.bicycle && car.userData.riderPose !== "cart")
          element.append(gear, scale);
      }
    }
    if (flight) {
      element.style.setProperty(
        "--dial",
        (
          (Math.abs(flight.speed) / performanceByType[flight.id].max) *
          270
        ).toFixed(1) + "deg",
      );
      speedText.data = String(Math.round(Math.abs(flight.speed) * 3.6));
      return;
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
